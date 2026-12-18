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

/**
 * The plain background with the details already known, on a line with both
 * its causes: the limit and an unreadable site.
 */
const PLAIN_BACKGROUND =
  /^(?=[^\n]*\bplain background\b)(?=[^\n]*(?:\bdetails\b|\binfo(?:rmation)?\b|\bdata\b|\balready (?:have|know)\b|\bwhat you know\b))(?=[^\n]*\b(?:limit|past that|over that|beyond that|more than 500)\b)[^\n]*(?:\bcan['’]?t be read\b|\bcannot be read\b|\bcouldn['’]?t be read\b|\bunreadable\b|\bnot readable\b)/imu;

/** A failure word, as a pattern fragment. */
const FAILS = String.raw`\b(?:fail|error)\w*`;

/** Only the screenshot failing still leaves the website in the script. */
const SCREENSHOT_ONLY = new RegExp(
  String.raw`^(?=[^\n]*\bonly\b)(?=[^\n]*\bscreenshot\b)(?=[^\n]*${FAILS})(?=[^\n]*\bscript\b)(?=[^\n]*\b(?:web)?(?:site|page)\b)(?![^\n]*\bstill\b[^.;\n]*${NOT})[^\n]*\bstill\b`,
  "imu"
);

/** A video that fails or is slow goes to a person, on one line. */
const SLOW_VIDEO_TO_PERSON = new RegExp(
  String.raw`^(?=[^\n]*\bvideos?\b)(?=[^\n]*${FAILS})(?=[^\n]*\b(?:too long|slow|late|times? out|timed out)\b)[^\n]*\b(?:person|human|teammate|team|someone)\b`,
  "imu"
);

/** No broken link going out, on the failed video's line. */
const NO_BROKEN_LINK = new RegExp(
  String.raw`^(?=[^\n]*\bvideos?\b)(?=[^\n]*${FAILS})[^\n]*(?:(?:\bno|\bnever|\bwithout|\bnot|n['’]t)\s+(?:\w+\s+){0,2}broken links?\b|\bbroken links?\s+(?:never|isn['’]?t|is not|won['’]?t|doesn['’]?t|does not)\b)`,
  "imu"
);

/** "Make Personal Video" connected directly to "Publish Report", on one line. */
const PUBLISH_REPORT_WIRING =
  /^(?=[^\n]*\bMake Personal Video\b)(?=[^\n]*\b(?:direct(?:ly)?|straight)\b)[^\n]*\bPublish Report\b/imu;

/** The video ID checked in HeyGen before the retry, so you don't pay twice. */
const CHECK_VIDEO_ID =
  /^(?=[^\n]*\bvideo['’]?s? ID\b)(?=[^\n]*\bHeyGen\b)[^\n]*\bbefore\b[^\n]*\b(?:retry|retrying|trying again|try again|again|resend|resending)\b/imu;

/**
 * The Help Centre's "Send a personal video" page answers what the video costs
 * in Acquisity, why it can look plain, how to wire it and how to retry, and
 * Foreman#679's four-line section dropped all of it (ENG-24966). Foreman#683
 * kept those but halved the fallbacks: no details already known, no
 * screenshot-only case, no slow video and no word on broken links (ENG-24978).
 */
export const PERSONAL_VIDEO_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 100,
    note: 'A past version left out facts customers ask about; keep each on its own line. HeyGen charges per video, and Acquisity takes no credits for the video: say "Acquisity" and "no credits" on that line. Each workspace can read 500 websites in 24 hours. On one line, say that past that limit, or when a site can\'t be read, the video uses the details you already have and a plain background. If only the screenshot fails, the script still uses the website: say "still" on that line. On one line, say that if the video fails or takes too long, the conversation goes to a person, and that no broken link goes out. For a "Prospect Said Yes" hand-off, connect "Make Personal Video" directly to one "Publish Report" step, or the workflow stops before it requests the video. If a video fails, check the video ID in HeyGen before trying again, so you don\'t pay twice: say "before" on that line.',
    require: [
      NO_ACQUISITY_CREDITS,
      SITES_A_DAY,
      PLAIN_BACKGROUND,
      PUBLISH_REPORT_WIRING,
      CHECK_VIDEO_ID,
      SCREENSHOT_ONLY,
      SLOW_VIDEO_TO_PERSON,
      NO_BROKEN_LINK,
    ],
    slugs: ["ai-sdr/personal-video"],
  },
];
