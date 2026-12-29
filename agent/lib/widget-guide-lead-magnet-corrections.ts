import type { GuideCorrection } from "./widget-guide-correction-type.js";

/**
 * A lead magnet page's sections as exactly one: "one section", "1 section",
 * "a single section". The article says "at least one section", and Foreman#888
 * wrote "one section", which reads as a limit (ENG-26047).
 */
const ONE_SECTION = /(?<!\bat least\s)\b(?:one|1|a single)\s+section\b(?!s)/iu;

export const LEAD_MAGNET_CORRECTIONS: GuideCorrection[] = [
  {
    note: 'A lead magnet page is ready when it has a headline, a promise, at least one section, and a button with a link. Say "at least one section", never "one section": a past version dropped "at least", which reads as a limit of one.',
    reject: [ONE_SECTION],
    slugs: ["cold-email-agent/campaigns/lead-magnet-campaigns"],
  },
];
