import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionKeyInputs,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const SLUG = "crm/record-summary";

const section = (...lines: string[]) =>
  [`### Record Summary {slug: ${SLUG}}`, ...lines].join("\n");

// Main's section at Acquisity 99d1a7abf50a, the same in Foreman#518 at
// f06427295d01 (ENG-21503).
const MAIN = section(
  'Get here: In the left sidebar, click "People", open a person, then the "Activity" tab.',
  "- Only on workspaces where it has been turned on.",
  '- A "Summary" card sits above the timeline (companies and deals too). The Power Dialer shows it as "AI summary" in "Lead brief".',
  "- Numbered sources (up to 12) jump to timeline items.",
  '- It reads the last 50 activities. Emails, calls and texts count only if the workspace shares communications, never for companies. Too little shows "Not enough activity yet".',
  '- Starts itself after about 2 seconds on a record with none, an old one or a failed one. Otherwise click "Generate", "Regenerate" or "Try again". Once per 5 minutes per record.',
  "- Hidden from Client users and roles that can't read everything it uses.",
  "- Costs 1 AI credit each; reading is free.",
  "- Credits error: ask an owner/admin. Hourly limit or unavailable: retry later."
);

// The same section with the Help Centre page's facts it left out.
const KEPT = section(
  'Get here: In the left sidebar, click "People", open a person, then the "Activity" tab.',
  "- Only on workspaces where it has been turned on.",
  '- A "Summary" card sits above the timeline. Company and deal records have the same card.',
  '- The Power Dialer shows it as "AI summary" in "Lead brief", with only the background and situation points, so it can differ from the record card.',
  "- Starts itself after about 2 seconds on a record with none, an out-of-date one or a failed one.",
  '- New activity shows a yellow "Out of date" line ("2 new activities since." or "record details changed since"); click "Regenerate".',
  '- "Could not make a new summary": the older one stays with its age; click "Try again" after a few minutes.',
  "- Hidden from Client users; a role that can't read everything it uses sees no card and no message.",
  "- Where the workspace is billed for AI credits, each new summary uses 1 AI credit; reading is free.",
  "- Credits error: ask an owner/admin. Hourly limit or unavailable: retry later."
);

test("main's Record Summary section is refused for its credit line and the facts it drops", () => {
  assert.deepEqual(sectionProblems(SLUG, MAIN), [
    `${SLUG} matches /^(?!#)(?![^\\n]*\\bbilled\\b)[^\\n]*\\b(?:1|one|an) AI credits?\\b/imu`,
    `${SLUG} lacks /\\bbilled\\b[^\\n]*\\bAI credits?\\b/iu`,
    `${SLUG} lacks /Out of date/u`,
    `${SLUG} lacks /Could not make a new summary/u`,
    `${SLUG} lacks /^(?=[^\\n]*(?:Dialer|AI summary))(?=[^\\n]*(?:\\bbackground\\b|\\bsituation\\b|\\bfewer\\b|\\bdiffer))/imu`,
  ]);
});

test("a Record Summary section with the Help Centre's facts passes", () => {
  assert.deepEqual(sectionProblems(SLUG, KEPT), []);
});

test("a credit line is refused only when it never says where it's billed", () => {
  const wrong = [
    "- Costs 1 AI credit each; reading is free.",
    "- Each new summary uses one AI credit.",
    "- Generating costs an AI credit.",
  ];
  const right = [
    "- Each new summary uses 1 AI credit where the workspace is billed for AI credits.",
    "- Where billed for AI credits: 1 AI credit per summary, Dialer ones too.",
    "- Credits error: ask an owner/admin.",
  ];
  for (const line of wrong) {
    assert.notDeepEqual(sectionProblems(SLUG, `${KEPT}\n${line}`), [], line);
  }
  for (const line of right) {
    assert.deepEqual(sectionProblems(SLUG, `${KEPT}\n${line}`), [], line);
  }
  const summary = [
    `- Each Record Summary costs 1 AI credit. {${SLUG}}`,
    `- A Record Summary uses 1 AI credit where the workspace is billed for AI credits. {${SLUG}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: summary, who: [] }).refused,
    summary.slice(0, 1)
  );
});

test("the Record Summary correction goes into the article's cache key", () => {
  assert.equal(correctionKeyInputs(SLUG).length, 1);
});
