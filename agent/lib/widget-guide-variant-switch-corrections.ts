import type { GuideCorrection } from "./widget-guide-correction-type.js";

/** Any character of one sentence. */
const S = "[^.;\\n]";
const START = "(?:^|[.;])";
const has = (pattern: string) => `(?=${S}*(?:${pattern}))`;
const lacks = (pattern: string) => `(?!${S}*(?:${pattern}))`;
/** A word not inside a slug, as a summary line's citation is checked with it. */
const word = (pattern: string) => String.raw`(?<![-/])\b${pattern}\b(?![-/])`;

const VARIANT_SWITCH = String.raw`\bvariants?\b|\bswitch\b`;
/** A variant that must stay on, or variants that can't all be off. */
const KEEPS_ONE_ON = String.raw`\b(?:stays?|remains?|left|kept)\s+on\b|\bkeeps?\s+(?:at least\s+)?one(?:\s+variant)?\s+on\b|\ball\s+(?:of\s+)?(?:them|its variants|the variants|variants)\s+off\b|\bthem\s+all\s+off\b`;
const SEVERAL = String.raw`\b(?:several|multiple|more than one|two or more)\b`;
const EMAIL = word("emails?");
const ONE_VARIANT = String.raw`\b(?:with|has|have)\s+(?:only\s+|just\s+)?(?:one|a single)\s+variant\b`;
const CANT_OFF = String.raw`\b(?:can['’]?t|cannot|can not|unable to|not|never)\s+(?:\w+\s+){0,3}off\b`;

/** The keep-one-on rule said of a campaign, not its emails, as Foreman#703 wrote it. */
const CAMPAIGN_WIDE = new RegExp(
  START +
    has(VARIANT_SWITCH) +
    has(KEEPS_ONE_ON) +
    has(word("campaigns?")) +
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

/** An email with one variant said not to turn off. */
const ONE_VARIANT_STAYS_ON = new RegExp(
  START + has(ONE_VARIANT) + has(CANT_OFF),
  "imu"
);

/** The one-variant case, which can be turned off. */
const ONE_VARIANT_OFF = new RegExp(
  START + has(ONE_VARIANT) + has(String.raw`\boff\b`) + lacks(CANT_OFF),
  "imu"
);

/**
 * The draft exception as "unless it's the only one", which reads as the only
 * variant; the Help Centre means the sequence's only email.
 */
const ONLY_ONE = /\bunless\s+it(?:['’]s|\s+is)\s+the\s+only\s+one\b/iu;
const ONLY_EMAIL = /\bonly\s+email\b/iu;

/**
 * The customer's own route, in one sentence: a variant turned off, disabled,
 * deleted or removed, said as done by hand, or on the step or "Sequence" tab
 * in a sentence not about the agent, whose "Off" setting is another route
 * (ENG-25968).
 */
const MANUAL_OFF = new RegExp(
  START +
    has(String.raw`\boff\b|\bdisabl|\bdelet|\bremov`) +
    `(?:${has(String.raw`\bmanual|\btoggl|\byourself\b|\bby hand\b`)}|${has(String.raw`\bstep\b|\bSequence\b`)}${lacks(String.raw`\bagent\b`)})`,
  "imu"
);

/**
 * The On switch rule per email, and its draft exception (ENG-25031). The
 * manual route on the concepts page, which Foreman#882 dropped (ENG-25968).
 */
export const VARIANT_SWITCH_CORRECTIONS: GuideCorrection[] = [
  {
    note: `The variant "On" switch rule is per email in the sequence, never per campaign. An email with one variant can have it turned off: new leads stop getting that email, and in a draft it removes the email unless it is the sequence's only email. An email with several variants keeps one on: turn off variants until one is left on, and turn on another first to turn off the last. Say "email" on any line with that rule, keep the one-variant case, and say "the sequence's only email" for the draft exception.`,
    reject: [CAMPAIGN_WIDE, EVERY_EMAIL, ONE_VARIANT_STAYS_ON, ONLY_ONE],
    rejectSummary: [NO_EMAIL],
    require: [ONE_VARIANT_OFF, ONLY_EMAIL],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/analytics"],
  },
  {
    keepWords: 25,
    note: `Keep the page's "Manually disabling a variant" route on a line of its own: without waiting for the agent, a customer opens the step on the campaign's "Sequence" tab and toggles the variant off or deletes it, keeping at least one variant on in the step so sending continues. A past run kept only the agent's "Optimize email variants" route.`,
    require: [MANUAL_OFF],
    slugs: ["cold-email-agent/concepts/variants-and-ab-testing"],
  },
];
