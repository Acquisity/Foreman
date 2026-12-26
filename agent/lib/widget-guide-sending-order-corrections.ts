import type { GuideCorrection } from "./widget-guide-correction-type.js";

/**
 * The page gained the order older and copied campaigns send in (Acquisity
 * 1e82e28c5dda), and Foreman#854's rewrite left it out after a retry, so the
 * guide said follow-ups go first for every campaign, and dropped main's
 * "Rising is healthy" (ENG-25781). The page didn't change after that, so
 * nothing else would ask for the section again. The page says older campaigns
 * "are being moved to the same order": when it stops saying so, drop the
 * "older" check and its sentence in the note, or every run reports the
 * section short of it.
 */
export const SENDING_ORDER_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 25,
    note: "Say that new campaigns send due follow-ups first unless new contacts are set to go first in the campaign's sending limits, that older campaigns made in Acquisity are being moved to that order, and that a copied campaign keeps the order of the campaign it was made from. Keep that a small but rising daily count is healthy. A past version said follow-ups go first for every campaign and dropped the rising count.",
    require: [
      /\bnew campaigns?\b[^\n]*\bfollow-?ups?\b[^\n]*\bfirst\b|\bfollow-?ups?\b[^\n]*\bfirst\b[^\n]*\b(?:for|on|in) new campaigns?\b/iu,
      /\bolder\b[^\n]*\b(?:mov|switch|migrat)\w*/iu,
      /\b(?:cop(?:y|ies|ied)|duplicat\w*)\b[^\n]*\b(?:keeps?|same|source|original)\b/iu,
      /\b(?:ris\w*|increas\w*|climb\w*|grow\w*)\b[^\n]*\bhealthy\b|\bhealthy\b[^\n]*\b(?:ris|increas|climb|grow)\w*/iu,
    ],
    slugs: [
      "cold-email-agent/faq/campaigns/why-is-my-new-campaign-sending-so-few-emails",
    ],
  },
];
