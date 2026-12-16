import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { refuseSummaryLines } from "./widget-guide-corrections.js";

const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";

const CALENDAR =
  '- Changing "Who takes the calls" moves only future bookings; reassign booked meetings in your calendar tool.';

/** A campaign settings section with these lines and the calendar fact. */
const options = (...lines: string[]) => section(OPTIONS, ...lines, CALENDAR);

// Foreman#648 at 6e3b6eef (ENG-24706): the link said to show in the Sequence
// preview, with nothing saying the emails people receive carry it.
const SECTION_648 =
  '- "Add a clickable unsubscribe link": off for new campaigns; adds "Unsubscribe" under each email in "Sequence" preview (not test emails); clickers join Blocklist as "Unsubscribed".';
const SUMMARY_648 = `- The "Clickable unsubscribe link" shows "Unsubscribe" under each email in the "Sequence" preview only, not in test emails. {${OPTIONS}}`;
// Main's line at df1f6413: no preview, and no sent emails either.
const SECTION_MAIN =
  '- "Add a clickable unsubscribe link": off for new campaigns; mail apps may show "Unsubscribe"; clickers join the Blocklist as "Unsubscribed".';

// The Help Centre's sentence at Acquisity 621351001053, and lines written from it.
const ARTICLE =
  "- When it's on, each email ends with an **Unsubscribe** link on its own line. The preview on the **Sequence** tab shows it under each email, and test emails don't include it.";
const RIGHT = [
  ARTICLE,
  '- "Add a clickable unsubscribe link": off for new campaigns; every email the campaign sends ends with an "Unsubscribe" link, shown in the "Sequence" preview too (not in test emails); clickers join Blocklist as "Unsubscribed".',
  '- "Add a clickable unsubscribe link" ends each email with an "Unsubscribe" link; the "Sequence" preview shows it, test emails don\'t.',
  '- With "Add a clickable unsubscribe link" on, every sent email carries an "Unsubscribe" link.',
  '- The "Unsubscribe" link appears at the end of every outgoing email and in the "Sequence" preview, but not in test emails.',
  "- The Unsubscribe link appears in the Sequence preview, not in test emails, and at the end of every outgoing email.",
  "- Each Sequence email ends with an Unsubscribe link, as the preview shows; test emails don't include it.",
  "- Every email in a sequence ends with an Unsubscribe link; the Sequence preview shows it too.",
];

test("Foreman#648's unsubscribe lines are refused", () => {
  assert.equal(wrongClaims(OPTIONS, options(SECTION_648)).length, 1);
  assert.deepEqual(refuseSummaryLines({ cannot: [SUMMARY_648], who: [] }), {
    kept: { cannot: [], who: [] },
    refused: [SUMMARY_648],
  });
});

test("preview-only and no-sent-email claims are refused, whatever else the line says", () => {
  for (const line of [
    '- "Unsubscribe" shows only in the "Sequence" preview.',
    "- The unsubscribe link appears in the Sequence tab preview, not in test emails.",
    "- Unsubscribe appears only in the Sequence preview, never in sent emails.",
    "- Each email in the Sequence preview ends with an Unsubscribe link. Test emails omit it.",
    "- In the Sequence preview, each email ends with an Unsubscribe link. Test emails omit it.",
    "- The Sequence preview ends each email with an Unsubscribe link; test emails don't include it.",
    '- "Add a clickable unsubscribe link" ends each email with "Unsubscribe" in the "Sequence" preview only, not in test emails.',
  ]) {
    assert.ok(wrongClaims(OPTIONS, options(line)).length, line);
    const cited = `${line} {${OPTIONS}}`;
    assert.deepEqual(
      refuseSummaryLines({ cannot: [cited], who: [] }).refused,
      [cited],
      line
    );
  }
});

test("main's section lacks the sent-email fact but makes no wrong claim", () => {
  const text = options(SECTION_MAIN);
  assert.deepEqual(wrongClaims(OPTIONS, text), []);
  assert.equal(missingFacts(OPTIONS, text).length, 1);
});

test("the Help Centre's wording and lines written from it pass", () => {
  for (const line of RIGHT) {
    const text = options(line);
    assert.deepEqual(wrongClaims(OPTIONS, text), [], line);
    assert.deepEqual(missingFacts(OPTIONS, text), [], line);
  }
  const summary = `- Every email a campaign sends ends with an "Unsubscribe" link while "Add a clickable unsubscribe link" is on; test emails leave it out. {${OPTIONS}}`;
  assert.deepEqual(refuseSummaryLines({ cannot: [summary], who: [] }), {
    kept: { cannot: [summary], who: [] },
    refused: [],
  });
});

test("a section may give the sent emails and the preview on separate lines", () => {
  const text = options(
    '- "Add a clickable unsubscribe link": off for new campaigns; every email the campaign sends ends with an "Unsubscribe" link.',
    '  - The "Sequence" preview shows the "Unsubscribe" link too; test emails leave it out.'
  );
  assert.deepEqual(wrongClaims(OPTIONS, text), []);
  assert.deepEqual(missingFacts(OPTIONS, text), []);
});
