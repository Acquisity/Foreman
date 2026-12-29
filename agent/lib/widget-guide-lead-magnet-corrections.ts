import type { GuideCorrection } from "./widget-guide-correction-type.js";

/**
 * A lead magnet page's sections as exactly one: "one section", "1 section",
 * "a single section". The article says "at least one section", and Foreman#888
 * wrote "one section", which reads as a limit (ENG-26047). A clause that
 * already says "at least", "minimum" or "more than" passes, so "at least a
 * headline, a promise and one section" isn't refused.
 */
const ONE_SECTION =
  /(?<!\b(?:at least|minimum|more than)\b[^.;\n]*)\b(?:one|1|a single)\s+section\b(?!\s+or more)/iu;

/** The page's minimum, however it's worded. */
const SECTION_MINIMUM =
  /\b(?:at least|a minimum of)\s+\**(?:one|1)\**\s+sections?\b|\bone or more sections\b|\bone section or more\b/iu;

/** Each section's title and text, in the sentence that names the section. */
const SECTION_TITLE_AND_TEXT = /\bsections?\b[^.\n]*\btitle\b[^.\n]*\btext\b/iu;

/**
 * A video link called an "https Loom, YouTube or Vimeo link", as main's limits
 * summary has it: the Help Centre says the link must start with https and
 * point to Loom, YouTube or Vimeo (ENG-26047, from the Foreman#888 review).
 * Summary lines only, since the section's "(https Loom, YouTube, Vimeo)"
 * lists the choices with their rule.
 */
const HTTPS_VIDEO_HOSTS = /\bhttps\s+(?:Loom|YouTube|Vimeo)\b/iu;

/** The video link rule in the Help Centre's terms, asked for again when a summary drops it. */
const VIDEO_LINK_RULE =
  /\bstart(?:s|ing)? with https\b[^.\n]*\b(?:Loom|YouTube|Vimeo)\b|\b(?:Loom|YouTube|Vimeo)\b[^.\n]*\bstart(?:s|ing)? with https\b/iu;

export const LEAD_MAGNET_CORRECTIONS: GuideCorrection[] = [
  {
    note: 'In the workflows part\'s own lines, never in the page\'s own section: a lead magnet page is ready when it has a headline, a promise, at least one section, and a button with a link, and each section has a title and text. Say "at least one section", never "one section": a past version dropped "at least", which reads as a limit of one. A "Video URL" link must start with https and point to Loom, YouTube or Vimeo: write it that way in any summary line, never "https Loom, YouTube or Vimeo links".',
    onlyInPart: { workflows: [SECTION_MINIMUM] },
    reject: [ONE_SECTION],
    rejectSummary: [HTTPS_VIDEO_HOSTS],
    require: [SECTION_MINIMUM, SECTION_TITLE_AND_TEXT],
    requireSummary: { cannot: [VIDEO_LINK_RULE] },
    slugs: ["cold-email-agent/campaigns/lead-magnet-campaigns"],
  },
];
