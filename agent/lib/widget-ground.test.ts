import assert from "node:assert/strict";
import { test } from "node:test";
import { grounded } from "./widget-ground.js";
import type { KbDeps } from "./widget-kb.js";

const ALL_CLEARED = /^ms=\d+ unsupported=0 cleared=2$/u;
const ONE_CLEARED = /^ms=\d+ unsupported=1 cleared=1$/u;
const NONE_CLEARED = /unsupported=2 cleared=0$/u;
const NO_SECOND_LOOK = /^ms=\d+ unsupported=2$/u;

const DRAFT =
  "Open the task and choose High. Click Save. Type High Priority in the title.";
const FIRST_TRIM = "I'm not sure how to set a task's priority.";
const page = [
  {
    content:
      'To change the priority of an existing task, click the task to open it, choose the priority and click "Save".',
    title: "Tasks",
    url: "https://app.acquisity.ai/docs/crm/tasks-and-notes",
  },
];
const log = { conversationId: "c", runId: "r" };
const flagged = [
  "Open the task and choose High.",
  "Type High Priority in the title.",
];
const ground: KbDeps["ground"] = () =>
  Promise.resolve({
    notSure: "",
    reply: FIRST_TRIM,
    stillAnswers: true,
    unsupported: flagged,
  });
const stated = {
  quote:
    "To change the priority of an existing task, click the task to open it, choose the priority",
  stated: true,
};
const notStated = { quote: "", stated: false };

const check = async (
  t: { mock: { method: typeof import("node:test").mock.method } },
  deps: Pick<KbDeps, "confirm" | "ground" | "trim">
) => {
  const lines: string[] = [];
  t.mock.method(console, "info", (line: string) => lines.push(line));
  const result = await grounded(
    DRAFT,
    "Customer: how do I make a task high priority?",
    page,
    undefined,
    new AbortController().signal,
    deps,
    log
  );
  const event = lines
    .map((line) => JSON.parse(line))
    .find((line) => line.event === "widget.kb.ground");
  return { event, result };
};

test("a flagged claim the second look finds stated on the page is sent as written", async (t) => {
  const { event, result } = await check(t, {
    confirm: () => Promise.resolve({ verdicts: [stated, stated] }),
    ground,
    trim: () => assert.fail("nothing is left to trim"),
  });
  assert.deepEqual(result, { replaced: false, reply: DRAFT });
  assert.equal(event.outcome, "cleared");
  assert.match(event.message, ALL_CLEARED);
});

test("only the claims the second look keeps are trimmed", async (t) => {
  const trimmed: string[][] = [];
  const { event, result } = await check(t, {
    confirm: () => Promise.resolve({ verdicts: [stated, notStated] }),
    ground,
    trim: ({ claims }) => {
      trimmed.push(claims);
      return Promise.resolve({
        notSure: "",
        reply: "Open the task and choose High. Click Save.",
        stillAnswers: true,
      });
    },
  });
  assert.deepEqual(trimmed, [["Type High Priority in the title."]]);
  assert.deepEqual(result, {
    replaced: false,
    reply: "Open the task and choose High. Click Save.",
  });
  assert.equal(event.outcome, "changed");
  assert.match(event.message, ONE_CLEARED);
});

test("a verdict of stated with no quote does not clear the claim", async (t) => {
  const { result } = await check(t, {
    confirm: () =>
      Promise.resolve({ verdicts: [{ quote: " ", stated: true }, stated] }),
    ground,
    trim: () =>
      Promise.resolve({
        notSure: "",
        reply: "I'm not sure about the first step. Click Save.",
        stillAnswers: true,
      }),
  });
  assert.equal(result.reply, "I'm not sure about the first step. Click Save.");
});

test("when the second look or its trim fails, the check's own trim is sent", async (t) => {
  const failedLook = await check(t, {
    confirm: () => Promise.reject(new Error("timeout")),
    ground,
    trim: () => assert.fail("no second look, so no second trim"),
  });
  assert.deepEqual(failedLook.result, { replaced: false, reply: FIRST_TRIM });
  assert.match(failedLook.event.message, NONE_CLEARED);
  const failedTrim = await check(t, {
    confirm: () => Promise.resolve({ verdicts: [stated, notStated] }),
    ground,
    trim: () => Promise.reject(new Error("timeout")),
  });
  assert.deepEqual(failedTrim.result, { replaced: false, reply: FIRST_TRIM });
});

test("with no second look the check's trim stands, as before", async (t) => {
  const { event, result } = await check(t, { ground });
  assert.deepEqual(result, { replaced: false, reply: FIRST_TRIM });
  assert.match(event.message, NO_SECOND_LOOK);
});
