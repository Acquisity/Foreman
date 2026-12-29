/** The model calls behind the reply check (see widget-ground.ts), for both front-door lanes. */
import { generateObject } from "ai";
import { fastCallOptions, modelFor, resolveModel } from "./models.js";
import {
  confirmPrompt,
  confirmSchema,
  groundPrompt,
  groundSchema,
  nextStep,
  promptFacts,
  trimPrompt,
  trimSchema,
} from "./widget-ground.js";
import { hedged } from "./widget-hedged.js";
import type { KbArticle, KbDeps } from "./widget-kb.js";

export const articleInput = (articles: KbArticle[]) =>
  articles.map((article, index) => ({
    content: article.content,
    number: index + 1,
    title: article.title,
  }));

// The guide chat's check runs on whatever model its writer does.
const checkModel = async (slot: "kb" | "kbChat") =>
  (slot === "kbChat" && process.env.WIDGET_CHAT_MODEL) ||
  (await resolveModel(slot));

export const checkCalls: Required<Pick<KbDeps, "confirm" | "ground" | "trim">> =
  {
    async confirm({
      articles,
      claims,
      customer,
      facts = [],
      model: slot = "kb",
      signal,
    }) {
      const model = await checkModel(slot);
      const options = fastCallOptions(model);
      const { object } = await hedged("confirm", signal, (abortSignal) =>
        generateObject({
          abortSignal,
          maxRetries: 0,
          model: modelFor(model),
          prompt: JSON.stringify({
            articles: articleInput(articles),
            claims,
            nextStep: nextStep(customer),
            promptFacts: [...promptFacts(customer), ...facts],
          }),
          // Low: minimal cleared more wrong claims, and medium took up to 15s (ENG-26084).
          providerOptions: {
            ...options.providerOptions,
            google: { thinkingConfig: { thinkingLevel: "low" } },
          },
          schema: confirmSchema,
          system: confirmPrompt(customer),
        })
      );
      return object;
    },
    async ground({
      articles,
      customer,
      facts = [],
      model: slot = "kb",
      question,
      reply,
      signal,
    }) {
      const model = await checkModel(slot);
      const { object } = await hedged("ground", signal, (abortSignal) =>
        generateObject({
          abortSignal,
          maxRetries: 0,
          model: modelFor(model),
          prompt: JSON.stringify({
            articles: articleInput(articles),
            conversation: question,
            nextStep: nextStep(customer),
            promptFacts: [...promptFacts(customer), ...facts],
            reply,
          }),
          ...fastCallOptions(model),
          schema: groundSchema,
          system: groundPrompt(customer),
        })
      );
      return object;
    },
    async trim({
      claims,
      customer,
      model: slot = "kb",
      question,
      reply,
      signal,
    }) {
      const model = await checkModel(slot);
      const { object } = await hedged("trim", signal, (abortSignal) =>
        generateObject({
          abortSignal,
          maxRetries: 0,
          model: modelFor(model),
          prompt: JSON.stringify({
            conversation: question,
            nextStep: nextStep(customer),
            reply,
            unsupported: claims,
          }),
          ...fastCallOptions(model),
          schema: trimSchema,
          system: trimPrompt(customer),
        })
      );
      return object;
    },
  };
