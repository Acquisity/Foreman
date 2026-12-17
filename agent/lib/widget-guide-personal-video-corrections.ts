import type { GuideCorrection } from "./widget-guide-correction-data.js";

/** A line saying Acquisity takes no credits for the video. */
const NO_ACQUISITY_CREDITS =
  /^(?=[^\n]*\bAcquisity\b)(?=[^\n]*\b(?:no|not|never|doesn['’]t|don['’]t|free)\b)[^\n]*\bcredits?\b/imu;

/** The workspace's 500 websites in 24 hours limit. */
const SITES_A_DAY =
  /^(?=[^\n]*\b500\b)(?=[^\n]*\b(?:24 hours|a day|per day|each day|daily)\b)[^\n]*\b(?:web)?sites?\b/imu;

/** What happens past the limit or when a site can't be read. */
const PLAIN_BACKGROUND = /\bplain background\b/iu;

/** "Make Personal Video" wired directly to "Publish Report", on one line. */
const PUBLISH_REPORT_WIRING =
  /^(?=[^\n]*\bMake Personal Video\b)(?=[^\n]*\b(?:direct(?:ly)?|straight|between|stops)\b)[^\n]*\bPublish Report\b/imu;

/** The retry tip: check the video ID in HeyGen first, so you don't pay twice. */
const CHECK_VIDEO_ID =
  /^(?=[^\n]*\bvideo ID\b)(?=[^\n]*\bHeyGen\b)[^\n]*\b(?:twice|again|retry|retrying)\b/imu;

/**
 * The Help Centre's "Send a personal video" page answers what the video costs
 * in Acquisity, why it can look plain, how to wire it and how to retry, and
 * Foreman#679's four-line section dropped all of it (ENG-24966).
 */
export const PERSONAL_VIDEO_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 70,
    note: 'A past version left out four facts customers ask about; keep each on its own line. HeyGen charges per video, and Acquisity takes no credits for the video: say "Acquisity" and "no credits" on that line. Each workspace can read 500 websites in 24 hours; past that, or when a site can\'t be read, the video uses a plain background. For a "Prospect Said Yes" hand-off, connect "Make Personal Video" directly to one "Publish Report" step, or the workflow stops before it requests the video. If a video fails, check the video ID in HeyGen before trying again, so you don\'t pay twice.',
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
