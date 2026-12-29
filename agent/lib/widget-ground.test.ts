import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_ENABLE_ASK } from "./help-center.js";
import { confirmRequest } from "./widget-check-calls.js";
import {
  CONFIRM_PROMPT,
  confirmPrompt,
  GROUND_PROMPT,
  grounded,
  groundPrompt,
  TRIM_PROMPT,
  trimPrompt,
} from "./widget-ground.js";
import type { KbDeps } from "./widget-kb.js";

const ALL_CLEARED = /^ms=\d+ unsupported=0 cleared=2$/u;
const ONE_CLEARED = /^ms=\d+ unsupported=1 cleared=1$/u;
const LOOK_FAILED = /^ms=\d+ unsupported=2 look=failed$/u;
const TRIM_FAILED = /^ms=\d+ unsupported=2 trim=failed$/u;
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
  const seen: unknown[] = [];
  const { event, result } = await check(t, {
    confirm: ({ claims, question, reply }) => {
      seen.push({ claims, question, reply });
      return Promise.resolve({ verdicts: [stated, stated] });
    },
    ground,
    trim: () => assert.fail("nothing is left to trim"),
  });
  assert.deepEqual(seen, [
    {
      claims: flagged,
      question: "Customer: how do I make a task high priority?",
      reply: DRAFT,
    },
  ]);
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
  assert.match(failedLook.event.message, LOOK_FAILED);
  const failedTrim = await check(t, {
    confirm: () => Promise.resolve({ verdicts: [stated, notStated] }),
    ground,
    trim: () => Promise.reject(new Error("timeout")),
  });
  assert.deepEqual(failedTrim.result, { replaced: false, reply: FIRST_TRIM });
  assert.match(failedTrim.event.message, TRIM_FAILED);
});

test("a quote that is not in what the writer was given clears nothing", async (t) => {
  const { result } = await check(t, {
    confirm: () =>
      Promise.resolve({
        verdicts: [
          stated,
          { quote: "Type High Priority in the task title.", stated: true },
        ],
      }),
    ground,
    trim: ({ claims }) => {
      assert.deepEqual(claims, ["Type High Priority in the title."]);
      return Promise.resolve({
        notSure: "",
        reply: "Open the task and choose High. Click Save.",
        stillAnswers: true,
      });
    },
  });
  assert.equal(result.reply, "Open the task and choose High. Click Save.");
});

test("a quote counts with other spacing, curly quotes or a bullet, and from the facts", async (t) => {
  const { result } = await check(t, {
    confirm: () =>
      Promise.resolve({
        verdicts: [
          {
            quote:
              "- to change the priority of an existing task,  click the task to open it, choose the priority and click \u201cSave\u201d.",
            stated: true,
          },
          {
            quote:
              "Foreman cannot see the customer's account and cannot make changes",
            stated: true,
          },
        ],
      }),
    ground,
    trim: () => assert.fail("nothing is left to trim"),
  });
  assert.equal(result.reply, DRAFT);
});

test("with no second look the check's trim stands, as before", async (t) => {
  const { event, result } = await check(t, { ground });
  assert.deepEqual(result, { replaced: false, reply: FIRST_TRIM });
  assert.match(event.message, NO_SECOND_LOOK);
});

test("with escalation on, the second look and the trim keep the check's route-out rule", () => {
  const customer = {
    canInvestigate: true,
    escalates: true as const,
    role: "owner",
    workspace: "w",
  };
  for (const prompt of [confirmPrompt, trimPrompt]) {
    assert.ok(!prompt(undefined).includes("human agent"));
    assert.ok(prompt(customer).includes('a set phrase such as "human agent"'));
  }
  assert.ok(
    groundPrompt(customer).includes('a set phrase such as "human agent"')
  );
  for (const prompt of [CONFIRM_PROMPT, TRIM_PROMPT, GROUND_PROMPT]) {
    assert.ok(prompt.includes(NO_ENABLE_ASK));
    assert.ok(prompt.includes("anyone will look, check, see or follow up"));
  }
});

test("with no trim to call, a partly cleared reply still gets the check's own trim", async (t) => {
  const { event, result } = await check(t, {
    confirm: () => Promise.resolve({ verdicts: [stated, notStated] }),
    ground,
  });
  assert.deepEqual(result, { replaced: false, reply: FIRST_TRIM });
  assert.match(event.message, TRIM_FAILED);
});

test("the second look's request carries the conversation and the reply its prompt names", () => {
  const sent = JSON.parse(
    confirmRequest({
      articles: page,
      claims: flagged,
      question: "Customer: how do I make a task high priority?",
      reply: DRAFT,
      signal: new AbortController().signal,
    })
  );
  assert.equal(
    sent.conversation,
    "Customer: how do I make a task high priority?"
  );
  assert.equal(sent.reply, DRAFT);
  assert.deepEqual(sent.claims, flagged);
  assert.equal(sent.articles[0].content, page[0].content);
  for (const field of Object.keys(sent)) {
    assert.ok(
      CONFIRM_PROMPT.includes(`${field},`) ||
        CONFIRM_PROMPT.includes(`and ${field},`),
      field
    );
  }
});
