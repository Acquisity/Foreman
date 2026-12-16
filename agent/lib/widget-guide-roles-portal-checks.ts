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
const CANT = String.raw`\b(?:can[’']?t|cannot|can not|may not|never|unable to|not able to|not allowed to|aren[’']?t allowed to)\b`;
const TASK = "(?:(?:a |any |the )?tasks?|ones?)";

/**
 * Reassigning tied to who created the task: "can't ... reassign a task (or
 * one) they didn't create", "can't reassign a task created by someone else",
 * or "reassign only tasks they created" with nothing else allowed. An earlier
 * "can't" reaches "reassign" only through a list joiner, so "can't X, but are
 * permitted to reassign one they didn't create" doesn't count.
 */
const REASSIGN_ONLY_OWN = [
  String.raw`${CANT}(?:(?:(?!\bcan\b)[^.\n])*?(?:\b(?:or|and|nor)\s+|[,:;]\s*))?\s*\breassign\w*\s+${TASK}\s+(?:that\s+)?they\s+(?:didn[’']?t|did not|never)\s+creat`,
  String.raw`${CANT}\s+reassign\w*\s+(?:${TASK}\s+(?:created by|from)\s+(?:someone|anyone|others?|another)|(?:others[’']?|someone else[’']s|another (?:user|person)[’']s)\s+tasks?)`,
  String.raw`\b(?:reassign\w*\s+only|only\s+reassign\w*)\s+(?:(?:the\s+)?tasks?|ones)\s+(?:that\s+)?they\s+created\b(?!\s+or\b)`,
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
