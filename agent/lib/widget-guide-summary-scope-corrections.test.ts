import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionNotes,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const BRIEF = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
const PAYMENTS = "crm/payments";

const DIRECT_NOTE = /Direct offer campaigns do come with standard answers/u;
const NAME_EMAIL_NOTE = /only the buyer's name and email are never added/u;

const cite = (slug: string, ...lines: string[]) =>
  lines.map((line) => `- ${line} {${slug}}`);

// Foreman#648's two summary lines that widen a Help Centre fact (ENG-22079).
const WRONG = [
  ...cite(
    BRIEF,
    "Direct campaigns have no standard answers card in the campaign brief."
  ),
  ...cite(
    PAYMENTS,
    "Buyer details are never added to the web address: the buyer's name and email are never added."
  ),
];

// Foreman#648's other summary lines for both articles, word for word, and
// right rewordings of the two wrong ones.
const RIGHT = [
  ...cite(
    BRIEF,
    'The "Campaign brief" tab is not shown if campaign briefs or the AI SDR have been turned off for the workspace.',
    'Prices, guarantees and "never promise" lines in a campaign brief aren\'t used until checked under "Waiting for your check".',
    "If you changed the campaign brief and haven't saved it, the check buttons wait. Save first, then check the lines.",
    "Until you check a price in a campaign brief, the AI SDR answers price questions from your Knowledge Base, or passes the thread to you if the answer isn't there.",
    "Once a campaign brief is saved, we never change it. Pausing and restarting never writes a new one.",
    'Direct campaigns have no "Only you can answer these" card in the campaign brief.',
    'Direct offer campaigns come with standard answers but have no "Only you can answer these" card.'
  ),
  ...cite(
    PAYMENTS,
    "Stripe is not supported yet.",
    "A buyer whose payment is declined or doesn't finish stays on the confirmation page and is never sent on.",
    '"Reassign" doesn\'t work for payments that came through a payment link.',
    "The buyer's name and email are never added to the after-payment web address.",
    'Payment details are added to the web address only with "Attach payment details" ticked; the buyer\'s name and email never are.'
  ),
];

test("Foreman#648's widened lines are dropped and the right ones kept", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...WRONG, ...RIGHT], who: [] }),
    {
      kept: { cannot: RIGHT, who: [] },
      refused: WRONG,
    }
  );
});

test("rewordings of the widened lines are dropped too", () => {
  const reworded = [
    ...cite(
      BRIEF,
      "Direct offer campaigns don't come with standard answers.",
      "Direct campaigns are set up without standard answers."
    ),
    ...cite(
      PAYMENTS,
      "Payment details aren't added to the web address buyers are sent to.",
      "Buyer details are not added to the after-payment page's address."
    ),
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: reworded, who: [] }).refused,
    reworded
  );
});

test("both articles' notes say what the summary widened", () => {
  const [brief] = correctionNotes(BRIEF);
  assert.match(brief ?? "", DIRECT_NOTE);
  const [payments] = correctionNotes(PAYMENTS);
  assert.match(payments ?? "", NAME_EMAIL_NOTE);
});
