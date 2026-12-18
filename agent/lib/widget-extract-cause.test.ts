import assert from "node:assert/strict";
import { test } from "node:test";
import { verifiedWidgetContext as scope } from "./widget.fixture.js";
import { extractWidgetFindings } from "./widget-extract.js";

const input = {
  investigatorText: "All test emails from the inbox so far went to spam.",
  question: "Should I pause these inboxes?",
  scope,
};
const findings = {
  confidence: "medium",
  facts: [{ claim: "All test emails so far went to spam.", entityIds: [] }],
  needsHuman: false,
  recommendation: "Pause the inbox and run another placement test.",
  report: "Test emails went to spam, so pausing is reasonable.",
};

const keptFacts = async (facts: string[], kind: "docs" | "tool") => {
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...findings,
        unchecked: facts.map((fact) => ({
          area: "inboxes",
          fact,
          kind,
          needed: true,
          reason: kind === "docs" ? "docs_missing" : "no_read",
        })),
      }),
  });
  return out?.unchecked?.map((gap) => gap.fact);
};

// ENG-25022: the ENG-24990 replay kept "what caused the email spam placement" in 1 of 200 runs and
// "why the spam placement is occurring" in 1 of 30, the same judgement worded without "whether" or "which".
const judgements = [
  "what caused the email spam placement",
  "why the spam placement is occurring",
  "what is causing the low reply rate",
  "what led to the spam placement",
  "what led to the drop in replies",
  "what caused the low open rates",
];
const storedCauses = [
  "what triggered the error",
  "the cause of the suspension",
  "what caused the domain suspension",
  "what caused the bounces",
  "what caused the ai sdr reply to fail",
  "what caused the unibox replies not to sync",
  "what caused the order placement to fail",
  "what caused the open tracking to break",
  "what caused the spam placement according to the inbox log",
  "what caused the spam placement was recorded",
];

test("what caused this workspace's deliverability result files nothing, while a cause our data should hold still files", async () => {
  assert.deepEqual(
    await keptFacts([...judgements, ...storedCauses], "tool"),
    storedCauses
  );
});

test("a Help Centre item asking what caused this result files nothing, while a product question about deliverability still files", async () => {
  const questions = [
    "what causes emails to land in spam",
    "what is causing emails to land in spam",
    "what caused the spam placement according to the inbox log",
  ];
  assert.deepEqual(
    await keptFacts([...judgements, ...questions], "docs"),
    questions
  );
});
