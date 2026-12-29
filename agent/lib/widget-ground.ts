import { z } from "zod";
import { featuresOffNames, NO_ENABLE_ASK } from "./help-center.js";
import { logOpsEvent } from "./ops-log.js";
import type { KbArticle, KbCustomer, KbDeps } from "./widget-kb.js";

/**
 * The check after a front-door writer: the drafted reply read again against
 * what the writer was given, trimming the Acquisity claims nothing there
 * supports. The help-center lane (ENG-14932) and the guide chat (ENG-25313)
 * both run it.
 */

/**
 * The check after the writer (ENG-14932) has its own deadline inside the
 * lane's: a slow check sends the writer's reply rather than eating the turn.
 */
const GROUND_TIMEOUT_MS = 8000;

// The check after the writer, a second read of the draft against its
// articles (ENG-14932). The writer blended near-miss articles, stretched them and
// stated uncited assumptions in about 14 of 108 replies; stronger writers
// invented more, so a second read against the same articles trims instead.
export const GROUND_PROMPT = `You check a support reply before it is sent. The input is JSON: conversation, the support conversation so far ending with the customer's latest message; reply, the reply a support writer drafted for it; articles, the numbered help-center articles the writer was given; promptFacts, facts the writer was given apart from the articles; and nextStep, what the customer can do when an answer is not known.

Go through the reply sentence by sentence and find every claim about Acquisity itself: where something is in the product, what a setting or feature does or cannot do, steps, limits, plans, prices, whether something exists, works or happens automatically, and anything about the customer's account or setup. For each claim, find the article sentence or promptFacts entry that says it. A claim is unsupported when none does. In particular:
- A yes or no answer, or a word like always, never, cannot, only, automatically or not supported, is unsupported unless an article says that itself. An article that describes how something works does not say whether it can be changed or turned off.
- A tool, app, integration or example that no article names is not covered by an article about other ones: a yes or no about it, or a step that uses it in a setting, is unsupported.
- A claim placed on a different page or setting from the one the article names, or carried over from an article about a different feature, is unsupported.
- What the customer said, what their screenshot showed, and what the reply's writer ("I") can or cannot do for them are not product claims.

Two examples. An article says "Paste your Zoom or Riverside room link into Meeting Link." A reply saying "Yes, you can paste your Teams link there" is unsupported, because no article names Teams: write "I'm not sure a Teams link works there" and keep the steps for the links the article names. An article says "New inboxes warm up for 14 days before sending." A reply saying "You can't skip warmup" is unsupported, because the article does not say whether it can be skipped: write "I'm not sure whether warmup can be skipped" and keep the 14 days.

A sentence that breaks this rule is unsupported even when an article says it: ${NO_ENABLE_ASK}.

A promise that you, we, a person or anyone will look, check, see or follow up is unsupported however it is worded, and so is a mention of the magnifying glass that nextStep or promptFacts does not give.

In unsupported, list each unsupported claim as it is written in the reply, or nothing. Then return in reply the reply with each unsupported claim removed, or replaced by a short sentence saying you are not sure about that specific thing, and edit only as much of the surrounding sentence as it needs to still read naturally. Keep every supported sentence and step. When nothing the customer can do is left, no step, question or referral, add nextStep in one short sentence. Change nothing else: keep the tone, wording, questions, numbered steps, line breaks, referrals and bracketed article numbers such as [1] exactly as they are, and never add a bracketed number. When unsupported is empty, return the reply exactly as given.

Then set stillAnswers: false only when your reply, after trimming, gives the customer nothing useful toward their latest message, or reads as broken or no longer makes sense. A reply that says you are not sure about one point and keeps supported facts or steps about what they asked still answers, so it is true; so is a short reply to a thanks or greeting. When stillAnswers is false, write notSure: a short honest reply to the latest message that says plainly you are not sure about that part, then gives one next step: one question that would find the right guide, or nextStep. Otherwise leave notSure empty.

Plain text only, no markdown and no em dashes.`;

/**
 * With escalation on, the check keeps the same-chat line and drops the old
 * route-outs an article may still carry (ENG-21099).
 */
export const groundPrompt = (customer: KbCustomer | undefined) =>
  customer?.escalates
    ? `${GROUND_PROMPT}

The customer can ask for a person right here in this chat at any time, and Support will answer here: a reply saying that is supported, not a promise of follow-up. A reply telling the customer to type a set phrase such as "human agent", to contact support as a step or anywhere else, or to wait for support hours, or giving support hours, is unsupported even when an article says it.`
    : GROUND_PROMPT;

