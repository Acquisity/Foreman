import assert from "node:assert/strict";
import { test } from "node:test";
import { matchedLines, refuseBatch } from "./widget-guide-corrections.js";

const SLUG = "crm/tasks-and-notes";
const ACQUISITION = /\bAcquisition\b/u;
const A_TASK = /\ba task\b/u;
const ACROSS_LINES = /page\.\n- Acq/u;
const BILLING = /\bBilling\b/u;
const SECTION = [
  `### Tasks and notes {slug: ${SLUG}}`,
  'Get here: In the left sidebar, click "People".',
  "",
  "- Add a task from a lead's page.",
  "- Acquisition AI reminds you when a task is due.",
  "- Notes stay on the lead.",
].join("\n");

const logged = (run: () => void): string[] => {
  const lines: string[] = [];
  const { log } = console;
  console.log = (line: string) => lines.push(line);
  try {
    run();
  } catch {
    // The refusal throws; only what it logged is checked.
  } finally {
    console.log = log;
  }
  return lines;
};

test("matchedLines gives each line a match touches, once and in order", () => {
  assert.deepEqual(matchedLines(ACQUISITION, SECTION), [
    "- Acquisition AI reminds you when a task is due.",
  ]);
  assert.deepEqual(matchedLines(A_TASK, SECTION), [
    "- Add a task from a lead's page.",
    "- Acquisition AI reminds you when a task is due.",
  ]);
  assert.deepEqual(matchedLines(ACROSS_LINES, SECTION), [
    "- Add a task from a lead's page.",
    "- Acquisition AI reminds you when a task is due.",
  ]);
  assert.deepEqual(matchedLines(BILLING, SECTION), []);
});

test("a refusal logs its page, rule and refused line for the failure ticket (ENG-25712)", () => {
  const lines = logged(() =>
    refuseBatch([{ slug: SLUG, text: "" }], SECTION, true)
  );
  const record = lines.find((line) => line.startsWith("refused="));
  assert.deepEqual(JSON.parse(record?.slice("refused=".length) ?? "null"), [
    {
      lines: ["- Acquisition AI reminds you when a task is due."],
      rule: String.raw`matches /\bAcquisition\b/u`,
      slug: SLUG,
    },
  ]);
});

test("a first try's refusal logs its record too, since a stored batch's first refusal stops the run", () => {
  const lines = logged(() =>
    refuseBatch([{ slug: SLUG, text: "" }], SECTION, false)
  );
  const record = lines.find((line) => line.startsWith("refused="));
  assert.deepEqual(
    JSON.parse(record?.slice("refused=".length) ?? "null").map(
      (refusal: { lines: string[] }) => refusal.lines
    ),
    [["- Acquisition AI reminds you when a task is due."]]
  );
});

test("an onlyInPart refusal quotes only the lines that don't name the part's feature", () => {
  const permissions = "ai-consultant/acquisity-agent/permissions";
  const unscoped = `- Owners and Admins can change "Keep going if I'm busy".`;
  const lines = logged(() =>
    refuseBatch(
      [{ slug: permissions, text: "" }],
      [
        `### Agent permissions {slug: ${permissions}}`,
        'Get here: "Settings" > "Agent permissions"',
        unscoped,
        `- Only on workspaces where Cold Email Engine has been turned on: Owners and Admins can change "Keep going if I'm busy".`,
      ].join("\n"),
      true
    )
  );
  const record = lines.find((line) => line.startsWith("refused="));
  const refusals = JSON.parse(record?.slice("refused=".length) ?? "[]") as {
    lines: string[];
    rule: string;
  }[];
  assert.deepEqual(
    refusals.find((refusal) => refusal.rule.includes("Keep going"))?.lines,
    [unscoped]
  );
});
