import type { GuideCorrection } from "./widget-guide-correction-type.js";

/**
 * The cancel page gained that a domain a workspace on another billing account
 * still sends from keeps running and billing (Acquisity fb78b9940bd0), and
 * Foreman#859's cancel section left it out: the guide check didn't see a new
 * sentence told in words the page already used (ENG-25802). The page didn't
 * change after that, so nothing else would ask for the section again.
 */
export const SHARED_DOMAIN_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 20,
    note: "Keep that a domain a workspace on another billing account still sends from keeps running when the plan ends, its billing doesn't stop on its own, and support can move that billing. A past version said cancelling both stops all billing and left this out.",
    require: [
      /\b(?:another|other|different|separate)\b[^\n]*\bbilling\b[^\n]*\b(?:keeps?|still|continu\w*|doesn['’]t stop|not stop)\b/iu,
    ],
    slugs: ["workspace-settings/cancel"],
  },
];