/** REPLY_PROMPT's own next step for an answer the articles do not give. */
// Written to the customer: the check pastes it into a reply as it is, and an
// instruction here reached a customer word for word (ENG-25313).
export const nextStep = (customer: KbCustomer | undefined) => {
  // A filing turn already says where the team's answer will come.
  if (customer?.ticketFiling) {
    return "";
  }
  if (customer?.glassOffered) {
    return customer.escalates
      ? "You can ask for a person right here in this chat at any time, and Support will answer here."
      : "You can ask in this chat for the team to look into your workspace, and the team's answer will come here.";
  }
  return customer?.canInvestigate
    ? "Tap the magnifying glass next to the message box and send your message again to have your account investigated."
    : "You can ask in this chat for the team to look into your workspace, and the team's answer will come here.";
};

/** What REPLY_PROMPT itself tells the writer, so the check never trims it. */
// A set: with escalation on, the next step after the glass is the person line below.
export const promptFacts = (customer: KbCustomer | undefined) => [
  ...new Set([
    ...(customer?.ticketFiling ? [] : [nextStep(customer)]),
    "Foreman, the writer, does not write or review copy, give strategy, or assess campaign performance, and says so.",
    "The AI Consultant is under the Chat toggle at the top of the left sidebar, for advice, strategy, copywriting and campaign performance reviews.",
    "Foreman cannot see the customer's account and cannot make changes; nobody makes changes on the customer's behalf, so the customer does the steps themselves.",
    ...(customer?.escalates
      ? [
          "The customer can ask for a person right here in this chat at any time, and Support will answer here.",
        ]
      : []),
    ...(customer?.officeSchedule ? [customer.officeSchedule] : []),
    ...(customer?.ticketNote ? [customer.ticketNote] : []),
    ...featuresOffNames(customer?.helpCenter).map(
      (name) => `${name} is not available in this customer's workspace.`
    ),
  ]),
];

// biome-ignore assist/source/useSortedKeys: claims first, so the model checks before it rewrites.
export const groundSchema = z.object({
  unsupported: z.array(z.string()),
  reply: z.string(),
  stillAnswers: z.boolean(),
  notSure: z.string(),
});

/**
 * The writer's reply after the check. It trims, never blocks: a check that
 * fails, times out or comes back empty sends the writer's reply as written.
 */
export async function grounded(
  reply: string,
  question: string,
  articles: KbArticle[],
  customer: KbCustomer | undefined,
  signal: AbortSignal,
  deps: Pick<KbDeps, "ground">,
  log: { conversationId: string; runId: string },
  lane: { event: string; facts?: string[]; model?: "kbChat" } = {
    event: "widget.kb.ground",
  }
): Promise<{ replaced: boolean; reply: string }> {
  const startedAt = Date.now();
  let unsupported = 0;
  const done = (outcome: string, text: string) => {
    logOpsEvent(lane.event, {
      ...log,
      message: `ms=${Date.now() - startedAt} unsupported=${unsupported}`,
      outcome,
    });
    return { replaced: outcome === "replaced", reply: text };
  };
  try {
    const result = groundSchema
      .partial({ notSure: true, stillAnswers: true, unsupported: true })
      .parse(
        await deps.ground({
          articles,
          customer,
          ...(lane.facts?.length ? { facts: lane.facts } : {}),
          ...(lane.model ? { model: lane.model } : {}),
          question,
          reply,
          signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(GROUND_TIMEOUT_MS),
          ]),
        })
      );
    unsupported = result.unsupported?.length ?? 0;
    const checked = result.reply.trim();
    const notSure = result.notSure?.trim();
    // Trimming that removed the answer itself sends the check's short honest
    // reply rather than what is left (Fin's validate stage).
    if (result.stillAnswers === false && notSure) {
      return done("replaced", notSure);
    }
    if (!checked) {
      return done("fallback", reply);
    }
    return done(checked === reply.trim() ? "unchanged" : "changed", checked);
  } catch {
    return done("fallback", reply);
  }
}

const checked = groundSchema.partial({
  notSure: true,
  stillAnswers: true,
  unsupported: true,
});

/**
 * Two checks of the same reply at once, trimming only what both find. In the
 * week to 28 Dec one check hedged a fact the cited page gave in about 1 run in
 * 4, at random, while a real wrong fact was flagged nearly every run
 * (ENG-25313). A check that finds nothing, or fails, sends the reply as written.
 */
export const agreeing =
  (ground: KbDeps["ground"]): KbDeps["ground"] =>
  async (input) => {
    const results = (await Promise.all([ground(input), ground(input)])).map(
      (result) => checked.parse(result)
    );
    const [fewest, other] = results.sort(
      (a, b) => (a.unsupported?.length ?? 0) - (b.unsupported?.length ?? 0)
    );
    if (!(fewest.unsupported?.length && other.unsupported?.length)) {
      return {
        notSure: "",
        reply: input.reply,
        stillAnswers: true,
        unsupported: [],
      };
    }
    return fewest;
  };
