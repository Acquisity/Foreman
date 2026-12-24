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

/** The Campaign states page's badges and its never-emailed reason (ENG-25315). */
export const CAMPAIGN_STATES_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 40,
    note: `${BADGES_NOTE} A past version dropped the "Finished with leads never emailed" reason from the Attention Needed table. Keep every reason in that table with what to do, that one included: if the end date passed, change or remove it in the campaign's settings, then resume; otherwise delete those leads from the campaign and add them again.`,
    reject: [LAUNCHING_WAITS],
    require: [NEVER_EMAILED, END_DATE_THEN_RESUME, DELETE_AND_ADD_AGAIN],
    slugs: ["cold-email-agent/concepts/campaign-states"],
  },
];
