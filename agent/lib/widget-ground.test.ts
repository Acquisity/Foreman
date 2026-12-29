import assert from "node:assert/strict";
import { test } from "node:test";
import { agreeing, grounded } from "./widget-ground.js";
import type { KbDeps } from "./widget-kb.js";

type GroundInput = Parameters<KbDeps["ground"]>[0];
const DOWN = /down/u;
const REPLY =
  "Pro is a one-time charge [1]. Open Settings, then Billing [1]. Cancel any time.";
const input = (): GroundInput => ({
  articles: [],
  question: "Customer: how much is Pro?",
  reply: REPLY,
  signal: new AbortController().signal,
});
const flags = (unsupported: string[], stillAnswers = true) => ({
  notSure: stillAnswers ? "" : "I'm not sure about that.",
  reply: unsupported.length ? `trimmed: ${unsupported.join(" | ")}` : REPLY,
  stillAnswers,
  unsupported,
});
const asWritten = {
  notSure: "",
  reply: REPLY,
  stillAnswers: true,
  unsupported: [],
};
const answering = (...results: unknown[]): KbDeps["ground"] => {
  const queue = [...results];
  return () => Promise.resolve(queue.shift());
};

test("a claim only one of the two checks flags is kept, and the reply goes as written", async () => {
  const result = await agreeing(
    answering(flags(["Pro is a one-time charge"]), flags([]))
  )(input());
  assert.deepEqual(result, asWritten);
});

test("checks that flag different claims disagree, so neither trims and the log says so", async (t) => {
  const info = t.mock.method(console, "info", () => undefined);
  const check = agreeing(
    answering(
      flags(["Open Settings, then Billing [1]."]),
      flags(["Pro is a one-time charge [1]."])
    )
  );
  const result = await grounded(
    REPLY,
    "Customer: how much is Pro?",
    [],
    undefined,
    new AbortController().signal,
    { ground: check },
    { conversationId: "c", runId: "r" },
    { event: "widget.chat.ground" }
  );
  assert.deepEqual(result, { replaced: false, reply: REPLY });
  const logged = info.mock.calls.map((call) => String(call.arguments[0]));
  assert.ok(logged.some((line) => line.includes('"outcome":"disagreed"')));
});

test("a check that drops the whole answer is used only when the other drops it too", async () => {
  const keepsSteps = flags(["Pro is a one-time charge [1]."]);
  assert.deepEqual(
    await agreeing(
      answering(flags(["Pro is a one-time charge"], false), keepsSteps)
    )(input()),
    keepsSteps
  );
  const dropped = flags(["Pro is a one-time charge"], false);
  assert.deepEqual(
    await agreeing(
      answering(dropped, flags(["Pro is a one-time charge [1]."], false))
    )(input()),
    dropped
  );
});

test("with both agreeing and both still answering, the one that trims less is used", async () => {
  const fewer = flags(["Pro is a one-time charge"]);
  const result = await agreeing(
    answering(
      flags(["Pro is a one-time charge [1].", "Cancel any time."]),
      fewer
    )
  )(input());
  assert.deepEqual(result, fewer);
});

test("a clean check sends the reply without waiting for the other, and stops it", async () => {
  let stopped = false;
  let call = 0;
  const check = agreeing(({ signal }) => {
    call += 1;
    if (call === 1) {
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => {
          stopped = true;
          reject(new Error("aborted"));
        });
      });
    }
    return Promise.resolve(flags([]));
  });
  assert.deepEqual(await check(input()), asWritten);
  assert.equal(stopped, true);
});

test("a failed check fails the pair at once and stops the other, so the caller sends the reply as written", async () => {
  let stopped = false;
  let call = 0;
  const check = agreeing(({ signal }) => {
    call += 1;
    if (call === 1) {
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => {
          stopped = true;
          reject(new Error("aborted"));
        });
      });
    }
    return Promise.reject(new Error("down"));
  });
  await assert.rejects(check(input()), DOWN);
  assert.equal(stopped, true);
});
