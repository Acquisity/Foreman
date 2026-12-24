import type { GuideCorrection } from "./widget-guide-correction-data.js";

const DFY = String.raw`\b(?:done-for-you|DFY)\b`;
const PRE_WARMED = String.raw`\bpre-warmed\b`;

/**
 * Domains at $18 a year without "pre-warmed": done-for-you domains cost their
 * registration price. "Pre-warmed" may be quoted, or open the sentence the
 * price ends with no done-for-you between, as the inbox prices page puts it
 * (ENG-25656).
 */
export const DOMAIN_18_NOT_PRE_WARMED =
  /(?<!pre-warmed["”'’]? |\bpre-warmed\b(?:(?!done-for-you|DFY)[^.;\n])*, (?:and )?)\bdomains? (?:cost |are )?\$18/iu;

/** `a` and `b` on one line, in either order. */
const sameLine = (a: string, b: string) =>
  new RegExp(String.raw`${a}[^\n]*${b}|${b}[^\n]*${a}`, "iu");

/**
 * "How much do inboxes cost?" (ENG-25633): main's section kept only "exact
 * prices show at checkout", so the support chat told a customer done-for-you
 * was priced differently and couldn't say how.
 */
export const INBOX_PRICES_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 40,
    note: "Keep both rows of the price table, one line each: pre-warmed inboxes are $8 per inbox a month and their domains $18 per domain a year; done-for-you inboxes are $6 per inbox a month, and a done-for-you domain costs its registration price the first year, then its renewal price each year, both shown next to each domain when you pick it. Keep that checkout shows the exact total before you pay, and that these are the prices for workspaces Acquisity bills directly: in workspaces billed through a partner, checkout shows the partner's prices.",
    reject: [DOMAIN_18_NOT_PRE_WARMED],
    require: [
      sameLine(PRE_WARMED, String.raw`\$8\b`),
      sameLine(PRE_WARMED, String.raw`\$18\b`),
      sameLine(DFY, String.raw`\$6\b`),
      sameLine(DFY, String.raw`\bregistration\b`),
      /\bnext to (?:each|the) domain\b|\bwhen you pick\b/iu,
      /\bexact total\b|\bbefore you pay\b/iu,
      sameLine(String.raw`\bpartner(?:['’]s)?\b`, String.raw`\bprices?\b`),
    ],
    slugs: ["cold-email-agent/faq/email-accounts/how-much-do-inboxes-cost"],
  },
];
