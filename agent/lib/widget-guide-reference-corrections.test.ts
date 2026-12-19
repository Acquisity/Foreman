import assert from "node:assert/strict";
import { test } from "node:test";
import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  correctionNotes,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const BILLING = "workspace-settings/billing";
const PAYMENTS = "crm/payments";
const INBOX = "ai-sdr/inbox";
const ANY_REFERENCE = /ENG-\d|SAN-\d|#\d/u;
const BILLING_NOTE_END = /whole amount was returned to the card\. Never start/u;

test("no review note gives the model a ticket or PR reference", () => {
  for (const slug of GUIDE_CORRECTIONS.flatMap((c) => c.slugs)) {
    for (const note of correctionNotes(slug)) {
      assert.doesNotMatch(note, ANY_REFERENCE, slug);
    }
  }
  assert.match(correctionNotes(BILLING)[0], BILLING_NOTE_END);
});

// Wrong lines are Foreman#725's guide at a2cd6795 (ENG-25105).
test("a section with a ticket reference or a misspelt company name is refused", () => {
  const wrong: [string, string][] = [
    [
      BILLING,
      '- "Refunded": the payment went through, then the whole amount was returned to your card (ENG-24353).',
    ],
    [
      PAYMENTS,
      '- "Record a refund" (the payment\'s three-dot menu) logs a refund you gave outside Acquisition.',
    ],
    [INBOX, "- Fixed in Foreman#725."],
    [
      INBOX,
      '- Only an "AI SDR paused" thread blocks changing a lead\'s "Stage".',
    ],
  ];
  for (const [slug, line] of wrong) {
    assert.equal(wrongClaims(slug, section(slug, line)).length, 1, line);
  }
  const right: [string, string][] = [
    [
      BILLING,
      '- "Refunded": the payment went through, then the whole amount was returned to your card.',
    ],
    [
      PAYMENTS,
      '- "Record a refund" logs a refund you gave outside Acquisity, such as an acquisition deal.',
    ],
    [
      INBOX,
      '- A thread showing "AI SDR paused" blocks stage changes; ask for a person in the support chat.',
    ],
  ];
  for (const [slug, line] of right) {
    assert.deepEqual(wrongClaims(slug, section(slug, line)), [], line);
  }
});

test("summary lines with a ticket reference, the misspelt name or one stage blocker are refused", () => {
  const wrong = [
    '- Only an "AI SDR paused" thread blocks changing a lead\'s "Stage"; on a Do not contact thread, remove it from Do not contact yourself first. {ai-sdr/inbox}',
    '- "Refunded" means the whole amount was returned to your card (ENG-24353). {workspace-settings/billing}',
    "- Refunds you gave outside Acquisition come off the deal. {crm/payments}",
  ];
  const right = [
    '- "AI SDR paused" and Do not contact both block changing a lead\'s "Stage"; remove the address from Do not contact yourself first. {ai-sdr/inbox}',
    '- "Refunded" means the whole amount was returned to your card. {workspace-settings/billing}',
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    { kept: { cannot: right, who: [] }, refused: wrong }
  );
});
