import type { GuideCorrection } from "./widget-guide-correction-data.js";

const SETTING = String.raw`\bRecord Zoom meetings\b`;

/** Said of workspaces without the setting: the page's `not` gate. */
const WITHOUT_IT = String.raw`(?:\bworkspaces? (?:without|that (?:don['’]t|do not) have)\b|\b(?:isn['’]t|is not|hasn['’]t been|has not been|not) (?:turned|switched) on\b|\belsewhere\b|\botherwise\b)`;

/**
 * Said of which workspaces have the setting. Every form names workspaces or
 * the setting being turned on, so "only in Settings" or "only for future
 * bookings" doesn't count.
 */
const ON_SOME_WORKSPACES = String.raw`(?:\bonly (?:on|in|for) (?:some |certain )?workspaces?\b|\bonly where\b[^\n]*\b(?:turned|switched|is) on\b|\bonly where on\b|\bworkspaces? (?:where|that have|with)\b[^\n]*\b(?:turned|switched) on\b|\b(?:some|certain) workspaces\b|\bnot (?:on |in )?(?:all|every) workspaces?\b|\bif your workspace has\b|\bworkspaces? (?:without|that (?:don['’]t|do not) have)\b|\b(?:isn['’]t|is not|hasn['’]t been|has not been|not) (?:turned|switched) on for (?:the|your|this|a) workspace\b)`;

/** The start of the text checked: a whole section, or one summary line. */
const START = String.raw`(?<![\s\S])`;

/**
 * "Record Zoom meetings" named in a section or summary line that never says
 * which workspaces have it: it shows only where zoom_cloud_recording_sync is
 * turned on (ENG-24693). The condition may sit on any line of the section,
 * such as a sub-heading, so a correct layout is never refused on every try,
 * which would stop the whole regeneration.
 */
const SETTING_FOR_EVERY_WORKSPACE = new RegExp(
  String.raw`${START}(?![\s\S]*${ON_SOME_WORKSPACES})[\s\S]*${SETTING}`,
  "iu"
);

/**
 * Recording said to be off with nothing in the section saying that is only
 * where the setting isn't turned on. A line naming the setting, or a host who
 * still has to reconnect, is about workspaces that have it, so it's left out.
 */
const RECORDING_OFF_FOR_EVERY_WORKSPACE = new RegExp(
  String.raw`${START}(?![\s\S]*${WITHOUT_IT})[\s\S]*^(?![^\n]*(?:${SETTING}|\breconnect))[^\n]*\brecording\b[^\n]*\boff\b`,
  "imu"
);

/** The host's own "Record" click, said of workspaces without the setting. */
const MANUAL_RECORD_ELSEWHERE = new RegExp(
  String.raw`${START}(?=[\s\S]*${WITHOUT_IT})[\s\S]*\bclicks? "?Record\b(?! Zoom meetings)`,
  "iu"
);

/**
 * The AI SDR setup page's Zoom recording paragraphs sit on either side of an
 * opt-in gate, and Foreman#648 stated both for every workspace (ENG-24693).
 */
export const ZOOM_RECORDING_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 40,
    note: 'The "Record Zoom meetings" setting ("Settings" > "Meetings" > "Recording") is only on workspaces where it has been turned on: say "only on workspaces where it has been turned on" on the same line as the setting. On workspaces without that setting, Acquisity creates Zoom meetings with automatic recording off, and the host clicks "Record" in Zoom once the meeting starts: say "on workspaces without that setting" on that line. A past version stated both for every workspace.',
    reject: [SETTING_FOR_EVERY_WORKSPACE, RECORDING_OFF_FOR_EVERY_WORKSPACE],
    require: [new RegExp(SETTING, "u"), MANUAL_RECORD_ELSEWHERE],
    slugs: ["ai-sdr/setup"],
  },
];
