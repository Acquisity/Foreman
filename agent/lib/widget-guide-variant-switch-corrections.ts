import type { GuideCorrection } from "./widget-guide-correction-data.js";
import {
  BIGGER_TEST_UNCONDITIONED,
  LEAD_TEST_NOTE,
} from "./widget-guide-lead-test-size-corrections.js";

/** Any character of one sentence. */
const S = "[^.;\\n]";
const START = "(?:^|[.;])";
const has = (pattern: string) => `(?=${S}*(?:${pattern}))`;
const lacks = (pattern: string) => `(?!${S}*(?:${pattern}))`;

const VARIANT_SWITCH = String.raw`\bvariants?\b|\bswitch\b`;
/** A variant that must stay on, or variants that can't all be off. */
const KEEPS_ONE_ON = String.raw`\b(?:stays?|remains?|left|kept)\s+on\b|\bkeeps?\s+(?:at least\s+)?one(?:\s+variant)?\s+on\b|\ball\s+(?:of\s+)?(?:them|its variants|the variants|variants)\s+off\b`;
const SEVERAL = String.raw`\b(?:several|multiple|more than one|two or more)\b`;
const EMAIL = String.raw`\bemails?\b`;

/** The keep-one-on rule said of a campaign, not its emails, as Foreman#703 wrote it. */
const CAMPAIGN_WIDE = new RegExp(
  START +
    has(VARIANT_SWITCH) +
    has(KEEPS_ONE_ON) +
    has(String.raw`\bcampaigns?\b`) +
    lacks(EMAIL),
  "imu"
);

/** The keep-one-on rule without "several", as main's "one must stay on". */
const EVERY_EMAIL = new RegExp(
  START + has(VARIANT_SWITCH) + has(KEEPS_ONE_ON) + lacks(SEVERAL),
  "imu"
);

/** A summary line stands alone, so its keep-one-on rule must name the email. */
const NO_EMAIL = new RegExp(
  START + has(VARIANT_SWITCH) + has(KEEPS_ONE_ON) + lacks(EMAIL),
  "imu"
);

/** The one-variant case, which can be turned off. */
const ONE_VARIANT_OFF = new RegExp(
  START +
    has(
      String.raw`\b(?:with|has|have)\s+(?:only\s+|just\s+)?(?:one|a single)\s+variant\b`
    ) +
    has(String.raw`\boff\b`),
  "imu"
);

/** Direct said to work only with, or to need, proof (Foreman#703, ENG-25031). */
const DIRECT_NEEDS_PROOF = new RegExp(
  START +
    has(String.raw`\bDirect\b`) +
    has(String.raw`\bproof\b|\bcase stud`) +
    has(String.raw`\bonly\b|\brequires?\b|\bneeds?\b|\bmust\b`),
  "imu"
);

/** The On switch rule per email, and Direct's proof as advice (ENG-25031). */
export const VARIANT_SWITCH_CORRECTIONS: GuideCorrection[] = [
  {
    note: 'The variant "On" switch rule is per email in the sequence, never per campaign. An email with one variant can have it turned off: new leads stop getting that email, and in a draft it removes the email unless it is the only one. An email with several variants keeps one on: turn off variants until one is left on, and turn on another first to turn off the last. Say "email" on any line with that rule, and keep the one-variant case.',
    reject: [CAMPAIGN_WIDE, EVERY_EMAIL],
    rejectSummary: [NO_EMAIL],
    require: [ONE_VARIANT_OFF],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/analytics"],
  },
  {
    note: `${LEAD_TEST_NOTE} Direct works best with strong proof, such as a real case study with specific numbers; case studies are optional. Never say Direct works only with proof, or needs it.`,
    reject: [BIGGER_TEST_UNCONDITIONED, DIRECT_NEEDS_PROOF],
    slugs: ["cold-email-agent/best-practices"],
  },
];
