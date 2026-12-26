import type { GuideCorrection } from "./widget-guide-correction-type.js";

/** A single inbox said to be cancelled only with its domain, not never. */
const NOT_ALONE = String.raw`\b(?:on (?:its|their) own|by (?:it|them)sel(?:f|ves)|alone|separately|individually|without (?:its|their|the) domains?|(?:and|but) keep (?:its|their|the) domains?)\b`;
const CANT = String.raw`\b(?:can['’]?t|cannot|can not|not able to|unable to)`;

/**
 * A clause saying an inbox can't be cancelled with nothing saying "on its
 * own": read alone it says an inbox can never be stopped, though cancelling
 * its domain does it (ENG-25807).
 */
const INBOX_NEVER_CANCELLED = new RegExp(
  String.raw`(?:^|[.;:])(?![^.;\n]*${NOT_ALONE})[^.;\n]*(?:\binbox(?:es)?\b[^.;\n]*${CANT} be cancell?ed\b|${CANT} cancel\b[^.;\n]*\binbox(?:es)?\b)`,
  "imu"
);

/** The section's line that an inbox goes only with its domain, and naming the domain. */
const INBOX_GOES_WITH_DOMAIN = new RegExp(
  String.raw`^(?=[^\n]*\binbox)(?=[^\n]*${NOT_ALONE})[^\n]*\bdomain`,
  "imu"
);

/**
 * The cancel page gained that a domain a workspace on another billing account
 * still sends from keeps running and billing (Acquisity fb78b9940bd0), and
 * Foreman#859's cancel section left it out: the guide check didn't see a new
 * sentence told in words the page already used (ENG-25802). The page didn't
 * change after that, so nothing else would ask for the section again.
 *
 * The same section, and Foreman#861's summary line, said only "One inbox
 * can't be cancelled.", leaving out that it's billed with its domain and
 * cancelling the domain cancels it (ENG-25807).
 */
export const SHARED_DOMAIN_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 35,
    note: "Keep that a domain a workspace on another billing account still sends from keeps running when the plan ends, its billing doesn't stop on its own, and support can move that billing. A past version said cancelling both stops all billing and left this out. Say a single inbox can't be cancelled on its own because it's billed with its domain, so cancelling its domain cancels it, or pausing it stops it sending but not billing. A past version said only \"One inbox can't be cancelled.\", which reads as if an inbox can never be stopped.",
    reject: [INBOX_NEVER_CANCELLED],
    require: [
      /\b(?:another|other|different|separate)\b[^\n]*\bbilling\b[^\n]*\b(?:keeps?|still|continu\w*|doesn['’]t stop|not stop)\b/iu,
      INBOX_GOES_WITH_DOMAIN,
    ],
    slugs: ["workspace-settings/cancel"],
  },
];
