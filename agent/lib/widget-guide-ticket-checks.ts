/**
 * Checks for the Help Centre conditions ENG-22370 found the guide dropping.
 * Each must match the condition itself, not only the words around it.
 */

export const PHONE_BILLING_FIRST =
  /\b(?:off|blocked|wait)\b[^.\n]*\buntil\b[^.\n]*\bphone billing\b/iu;

export const DNC_BLOCKS_BOTH =
  /\bdo[- ]not[- ]contact\b[^\n]*\bcalls and texts\b|\bcalls and texts\b[^\n]*\bdo[- ]not[- ]contact\b/iu;

export const DIALER_ONLY_IN_CONTACT_HOURS =
  /^(?=[^\n]*\bContact hours\b)[^\n]*\bPower Dialer\b[^\n]*\bonly (?:calls|dials)\b[^\n]*\b(?:inside|within|during)\b/imu;

export const A2P_BLOCKS_TEXTS = /\bA2P\b/u;

export const STOP_UNTIL_START = /\bSTOP\b[^\n]*\buntil\b[^\n]*\bSTART\b/u;

const MEETING_CONDITION = String.raw`(?:\bat or after\b|\bafter (?:the |its |a )?meeting\b)`;

/** The reminder exception stated with the condition that makes it apply. */
export const REMINDER_EXCEPTION = new RegExp(
  String.raw`\bexact time\b[^\n]*${MEETING_CONDITION}|${MEETING_CONDITION}[^\n]*\bexact time\b`,
  "iu"
);

/**
 * A summary line about steps waiting for the sending window, or about a
 * reminder keeping its time, that leaves out the before-a-meeting condition.
 */
export const WINDOW_WITHOUT_MEETING_CONDITION = new RegExp(
  String.raw`^(?![^\n]*${MEETING_CONDITION})[^\n]*(?:\bnext (?:sending )?window\b|\bwindow opens\b|\buntil the window\b|\bexact time\b)`,
  "iu"
);

export const CANT_CALL_NOW_SKIPPED =
  /\b(?:can['’]?t|cannot) call (?:right )?now\b/iu;

export const BRIEF_TAB_CONDITION =
  /\b(?:unless|until|only)\b[^\n]*\bcampaign briefs?\b[^\n]*\bturned (?:off|on)\b/iu;
