import { CLAUSE, IN_CLAUSE, NOT } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";
import { ONLY_BUYER_NEVER_ADDED } from "./widget-guide-label-checks.js";

/** "Record a refund" grouped with "Reassign" as blocked on link payments (ENG-22976). */
const REFUND = String.raw`(?:"?Record a refund"?|\brefund(?:s|ing| recording)?\b)`;
const REASSIGN = String.raw`"?\bReassign(?:ing)?\b"?`;
const REFUND_BLOCKED_ON_LINKS = new RegExp(
  String.raw`(?:${REFUND}\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:and\s+|or\s+)?${REASSIGN}|${REASSIGN}\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:and\s+|or\s+)?${REFUND})[^.;\n]*${NOT}[^.;\n]*\blink`,
  "iu"
);

/**
 * Templates said to show on "New link" only with "Show products when
 * creating payment links" off, where they are always under "Start from" and
 * the setting off leaves templates only (ENG-22986). "Only" has to govern the
 * showing, so "templates are the only options shown" passes.
 */
const SHOWN = String.raw`\b(?:show|shown|appear|available|offered|listed|visible)\w*\b(?! products\b)`;
const TEMPLATES_SHOWN_ONLY_IF_OFF = new RegExp(
  CLAUSE +
    IN_CLAUSE(
      String.raw`\btemplates?\b(?:[^.;\n]*${SHOWN}[^.;\n]*\bonly (?:if|when|while)\b|\s+(?:\w+\s+)?only\s+(?:(?:be|are|get)\s+)?${SHOWN})`
    ) +
    IN_CLAUSE(String.raw`\b(?:if|when|while)\b[^.;\n]*\b(?:off|disabled)\b`),
  "imu"
);

/**
 * Payment link details said not to go on the after-payment web address with
 * no condition, where "Attach payment details" adds the payment's own details
 * and only the buyer's name and email never go on (ENG-22079, Foreman#648). A
 * line that gives the condition (the box, "unless", "only with", "by
 * default") passes.
 */
const PAYMENT_DETAILS_NEVER_ADDED =
  /^(?![^\n]*(?:Attach payment details|\bunless\b|\bby default\b|\bonly (?:with|when|if)\b|\btick|\bbox\b))[^\n]*\b(?:buyer|payment)(?:['’]s)?\s+details\b(?:(?!\b(?:name|email)\b)[^.;:\n])*\b(?:never|not|aren['’]?t|isn['’]?t)\b[^.;:\n]*\badded\b/iu;

/**
 * The "Payments" tab tied to Stripe: a missing tab means CRM payments are
 * off, whichever account the workspace connects (ENG-23002). Stripe is one of
 * those accounts since Acquisity#13374 (ENG-26438).
 */
const PAYMENTS_TAB_TIED_TO_STRIPE = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*(?:\bno Stripe (?:\w+ )?(?:needed|required)|\bStripe (?:is )?(?:isn[’']?t|not|never) (?:\w+ )?(?:needed|required)))` +
    IN_CLAUSE(
      String.raw`(?:\b(?:without|no|needs?|requires?|until|unless|once|after|if|when)\b[^.;\n]{0,30}\bStripe\b|\bStripe\b[^.;\n]{0,30}\b(?:connected|required|needed|set up)\b)`
    ) +
    IN_CLAUSE(
      String.raw`"?\bPayments"?\s+tab\b|"?\bPayments"?[^.;\n]*\b(?:appear|show|visible)`
    ),
  "imu"
);

/** The CRM payments article's corrections (ENG-22976, ENG-22986, ENG-23002, ENG-22079, ENG-26438). */
export const PAYMENTS_CORRECTIONS: GuideCorrection[] = [
  {
    note: '"Record a refund" works on every payment, link payments included. Only "Reassign" is blocked for payments that came through a payment link. Say the two in separate sentences. Saved templates are always offered under "Start from" on "New link". Turning off "Show products when creating payment links" (in "Rules") only takes products away, so reps can pick only templates. Never say templates show only when that setting is off. A missing "Payments" tab, or no "Payments" in "Settings", means CRM payments aren\'t turned on for the workspace: ask for a person in the support chat. The tab doesn\'t depend on Stripe, so never tie it to Stripe. Stripe is supported: owners and admins connect it with "Connect Stripe", like Whop and Commas; say that in its own sentence. With "Attach payment details" ticked, the payment\'s details are added to the after-payment web address. The buyer\'s name and email are never added: say that sentence without "only". Never say buyer or payment details are never added.',
    reject: [
      REFUND_BLOCKED_ON_LINKS,
      TEMPLATES_SHOWN_ONLY_IF_OFF,
      PAYMENTS_TAB_TIED_TO_STRIPE,
      ONLY_BUYER_NEVER_ADDED,
    ],
    rejectSummary: [PAYMENT_DETAILS_NEVER_ADDED],
    slugs: ["crm/payments"],
  },
];
