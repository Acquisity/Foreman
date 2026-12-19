import assert from "node:assert/strict";
import { test } from "node:test";
import { guideArticleKey, storedSection } from "./widget-guide-cache.js";
import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  correctionNotes,
  refuseSummaryLines,
  reusableSection,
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
    [
      INBOX,
      '- Only an "AI SDR paused" thread prevents changing a lead\'s "Stage".',
    ],
    [INBOX, '- Only "AI SDR paused" threads stop stage changes.'],
    [INBOX, '- The stage is locked only on "AI SDR paused" threads.'],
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
      '- "AI SDR paused" and Do not contact both block stage changes; only the paused one needs a person in the support chat.',
    ],
    [
      INBOX,
      '- Only an "AI SDR paused" thread needs a person in the support chat, and Do not contact blocks the stage until you remove the address yourself.',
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

test("a stored section with a ticket reference or a misspelt name is distilled again", () => {
  const call = (text: string) => ({
    article: { slug: BILLING, text, title: "Billing" },
    corrections: [],
    model: "m",
    prompt: "p",
  });
  const stored = (text: string, distilled: string) => ({
    [guideArticleKey(call(text))]: storedSection(distilled, ""),
  });
  const right = "- Refunded: the whole amount was returned to your card.";
  const cache = {
    ...stored("a", right),
    ...stored("b", "- Refunded: returned to your card (ENG-24353)."),
    ...stored("c", "- Refunds you gave outside Acquisition."),
  };
  assert.equal(reusableSection(cache, call("a"), "", false), right);
  assert.equal(reusableSection(cache, call("b"), "", false), undefined);
  assert.equal(reusableSection(cache, call("c"), "", false), undefined);
});
