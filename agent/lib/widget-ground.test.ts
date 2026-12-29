import assert from "node:assert/strict";
import { test } from "node:test";
import { agreeing } from "./widget-ground.js";
import type { KbDeps } from "./widget-kb.js";

type GroundInput = Parameters<KbDeps["ground"]>[0];
const input: GroundInput = {
  articles: [],
  question: "Customer: can I block dates?",
  reply:
    "Add an event to your connected calendar and that time can't be booked.",
  signal: new AbortController().signal,
};
const flags = (unsupported: string[]) => ({
  notSure: "",
  reply: unsupported.length ? "I'm not sure how to block dates." : input.reply,
  stillAnswers: true,
  unsupported,
});
const answering = (...results: unknown[]): KbDeps["ground"] => {
  const queue = [...results];
  return () => Promise.resolve(queue.shift());
};

test("a claim only one of the two checks flags is kept, and the reply goes as written", async () => {
  const result = await agreeing(
    answering(flags(["that time can't be booked"]), flags([]))
  )(input);
  assert.deepEqual(result, {
    notSure: "",
    reply: input.reply,
    stillAnswers: true,
    unsupported: [],
  });
});

test("when both checks flag claims, the one that trims less is used", async () => {
  const fewer = flags(["that time can't be booked"]);
  const result = await agreeing(
    answering(
      flags([
        "that time can't be booked",
        "Add an event to your connected calendar",
      ]),
      fewer
    )
  )(input);
  assert.deepEqual(result, fewer);
});

test("a failed check fails the pair, so the caller sends the reply as written", async () => {
  await assert.rejects(
    agreeing(() => Promise.reject(new Error("down")))(input)
  );
});
