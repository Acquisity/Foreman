import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";

/** Words that turn a clause into a limit, or into the default-only case. */
const LIMITED = String.raw`\b(?:without|default|off|only|lose|loses|lost|losing|no longer|no Roles|not|never|isn[’']?t|can[’']?t|cannot|don[’']?t|doesn[’']?t)\b`;

/**
 * Owners and Admins keeping full CRM access whatever their roles say, in a
 * clause that neither negates it nor limits it to the default (ENG-24677).
 */
export const OWNERS_ADMINS_FULL_ACCESS = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*${LIMITED})` +
    IN_CLAUSE(
      String.raw`\b(?:Owners? and Admins?|Admins? and Owners?)\b[^.;\n]*\bfull access\b`
    ),
  "imu"
);

const THEY = String.raw`\b(?:they|them|their|Clients?)\b`;
const CANT = String.raw`\b(?:can[’']?t|cannot|can not|never|unable to|not able to)\b`;
const TASK = "(?:a |any |the )?tasks?";

/**
 * Reassigning tied to who created the task: "can't ... reassign a task they
 * didn't create", "can't reassign a task created by someone else", or
 * "reassign only tasks they created" with nothing else allowed.
 */
const REASSIGN_ONLY_OWN = [
  String.raw`${CANT}(?:(?!\bcan\b)[^.\n])*?\breassign\w*\s+${TASK}\s+(?:that\s+)?they\s+(?:didn[’']?t|did not|never)\s+creat`,
  String.raw`${CANT}\s+reassign\w*\s+(?:${TASK}\s+(?:created by|from)\s+(?:someone|anyone|others?|another)|(?:others[’']?|someone else[’']s|another (?:user|person)[’']s)\s+tasks?)`,
  String.raw`\b(?:reassign\w*\s+only|only\s+reassign\w*)\s+(?:the\s+)?tasks?\s+(?:that\s+)?they\s+created\b(?!\s+or\b)`,
].join("|");

/**
 * The tasks a Client can change (ones they created or are assigned), and that
 * they can't reassign a task they didn't create (ENG-24677).
 */
export const CLIENT_TASKS = [
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\btasks?\b`) +
      IN_CLAUSE(String.raw`\bcreated\b`) +
      IN_CLAUSE(String.raw`\bassigned\b`) +
      IN_CLAUSE(THEY),
    "imu"
  ),
  new RegExp(REASSIGN_ONLY_OWN, "iu"),
];

const UNSHARED = String.raw`\b(?:unshared|not shared|aren[’']?t shared|isn[’']?t shared)\b`;

/**
 * The Client Portal chat when campaigns are shared: its placeholder and its
 * three help cards. "Campaign Progress" counts only outside the unshared
 * case, which names it as hidden (ENG-24677).
 */
export const PORTAL_CHAT_SHARED = [
  /"Ask me about your campaigns, meetings, or strategy(?:\.\.\.|…)"/u,
  new RegExp(
    CLAUSE +
      String.raw`(?![^.;\n]*${UNSHARED})` +
      String.raw`[^.;\n]*(?<!\b(?:no|without) )"Campaign Progress"`,
    "imu"
  ),
  /"Meetings & Next Steps"/u,
  /"Strategic Consultation"/u,
];

/**
 * A bare /client-portal for Owners and Admins: the Help Centre gives the
 * workspace address followed by it (ENG-24687). A Get here line is skipped,
 * since the correction sets that path, and so is the full route.
 */
export const BARE_PORTAL_URL =
  /^(?!Get here:)[^\n]*?(?<!\b(?:address|URL)\b[^.;\n]*)(?<![\w\]])\/client-portal\b/imu;

/**
 * Someone other than Owners and Admins needing a role to see recordings, in a
 * sentence that doesn't say it's only with Roles & Permissions on, on a line
 * about recordings (ENG-24687).
 */
export const RECORDINGS_ROLE_UNCONDITIONED = new RegExp(
  String.raw`^(?=[^\n]*\b(?:recordings?|transcripts?|listen\w*)\b)[^\n]*?(?:^|\.\s)` +
    String.raw`(?![^.\n]*\bRoles (?:&|and) Permissions\b)` +
    String.raw`(?=[^.\n]*\b(?:others?|other (?:users|people|members|teammates)|everyone else|anyone else)\b[^.\n]*\bneeds?\s+(?:a\s+)?role\b)`,
  "imu"
);
