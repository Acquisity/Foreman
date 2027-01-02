import { CLAUSE, IN_CLAUSE, NOT } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";
import { REPLY_USES_CREDITS } from "./widget-guide-said-once-checks.js";

const SEES = String.raw`\b(?:sees?|shows?)\b`;
/** White-label named as where Clients don't get the Agent. */
const NOT_ON_WHITE_LABEL = String.raw`(?:(?:${NOT}|\bexcept\b|\boutside\b|\bunless\b)[^.;\n]{0,20}\bwhite-label\b|\bwhite-label\b[^.;\n]*${NOT})`;

const EVERYONE = String.raw`\b(?:everyone|everybody|anyone|anybody|every (?:member|user|role|one)|all (?:(?:workspace|team) )?(?:members|users|roles)|all team members|the whole (?:team|workspace))\b`;
/**
 * Everyone said to chat with the Acquisity Agent: Clients on a white-label
 * partner workspace don't get it (ENG-25228). Only chatting counts, so who
 * sees the team's chats or chat history is left alone.
 */
const EVERYONE_CHATS = new RegExp(
  String.raw`(?<!\bnot )${EVERYONE}(?:\s+chat\b|[^.;\n]{0,60}?(?:\b(?:can|may|could|will|to)\s+(?:also\s+)?chat\b|\bchats?\s+with\b))`,
  "iu"
);

/** Clients said to get the Agent or "Chat" on a white-label workspace. */
const CLIENTS_ON_WHITE_LABEL = new RegExp(
  CLAUSE +
    `(?![^.;\\n]*${NOT_ON_WHITE_LABEL})` +
    IN_CLAUSE(String.raw`\bClients?\b`) +
    IN_CLAUSE(String.raw`\bwhite-label\b`) +
    IN_CLAUSE(String.raw`\b(?:Agent|Chat)\b`),
  "imu"
);

/** Who may chat with the Acquisity Agent and what it sees, from its "Who Has It" and "Good to Know". */
const AGENT_ACCESS = [
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\bOwners?\b`) +
      IN_CLAUSE(String.raw`\bAdmins?\b`) +
      IN_CLAUSE(String.raw`\bMembers?\b`) +
      IN_CLAUSE(String.raw`\bchat`),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\bClients?\b`) +
      IN_CLAUSE(String.raw`\bread[- ]only\b`),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\bClients?\b`) +
      IN_CLAUSE(NOT_ON_WHITE_LABEL),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\bClients?\b`) +
      IN_CLAUSE(String.raw`\bonly (?:their |its )?own\b`) +
      IN_CLAUSE(String.raw`\bshar`),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\bonly\b`) +
      IN_CLAUSE(SEES) +
      IN_CLAUSE(String.raw`\bworkspace\b`) +
      IN_CLAUSE(String.raw`\broles?\b`),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\bMembers?\b`) +
      IN_CLAUSE(String.raw`\bonly\b`) +
      IN_CLAUSE(SEES) +
      IN_CLAUSE(String.raw`\bCRM\b`),
    "imu"
  ),
];

/**
 * "Each reply uses AI credits" under a "What Acquisity cannot do" part of the
 * article's own section: Foreman#942 made one up and put the credits line in
 * it, which is a cost, not something the Agent can't do (ENG-26443). The page
 * says it under "Good to Know". The part runs to the next blank line, so the
 * summary's one "What Acquisity cannot do" line for it, which ENG-26189 keeps,
 * isn't read.
 */
const CREDITS_UNDER_CANNOT = new RegExp(
  String.raw`^[-*#\s]*What Acquisity cannot do\b(?:[^\n]|\n(?![ \t]*\n))*?(?:${REPLY_USES_CREDITS.source})`,
  "imu"
);

export const AGENT_ACCESS_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 25,
    note: 'Keep the "Who Has It" and "Good to Know" facts, each on its own plain line of the section, and in the summary as "Who can do what" lines: Owners, Admins and Members can chat with the Agent in "Chat" and in the "Ask Acquisity" panel; Clients get the read-only Agent in "Chat" only, with no "Ask Acquisity" panel, and never on a white-label partner workspace; never say everyone in the workspace can chat with it (ENG-25228); Clients always see only their own chats, even when chats are shared with the team; it only sees the workspace you\'re in, and only what your role can see; a Member sees only the CRM records, tasks and notes the CRM screens show them. Keep "Each reply uses AI credits" as a plain line of the section under "Good to Know", and in the summary as a "What Acquisity cannot do" line (ENG-26189). In the section, never put it under a "What Acquisity cannot do" part: a cost isn\'t something the Agent can\'t do (ENG-26443). Keep the ways to open the Agent: "Chat" at the top of the left sidebar opens the full chat page; "Ask Acquisity" in the top bar, or Ctrl+J (Cmd+J on a Mac), opens it in a panel on any page (ENG-24353).',
    reject: [EVERYONE_CHATS, CLIENTS_ON_WHITE_LABEL, CREDITS_UNDER_CANNOT],
    require: [...AGENT_ACCESS, /\bAI credits\b/iu, /\bAsk Acquisity\b/u],
    requireSummary: { cannot: [REPLY_USES_CREDITS], who: AGENT_ACCESS },
    slugs: ["ai-consultant/acquisity-agent"],
  },
];
