import { CLAUSE, IN_CLAUSE, NOT } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-data.js";

/** Credits said to be charged or used, not negated, as a pattern fragment. */
const CREDITS_SPENT = String.raw`(?<!(?:\bnot|\bnever|n[’']t)\s)\b(?:charges?|deducts?|takes|uses|spends?|costs?)\s+(?:\d+\s+|your\s+|its\s+)?credits?\b|\bcredits?\s+(?:are\s+|is\s+)?(?:charged|deducted|used|spent)\b`;

/** One clause saying Acquisity takes no credits, with none said to be spent. */
const NO_ACQUISITY_CREDITS = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bAcquisity\b`) +
    IN_CLAUSE(String.raw`(?:${NOT}|\bfree\b|\bzero\b)`) +
    IN_CLAUSE(String.raw`\bcredits?\b`) +
    String.raw`(?![^.;\n]*(?:${CREDITS_SPENT}))`,
  "imu"
);

/** The 500 websites in 24 hours limit, said per workspace on one line. */
const SITES_A_DAY =
  /^(?=[^\n]*\b500\b)(?=[^\n]*\bworkspaces?\b)(?=[^\n]*(?:\b24[- ]hours?\b|\b(?:a|per|each) day\b|\bdaily\b|\/\s*day\b))[^\n]*\b(?:web)?sites?\b/imu;

/** The plain background, on a line with both its causes: the limit and an unreadable site. */
const PLAIN_BACKGROUND =
  /^(?=[^\n]*\bplain background\b)(?=[^\n]*\b(?:limit|past that|over that|beyond that|more than 500)\b)[^\n]*(?:\bcan['’]?t be read\b|\bcannot be read\b|\bcouldn['’]?t be read\b|\bunreadable\b|\bnot readable\b)/imu;

/** "Make Personal Video" connected directly to "Publish Report", on one line. */
const PUBLISH_REPORT_WIRING =
  /^(?=[^\n]*\bMake Personal Video\b)(?=[^\n]*\b(?:direct(?:ly)?|straight)\b)[^\n]*\bPublish Report\b/imu;

/** The video ID checked in HeyGen before the retry, so you don't pay twice. */
const CHECK_VIDEO_ID =
  /^(?=[^\n]*\bvideo['’]?s? ID\b)(?=[^\n]*\bHeyGen\b)[^\n]*\bbefore\b[^\n]*\b(?:retry|retrying|trying again|try again|again|resend|resending)\b/imu;

/**
 * The Help Centre's "Send a personal video" page answers what the video costs
 * in Acquisity, why it can look plain, how to wire it and how to retry, and
 * Foreman#679's four-line section dropped all of it (ENG-24966).
 */
export const PERSONAL_VIDEO_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 70,
    note: 'A past version left out four facts customers ask about; keep each on its own line. HeyGen charges per video, and Acquisity takes no credits for the video: say "Acquisity" and "no credits" on that line. Each workspace can read 500 websites in 24 hours. On one line, say that past that limit, or when a site can\'t be read, the video uses a plain background. For a "Prospect Said Yes" hand-off, connect "Make Personal Video" directly to one "Publish Report" step, or the workflow stops before it requests the video. If a video fails, check the video ID in HeyGen before trying again, so you don\'t pay twice: say "before" on that line.',
    require: [
      NO_ACQUISITY_CREDITS,
      SITES_A_DAY,
      PLAIN_BACKGROUND,
      PUBLISH_REPORT_WIRING,
      CHECK_VIDEO_ID,
    ],
    slugs: ["ai-sdr/personal-video"],
  },
];
