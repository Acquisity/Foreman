import type { GuideCorrection } from "./widget-guide-correction-data.js";

/** A line saying which workspaces it holds for, either side of the gate. */
const WORKSPACE_CONDITION = String.raw`(?:\bonly (?:on|in|for|where)\b|\bwhere\b[^\n]*\b(?:turned|switched) on\b|\bworkspaces?\b[^\n]*\b(?:turned|switched) on\b|\b(?:turned|switched) on\b[^\n]*\bworkspaces?\b|\b(?:some|certain) workspaces\b|\bworkspaces? (?:without|that (?:don['’]t|do not) have)\b|\belsewhere\b|\botherwise\b|\bif your workspace has\b)`;

/**
 * "Record Zoom meetings" named as if every workspace had it. It shows only
 * where zoom_cloud_recording_sync is turned on (ENG-24693).
 */
const SETTING_FOR_EVERY_WORKSPACE = new RegExp(
  String.raw`^(?![^\n]*${WORKSPACE_CONDITION})[^\n]*"Record Zoom meetings"`,
  "imu"
);

/**
 * Automatic recording said to be off on every workspace. The page says so only
 * where the setting isn't turned on; "until" is the host who still has to
 * reconnect, which is true where it is.
 */
const RECORDING_OFF_FOR_EVERY_WORKSPACE = new RegExp(
  String.raw`^(?![^\n]*${WORKSPACE_CONDITION})(?![^\n]*\buntil\b)[^\n]*\bauto(?:matic)?[ -]?recording\b[^\n]*\boff\b`,
  "imu"
);

/**
 * The AI SDR setup page's Zoom recording paragraphs sit on either side of an
 * opt-in gate, and Foreman#648 stated both for every workspace (ENG-24693).
 */
export const ZOOM_RECORDING_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 25,
    note: 'The "Record Zoom meetings" setting ("Settings" > "Meetings" > "Recording") is only on workspaces where it has been turned on: say "only on workspaces where it has been turned on" on the same line as the setting. Where it isn\'t, Acquisity creates Zoom meetings with automatic recording off, and the host clicks "Record" in Zoom once the meeting starts: say "on workspaces without that setting" on that line. A past version stated both for every workspace.',
    reject: [SETTING_FOR_EVERY_WORKSPACE, RECORDING_OFF_FOR_EVERY_WORKSPACE],
    slugs: ["ai-sdr/setup"],
  },
];
