// Slips Foreman#900's review found (ENG-26189), each refused as #900 wrote it
// and checked against the Help Centre's wording at Acquisity 48275619b89b.

const STEP = String.raw`\s*(?:>|→)\s*`;

const PERMISSIONS_TABS = String.raw`"(?:Everywhere|In chat|On your campaigns|AI SDR)"`;

/**
 * Two of the "Permissions" tab's tab lines that each repeat the page's own
 * Acquisity Agent gate: the guide says it once for the page. A summary line
 * stands alone and keeps its condition, so one line is never refused.
 */
export const TAB_GATE_REPEATED = new RegExp(
  String.raw`^-\s*${PERMISSIONS_TABS}\s*\(only on workspaces where\b[^\n]*\n(?:[^\n]*\n)*?-\s*${PERMISSIONS_TABS}\s*\(only on workspaces where\b`,
  "imu"
);

/** "Everywhere" leaving the campaign setting alone, said twice in one section. */
export const CAMPAIGN_SETTING_ALONE_TWICE =
  /\bcampaign setting alone\b[\s\S]*\bcampaign setting alone\b/iu;

/** The starter skills given as the whole list: the page says "such as". */
export const STARTER_SKILLS_AS_FULL_LIST =
  /^(?![^\n]*\b(?:such as|like|for example|including|e\.g\.)\s+"?Today\b)[^\n]*"?\bToday"?,\s*"?Meeting prep"?,?\s+and\s+"?Deal summary\b/imu;

/** The AI Consultant page's header, which no longer says "AI Consultant". */
export const CONSULTANT_HEADER =
  /\bheader\b[^\n]*"AI Consultant"|"AI Consultant"[^\n]*\bheader\b/iu;

/** "Try later" quoted as a label: the page only advises marking such replies "Declined". */
export const TRY_LATER_LABEL = /"Try later"/iu;

/** "Replace" below 80% health said twice on one line. */
export const BELOW_80_TWICE = /\bbelow 80%[^\n]*\bbelow 80%/iu;

/**
 * The line on what the credit balance should match, with both settings
 * pages as full paths: #900 cut them to "Billing" and "Usage".
 */
export const BALANCE_MATCH_FULL_PATHS = new RegExp(
  String.raw`^(?=[^\n]*\bmatch)(?=[^\n]*"Settings"${STEP}"Billing"${STEP}"Credits")(?=[^\n]*"Settings"${STEP}"Acquisity Agent"${STEP}"Cold email"${STEP}"Usage")`,
  "imu"
);

/** In Agent mode, "How quickly it acts" has no setting. */
export const HOW_QUICKLY_NO_SETTING =
  /^(?=[^\n]*\b(?:Agent mode|Cold Email Engine)\b)(?=[^\n]*How quickly it acts)[^\n]*\bno\b[^\n]*\bsetting\b/imu;

/** "Calling now"'s conversations and meetings come from Floor Command, about 10 minutes behind, and a dash means no numbers. */
export const CALLING_NOW_LAG =
  /^(?=[^\n]*\bFloor Command\b)(?=[^\n]*\b10 minutes\b)(?=[^\n]*\bdash\b[^\n]*\bno numbers\b)/imu;

/** Each Acquisity Agent reply uses AI credits. */
export const REPLY_USES_CREDITS =
  /\brepl(?:y|ies)\b[^\n]*\bAI credits\b|\bAI credits\b[^\n]*\brepl(?:y|ies)\b/iu;
