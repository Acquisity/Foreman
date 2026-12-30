import { STEP } from "./widget-guide-part-gate-checks.js";

// Slips Foreman#900's review found (ENG-26189), each matched as #900 wrote it
// and checked against the Help Centre's wording at Acquisity 48275619b89b.
// A fact said twice is a section `require` that it's said once, so a last try
// that still repeats it is kept and reported rather than stopping the run.

/** A section saying at most once a fact that `fact` matches. */
const saidOnce = (fact: string) =>
  new RegExp(String.raw`^(?![\s\S]*${fact}[\s\S]*${fact})`, "iu");

/**
 * The Acquisity Agent's gate said once on the agent permissions page, which
 * the gate covers whole: #900 put it on every tab line.
 */
export const GATE_SAID_ONCE = saidOnce(
  String.raw`\bAcquisity Agent (?:has been |is )?(?:turned|switched) on\b`
);

/** The cases "Everywhere" leaves the campaign setting alone, listed once. */
export const CASES_LISTED_ONCE = saidOnce(
  String.raw`\bisn['’]t in your plan\b`
);

/** "Replace" below 80% health said at most once on a line. */
export const BELOW_80_ONCE = /^(?![\s\S]*\bbelow 80%[^\n]*\bbelow 80%)/iu;

const EXAMPLES = String.raw`\b(?:such as|like|for example|e\.g\.|including|includes?|among them)\b`;

/** No line gives the three starter skills as the whole list: the page says "such as". */
export const STARTER_SKILLS_AS_EXAMPLES = new RegExp(
  String.raw`^(?![\s\S]*(?:^|\n)(?![^\n]*${EXAMPLES}[^\n]*Today)[^\n]*"?\bToday"?,\s*"?Meeting prep"?,?\s*(?:and\s+)?"?Deal summary\b)`,
  "iu"
);

/** The AI Consultant page's header, which no longer says "AI Consultant". */
export const CONSULTANT_HEADER =
  /\bheader\b[^\n]*"AI Consultant"|"AI Consultant"[^\n]*\bheader\b/iu;

/** "Try later" quoted as a label: the page only advises marking such replies "Declined". */
export const TRY_LATER_LABEL = /"Try later"/iu;

const NEXT = String.raw`\s*${STEP}\s*`;

/**
 * The line on what the credit balance should match, with both settings
 * pages as full paths: #900 cut them to "Billing" and "Usage".
 */
export const BALANCE_MATCH_FULL_PATHS = new RegExp(
  String.raw`^(?=[^\n]*\bmatch)(?=[^\n]*"Settings"${NEXT}"Billing"${NEXT}"Credits")(?=[^\n]*"Settings"${NEXT}"Acquisity Agent"${NEXT}"Cold email"${NEXT}"Usage")`,
  "imu"
);

/** In Agent mode, "How quickly it acts" has no setting. */
export const HOW_QUICKLY_NO_SETTING =
  /^(?=[^\n]*\b(?:Agent mode|Cold Email Engine)\b)(?=[^\n]*How quickly it acts)[^\n]*(?:\bno\b[^\n]*\bsetting\b|\b(?:can['’]?t|cannot) be (?:set|changed)\b|\b(?:not|isn['’]t) a setting\b)/imu;

const CALLING_NOW = String.raw`^(?=[^\n]*\b(?:Calling now|Floor Command)\b)[^\n]*`;

/** "Calling now"'s conversations and meetings can be about 10 minutes behind. */
export const CALLING_NOW_LAG = new RegExp(
  String.raw`${CALLING_NOW}\b10 minutes\b`,
  "imu"
);

/** A dash in "Calling now" means Floor Command has no numbers for that person. */
export const DASH_NO_NUMBERS = new RegExp(
  String.raw`${CALLING_NOW}\bdash\b[^\n]*\b(?:no numbers|(?:doesn['’]t|does not) have (?:any )?numbers)\b`,
  "imu"
);

/** Each Acquisity Agent reply uses AI credits. */
export const REPLY_USES_CREDITS =
  /\brepl(?:y|ies)\b[^\n]*\bAI credits\b|\bAI credits\b[^\n]*\brepl(?:y|ies)\b/iu;
