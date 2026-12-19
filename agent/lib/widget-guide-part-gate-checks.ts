import { WITHOUT_IT } from "./widget-guide-zoom-recording-corrections.js";

// Facts the guide stated outside the feature gate the Help Centre puts them
// in, or the gate put on facts it doesn't cover (ENG-25104). Each pattern is
// one of Foreman#725's wrong lines, checked against the right line too.

/** A line that says which workspaces have the Acquisity Agent, not which lack it. */
const WITH_ACQUISITY_AGENT = String.raw`(?:\b(?:with|where|that have|has) (?:the |your )?Acquisity Agent\b(?! (?:has not|hasn['’]t|is not|isn['’]t|was not|wasn['’]t)\b)|\bAcquisity Agent (?:is |has been )?(?:turned|switched) on\b)`;

/**
 * "Agent permissions" or its "All agents" tab on the Cold Email Agent's
 * settings page with no Acquisity Agent condition on the line: they sit in an
 * acquisity_agent gate inside the cold_email_engine one.
 */
export const AGENT_PERMISSIONS_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITH_ACQUISITY_AGENT})[^\n]*(?:\bAgent permissions\b|"All agents")`,
  "imu"
);

/** A "Teach it something new" lesson line with no Acquisity Agent condition. */
export const LESSON_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITH_ACQUISITY_AGENT})[^\n]*(?:\bTeach it something new\b|\blessons?\b)`,
  "imu"
);

/** The condition, as the guide writes a phone_calling gate's note. */
const PHONE_CALLING_GATE = String.raw`only (?:on|in|for) workspaces? (?:where|with|that have) Phone Calling\b`;

/**
 * The Phone numbers facts put behind Phone Calling: every workspace with
 * basic phone adds and manages numbers, and only the link to the Phone
 * Numbers page is gated.
 */
export const PHONE_NUMBERS_GATED = new RegExp(
  [
    String.raw`\bPhone numbers\b[*"]*\s*[(—–:]\s*${PHONE_CALLING_GATE}`,
    String.raw`\bPhone numbers (?:are|is) ${PHONE_CALLING_GATE}`,
    String.raw`^[\s#-]*[*"]*Phone numbers[*"]*[ \t]*\n[ \t]*(?:-[ \t]*)?(?:Note:[ \t]*)?${PHONE_CALLING_GATE}`,
    String.raw`${PHONE_CALLING_GATE}[^.;\n]{0,60}\badds? (?:phone )?numbers\b`,
  ].join("|"),
  "imu"
);

/** Said of workspaces without Phone Calling, where sequences hold emails only. */
const WITHOUT_PHONE_CALLING = String.raw`(?:\bwithout Phone Calling\b|\bPhone Calling (?:has not|hasn['’]t|is not|isn['’]t)(?: been)? (?:turned |switched )?on\b)`;

/** "Write it for me" is only in the email-only sequence window. */
export const WRITE_IT_FOR_ME_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITHOUT_PHONE_CALLING})[^\n]*\bWrite it for me\b`,
  "imu"
);

/**
 * Zoom meetings created with recording off, said of every workspace: it is
 * only so where Zoom Cloud Recordings isn't on, as on the AI SDR setup page.
 */
export const ZOOM_RECORDING_OFF_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*(?:${WITHOUT_IT}|\bwithout Zoom Cloud Recordings\b))[^\n]*\bautomatic recording\b[^\n]*\boff\b`,
  "imu"
);

/** "Keep going if I'm busy": only in the cold_email_engine part of Agent Permissions. */
export const KEEP_GOING = /\bKeep going if I['’]m busy\b/iu;
