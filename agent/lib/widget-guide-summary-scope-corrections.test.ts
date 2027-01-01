import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionNotes,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const BRIEF = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
const PAYMENTS = "crm/payments";

const DIRECT_NOTE =
  /direct offer campaigns come with standard answers too and only lack the "Only you can answer these" card/u;
const DIRECT_BARE = /direct campaigns have no card/iu;
const NAME_EMAIL_NOTE =
  /The buyer's name and email are never added: say that sentence without "only"/u;

const cite = (slug: string, ...lines: string[]) =>
  lines.map((line) => `- ${line} {${slug}}`);

// Foreman#648's two summary lines that widen a Help Centre fact, and the
// ticket's own slips from Foreman#442 (ENG-22079).
const WRONG = [
  ...cite(
    BRIEF,
    "Direct campaigns have no standard answers card in the campaign brief.",
    "Unsaved edits are not kept when you act on a waiting item, so you must save unsaved edits first.",
    "Unchecked prices come from the Knowledge Base or pass to you.",
    "If you haven't checked a price, the AI SDR answers from the Knowledge Base or passes the thread to you."
  ),
  ...cite(
    PAYMENTS,
    "Buyer details are never added to the web address: the buyer's name and email are never added."
  ),
];

// Foreman#648's other summary lines for both articles, word for word, and
// right rewordings of the wrong ones.
const RIGHT = [
  ...cite(
    BRIEF,
    'The "Campaign brief" tab is not shown if campaign briefs or the AI SDR have been turned off for the workspace.',
    'Prices, guarantees and "never promise" lines in a campaign brief aren\'t used until checked under "Waiting for your check".',
    "If you changed the campaign brief and haven't saved it, the check buttons wait. Save first, then check the lines.",
    "Until you check a price in a campaign brief, the AI SDR answers price questions from your Knowledge Base, or passes the thread to you if the answer isn't there.",
    "Once a campaign brief is saved, we never change it. Pausing and restarting never writes a new one.",
    'Direct campaigns have no "Only you can answer these" card in the campaign brief.',
    'Direct offer campaigns come with standard answers but have no "Only you can answer these" card.',
    "Direct campaigns have no card to fill in; they still come with standard answers.",
    'Direct campaigns have no "Only you can answer" card, but do come with standard answers.',
    "Edits aren't lost; the buttons just don't work until you save.",
    "The AI SDR passes price questions to you only if the Knowledge Base does not have the answer."
  ),
  ...cite(
    PAYMENTS,
    "Only owners and admins can connect Stripe.",
    "A buyer whose payment is declined or doesn't finish stays on the confirmation page and is never sent on.",
    '"Reassign" doesn\'t work for payments that came through a payment link.',
    "The buyer's name and email are never added to the after-payment web address.",
    'Payment details are added to the web address only with "Attach payment details" ticked; the buyer\'s name and email never are.',
    "Payment details are not added to the web address unless you tick the box.",
    "Card details are never added to the web address.",
    "By default, payment details aren't added to the web address."
  ),
];

test("the widened lines are dropped and the right ones kept", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...WRONG, ...RIGHT], who: [] }),
    { kept: { cannot: RIGHT, who: [] }, refused: WRONG }
  );
});

test("rewordings of the widened lines are dropped too", () => {
  const reworded = [
    ...cite(
      BRIEF,
      "Direct offer campaigns don't come with standard answers.",
      "Direct campaigns are set up without standard answers.",
      'Brief edits you haven\'t saved are lost when you click "Looks right".'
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

test("a Campaign brief section saying unsaved edits are lost is refused", () => {
  const section = `### Campaign brief {slug: ${BRIEF}}\n- Unsaved edits are not kept when you act on a waiting item, so you must save unsaved edits first.`;
  assert.ok(
    sectionProblems(BRIEF, section).some((p) => p.includes("matches")),
    section
  );
});

test("a section saying edits aren't lost is not refused for it", () => {
  const section = `### Campaign brief {slug: ${BRIEF}}\n- Edits aren't lost; the buttons just don't work until you save.`;
  assert.ok(
    !sectionProblems(BRIEF, section).some((p) => p.includes("matches")),
    section
  );
});

test("the Campaign brief note names the missing card in place", () => {
  const [brief] = correctionNotes(BRIEF);
  assert.match(brief ?? "", DIRECT_NOTE);
  assert.doesNotMatch(brief ?? "", DIRECT_BARE);
  const [payments] = correctionNotes(PAYMENTS);
  assert.match(payments ?? "", NAME_EMAIL_NOTE);
});
