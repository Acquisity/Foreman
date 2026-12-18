import type { GuideCorrection } from "./widget-guide-correction-data.js";

/** The bigger test size: 2,000-2,500 leads, as a range in any form. */
const BIGGER_TEST = String.raw`\b2,?000\s*(?:-|–|to)\s*2,?500\b|\b2k\s*(?:-|–|to)\s*2\.5k\b`;

/** Any character of one sentence; "2.5k" keeps its point. */
const CLAUSE_CHAR = String.raw`(?:[^.;\n]|\.(?=\d))`;

/** The Help Centre's condition, that you already know the niche, in any of the words a kept line uses. */
const KNOWN_NICHE = String.raw`\b(?:know|knows|known|proven|validated)\b`;

/**
 * The bigger test size in a sentence that doesn't say you already know the
 * niche. Foreman#693 wrote "if the niche is worth testing", and main had "if
 * sure", which most customers would say of their own niche (ENG-25016).
 */
const BIGGER_TEST_UNCONDITIONED = new RegExp(
  `(?:^|[.;])(?!${CLAUSE_CHAR}*${KNOWN_NICHE})${CLAUSE_CHAR}*(?:${BIGGER_TEST})`,
  "imu"
);

/** The bigger test size with its condition, in one sentence. */
const BIGGER_TEST_KNOWN_NICHE = new RegExp(
  `(?:^|[.;])(?=${CLAUSE_CHAR}*${KNOWN_NICHE})${CLAUSE_CHAR}*(?:${BIGGER_TEST})`,
  "imu"
);

const NOTE =
  'Wherever you give the 2,000-2,500 lead test size, keep its condition in the same sentence: only when you already know the niche (is worth testing). 1,000-1,500 leads is the quick test. A past version wrote "if the niche is worth testing" or "if sure", which most customers would say of their own niche.';

/** Every article that gives the bigger test size, each with its condition (ENG-25016). */
export const LEAD_TEST_SIZE_CORRECTIONS: GuideCorrection[] = [
  {
    note: NOTE,
    reject: [BIGGER_TEST_UNCONDITIONED],
    require: [BIGGER_TEST_KNOWN_NICHE],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/scrape-leads"],
  },
  {
    note: NOTE,
    reject: [BIGGER_TEST_UNCONDITIONED],
    slugs: [
      "cold-email-agent/best-practices",
      "cold-email-agent/concepts/email-methods",
      "cold-email-agent/faq/lead-search/how-do-lead-credits-work-when-are-they-consumed-during-setup",
      "cold-email-agent/faq/sequences-and-variants/how-many-email-variants-should-i-use-per-campaign-for-ab-testing",
      "niche-researcher/faq/how-do-i-validate-whether-my-niche-can-actually-pay",
    ],
  },
];
