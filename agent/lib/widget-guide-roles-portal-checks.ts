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

/**
 * A summary line stating `rule` that cites a page, not only gated parts: the
 * chat shows it to every workspace, so a rule the Help Centre gives only
 * inside a feature gate reaches workspaces without the feature (ENG-21549).
 */
export const onPageLine = (rule: RegExp) =>
  new RegExp(
    String.raw`^(?=[^\n]*\{[^@{}\n]+\})(?=[^\n]*?(?:${rule.source}))`,
    rule.flags
  );

const EVERY_RECORD = String.raw`\b(?:see|view)\w*\b[^.;\n]*\b(?:change|edit)\w*\b[^.;\n]*\b(?:every|all)\b[^.;\n]*\brecords?\b`;
const UNLIMITED = String.raw`(?:^|[.;])(?![^.;\n]*${LIMITED})`;

/**
 * Owners and Admins seeing and changing every record, in a clause that
 * neither negates nor limits it, either together or as the Help Centre's role
 * table puts it: Owner sees and changes every record, and Admin is the same as
 * Owner. The table says
 * so on every workspace (ENG-21549).
 */
export const OWNERS_ADMINS_EVERY_RECORD = new RegExp(
  String.raw`${UNLIMITED}(?=[^.;\n]*\b(?:Owners? and Admins?|Admins? and Owners?|Owners?\/Admins?)\b[^.;\n]*${EVERY_RECORD})` +
    String.raw`|^(?=[\s\S]*?${UNLIMITED}(?=[^.;\n]*\bOwners?\b[^.;\n]*${EVERY_RECORD}))(?=[\s\S]*?\bAdmins?\b[^.;\n]*\bsame\b[^.;\n]*\bOwners?\b)`,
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

/**
 * A bare /client-portal on a line about Owners, Admins or the preview, in a
 * clause that doesn't name the workspace's address: the Help Centre gives the
 * workspace address followed by it (ENG-24687). A Get here line is skipped,
 * since the correction sets that path.
 */
export const BARE_PORTAL_URL =
  /^(?!Get here:)(?=[^\n]*\b(?:owners?|admins?|preview\w*)\b)[^\n]*?(?:^|[.;]\s)(?![^.;\n]*\bworkspace(?:['’]s)? (?:address|URL)\b)[^.;\n]*?(?<![\w\]>])\/client-portal\b/imu;

const RECORDINGS_LINE = String.raw`^(?=[^\n]*\b(?:recordings?|transcripts?|listen\w*)\b)`;
/** Roles & Permissions named as on, not "without" it or with it off. */
const ROLES_ON = String.raw`(?<!\b(?:without|no|not)\s(?:\w+\s)?"?)\bRoles (?:&|and) Permissions\b(?!"?\s+(?:is\s+)?(?:off|isn['’]?t|is not|disabled|turned off)\b)`;

/**
 * Someone other than Owners and Admins needing a role to see recordings, in a
 * sentence that doesn't say it's only with Roles & Permissions on, on a line
 * about recordings (ENG-24687).
 */
export const RECORDINGS_ROLE_UNCONDITIONED = new RegExp(
  String.raw`${RECORDINGS_LINE}[^\n]*?(?:^|\.\s)` +
    String.raw`(?![^.\n]*${ROLES_ON})` +
    String.raw`(?=[^.\n]*\b(?:others?|other (?:users|people|members|teammates)|everyone else|anyone else|members?|users|teammates|reps?)\b[^.\n]*\b(?:needs?|requires?|must have)\s+(?:a\s+)?(?:custom\s+)?role\b)`,
  "imu"
);

/**
 * Others needing a role to see recordings, with Roles & Permissions on: the
 * Help Centre says it only inside the workspace_rbac gate (ENG-24687,
 * ENG-21549).
 */
export const RECORDINGS_ROLE_WITH_RBAC = new RegExp(
  String.raw`${RECORDINGS_LINE}(?=[^\n]*${ROLES_ON})(?=[^\n]*\brole\b)`,
  "imu"
);

/**
 * While communication sharing is on, anyone who can see the linked person or
 * deal can play its recordings: the Help Centre says it on every workspace
 * (ENG-24687).
 */
export const RECORDINGS_SHARING = new RegExp(
  String.raw`${RECORDINGS_LINE}[^\n]*?(?:^|\.\s)(?=[^.\n]*\bsharing\b)(?=[^.\n]*\b(?:anyone|everyone|whoever|teammates?|people)\b[^.\n]*\bsee\w*\b[^.\n]*\b(?:person|deal)\b[^.\n]*\b(?:play|listen)\w*\b)`,
  "imu"
);

/** The recordings facts the Help Centre states, gated and not. */
export const RECORDINGS_ACCESS = [
  RECORDINGS_ROLE_WITH_RBAC,
  RECORDINGS_SHARING,
];

/** The portal preview at the workspace address followed by /client-portal. */
export const PORTAL_PREVIEW_ADDRESS =
  /\bworkspace(?:['’]s)? (?:address|URL)\b[^.;\n]*\/client-portal\b|\/client-portal\b[^.;\n]*\bworkspace(?:['’]s)? (?:address|URL)\b/iu;
