import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";

const LACKS = (pattern: string) => String.raw`(?![^.;\n]*${pattern})`;

const WAITS_FOR_LAUNCH = String.raw`(?:\b(?:won['’]?t|will not|doesn['’]?t|does not|not) (?:send|start)\b[^.;\n]*\buntil (?:you )?launch|\bwaits? for (?:you to )?launch)`;
const STARTS_ITSELF = String.raw`\b(?:starts?|launch(?:es)?)\b(?: (?:on its own|on their own|by itself|automatically|once|when))`;

/**
 * "Launching when ready" said to wait for launch, as Foreman#781 gave it
 * "Finishing setup"'s meaning: the clause names it and a wait for launch, and
 * nothing in it says it starts by itself (ENG-25315).
 */
export const LAUNCHING_WAITS = new RegExp(
  CLAUSE +
    IN_CLAUSE('"Launching when ready"') +
    IN_CLAUSE(WAITS_FOR_LAUNCH) +
    LACKS(STARTS_ITSELF),
  "imu"
);

export const BADGES_NOTE =
  'The two badges mean different things: "Launching when ready" starts on its own once its emails and people are ready, and only "Finishing setup" waits for you to launch it. Give each its own meaning; never write that "Launching when ready" waits for launch or won\'t send until launched.';

const NEVER_EMAILED = /\bnever (?:been )?emailed\b/iu;
const END_DATE_THEN_RESUME = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bend date\b`) +
    IN_CLAUSE(String.raw`\bresume`),
  "imu"
);
const DELETE_AND_ADD_AGAIN = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bdelete`) +
    IN_CLAUSE(String.raw`(?:\badd\b[^.;\n]*\bagain\b|\bre-?add)`),
  "imu"
);

const REVIEW_CARD_FACT = String.raw`(?:\breview card\b|"Approve emails"|"Start campaign"|"Waiting for approval"|\bapprov\w* (?:(?:the|its|an?|agent-built|AI-built)\s)*(?:campaign|emails?)\b|\bafter (?:you )?approv|\bwait(?:s|ing)? for (?:your )?review\b|\b(?:in|under) review\b)`;
const SOME_WORKSPACES = String.raw`(?:\b(?:some|certain) workspaces\b|\bnot (?:every|all) workspaces?\b|\bworkspaces? (?:that|where|which|with) [^\n{]*\breview card\b|\bif (?:your|the) workspace has\b[^\n{]*\breview card\b|\bwhere\b[^\n{]*\bopens? (?:with )?(?:a |the )?review card\b)`;

/**
 * A summary line on the review card with no word that only some workspaces
 * get it, as Foreman#895 wrote three (ENG-26081). A summary line stands alone,
 * so it carries the page's "In some workspaces"; the section keeps it once.
 */
const REVIEW_CARD_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${SOME_WORKSPACES})[^\n]*${REVIEW_CARD_FACT}`,
  "imu"
);

const OWNER_ADMIN_APPROVES_SCOPED = new RegExp(
  String.raw`^(?=[^\n]*${SOME_WORKSPACES})(?=[^\n]*\bowners?\b)(?=[^\n]*\badmins?\b)[^\n]*\bapprov`,
  "imu"
);

const REVIEW_CARD_NOTE =
  'Only some workspaces get the review card for an agent-built campaign. Every summary line on the review card, "Approve emails", "Start campaign", "Waiting for approval" or a campaign waiting for review says "In some workspaces", as the page does; the "Who can do what" line reads like "In some workspaces, only an owner or admin can approve an agent-built campaign\'s emails in the review card; others see "Waiting for approval"."';

/** The Campaign states page's badges, its never-emailed reason (ENG-25315) and its review card (ENG-26081). */
export const CAMPAIGN_STATES_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 40,
    note: `${BADGES_NOTE} ${REVIEW_CARD_NOTE} A past version dropped the "Finished with leads never emailed" reason from the Attention Needed table. Keep every reason in that table with what to do, that one included: if the end date passed, change or remove it in the campaign's settings, then resume; otherwise delete those leads from the campaign and add them again.`,
    reject: [LAUNCHING_WAITS],
    rejectSummary: [REVIEW_CARD_UNSCOPED],
    require: [NEVER_EMAILED, END_DATE_THEN_RESUME, DELETE_AND_ADD_AGAIN],
    requireSummary: { who: [OWNER_ADMIN_APPROVES_SCOPED] },
    slugs: ["cold-email-agent/concepts/campaign-states"],
  },
];
