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

// The Help Centre page's own lines at Acquisity 4cabe202's docs, the facts the
// correction asks for (ENG-21503).
const PAGE = section(
  "Company and deal records have the same card on their **Activity** tab.",
  "If the record has no summary yet, an out-of-date one, or one that failed, a new one starts by itself after you have stayed on the record for about 2 seconds.",
  "When new activity arrives after a summary was made, a yellow **Out of date** line appears on the card.",
  "In the Power Dialer, the **Lead brief** for the person you are calling has an **AI summary** line. It uses the same summary as the record, but shows only the points about the person's background and situation.",
  "A person who is not allowed to read everything the summary is built from does not see a summary at all, and no message tells them why.",
  "Where your workspace is billed for AI credits, each new summary uses 1 AI credit. A summary the Power Dialer makes for you uses one too. Reading a summary that already exists is free.",
  "**It says Could not make a new summary.** The summary could not be updated this time."
);

test("main's Record Summary section lacks the billing condition and the facts it drops", () => {
  assert.deepEqual(sectionProblems(SLUG, MAIN), [
    `${SLUG} lacks /^(?=[^\\n]*\\b(?:billed|pays? for)\\b)(?=[^\\n]*\\bAI credits?\\b)/imu`,
    `${SLUG} lacks /Out of date/u`,
    `${SLUG} lacks /Could not make a new summary/u`,
    `${SLUG} lacks /^(?=[^\\n]*(?:Dialer|AI summary))(?=[^\\n]*(?:\\bbackground\\b|\\bsituation\\b|\\bfewer\\b|\\bdiffer))/imu`,
  ]);
});

test("a Record Summary section with the Help Centre's facts passes", () => {
  assert.deepEqual(sectionProblems(SLUG, KEPT), []);
  assert.deepEqual(sectionProblems(SLUG, PAGE), []);
});

test("true credit lines never refuse a section, so a regeneration can finish", () => {
  const lines = [
    "- Power Dialer summaries use an AI credit too.",
    "- Reading a summary never uses an AI credit.",
    "- Where billed for AI credits:\n  - each new summary uses 1 AI credit",
    "- Each new summary uses 1 AI credit on workspaces billed for credits.",
    "- 1 AI credit each, where your workspace pays for AI credits.",
  ];
  for (const line of lines) {
    assert.deepEqual(sectionProblems(SLUG, `${KEPT}\n${line}`), [], line);
  }
});

test("a summary line pricing a summary without where it's billed is dropped", () => {
  const wrong = [
    `- Each Record Summary costs 1 AI credit. {${SLUG}}`,
    `- Record Summary: costs 1 AI credit each; reading is free. {${SLUG}}`,
    `- Generating a Record Summary uses one AI credit. {${SLUG}}`,
  ];
  const right = [
    `- A Record Summary uses 1 AI credit where the workspace is billed for AI credits. {${SLUG}}`,
    `- Reading a Record Summary never uses an AI credit. {${SLUG}}`,
    `- Power Dialer summaries use an AI credit too. {${SLUG}}`,
    `- Client users never see the Record Summary. {${SLUG}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }).refused,
    wrong
  );
});

test("the Record Summary correction goes into the article's cache key", () => {
  assert.equal(correctionKeyInputs(SLUG).length, 1);
});
