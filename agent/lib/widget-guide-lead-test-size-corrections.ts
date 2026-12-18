import type { GuideCorrection } from "./widget-guide-correction-data.js";

/** The bigger test size: 2,000-2,500 leads, as a range in any form. */
const BIGGER_TEST = String.raw`\b2,?000\s*(?:-|–|to)\s*2,?500\b|\b2k\s*(?:-|–|to)\s*2\.5k\b`;

/** Any character of one sentence; "2.5k" keeps its point. */
const CLAUSE_CHAR = String.raw`(?:[^.;\n]|\.(?=\d))`;

/**
 * The Help Centre's condition, that you already know the niche, said of the
 * niche itself: "already know the niche", "a known niche", "if niche proven",
 * "a niche you already know works". A known offer or buyer isn't it.
 */
const KNOWN_NICHE = String.raw`(?:\b(?:know|knows|known|proven|validated)\s+(?:(?:the|your|a|this|that|which|what|target|own)\s+){0,2}niches?\b|\bniches?\s+(?:(?:is|has been|that is|you)\s+)?(?:already\s+)?(?:know|known|proven|validated)\b)`;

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
  'Wherever you give the 2,000-2,500 lead test size, say in the same sentence that it is for when you already know the niche is worth testing, as the article does. 1,000-1,500 leads is the quick test. A past version dropped "already know", and most customers think their niche is worth testing.';

/**
 * Direct's proof as a precondition: "only with proof", "needs a case study",
 * or case studies in a list of what Direct needs. "Needs no case studies" and
 * a need the rest of the sentence calls optional pass.
 */
const DIRECT_NEEDS_PROOF =
  /(?:^|[.;])(?=[^.;\n]*\bDirect\b)[^.;\n]*(?:\bonly\s+(?:with|if|when)\b[^.;\n]{0,30}|(?<!\b(?:not|never)\s+|n['’]t\s+)\b(?:requires?|needs?|must have)\s+(?!no\b)(?![^.;\n]*\boptional\b)(?:(?:\w+\s+){0,3}|[^.;\n]*(?:,|\band\b)\s*(?:and\s+)?))(?:proof|case stud)/imu;

/**
 * Every article that gives the bigger test size, each with its condition
 * (ENG-25016). An article takes one correction, so Best Practices' entry also
 * holds its Direct check: Foreman#703 said Direct works "only with strong
 * proof", where the article says it works best with proof (ENG-25031). Email
 * methods says the same, and main's guide had "Direct needs strong proof"
 * there (ENG-25042).
 */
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
      "cold-email-agent/faq/lead-search/how-do-lead-credits-work-when-are-they-consumed-during-setup",
      "cold-email-agent/faq/sequences-and-variants/how-many-email-variants-should-i-use-per-campaign-for-ab-testing",
      "niche-researcher/faq/how-do-i-validate-whether-my-niche-can-actually-pay",
    ],
  },
  {
    note: `${NOTE} Direct works best with strong proof, such as a real case study with specific numbers; case studies are optional, including in the list of fields Direct needs. Never say Direct works only with proof, or needs it.`,
    reject: [BIGGER_TEST_UNCONDITIONED, DIRECT_NEEDS_PROOF],
    slugs: [
      "cold-email-agent/best-practices",
      "cold-email-agent/concepts/email-methods",
    ],
  },
];
