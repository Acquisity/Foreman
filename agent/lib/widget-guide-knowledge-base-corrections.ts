import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";
import { BRAIN_OFFERS_NEW_TEXT } from "./widget-guide-gap-corrections.js";
import {
  BRAIN_FACTS_NOTE,
  BRAIN_FACTS_UNSCOPED,
  LESSON_UNSCOPED,
} from "./widget-guide-part-gate-checks.js";
import {
  KB_BOOKING_NO_EXCEPTION,
  KB_ONE_LINK,
} from "./widget-guide-thin-slips-checks.js";
import { SUGGESTED_RULES_ROLLING_OUT } from "./widget-guide-ticket-checks.js";

const PROMPT = "prompt|Claude|ChatGPT";

/**
 * A sentence on the page's AI-writing prompt naming `size`: Foreman#795 said
 * only "under about 6,000 characters" and dropped the 3,500 target
 * (ENG-25421).
 */
const promptSays = (size: string) =>
  new RegExp(
    String.raw`\b(?:${PROMPT})\b[^.\n]*\b${size}\b|\b${size}\b[^.\n]*\b(?:${PROMPT})\b`,
    "iu"
  );

/**
 * 6,000 characters as a limit, not the recommended maximum (ENG-22976). The
 * page's AI-writing prompt does tell the AI not to exceed it, so a clause on
 * what the prompt writes may (ENG-25421).
 */
const KB_SIX_THOUSAND_LIMIT = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:recommend\w*|suggest\w*|target|aim|ideal|best|keep|good|no (?:hard |strict |set )?(?:limit|cap|maximum)|not a (?:hard |strict )?(?:limit|cap)|isn[’']?t a (?:hard |strict )?(?:limit|cap)|(?:${PROMPT})\b[^.;\n]*\b(?:aims?|keeps?|writes?|stays?|tells?))\b)` +
    IN_CLAUSE(String.raw`\b(?:6,?000|6k)\b`) +
    IN_CLAUSE(
      String.raw`\b(?:max\w*|limit\w*|cap\w*|at most|up to|exceed\w*|no more than)\b`
    ),
  "imu"
);

/** The AI SDR Knowledge Base page's correction, kept apart so the main list stays under its size. */
export const KNOWLEDGE_BASE_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 90,
    note: `Around 6,000 characters is the recommended maximum, not a limit: say "recommended maximum" with it. The page's prompt for writing it with Claude or ChatGPT tells the AI to aim for 250 to 600 words (about 1,500 to 3,500 characters), keep the total under about 3,500 characters and not exceed about 6,000: in the sentence that names the prompt, say both the prompt's 3,500 target and its 6,000 ceiling, never the 6,000 alone (ENG-25421). The page no longer says "Suggested rules" are rolling out: never write that they roll out gradually or that a workspace may not be included yet (ENG-25087). Replies sent from a Gmail or Outlook mailbox you connected yourself aren't read for suggestions, and "Teach and reply" answers aren't either, because "Teach and reply" already saves the answer to the knowledge base. A dismissed suggestion isn't suggested again; no new ones are added while 50 are waiting; at most 25 replies a day are read. Save unsaved "Rules" changes before adding a suggestion. The facts are plain-text, and a clear hand-off instruction is followed. Keep "Teach it something new" (owners and admins, only with Acquisity Brain, and only on workspaces where the Acquisity Agent has been turned on: say that condition on every summary line about it or its lessons, ENG-25104): it saves one sentence to the Brain as a rule or fact, and the AI SDR follows it from its next reply; "Used in" is "All campaigns" by default, or "Choose campaigns". Resources are separate: "Show advanced settings" > "Resources". What you save in "Business notes" copies into Brain within a minute; if you changed that part in Brain yourself, Brain keeps your version and offers the new text for you to accept: say both (ENG-22419). On any summary line saying the Knowledge Base can't change whether the AI books the call or sends a link, say that a line such as "Never offer times, send this link instead" with exactly one link is followed (ENG-25705). ${BRAIN_FACTS_NOTE}`,
    reject: [
      KB_SIX_THOUSAND_LIMIT,
      SUGGESTED_RULES_ROLLING_OUT,
      BRAIN_FACTS_UNSCOPED,
    ],
    rejectSummary: [LESSON_UNSCOPED, KB_BOOKING_NO_EXCEPTION],
    require: [
      BRAIN_OFFERS_NEW_TEXT,
      promptSays("3,?500"),
      promptSays("6,?000"),
      /Teach it something new/u,
      /\bGmail\b[^\n]*\bOutlook\b|\bOutlook\b[^\n]*\bGmail\b/iu,
    ],
    requireSummary: { cannot: [KB_ONE_LINK] },
    slugs: ["ai-sdr/knowledge-base"],
  },
];
