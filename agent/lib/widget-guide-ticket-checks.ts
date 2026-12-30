/**
 * Checks for the Help Centre conditions ENG-22370 found the guide dropping.
 * Each must match the condition itself, not only the words around it.
 */

export const PHONE_BILLING_FIRST =
  /\b(?:off|blocked|wait)\b[^.\n]*\buntil\b[^.\n]*\bphone billing\b/iu;

const DNC_BLOCKS_BOTH =
  /\bdo[- ]not[- ]contact\b[^\n]*\bcalls and texts\b|\bcalls and texts\b[^\n]*\bdo[- ]not[- ]contact\b/iu;

/** The Power Dialer keeping to Contact hours: only in its power_dialer part (ENG-25104). */
export const DIALER_ONLY_IN_CONTACT_HOURS =
  /^(?=[^\n]*\bContact hours\b)[^\n]*\bPower Dialer\b[^\n]*\bonly (?:calls|dials)\b[^\n]*\b(?:inside|within|during)\b/imu;

export const A2P_BLOCKS_TEXTS = /\bA2P\b/u;

export const STOP_UNTIL_START = /\bSTOP\b[^\n]*\buntil\b[^\n]*\bSTART\b/u;

/**
 * The Calling and texting limits its "What Acquisity cannot do" lines keep.
 * The Power Dialer's Contact hours, A2P and STOP limits are its gated
 * parts' lines, required there (ENG-25104).
 */
export const CALLING_SUMMARY_LIMITS = [DNC_BLOCKS_BOTH];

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

/**
 * A section line opening with the summary's own heading. A note asking for a
 * "What Acquisity cannot do" line reaches the article call too, which copied
 * the heading into three sections as a label (ENG-24353), and run
 * 52679411290 wrote it as a bold label over the always-asks list (ENG-26195).
 */
export const SUMMARY_HEADING_IN_SECTION =
  /^\s*(?:#{1,6}\s+|[-*]\s+)?\**What Acquisity cannot do\b/imu;

export const SUMMARY_HEADING_NOTE =
  'Never write "What Acquisity cannot do" in the section, as a heading, a bold label or the start of a line: that is the summary\'s heading, so in the section write each limit as a plain line.';

const MULTI_START = String.raw`(?:\bmore than one start|\b(?:several|multiple|more|extra|other) starts\b|\b(?:several|multiple|extra) checks\b|\bmulti-start\b|"(?:And only if|Or when something else happens|More starts and checks)")`;
const GATED_TO_SOME = String.raw`(?:\bonly (?:on|in|for) (?:some |certain )?workspaces\b|\b(?:some|certain) workspaces\b|(?:\bnot|n[’']t) (?:on |in |available (?:on |in )?)?(?:all|every) workspaces?\b|\b(?:turned|switched) on for (?:your|the|some) workspaces?\b|\bworkspaces? (?:where|that|with)\b[^.;\n]*\b(?:turned|switched) on\b|\b(?:if|when|once|only|unless)\b[^.;\n]{0,25}\b(?:enabled|turned on|switched on)\b|\bneeds? to be (?:enabled|turned on|switched on)\b|\bif your workspace has (?:it|this)\b|\b(?:may|might) not (?:be (?:available|there|on)|have (?:it|this))\b|\bon (?:some|certain|higher|paid) plans?\b|\bfeature flag|\bopt-in\b)`;
/**
 * A clause naming a condition that is true: phone calling, Payments, personal
 * sequences, every workspace, or nothing to turn on.
 */
const TRUE_CONDITION = String.raw`(?:\bphone\b|\bcall(?:s|ing)?\b|\btexts?\b|\bpayments?\b|\bnot (?:only|limited)\b|\b(?:do(?:es)?(?:n[’']t| not)|never) needs?\b|\bno need\b|\bpersonal\b|(?<!(?:\bnot|n[’']t) (?:be )?(?:available )?)\b(?:on|in) (?:every|all) workspaces?\b)`;

/**
 * More than one start, or extra checks, said in one clause to be only on some
 * workspaces (ENG-24476). The Help Centre gates only the phone-calling parts
 * after it, which Foreman#585 read as gating the starts window too.
 */
export const MULTI_START_GATED = new RegExp(
  String.raw`(?:^|[.;])(?![^.;\n]*${TRUE_CONDITION})(?=[^.;\n]*${MULTI_START})(?=[^.;\n]*${GATED_TO_SOME})`,
  "imu"
);

/** The rollout sentence ai-sdr/knowledge-base dropped by Acquisity 30919913e52f (ENG-25087). */
export const SUGGESTED_RULES_ROLLING_OUT = /\brolling out\b|\bgradually\b/iu;
/**
 * A line sending a Do not contact stage to support: ai-sdr/inbox.mdx sends
 * only "AI SDR paused" there, and the customer takes the address off Do not
 * contact themselves (ENG-25087).
 */
export const DO_NOT_CONTACT_TO_SUPPORT =
  /^(?=[^\n]*\bDo[- ]not[- ]contact\b)(?![^\n]*\b(?:remov|tak)\w*\b[^\n]*\b(?:off|from) (?:the )?Do[- ]not[- ]contact\b)[^\n]*\bsupport\b/imu;

const STAGE_BLOCK = String.raw`\b(?:block|prevent|stop|lock)(?:s|ed|ping)?\b`;
const PAUSED_ONLY = String.raw`\bonly\b[^.;,\n]*\bAI SDR paused\b`;

/**
 * A line saying "AI SDR paused" is the only thing that blocks a lead's stage:
 * ai-sdr/inbox.mdx names Do not contact too (ENG-25105).
 */
export const ONLY_PAUSED_BLOCKS_STAGE = new RegExp(
  String.raw`${PAUSED_ONLY}[^.;,\n]*${STAGE_BLOCK}|${STAGE_BLOCK}[^.;,\n]*${PAUSED_ONLY}`,
  "iu"
);

/**
 * Only one bulk send per person at a time, said of every bulk send: the
 * Help Centre says it of an AI agent or script sending with a personal access
 * token, and only the public API enforces it (ENG-25117). Summary lines only,
 * since a section may give the scope on the line before.
 */
export const ONE_BULK_SEND_UNSCOPED =
  /^(?![^\n]*\b(?:(?:personal access )?tokens?|API|MCP|(?:AI )?agents?|scripts?)\b)[^\n]*(?:\bone bulk send\b|\bbulk sends?\b[^.;\n]*\bone (?:\w+ )?at a time\b)/imu;

export const ONE_BULK_SEND_NOTE =
  "Only one bulk send per person runs at a time when an AI agent or a script sends it with a personal access token: say it with that scope, never of every bulk send (ENG-25117).";

/**
 * A line leading billing's auto top-up notes, saying they show above the row:
 * it ends with a colon, or a note follows the colon (ENG-25660).
 */
export const AUTO_TOP_UP_NOTES_LEAD_IN =
  /\babove the row\b[^\n]*:[ \t]*(?:$|"?(?:We couldn['’]t take the payment|Monthly limit reached|Auto top-up is paused)\b)/imu;
