import assert from "node:assert/strict";
import { test } from "node:test";
import { joinGuideLimits } from "./widget-guide-cache.js";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { summaryOutcome } from "./widget-guide-corrections.js";

const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";

/** The limits summary lines citing the campaign settings article that the corrections keep. */
const keptCannot = (...cannot: string[]) =>
  summaryOutcome(joinGuideLimits([{ cannot, who: [] }]), [OPTIONS]).kept.get(
    OPTIONS
  )?.cannot ?? [];

const CALENDAR =
  '- Changing "Who takes the calls" moves only future bookings; reassign booked meetings in your calendar tool.';

// Foreman#648 at 6e3b6eef (ENG-24706): the link said to show in the Sequence
// preview, with nothing saying the emails people receive carry it.
const SECTION_648 =
  '- "Add a clickable unsubscribe link": off for new campaigns; adds "Unsubscribe" under each email in "Sequence" preview (not test emails); clickers join Blocklist as "Unsubscribed".';
const SUMMARY_648 = `- The "Clickable unsubscribe link" shows "Unsubscribe" under each email in the "Sequence" preview only, not in test emails. {${OPTIONS}}`;

// The Help Centre's sentence at Acquisity 621351001053, and a section line written from it.
const ARTICLE =
  "- When it's on, each email ends with an **Unsubscribe** link on its own line. The preview on the **Sequence** tab shows it under each email, and test emails don't include it.";
const SECTION_RIGHT =
  '- "Add a clickable unsubscribe link": off for new campaigns; every email the campaign sends ends with an "Unsubscribe" link, shown in the "Sequence" preview too (not in test emails); clickers join Blocklist as "Unsubscribed".';

test("Foreman#648's unsubscribe lines are refused", () => {
  assert.equal(
    wrongClaims(OPTIONS, section(OPTIONS, SECTION_648, CALENDAR)).length,
    1
  );
  assert.deepEqual(keptCannot(SUMMARY_648), []);
  for (const line of [
    '- "Unsubscribe" shows only in the "Sequence" preview.',
    "- The unsubscribe link appears in the Sequence tab preview, not in test emails.",
  ]) {
    assert.equal(
      wrongClaims(OPTIONS, section(OPTIONS, line, CALENDAR)).length,
      1,
      line
    );
  }
});

test("a section with no line saying sent emails carry the link lacks a fact", () => {
  assert.equal(missingFacts(OPTIONS, section(OPTIONS, CALENDAR)).length, 1);
});

test("the Help Centre's wording and lines written from it pass", () => {
  for (const line of [
    ARTICLE,
    SECTION_RIGHT,
    '- "Add a clickable unsubscribe link" ends each email with an "Unsubscribe" link; the "Sequence" preview shows it, test emails don\'t.',
    '- With "Add a clickable unsubscribe link" on, every sent email carries an "Unsubscribe" link.',
  ]) {
    const text = section(OPTIONS, line, CALENDAR);
    assert.deepEqual(wrongClaims(OPTIONS, text), [], line);
    assert.deepEqual(missingFacts(OPTIONS, text), [], line);
  }
  const summary = `- Every email a campaign sends ends with an "Unsubscribe" link while "Add a clickable unsubscribe link" is on; test emails leave it out. {${OPTIONS}}`;
  assert.deepEqual(keptCannot(summary), [summary]);
});
