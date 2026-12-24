import type { GuideCorrection } from "./widget-guide-correction-type.js";
import { PHONE_NUMBERS_GATED } from "./widget-guide-part-gate-checks.js";
import {
  A2P_BLOCKS_TEXTS,
  CALLING_SUMMARY_LIMITS,
  DIALER_ONLY_IN_CONTACT_HOURS,
  STOP_UNTIL_START,
  SUMMARY_HEADING_IN_SECTION,
  SUMMARY_HEADING_NOTE,
} from "./widget-guide-ticket-checks.js";

/** `{{name}}` reads as a real variable, but it isn't a built-in (ENG-22419). */
const NAME_VARIABLE = /\{\{\s*name\s*\}\}/iu;

/** The sign-off's job title said to be the campaign builder's (ENG-22419). */
const SIGN_OFF_TITLE_BUILDER =
  /\btitle\b[^.;\n]*\b(?:builds?|built|creates?|created|made|makes|sets? up)\b[^.;\n]*\bcampaign\b|\bcampaign (?:builder|creator)['’]s\b/iu;

/** The sign-off's fallback: the workspace owner's title (ENG-22419). */
const SIGN_OFF_TITLE_OWNER =
  /\bowner['’]s (?:job )?title\b|\btitle\b[^.;\n]*\b(?:workspace )?owner\b/iu;

/** Brain offering the Knowledge Base's new text to accept (ENG-22419). */
export const BRAIN_OFFERS_NEW_TEXT =
  /\bnew text\b[^.;\n]*\baccept\b|\baccept\b[^.;\n]*\bnew text\b/iu;

/** Personal calling lists for everyone, on the line about Team lists (ENG-22419). */
const CALLING_LISTS_PERSONAL =
  /^(?=[^\n]*\bTeam\b)(?=[^\n]*\bPersonal\b)[^\n]*\b(?:everyone|anyone|others|other (?:people|roles|members))\b/imu;

/** Transcripts said to be off until an owner or admin turns them on. */
const TRANSCRIPTS_DEFAULT = String.raw`\btranscripts?\b[^\n]*?(?:\boff (?:unless|until|by default)\b|\bdisabled by default\b|\bnot (?:made|on|turned on) (?:unless|until)\b|\bonly (?:made|on)\b[^.;\n]*\bonce\b[^.;\n]*\bturns? (?:it|them) on\b)`;

/** The Transcripts default said twice, as the Help Centre does (ENG-24534). */
const TRANSCRIPTS_OFF_TWICE = new RegExp(
  `${TRANSCRIPTS_DEFAULT}[\\s\\S]*?${TRANSCRIPTS_DEFAULT}`,
  "iu"
);

/**
 * A "Dialling speed" line cited to the Power Dialer part: the page is gated
 * on phone_calling, and only its overlapping-calls rule is the Power
 * Dialer's (ENG-25087).
 */
const DIALLING_SPEED_IN_POWER_DIALER =
  /\bDialling speed\b(?![^\n]*\boverlap)[^\n]*@power_dialer\}/iu;

/**
 * Corrections for the wording gaps two guide regenerations left against the
 * Help Centre (ENG-22419), kept apart so the main list stays under its size.
 */
export const GAP_CORRECTIONS: GuideCorrection[] = [
  {
    note:
      '"US numbers only" is said of the phone line search, not of iMessage lines. Do not contact status and the do-not-contact list block calls and texts; only a STOP reply leaves calls unaffected. Caller ID is the assigned number or a verified personal phone, and an owner or admin verifies it on "My phone"; say both options. Keep the workspace recording default ("Record outgoing calls by default" on the "Calling" tab, owners and admins) and that "Dialling speed" is for owners and admins (ENG-21319). Say in the power_dialer part\'s own "What Acquisity cannot do" line, never in the page\'s own section or lines: when Contact hours is on, the Power Dialer only calls inside them, in the person\'s own time zone (ENG-22370, ENG-25104). The "Phone numbers" facts (owners and admins add numbers on "Phone & dialling", health statuses, the daily limit, automatic numbers for new reps, when a retired number is replaced, reps asking an owner or admin) are on every workspace with phone: never put a Phone Calling condition on them or on their heading. Only the line sending people to Phone Numbers and Number Health (crm/phone-numbers) is only on workspaces where Phone Calling has been turned on (ENG-25104). Wherever you say workspace admins can add a calling list as "Team", say in the same line that everyone can add calling lists as "Personal" (ENG-22419). Say once that "Call transcripts" is off until an owner or admin turns it on: the article says it twice, but the guide says it once (ENG-24534). The "Dialling speed" page needs phone calling, not the Power Dialer: only its rule that overlapping calls count as one busy period goes in the power_dialer part (ENG-25087). ' +
      SUMMARY_HEADING_NOTE,
    onlyInPart: { power_dialer: [DIALER_ONLY_IN_CONTACT_HOURS] },
    reject: [
      SUMMARY_HEADING_IN_SECTION,
      TRANSCRIPTS_OFF_TWICE,
      PHONE_NUMBERS_GATED,
      /iMessage lines?"?[\s.(:]*(?:are\s+)?US[- ](?:numbers\s+)?only/iu,
      /US[- ]only iMessage/iu,
      /\bUS (?:numbers?|only)[^.;\n]{0,30}\bfor iMessage/iu,
      /(?<!calls and )texts? (?:are )?blocked by (?:Do not contact|do-not-contact)/iu,
      /(?:Do not contact|do-not-contact)(?:(?!STOP)[^.;\n])*\bblocks? (?:only texts|texts only)/iu,
    ],
    rejectSummary: [DIALLING_SPEED_IN_POWER_DIALER],
    require: [
      /\bassigned number\b/iu,
      /"My phone"/u,
      /"Record outgoing calls by default"/u,
      /\bowners?\b[^\n]*"Dialling speed"|"Dialling speed"[^\n]*\b(?:owners?|admins?)\b/iu,
    ],
    requireSummary: {
      cannot: CALLING_SUMMARY_LIMITS,
      who: [CALLING_LISTS_PERSONAL],
    },
    requireSummaryInPart: {
      power_dialer: { cannot: [DIALER_ONLY_IN_CONTACT_HOURS] },
      texting: { cannot: [A2P_BLOCKS_TEXTS, STOP_UNTIL_START] },
    },
    slugs: ["crm/calling-and-texting"],
  },
  {
    keepWords: 40,
    note: "Write the variable syntax with a placeholder, `{{variableName}}`, as the article does. Never write `{{name}}`: it isn't one of the 17 built-in variables, and an unknown variable blocks saving. Keep where the sign-off comes from: the job title in the AI's sign-off is the title of the person who builds the campaign, set in \"Settings\" > \"Profile\"; if they have none, it's the workspace owner's title (ENG-22419).",
    reject: [NAME_VARIABLE],
    require: [SIGN_OFF_TITLE_BUILDER, SIGN_OFF_TITLE_OWNER],
    slugs: ["cold-email-agent/concepts/personalization"],
  },
];
