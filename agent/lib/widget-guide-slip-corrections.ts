import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";
import {
  AGENT_MODE_HEADING_AS_LABEL,
  AGENT_MODE_NOTE,
  MEMBERS_SEE_NOTE,
  NOT_FOR_SALE_LABEL,
} from "./widget-guide-label-checks.js";
import {
  CHANGED_EMAIL_UNCONDITIONED,
  HIGH_VOLUME_TAB,
  LOGIN_EMAIL_NOT_SELF_SERVE,
  OFFER_READERS_ONLY,
} from "./widget-guide-narrowed-corrections.js";
import {
  AGENT_PERMISSIONS_UNSCOPED,
  AGENT_PERMISSIONS_WITHOUT_ENGINE,
  BOUNCES,
  COLD_EMAIL_TABS_NOTE,
  COLD_EMAIL_TABS_UNSCOPED,
  NEVER_ACTION_CHAT_NOTE,
  NEVER_ACTION_CHAT_UNSCOPED,
} from "./widget-guide-part-gate-checks.js";
import {
  CALLING_NOW_LAG,
  DASH_NO_NUMBERS,
  HOW_QUICKLY_NO_SETTING,
  STARTER_SKILLS_AS_EXAMPLES,
  TRY_LATER_LABEL,
} from "./widget-guide-said-once-checks.js";
import {
  APPROVALS_FOLLOW_DEFAULTS,
  DEFAULTS_ONLY_NEW_CAMPAIGNS,
  DEFAULTS_UNTIL_OWN_SETTINGS,
  HIGH_VOLUME_FIRST_STEP,
  OFFER_NEVER_MADE_UP,
  OWN_SETTINGS_KEPT,
  SIGN_OFF_WAITS,
  WHAT_GOES_WAITS,
} from "./widget-guide-thin-slips-checks.js";
import {
  BRIEF_TAB_CONDITION,
  DO_NOT_CONTACT_TO_SUPPORT,
  ONE_BULK_SEND_NOTE,
  ONE_BULK_SEND_UNSCOPED,
  ONLY_PAUSED_BLOCKS_STAGE,
  SUMMARY_HEADING_IN_SECTION,
  SUMMARY_HEADING_NOTE,
} from "./widget-guide-ticket-checks.js";

const CHAT_OWNER_ONLY =
  /\bOwners?(?: and | or |\/)Admins?\b[^.;\n]*\b(?:can['’]?t|cannot|don['’]?t|do not)\b[^.;\n]*\bopen\b/iu;
const AUTOMATIC_NUMBERS_US_ONLY =
  /\bAutomatic numbers\b(?:(?!\b(?:buy|bought|purchas|spare|reuse))[^.;,\n])*\b(?:are|is|works?)\s+(?:only\s+)?(?:(?:available|limited)\s+(?:in|to)\s+|in\s+)?(?:the\s+)?(?:US|United States)\b/iu;
const ADMINS_ONLY_ASSIGN =
  /(?<!\bowners? (?:and|or|&) )(?<!\bowners?\/)\bAdmins:?\s+(?:assign|give|hand|"Numbers")/iu;

const OWNERS_ADMINS = String.raw`\b(?:owners?|admins?)(?:\s*(?:and|or|&|\/)\s*(?:owners?|admins?))?`;
/** Owners and Admins said to set "Backup call host" once it is on, not to switch it on (ENG-24404). */
const BACKUP_HOST_SET_WHEN_ON = new RegExp(
  String.raw`\b(?:with|when|if|once|while) "?Backup call host"? (?:is |turned |switched )?on\b[^.;\n]*${OWNERS_ADMINS}\s+(?:can\s+)?(?:set|change|pick|choose|manage|configure)s?\b`,
  "iu"
);
/** Owners and Admins switch "Backup call host" on in "Settings" > "AI SDR Agent", active or passive (ENG-24404). */
const OWNERS_ADMINS_SWITCH_BACKUP_HOST_ON =
  /^(?=[^\n]*\bOwners?\b)(?=[^\n]*\bAdmins?\b)(?=[^\n]*"?Backup call host"?)(?=[^\n]*\b(?:switch|turn)(?:es|s|ed)?\s+(?:"?Backup call host"?\s+|it\s+)?on\b)(?=[^\n]*\bSettings"?\s*(?:>|→)\s*"?AI SDR Agent\b)/imu;
/** High-volume Calling itself, not a switch or button on its tab. */
const HIGH_VOLUME = String.raw`(?:it|this|the add-on|"?High-volume calling"?)(?![\w-])(?!"?\s*(?:switch|toggle|button|tab|card|section|settings?|page)\b)`;
/** Only owners and admins using the feature: reps' calls use it too. */
const ONLY_THEY_USE = String.raw`(?:\bonly\s+(?:workspace\s+)?${OWNERS_ADMINS}|${OWNERS_ADMINS}\s+only)\s+(?:can\s+)?use\s+${HIGH_VOLUME}`;

/**
 * A clause letting "Include leads already emailed in previous campaigns" bring
 * back leads still in another campaign: those must be deleted from it first,
 * and the box covers only leads already emailed (ENG-24343). A clause saying
 * the box brings back only emailed leads ("only", but not "only if" or "can
 * only be"), says what it does not do (with no "unless"), or that they must be
 * deleted (not deleted or ticked) states both rules rightly.
 */
const BOX_RIGHT_SCOPE = String.raw`\bonly\b(?! (?:be|if|when|after|by|with)\b)|\bis for\b|\beven with\b|\b(?:not|never|doesn['’]?t|won['’]?t)\b(?![^.;\n]*\bunless\b)|\bdelet\w*(?![^.;\n]*\bor (?:tick|check|turn on|select)\b)`;
const BOX_COVERS_OTHER_CAMPAIGN = new RegExp(
  String.raw`(?:^|[.;])(?=[^.;\n]*\b(?:an)?other (?:\w+ )?campaigns?\b)(?![^.;\n]*(?:${BOX_RIGHT_SCOPE}))[^.;\n]*Include leads already emailed`,
  "imu"
);

/**
 * Every email the campaign sends carrying the unsubscribe link: "each email
 * ends with", "every email the campaign sends", "ends each email with", "at the
 * end of every outgoing email" (ENG-24706).
 */
/** A word between "each" and "email" or the verb, but never the preview. */
const WORD = String.raw`(?!preview)\w+\s+`;
const SENT_EMAILS = String.raw`\b(?:each|every|all)\s+(?:${WORD}){0,3}?emails?\s+(?:${WORD}){0,4}?(?:sends?|sent|ends?|carr(?:y|ies)|includes?|gets?)\b|\bends?\s+(?:each|every|all)\s+(?:\w+\s+){0,2}?emails?\b|\bat the end of (?:each|every|all)\s+(?:\w+\s+){0,2}?emails?\b`;
const UNSUBSCRIBE_LINE = String.raw`(?=[^\n]*\bunsubscribe)`;
/**
 * The sent-email phrase in a sentence or ", and" clause that doesn't name the
 * preview before it, so "In the Sequence preview, each email ends with" doesn't
 * count (ENG-24706).
 */
const SENT_FACT = String.raw`(?:[^\n]*(?:[.;]|,\s+(?:and|but)\b))?(?:(?!\bpreview)[^.;\n])*?(?:${SENT_EMAILS})`;
const UNSUBSCRIBE_ON_SENT_EMAILS = new RegExp(
  `^${UNSUBSCRIBE_LINE}(?=${SENT_FACT})`,
  "imu"
);
/**
 * The unsubscribe link said to show in the preview only, or not in sent
 * emails, whatever else the line says (ENG-24706).
 */
const UNSUBSCRIBE_PREVIEW_ONLY = new RegExp(
  String.raw`^${UNSUBSCRIBE_LINE}[^\n]*(?:\bonly\s+(?:\w+\s+){0,3}?(?:in|on)\s+(?:the\s+)?"?(?:Sequence|preview)\b|\bpreview"?\s+only\b|\b(?:never|not|no|isn['’]?t|aren['’]?t|don['’]?t|doesn['’]?t)\s+(?:\w+\s+){0,2}?(?:sent|outgoing|delivered|real)\s+emails?\b)`,
  "imu"
);
/**
 * The link put in the "Sequence" preview with no line anywhere in the text
 * saying sent emails carry it, so it reads as preview only (ENG-24706). No `m`
 * flag: `^` is the start of the section or summary line checked, so a section
 * may say the two facts on separate lines.
 */
const UNSUBSCRIBE_PREVIEW_WITHOUT_SENT = new RegExp(
  String.raw`^(?![\s\S]*(?:^|\n)${UNSUBSCRIBE_LINE}${SENT_FACT})[\s\S]*(?:^|\n)${UNSUBSCRIBE_LINE}[^\n]*\bpreview`,
  "iu"
);

/** The page's own exceptions: set outside Acquisity, or a reply that books a meeting. */
const HAND_SET_EXCEPTION = String.raw`\boutside\b|\b(?:in|from) another tool\b|\bonly\b[^.;\n]*\bmeeting\b|\breply that books\b`;

/** A reply said to change a status, never with a negation before the verb. */
const CHANGES = String.raw`\b(?:can|may|will|could)\s+(?:still\s+|also\s+)?(?:be\s+)?(?:changed?|overrid(?:e|den)|overwrit(?:e|ten)|replaced?|updated?)\b|(?<!\b(?:never|not|no longer|n['’]t)\s)\b(?:changes|overrides|overwrites|replaces|updates)\b`;

/**
 * A clause letting a new reply change a hand-set Interested or Not interested
 * without "outside Acquisity": interest set in the AI SDR inbox stops the AI
 * SDR changing the status (ENG-25019).
 */
const REPLY_CHANGES_ANY_HAND_SET = new RegExp(
  String.raw`(?:^|[.;])(?![^.;\n]*(?:${HAND_SET_EXCEPTION}))(?=[^.;\n]*\brepl(?:y|ies)\b)(?=[^.;\n]*(?:${CHANGES}))[^.;\n]*\b(?:by hand|manually|hand-set)\b`,
  "imu"
);

/**
 * Outcomes as a per-team list: outcome names are the workspace's, and only a
 * calling list's choice, order and follow-ups are per team (ENG-24353).
 */
const OUTCOMES_PER_TEAM =
  /\bOutcomes (?:are|get) (?:set|chosen|managed|named) per team\b/iu;

/**
 * "Only I found a bug sends a bug report" without its scope, the support chat:
 * the Acquisity Agent sends bug reports too (ENG-22187).
 */
const BUG_REPORT_UNSCOPED =
  /(?:^|[.;])(?![^.;\n]*\bsupport chat\b)(?=[^.;\n]*\bonly\b)(?=[^.;\n]*I found a bug)[^.;\n]*\bbug report/imu;
/** "Feedback" is in the account menu, not the sidebar (ENG-22187). */
const SUPPORT_SIDEBAR_FEEDBACK = /\bFeedback"?\s+in the (?:left )?sidebar\b/iu;
/**
 * "The AI answers, so ask for a person" reads as a must (ENG-22187). Only that
 * wording is refused: true lines say "need to ask for a person" in many ways.
 */
const SO_ASK_FOR_PERSON = /\banswers?,? so ask for a person\b/iu;

/**
 * The Acquisity Brain parts that sit in the page's acquisity_agent gate, off
 * for most workspaces (ENG-23163). A summary line naming one of them must keep
 * its condition, since elsewhere every role opens the Brain and saves changes.
 * Case-sensitive, so the tab names don't match "your business" in a sentence.
 */
const BRAIN_AGENT_LAYOUT = String.raw`\b(?:Your business|(?<!How you write"?,? on "?)Just you|Just for you|Waiting for you|Let your own AI|Details|(?:three )?[Tt]abs?|connected AI|couldn['’]?t answer|older (?:cold email )?setup|(?:business )?mailbox|Teach Acquisity|Custom memories)\b`;
const BRAIN_CONDITION = String.raw`[^\n]*(?:\b[Ww]here\b[^\n]{0,60}?\bturned on\b|\bAcquisity Agent layout\b|\b[Ww]ith(?:out)? the Acquisity Agent,)`;
/**
 * Other Brain parts in the acquisity_agent gate that a limit names: "Generate
 * with Acquisity", every draft, "Show and episode links", what you paste from
 * your own AI, the mailbox read, API memories, the duplicate check,
 * suggestions, "Use when" rules, answering a lead's question and the nightly
 * campaign lessons (ENG-24974). The copied knowledge base is described
 * outside the gate too, so it isn't here.
 */
const BRAIN_GATED_LIMIT = String.raw`\b(?:Generate with Acquisity|[Dd]raft(?:s|ed|ing)?|Show and episode links|own AI|[Pp]asted?|90 days|through the API|duplicate check|[Ss]uggest(?:ed|ions?)|Replace the old one|same memory|rule memor(?:y|ies)|Use when|Don['’]t answer this|[Nn]ightly|[Oo]ffers? and angles?|learn\w*[- ]automatically)\b`;
/** The one draft outside the gate: a draft campaign made through the public API. */
const PUBLIC_API = String.raw`[^\n]*\bpublic API\b`;
/**
 * "How you write" said to come with the Acquisity Agent layout: it sits on
 * "Just you" but has its own gate, the brain_sent_mail_style part
 * (ENG-25702), so the "Just you" it is on needs no Agent condition either.
 */
const HOW_YOU_WRITE_AGENT_GATED =
  /^(?=[^\n]*\bHow you write\b)[^\n]*\b(?:[Ww]here\b[^\n]{0,60}?\bturned on|Acquisity Agent)\b/u;

/**
 * Members said to "still" save changes beside an Owners and Admins limit,
 * without naming both "Details" and "Just you" (ENG-22419).
 */
const MEMBERS_STILL_SAVE_UNNAMED =
  /^(?!(?=[^\n]*\bDetails\b)(?=[^\n]*\bJust you\b))(?=[^\n]*\b(?:only|limited)\b[^\n]*\bOwners\b)[^\n]*\bMembers\b[^.;\n]*\bstill\b[^.;\n]*\bsaves? changes\b/imu;

/** The agent said never to pause a campaign itself, without Agent mode's bounce pause (ENG-22419). */
const NEVER_PAUSES_ITSELF =
  /^(?![^\n]*\b(?:Agent mode|bounce)\b)[^\n]*\b(?:doesn['’]?t|does not|never|won['’]?t|will not) pauses?\b[^.;\n]*\b(?:by itself|on its own)\b/iu;

/**
 * The page's no-pause rule for workspaces without Agent mode, which a line
 * refused for joining Agent mode's bounce pause to it would drop (ENG-25686).
 */
const NO_PAUSE_WITHOUT_AGENT_MODE =
  /\bwithout Agent mode\b[^\n]*\b(?:doesn['’]?t|does not|never|won['’]?t|will not) pauses?\b/iu;

/** "Show 7 actions" said with its count varying by group (ENG-22419). */
const SHOW_GROUP_ACTIONS =
  /\bhowever many\b|\b(?:each|a|the) group['’]s (?:own )?(?:count|number)\b/iu;

/**
 * A line about the kind of campaign or an agent-built campaign's start that
 * drops the Agent mode version it belongs to (ENG-22370).
 */
const AGENT_MODE_ONLY =
  /^(?![^\n]*\bAgent mode\b)[^\n]*(?:\bKind of campaign\b|\bagent-built\b|\bcampaigns? the agent builds\b)/iu;

/**
 * Direct campaigns said to have no standard answers, where they come with
 * them ("Answered for you") and lack only the "Only you can answer these"
 * card (ENG-22079, Foreman#648's summary line). Judged within one clause, so
 * "no card to fill in; they still come with standard answers" passes.
 */
const DIRECT_NO_STANDARD_ANSWERS =
  /^(?![^\n]*Only you can answer these)[^\n]*\bdirect\b[^.;:,\n]*\b(?:no|without|don['’]?t (?:have|get|come with)|doesn['’]?t (?:have|get|come with))\b[^.;:,\n]*\bstandard answers?\b/iu;

/**
 * Unsaved brief edits said to be lost when a line is checked, where the check
 * buttons only wait until the brief is saved (ENG-22079, Foreman#442).
 * "Edits aren't lost" says the opposite, so it passes.
 */
const UNSAVED_EDITS_LOST =
  /\b(?:unsaved|edits?|changes?)\b[^.;\n]*(?:(?<!(?:\bnot|\bnever|n['’]t)(?:\s+be)?\s+)\b(?:lost|thrown away|wiped)\b|\b(?:not|n['’]t) (?:be )?kept\b)/iu;

/**
 * The price hand-over without its condition: the thread passes to you only
 * when the Knowledge Base has no answer (ENG-22079, Cubic on Foreman#442).
 * The condition is about the answer, so "If you haven't checked a price"
 * doesn't count.
 */
const HANDOVER_CONDITION = String.raw`(?:\b(?:isn['’]?t|is not|aren['’]?t|not)\s+(?:there|in (?:it|the Knowledge Base|your Knowledge Base))\b|\bno answer\b|\black\w*\b|\bmissing\b|\b(?:doesn['’]?t|does not) (?:have|cover|answer|know)\b|\b(?:can['’]?t|cannot) (?:find|answer)\b)`;
const PRICE_HANDOVER_UNCONDITIONED = new RegExp(
  String.raw`^(?=[^\n]*\bpric)(?=[^\n]*\bknowledge base\b)(?=[^\n]*\b(?:pass|hand)\w*\b[^\n]*\byou\b)(?![^\n]*${HANDOVER_CONDITION})`,
  "iu"
);

/**
 * The "On phone calls" card's AI phone calls condition: the Help Centre now
 * puts the card in an ai_sdr_voice_calls part, whose lines are read as
 * opening with it (ENG-25111), so a line may also open with the condition.
 */
const ON_PHONE_CALLS_CONDITION =
  /"On phone calls"[^\n]*\b(?:only|if|when)\b[^\n]*\bAI phone calls\b|^[ \t]*(?:(?:[-*]|\d+\.)[ \t]*)?(?:only|if)\b[^\n]*\bAI phone calls\b[^\n]*"On phone calls"/imu;

/**
 * The Campaign brief facts a customer asks the widget about that the guide
 * left out (ENG-21934). A fact counts only when its words share one line, so
 * the "Edit" then "Save and use" step, a fee line naming workspace knowledge
 * or the Google reviews step in "When they say yes" doesn't pass.
 */
const CAMPAIGN_BRIEF_FACTS = [
  /\b(?:still|also) uses?\b[^\n]*\bworkspace knowledge\b|\bworkspace knowledge\b[^\n]*\b(?:still|too|as well)\b|\b(?:adds? to|on top of|(?:doesn['’]?t|does not|not) replace)\b[^\n]*\bworkspace knowledge\b/iu,
  /^(?=[^\n]*(?:\bunsaved\b|\bhaven['’]?t saved\b|\bnot saved\b|\bsave\b(?! and use)))(?=[^\n]*\bcheck)(?=[^\n]*\b(?:wait|first|before|then|until)\b)/imu,
  /^(?=[^\n]*"What we offer")(?=[^\n]*(?:\bcheck|Looks right))/imu,
  /^(?=[^\n]*"Never say")(?=[^\n]*(?:\bcheck|Looks right|\bnever promise\b))/imu,
  new RegExp(
    String.raw`^(?=[^\n]*\bpric)(?=[^\n]*\bknowledge base\b)(?=[^\n]*(?:\b(?:thread|conversation)\b|\b(?:pass|hand)\w*)[^\n]*\byou\b)(?=[^\n]*${HANDOVER_CONDITION})`,
    "imu"
  ),
  /"What it knows"[^\n]*(?:"What we offer"|\boffer\b|\bProof\b|\bWho they are\b)/iu,
  /"Rules for this campaign"[^\n]*(?:\bPromises\b|"Never say"|\bQuestions we can['’]?t answer\b)/iu,
  /^(?![^\n]*\bGoogle reviews\b)(?=[^\n]*"When they say yes")(?=[^\n]*\bnext step\b)/imu,
  ON_PHONE_CALLS_CONDITION,
  /"On phone calls"[^\n]*\b(?:ask|stress)\b/iu,
];

/** The settings page's labels a regeneration dropped (ENG-24518). */
const SETTINGS_LABELS = [
  /Your guarantee/u,
  /Other customers you can name/u,
  /\bBlocked\b/u,
  /\bOriginal\b/u,
  /Keep edits and refresh version/u,
  /Discard edits/u,
  /Waiting for you/u,
];

/**
 * "Business admins/owners" with no "ChatGPT" before it, which a customer reads
 * as their Acquisity role (ENG-24590). "Business" is matched capitalised, so
 * "small business owners" is left alone.
 */
const BARE_BUSINESS_ADMINS =
  /(?<!\bChatGPT(?:['’]s)?\s+)\bBusiness\s+(?:[Aa]dmins?|[Oo]wners?)\b/u;
/** Every word on one line, in any order. */
const ON_ONE_LINE = (...words: string[]) =>
  new RegExp(`^${words.map((w) => `(?=[^\\n]*\\b${w})`).join("")}`, "imu");

/**
 * Corrections for the Help Centre facts the guide reviews from 29 Nov to
 * 4 Dec 2026 (ENG-23810's sub-issues) and later ones found dropped or garbled.
 * Each has a note, and a check only where one can catch the wrong claim alone.
 */
/**
 * Client members said to see "Not called" for calls, where they see each
 * call's outcome and summary, and "Not called" without the reason for a call
 * not placed for a workspace reason (ENG-23024).
 */
const CLIENT_CALLS_NOT_CALLED = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:when|if|unless|wasn[’']?t placed|not placed|isn[’']?t placed|credits?|billing|reason)\b)` +
    IN_CLAUSE(String.raw`\bclients?\b`) +
    IN_CLAUSE(String.raw`\bNot called\b`),
  "imu"
);

/**
 * "Not called" said to show only for a workspace reason: Client members see it
 * on every call that wasn't placed, and only the reason is hidden when it is
 * about the workspace (ENG-25114).
 */
const NOT_CALLED_ONLY_FOR_WORKSPACE_REASON =
  /\bNot called"?,?\s+only (?:when|if)\b|\bonly see\b[^.;\n]*\bNot called\b/iu;
/**
 * The reason, not "Not called", is what Client members don't see, said on the
 * same line as "without the reason" or "the reason is hidden" (ENG-25114).
 */
const NOT_CALLED_WITHOUT_REASON =
  /^(?=[^\n]*\bNot called\b)(?=[^\n]*(?:\bwithout (?:the|its|a|any) reason\b|\breason (?:is |stays )?(?:hidden|not shown)\b))/imu;

/**
 * The page's Numbers tab steps, all of them, repeated in a summary line for
 * one of its gated parts, which reads as if only that feature's workspaces
 * had them (ENG-25114). A part's own line naming one step is kept.
 */
const NUMBERS_STEPS_IN_PART =
  /^(?=[^\n]*\bReassign member\b)(?=[^\n]*\bHand over\b)[^\n]*\{crm\/calling-from-your-own-number@/iu;

/** A run's own words, not the article's: "Select all is not the issue" (ENG-25114). */
const NOT_THE_ISSUE = /\b(?:is|are)(?:n['’]t| not) the (?:issue|problem)\b/iu;

/**
 * The Brain said to be off for an account, from a sentence the Help Centre
 * dropped at Acquisity 3a127620b88c: every Cold Email Agent workspace has it
 * (ENG-25146).
 */
const BRAIN_NOT_TURNED_ON =
  /\b(?:isn['’]?t|is not|not)(?: yet)? turned on for (?:your|the|this) (?:account|workspace)\b/iu;

/**
 * A People summary line naming the Acquisity Agent without where it's turned
 * on: the page gates its territory request in acquisity_agent, a version
 * feature, so the fact stays in the page and the line reaches every workspace
 * (ENG-25660).
 */
const AGENT_WITHOUT_CONDITION =
  /^(?![^\n]*\bAcquisity Agent (?:has been |is )?turned on\b)[^\n]*\bAcquisity Agent\b/iu;

/**
 * "Settings" > "Onboarding" or "Settings" > "Reset onboarding": the Onboarding
 * section is on "Settings" > "General" (ENG-25660).
 */
const SETTINGS_ONBOARDING_PAGE =
  /"?Settings"?\s*(?:>|→)\s*"?(?:Onboarding|Reset onboarding)\b/iu;

/**
 * "Only" the listed changes wait for "Save changes": on workspaces with the
 * Cold Email Engine "What goes in your emails" waits too (ENG-25660). An
 * "only" closing a bracket, as in "(Cold Email Engine only)", scopes a
 * feature, so it doesn't count: Foreman#839's and #845's summary retries
 * wrote the right line that way and this refused it (ENG-25718).
 */
const ONLY_THESE_WAIT =
  /\bonly\b(?!\s*\))(?!\s+(?:on\s+)?(?:workspaces?|where)\b)[^\n]*\b(?:needs?|wait\w*)\b[^\n]*\bSave changes\b/iu;

/**
 * "Never picks another teammate" without "automatically": the "Call host" is
 * tried when the salesperson can't take bookings (ENG-25660).
 */
const NEVER_PICKS_TEAMMATE =
  /\bnever picks? another teammate\b(?! automatically)/iu;

/**
 * A sentence tying a plan to API access or reply syncing, in one clause, that
 * doesn't say it's the plan on the workspace's own sending account: read alone
 * it says Acquisity's free plan has no API access (ENG-25694).
 */
const SENDING_PLAN_UNSCOPED =
  /(?:^|[.;])(?![^.;\n]*\bsending (?:account|connection)s?\b)[^.;\n]*?(?:\bplans?\b[^.;,\n]*\b(?:API access|reply sync)|\b(?:API access|reply sync)[^.;,\n]*\bplans?\b)/iu;

export const HELP_CENTRE_SLIP_CORRECTIONS: GuideCorrection[] = [
  {
    path: '"Chat" in the "Home" / "Chat" toggle at the top of the left sidebar',
    slugs: ["ai-consultant/acquisity-agent/answer-cards"],
  },
  {
    note: "Memories need Acquisity Brain, which comes with the Cold Email Agent: without it the agent saves no memories. Say so. Keep the recorded-calls lessons: a lesson is a pattern across many calls, never quotes a call and never names a person or company, and each rep can turn this off for their own calls.",
    require: [
      /\bCold Email Agent\b/iu,
      /\bnever quotes\b|\bturn (?:this|it) off\b/iu,
    ],
    slugs: ["ai-consultant/acquisity-agent/memories"],
  },
  {
    note: 'A draft whose words and numbers aren\'t in its source isn\'t saved, except a "Tone of voice" draft, which may reword its source: only its numbers and any currency beside them must be there. A summary line about drafts and their source says that exception. A draft campaign made through the public API needs only who you sell to and what you sell, not your job title: say so next to the job-title rule. AI SDR replies never sign with your job title; the owner\'s title is used only to name them as the host of a call. Never call that an exception to signing. Only the three tabs, "Waiting for you", "Let your own AI fill this in", memories and drafts belong to the Acquisity Agent layout; "Proof and how you sound" and "How it books calls" are each turned on separately, so never put them under the Acquisity Agent layout. Most workspaces don\'t have that layout, and there Owners, Admins and Members all open the Brain and save changes, so start every role line about one of its parts (the tabs, "Your business", "Just you", "Waiting for you", "Let your own AI fill this in", the connected AI, the AI SDR\'s unanswered questions, mailbox drafts, the older-setup draft) with "Where turned on", and when you say everyone sees and edits the same Brain, say in the same line that with the Acquisity Agent layout only "Your business" is limited to Owners and Admins: never suggest Members lose the right to edit the Brain on workspaces with the Acquisity Agent, since Owners, Admins and Members all open it and save changes (ENG-24353). The older-setup draft runs only if the workspace finished the older cold email setup and its Brain is still empty. The AI SDR\'s unanswered questions also show in "Teach Acquisity about your business", not only when you ask the Acquisity Agent. What you paste from your own AI waits as suggestions, but what a connected AI saves goes into "Your business" right away. The AI SDR knowledge base parts copied in are knowledge, not rules, even when one says "never"; a memory written as a rule, such as "Never offer discounts", is a rule to the AI SDR, and a "Use when" line makes a memory a rule only when it tells an agent what to do. Never write that only the copied parts are knowledge (ENG-24397). Beside the "Your business" limit, name what Members can save: "Details" and their own "Just you" memories, never a bare "Members still save changes" (ENG-22419). Everything else on the page above "Who Has It" is in the Acquisity Agent layout too: "Generate with Acquisity", every Brain draft (its own, the first set from setup, the older-setup draft and mailbox drafts), "Show and episode links", what you paste from your own AI, the 90-day mailbox read, memories added through the API, the duplicate check, suggestions, "Use when" rules, answering a question a lead asked, and the nightly campaign suggestions and lessons. Start every "What Acquisity cannot do" line about any of them with "Where turned on", including what drafts never include (ENG-24974). "How you write" is not in the Acquisity Agent layout: it has its own switch, so it is only in the brain_sent_mail_style part. Never write "Where turned on" or the Acquisity Agent on a line about it (ENG-25702). Keep, as a "What Acquisity cannot do" line opening "Only on workspaces where Cold Email Engine has been turned on", that without what you sell saved the cold email agent tops up and fixes your campaigns but never makes an offer up (ENG-25714).',
    reject: [
      MEMBERS_STILL_SAVE_UNNAMED,
      /\bonly (?:these|the|copied|AI SDR)\b[^.;\n]*\bknowledge,? not rules\b/iu,
    ],
    rejectSummary: [
      /^(?![^\n]*\bTone of voice\b)[^\n]*\bwords and numbers\b[^\n]*\b(?:isn['’]?t|is not|not|never) saved\b/iu,
      /\bdon['’]?t sign with\b[^\n]*\bexcept(?:ion)?\b/iu,
      new RegExp(
        String.raw`^(?!${BRAIN_CONDITION})[^\n]*\bedits? the same\b`,
        "iu"
      ),
      /^(?![^\n]*\bknowledge[- ]base\b)[^\n]*\bmemor(?:y|ies)\b[^\n]*\bknowledge,? not rules\b/iu,
      /^(?![^\n]*\b(?:past(?:e|ed|ing)|connected)\b)[^\n]*\bown AI\b[^\n]*\bnever\b[^\n]*\bstraight into use\b/iu,
      BRAIN_NOT_TURNED_ON,
      HOW_YOU_WRITE_AGENT_GATED,
      new RegExp(
        String.raw`^(?!${BRAIN_CONDITION})(?!${PUBLIC_API})[^\n]*(?:${BRAIN_AGENT_LAYOUT}|${BRAIN_GATED_LIMIT})`,
        "u"
      ),
    ],
    requireSummary: {
      cannot: [
        /\bpublic API\b[^\n]*\bneeds only\b/iu,
        new RegExp(
          String.raw`^(?=${BRAIN_CONDITION})[^\n]*\bGenerate with Acquisity\b`,
          "mu"
        ),
        new RegExp(
          String.raw`^(?=${BRAIN_CONDITION})[^\n]*\b[Dd]rafts never include\b`,
          "mu"
        ),
      ],
      who: [
        new RegExp(
          String.raw`^(?=${BRAIN_CONDITION})(?=[^\n]*\bYour business\b)[^\n]*\bMembers\b`,
          "mu"
        ),
      ],
    },
    requireSummaryInPart: {
      cold_email_engine: { cannot: [OFFER_NEVER_MADE_UP] },
    },
    slugs: ["workspace-settings/acquisity-brain"],
  },
  {
    keepWords: 60,
    note: 'This page is the "Cold email" tab of "Settings" > "Acquisity Agent", and the blocklist is its "Blocklist" tab. Only on workspaces where the Acquisity Agent has been turned on, the same settings are also on that page\'s "Permissions" tab, on its "On your campaigns" tab; its "Everywhere" tab sets one preset for your campaigns and your chats together, with an "Undo". Those lines sit inside the page\'s Cold Email Engine part too, so the same settings are there only where Cold Email Engine and the Acquisity Agent are both turned on: say both on every line naming "Permissions", "Everywhere" or "On your campaigns" (ENG-25104, ENG-26088, ENG-26189). Keep these as "What Acquisity cannot do" lines: "Email sending" shows only for workspaces that send through, or can connect, their own sending account; custom speed thresholds and edits to "How your emails sign off" need "Save changes" on every workspace, so never say "only" those need it (ENG-25660), and on its own line "Only on workspaces where Cold Email Engine has been turned on, changes in "What goes in your emails" wait for "Save changes" too" (ENG-25718); "Sending schedule" keeps at least one day and needs the end time after the start; with "Agent mode", "Kind of campaign" keeps one kind on. A workspace on the newer agent sees "Agent mode" instead of "Agent automation" and "Approvals". "How your emails sign off" (job title, company and extra lines under the inbox\'s name) shows only when some inboxes are new rather than pre-warmed, and applies only to new campaigns: emails already written keep their sign-off. "Kind of campaign", and an agent-built campaign starting only once the AI SDR knows it, are only on the Agent mode version of the page: say "Agent mode" on every line about either. Keep these labels by name: "Your guarantee", "Other customers you can name", "Blocked", "Original", "Keep edits and refresh version", "Discard edits" and "Waiting for you". "Ask first" is the recommended choice for each of the other three actions, "Add more leads", "Start new campaigns" and "Pause underperforming campaigns", not only the last: say "others Ask first". Custom thresholds save with "Save changes" or by pressing Enter in either box (ENG-24518). "The agent does not pause a campaign by itself" is only without Agent mode: say "without Agent mode" on every no-pause line. The 8% bounce pause, its bounce alert and every other bounce fact are only in Agent mode: write them only in the cold_email_engine part and on lines citing only that part, never in the page\'s own section or on a no-pause line (ENG-25686). "Show 7 actions" is "or however many a group has": say so. The name under the sign-off is always the name of the inbox that sends the email (ENG-22419). Never say changes to these defaults affect only campaigns created afterward: a campaign follows them until it has settings of its own, and even then its "Run automatically" and "Ask first" choices keep following them until that campaign\'s settings are saved (ENG-26245).',
    onlyInPart: { cold_email_engine: [BOUNCES] },
    partPaths: {
      big_daddy_agent:
        'open the Cold Email Agent\'s activity page, then select "Email templates"',
    },
    // Every workspace has this page; "Agent mode" is only a section of it on
    // Cold Email Engine workspaces (ENG-25714).
    path: '"Settings" > "Acquisity Agent" > "Cold email"',
    reject: [AGENT_PERMISSIONS_UNSCOPED, AGENT_PERMISSIONS_WITHOUT_ENGINE],
    rejectSummary: [
      AGENT_MODE_ONLY,
      DEFAULTS_ONLY_NEW_CAMPAIGNS,
      NEVER_PAUSES_ITSELF,
      ONLY_THESE_WAIT,
    ],
    require: [
      /"On your campaigns"/u,
      /"Everywhere"/u,
      /How your emails sign off/u,
      ...SETTINGS_LABELS,
      /\bAsk first\b[^.;\n]*\b(?:other three|others|all three|the rest)\b|\b(?:other three|others|all three|the rest)\b[^.;\n]*\bAsk first\b/iu,
      SHOW_GROUP_ACTIONS,
      /\b(?:press(?:ing)?|hit(?:ting)?) Enter\b[^.;\n]*\b(?:save|apply)|\b(?:save|apply)\w*\b[^.;\n]*\b(?:press(?:ing)?|hit(?:ting)?) Enter\b|\bEnter\b[^.;\n]*\b(?:saves|applies)\b/iu,
    ],
    requireSummary: {
      cannot: [
        /\bEmail sending\b/iu,
        NO_PAUSE_WITHOUT_AGENT_MODE,
        SIGN_OFF_WAITS,
      ],
    },
    requireSummaryInPart: { cold_email_engine: { cannot: [WHAT_GOES_WAITS] } },
    slugs: ["cold-email-agent/settings"],
  },
  {
    note: 'The weekly test is switched on for you: by default it runs every Monday at 09:00 Dubai time, and you can change the days, time and time zone. It sends to real work addresses at Google and Microsoft; personal Gmail addresses aren\'t used in the weekly test. Say "by default" and the recipients.',
    require: [/\bby default\b/iu, /\bGoogle\b[^.;\n]*\bMicrosoft\b/iu],
    slugs: ["cold-email-agent/deliverability"],
  },
  {
    note: `Unused time isn't credited: a domain you stop renewing keeps sending until its renewal date, and an inbox that stops part-way through a month isn't charged less for that month. Say both as plain lines of the section, and in the summary as a "What Acquisity cannot do" line. ${SUMMARY_HEADING_NOTE}`,
    reject: [SUMMARY_HEADING_IN_SECTION],
    require: [/\bunused\b/iu],
    slugs: ["cold-email-agent/settings/billing"],
  },
  {
    keepWords: 30,
    note: "Start with the callout: a workspace that sends through its own sending account follows the other article, not this one. Keep the last step: if you are blocked and can't safely clear space, ask for a person in the support chat.",
    require: [
      /\bown sending account\b/iu,
      /\bask for a person\b|\bsupport chat\b/iu,
    ],
    slugs: [
      "cold-email-agent/faq/campaigns/why-did-my-campaign-stall-at-200-emails",
    ],
  },
  {
    note: "Write the automatic limit as full sentences: inboxes ramp up after initial warmup; a campaign with few leads left gets just what it needs today and the rest is shared; if we can't tell how many emails a campaign needs today, it keeps an even share.",
    reject: [/\bget need\b/iu],
    require: [
      /\bafter (?:the )?(?:initial )?warm-?up\b/iu,
      /\b(?:can['’]?t|cannot) (?:tell|work out)\b|\bsame day as (?:the|its) first\b/iu,
    ],
    slugs: [
      "cold-email-agent/faq/email-accounts/how-do-i-distribute-volume-across-multiple-inboxes-and-campaigns",
    ],
  },
  {
    keepWords: 245,
    note: 'Say on the first line that every workspace has the "Campaign brief" tab unless campaign briefs or the AI SDR have been turned off for it. Keep the standard answers part: the podcast brief asks for the show name, link and host; the interview brief asks who runs it, what it\'s for, what people get and whether it\'s free; direct offer campaigns come with standard answers too and only lack the "Only you can answer these" card, so name that card whenever you say direct campaigns lack one. Keep "Only you can answer these", that the fee answer is "Free" by default, and the "Don\'t use this line" and "Use it again" buttons. The brief is this campaign\'s: say "this campaign\'s replies". Its limits: prices, guarantees and "never promise" lines aren\'t used until checked; "On phone calls" is shown only if your workspace has AI phone calls. When a changed line is word for word in other campaigns\' briefs, "Update all" ("Update it" with one campaign) or "Only this campaign". The Google reviews check: in "When they say yes" pick "Make something for them", then "Set up the Google reviews check workflow", then "Publish"; when the report ends on a call, set "Booking on the page" in the "Publish Report" step to "Show open times". A past version also dropped these, so keep each on its own line: the AI SDR still uses your workspace knowledge, and the brief adds what\'s true for this campaign only; if you changed the brief and haven\'t saved it, the check buttons wait, so save first, then check the lines; a checked price or guarantee goes into "What we offer", and a checked "never promise" line into "Never say"; until you check a price, the AI SDR answers price questions from your Knowledge Base, or passes the thread to you if the answer isn\'t there. Keep what each card holds, one line per card: "What it knows" ("What we offer", "Who they are and how to talk to them", "Proof they can mention"), "Rules for this campaign" ("Promises the emails made", "Never say", "Questions we can\'t answer"), "When they say yes" (the next step, then a call or a link, with prices under "Pricing guidance"), and "On phone calls" (only if the workspace has AI phone calls: what to ask or stress on a call; email replies don\'t read it). Never say unsaved edits are lost: the check buttons only wait until the brief is saved. Whenever you say price questions pass to the user, say it is only when the Knowledge Base has no answer.',
    partConditions: {
      ai_sdr_voice_calls: {
        checks: [ON_PHONE_CALLS_CONDITION],
        says: "Only if your workspace has AI phone calls",
      },
    },
    reject: [UNSAVED_EDITS_LOST],
    rejectSummary: [DIRECT_NO_STANDARD_ANSWERS, PRICE_HANDOVER_UNCONDITIONED],
    require: [
      BRIEF_TAB_CONDITION,
      /Publish Report/u,
      /\bGoogle reviews\b/u,
      /Only you can answer these/u,
      /\bFree\b[^\n]*\bby default\b|\bby default\b[^\n]*\bFree\b/u,
      ...CAMPAIGN_BRIEF_FACTS,
    ],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/campaign-brief"],
  },
  {
    note: 'The AI SDR doesn\'t tell a guest it\'s free unless "Guests never pay" is on or your knowledge base says so; the podcast brief\'s "Free" default counts as saying so. "Always invite" changes future bookings and replacement invitations. "Backup call host" is a switch, not a person. "Guests never pay" is under "Show advanced settings": say so on the line that turns it on, not only in a heading, and say "Show advanced settings" is at the bottom of the page (ENG-24674).',
    rejectSummary: [
      /^(?![^\n]*\bpodcast)[^\n]*\bnever tells?\b[^\n]*\bguest[^\n]*\bfree\b/iu,
    ],
    require: [
      /Show advanced settings[^\n]*Guests never pay|Guests never pay[^\n]*Show advanced settings/u,
      /\bShow advanced settings\b[^\n]*\bbottom\b|\bbottom\b[^\n]*\bShow advanced settings\b/u,
    ],
    slugs: ["ai-sdr/settings"],
  },
  {
    note: 'Write the section as "- " bullets. A picture goes in "Follow-up 1" or "Follow-up 2": say you pick which.',
    require: [/\bpicture\b[^\n]*\bFollow-up [12]\b/iu, /^- /mu],
    slugs: ["ai-sdr/follow-up-resources"],
  },
  {
    keepWords: 50,
    note: '"Business notes" needs at least: company basics, who you help, a pricing ballpark, a timeline, 3 to 5 objection responses and escalation rules. Keep the first-week check the article gives.',
    require: [/\bobjection/iu, /\bfirst week\b/iu],
    slugs: ["ai-sdr/faq/configuration/how-do-i-set-up-the-ai-sdr-from-scratch"],
  },
  {
    note: 'Only the person who started a chat can rename or delete it; that needs no confirmation, and "Delete chat" shows a message with "Undo", which brings the chat back: say "Undo" (ENG-24353). Confirming is about a change the agent asks to make: only the person who asked for it confirms it. Keep the two rules on separate lines. Chats are "Personal" by default: only the person who started a chat can open it, even from a link, and Owners and Admins can\'t open it either, until an Owner or Admin switches "Chat sharing" to "Shared with your team".',
    rejectSummary: [
      /\b(?:renam|delet)[^\n]*?(?<!\b(?:no|not|without)\s(?:\w+\s)?)\bconfirm|(?<!\b(?:no|not|without)\s(?:\w+\s)?)\bconfirm[^\n]*\b(?:renam|delet)/iu,
    ],
    require: [CHAT_OWNER_ONLY],
    slugs: ["ai-consultant/acquisity-agent/chats"],
  },
  {
    keepWords: 40,
    note: 'Keep: "Add task" at the top of the page; "Today" follows your own time zone; if your role lets you see your team, a picker at the top opens one teammate\'s day. "Calling now" lists each rep who has the Power Dialer open, for owners and admins. Keep the "Action queue" row: priority follow-ups, such as someone who just bought or a call to confirm. Outcome names are shared by the whole workspace, and teams don\'t get their own; only which outcomes a calling list shows, their order and what happens after each are set per team in "Settings" > "Calling". Never say outcomes are set per team (ENG-24353). Keep a "What Acquisity cannot do" line saying conversations and meetings booked in "Calling now" come from Floor Command and can be about 10 minutes behind, and a dash means Floor Command has no numbers for that person (ENG-26189).',
    reject: [OUTCOMES_PER_TEAM],
    require: [/\bAdd task\b/u, /\btime zone\b/iu, /\bAction queue\b/u],
    requireSummaryInPart: {
      power_dialer: { cannot: [CALLING_NOW_LAG, DASH_NO_NUMBERS] },
    },
    slugs: ["crm/my-day"],
  },
  {
    note: 'Owners and admins both give reps numbers on the "Numbers" tab: "Assign member", "Reassign member" when the number already has a member, or "Hand over" when that member has left. Never say only admins do. Those steps are on every workspace: say them only under the page, never in a summary line for its Power Dialer or texting part (ENG-25114).',
    path: 'Reps see their number by clicking the phone button to open the phone panel. Owners and admins: click your workspace name in the top-left corner, then "Settings", then "Phone & dialling" under "CRM", then the "Numbers" tab.',
    reject: [ADMINS_ONLY_ASSIGN],
    rejectSummary: [ADMINS_ONLY_ASSIGN, NUMBERS_STEPS_IN_PART],
    require: [/Reassign member/u, /Hand over/u],
    slugs: ["crm/calling-from-your-own-number"],
  },
  {
    note: 'A Do not contact entry is a real opt-out: leave the contact on the list unless you added them by mistake, and only then remove them. Setting the stage works while the AI SDR is off for the thread, so there is no need to turn the AI SDR back on first and no step to click "Turn off AI SDR" again afterwards: never add either.',
    require: [/\bmistake\b/iu],
    slugs: ["ai-sdr/faq/inbox-replies/how-do-i-manually-mark-a-call-as-booked"],
  },
  {
    note: 'The article\'s two rules are separate. Leads still in another existing campaign (any status) are skipped until you delete them from that campaign\'s "Leads" tab; no box brings them back. "Include leads already emailed in previous campaigns" brings back only leads already emailed. Never say the box lets you re-upload leads that are in another campaign: keep the two rules in separate sentences.',
    rejectSummary: [BOX_COVERS_OTHER_CAMPAIGN],
    slugs: [
      "cold-email-agent/faq/lead-search/why-cant-i-re-upload-leads-that-were-in-a-deleted-campaign",
    ],
  },
  {
    keepWords: 40,
    note: 'Members can connect too: only copying the address from "API Keys" is for Owners and Admins, so a Member gets it from one of them. At sign-in you choose one workspace or "All my workspaces". Who adds Acquisity in ChatGPT is set by the ChatGPT plan, not the Acquisity role: on Business only the ChatGPT workspace\'s admins and owners can add it, and on Enterprise or Edu a ChatGPT admin can give a person permission. Say both, and never "Business admins/owners" without "ChatGPT" (ENG-24590). Keep what happens to long jobs the assistant started: they keep running while it stays connected, except changes to comments and to email or text templates, which are refused once the hourly access they were queued with runs out unless the assistant renews it; disconnecting stops most of them before their next step; deleting all of a campaign\'s leads from the sending platform finishes once it has started.',
    reject: [BARE_BUSINESS_ADMINS],
    require: [
      /All my workspaces/u,
      ON_ONE_LINE("(?:Enterprise|Edu)\\b", "permission\\b"),
      ON_ONE_LINE("disconnect", "most\\b"),
      ON_ONE_LINE("delet", "leads\\b", "finish"),
    ],
    slugs: ["ai-consultant/acquisity-agent/connect-claude-or-chatgpt"],
  },
  {
    note: "Allowed Emails approval is no longer needed for normal signup: never say signup isn't supported. Asking for a person with both addresses is a troubleshooting step, only for someone who changed their email recently and still can't get in: keep that condition on the step, and never write that changing a login email isn't self-service or needs support (ENG-25334).",
    reject: [
      /\b(?:isn['’]t|is not|not|no longer) supported\b/iu,
      LOGIN_EMAIL_NOT_SELF_SERVE,
      CHANGED_EMAIL_UNCONDITIONED,
    ],
    slugs: [
      "workspace-settings/faq/members-roles/how-do-i-activate-my-main-business-email-for-login-allowed-emails",
    ],
  },
  {
    keepWords: 40,
    note: `Changing "Who takes the calls" only moves future bookings: a meeting already booked stays on the old salesperson's calendar, and you reassign it yourself in your calendar tool. Never say booked meetings can't be moved at all. With "Add a clickable unsubscribe link" on, each email the campaign sends ends with an "Unsubscribe" link: say so first, then that the "Sequence" preview shows it too and test emails leave it out. Never say it shows in the preview only. Keep both exceptions: an email that already has your own unsubscribe link gets no second one, and a campaign switched on before the line existed shows the switch on without it until you turn it off and on again (ENG-24706). Keep "What Acquisity cannot do" lines saying a campaign follows the "Settings" > "Acquisity Agent" > "Cold email" defaults until it has settings of its own (saved, or set when Acquisity syncs it), and that once a campaign has its own settings, a default change doesn't change its "AI campaign management" switch, actions or speed, but its "Run automatically" and "Ask first" choices still follow the defaults until that campaign's settings are saved. Never say default changes affect only campaigns created afterward: the page dropped that (ENG-26245). Keep one saying that in Agent mode (Cold Email Engine turned on) "How quickly it acts" has no setting (ENG-26189). ${AGENT_MODE_NOTE} ${NEVER_ACTION_CHAT_NOTE}`,
    reject: [
      UNSUBSCRIBE_PREVIEW_ONLY,
      UNSUBSCRIBE_PREVIEW_WITHOUT_SENT,
      AGENT_MODE_HEADING_AS_LABEL,
      NEVER_ACTION_CHAT_UNSCOPED,
      DEFAULTS_ONLY_NEW_CAMPAIGNS,
    ],
    require: [/\bcalendar tool\b/iu, UNSUBSCRIBE_ON_SENT_EMAILS],
    requireSummary: {
      cannot: [
        DEFAULTS_UNTIL_OWN_SETTINGS,
        OWN_SETTINGS_KEPT,
        APPROVALS_FOLLOW_DEFAULTS,
        HOW_QUICKLY_NO_SETTING,
      ],
    },
    requireSummaryInPart: {
      cold_email_engine: { who: [MEMBERS_SEE_NOTE] },
    },
    slugs: ["cold-email-agent/campaigns/managing-campaigns/options"],
  },
  {
    path: 'In the left sidebar, click "Campaigns", then start a new campaign or add leads to one.',
    slugs: ["cold-email-agent/faq/lead-search/can-i-search-by-city-or-state"],
  },
  {
    note: 'For deals, pick one pipeline after uploading if every deal goes in the same one, or add "Pipeline" and "Stage" columns to the file. A deal import adds any pipeline or stage in the file\'s "Pipeline" and "Stage" columns that the CRM doesn\'t have yet, so a misspelling ("Proposall") adds a second stage next to "Proposal": say to check the spelling first. Capitals and spaces at either end don\'t matter.',
    require: [
      /\b(?:spelling|misspel|typo)/iu,
      /\bPipeline"?\s+and\s+"?Stage\b/u,
    ],
    slugs: ["crm/importing"],
  },
  {
    note: "A number's daily limit on new people is the smaller of the workspace limit (50 a day unless changed, at most 75) and the number's warm-up limit (20, 35 and 50 in its first three weeks). Only buying a new number is US only: outside the US a spare number is reused when there is one. Never say automatic numbers are US only. An \"iMessage line\" is only in the full phone bundle: say so wherever you say owners and admins can request one, in the section and the role summary.",
    rejectSummary: [
      AUTOMATIC_NUMBERS_US_ONLY,
      /^(?![^\n]*\bbundle\b)(?![^\n]*\b(?:can['’]?t|cannot|not|never)\b)[^\n]*\biMessage line\b/iu,
    ],
    require: [/\bfull (?:phone )?bundle\b/iu],
    requireSummary: {
      who: [
        /\b(?:owners?|admins?)\b[^\n]*\bRequest number\b[^\n]*\bbundle\b|\b(?:owners?|admins?)\b[^\n]*\bbundle\b[^\n]*\bRequest number\b/iu,
      ],
    },
    slugs: ["crm/phone-numbers"],
  },
  {
    keepWords: 70,
    note: 'Only owners and admins see High-volume calling and can add it, but every rep\'s new calls use it: say "see" and "add", never that only owners and admins can use it. "Before you can add it" lists whatever is missing from the "What You Need First" table, and the table has five rows: name each one ("The CRM is off", "Billed through a partner", "Shared billing account", "Numbers not on your own phone account", "Signed calls not approved"). The table has no row for the add-on not being for sale: never quote a label for it. High-volume calling is a section at the bottom of the "Team calls" tab, in "Settings" > "Phone & dialling": never call it a tab, even where the page\'s troubleshooting says "the High-volume calling tab" (ENG-25337). Step 1 of turning it on gives the whole click path, as the page does: click the workspace name in the top-left corner, then "Settings", "Phone & dialling" under "CRM", the "Team calls" tab, then scroll to "High-volume calling" at the bottom. Never write "as above" for it (ENG-25705).',
    path: '"Settings" > "Phone & dialling" > "Team calls" tab > "High-volume calling" section at the bottom',
    reject: [
      new RegExp(ONLY_THEY_USE, "iu"),
      NOT_FOR_SALE_LABEL,
      HIGH_VOLUME_TAB,
    ],
    require: [
      new RegExp(String.raw`${OWNERS_ADMINS}[^.;\n]*\bsees?\b`, "iu"),
      new RegExp(
        String.raw`${OWNERS_ADMINS}[^.;\n]*\badd\s+${HIGH_VOLUME}`,
        "iu"
      ),
      /\bCRM (?:is )?(?:turned )?off\b/iu,
      /\bpartner\b/iu,
      /\bshared billing\b/iu,
      /\bown phone account\b/iu,
      /\bSigned calls\b/iu,
      HIGH_VOLUME_FIRST_STEP,
    ],
    slugs: ["crm/high-volume-calling"],
  },
  {
    keepWords: 36,
    note: 'Within the support chat, only "I found a bug" sends a bug report; a bug typed into the chat gets an answer but no report. Say "in the support chat" on every line about it, in the section and the summary: workspaces with the Acquisity Agent can also send a bug report from the agent. Keep the step "if a chat is already open, tap the back arrow at the top left first". Keep the slow-page steps with their verbs: refresh, check your internet, close extra browser tabs, turn off browser extensions, try another browser. The support chat answers; to reach a person, ask for one, but never say you must. "Feedback" is in the account menu (click your name at the bottom of the sidebar), never "in the sidebar", and Clients don\'t see it. Only real limits are "What Acquisity cannot do" lines, never a step or what "Feedback" opens (ENG-22187). Keep the hard refresh shortcut on the broken screen line: Cmd+Shift+R on Mac, Ctrl+Shift+R on Windows (ENG-24397).',
    reject: [SUPPORT_SIDEBAR_FEEDBACK, SO_ASK_FOR_PERSON],
    rejectSummary: [BUG_REPORT_UNSCOPED],
    require: [
      /\bsupport chat\b[^\n]*\bbug report\b|\bbug report\b[^\n]*\bsupport chat\b/iu,
      /\bback arrow\b/iu,
      /\bclose\b[^.;,\n]{0,20}\btabs\b/iu,
      /\b(?:turn off|disable)\b[^.;,\n]{0,25}\bextensions\b/iu,
      /Cmd\+Shift\+R/u,
      /Ctrl\+Shift\+R/u,
    ],
    slugs: ["support"],
  },
  {
    note: 'Clients don\'t get the support chat at all: neither the bubble nor "Feedback" shows for them. Never say Clients "may not" see it. When neither shows for anyone else, the support chat isn\'t on for their workspace or role, so they ask their workspace owner or admin (ENG-22187).',
    reject: [/\bClients?\b[^.;\n]*\bmay not see\b/iu],
    slugs: ["support/faq/i-cant-see-the-support-chat-widget"],
  },
  {
    note: 'Answer the question on the first line: pausing a campaign stops its sending but doesn\'t stop or change your billing, and only cancelling stops charges. Never write "stops billing for nothing" (ENG-24397).',
    reject: [/\bstops? billing for nothing\b/iu],
    require: [
      /^### [^\n]*\n(?:Get here:[^\n]*\n)?(?=[^\n]*\bcampaign\b)[^\n]*\b(?:doesn['’]?t|does not|won['’]?t|never)\b[^\n]*\b(?:bill|billing|charges?)\b/iu,
    ],
    slugs: [
      "cold-email-agent/faq/campaigns/pausing-a-campaign-vs-pausing-my-subscription",
    ],
  },
  {
    keepWords: 40,
    note: 'Keep every step of "To fix this", including "Confirm the correct Google or Outlook account is connected". Say what makes the AI SDR pick paused threads back up on its own: the person taking the calls connects a calendar or adds a meeting link, for threads paused for that reason in the last 30 days, with nobody answering since and the lead replying in the last 7 days; "Resume AI SDR" returns any other waiting thread (ENG-24397). Owners and Admins switch "Backup call host" on in "Settings" > "AI SDR Agent": say that in "Who can do what", never that they set it once it is on (ENG-24404).',
    rejectSummary: [BACKUP_HOST_SET_WHEN_ON],
    require: [
      /\bGoogle or Outlook\b/iu,
      /\bconnect\w*\b[^.;\n]*\bcalendar\b[^.;\n]*\bmeeting link\b/iu,
    ],
    requireSummary: { who: [OWNERS_ADMINS_SWITCH_BACKUP_HOST_ON] },
    slugs: [
      "ai-sdr/faq/scheduling-calendar/why-is-the-ai-sdr-booking-meetings-on-the-wrong-calendaremail",
    ],
  },
  {
    note: 'Your plan in another workspace doesn\'t cover a workspace you create yourself with "New workspace": that one picks its own plan on "Pick your plan". The workspaces your plan includes are set up by our team, so a customer asks for a person in the support chat to add them. Say "a workspace you create yourself" on every line about a workspace having its own plan (ENG-24397).',
    reject: [
      /^(?![^\n]*\bcreat)[^\n]*\b(?:each|every) workspace (?:has|gets|needs) its own plan\b/imu,
    ],
    slugs: [
      "workspace-switcher/faq/why-am-i-being-asked-to-pay-for-workspaces-included-in-my-plan",
    ],
  },
  {
    note: "Nothing reads the Offer Creator results: not the Cold Email Agent, the AI SDR or Growth Plan Creator. The table names what the Cold Email Agent and the AI SDR read from the Acquisity Brain: never write that Growth Plan Creator reads it (ENG-24397), and never write that only those two read your offer or the Brain (ENG-25334).",
    reject: [
      OFFER_READERS_ONLY,
      /\bGrowth Plan Creator\b[^.\n]*;\s*(?:they|all|each|these|both)\b[^.;\n]*\bBrain\b|\bGrowth Plan Creator\b[^.;\n]*?(?<!\b(?:not|never)\s|n['’]t\s)\bread\w*\b[^.;\n]*\bBrain\b/iu,
    ],
    slugs: [
      "offer-creator/faq/how-does-my-offer-connect-to-email-campaigns-and-the-ai",
    ],
  },
  {
    keepWords: 30,
    note: 'A new reply can change Interested or Not interested set by hand only when it was set outside Acquisity: always write "outside Acquisity" with "by hand", never just "even set by hand". Once you or a Workflow set "Stage" or interest in the AI SDR inbox, the AI SDR stops changing the status, except to mark a meeting booked (ENG-25019).',
    reject: [REPLY_CHANGES_ANY_HAND_SET],
    require: [
      /\boutside Acquisity\b/iu,
      /\bAI SDR\b[^.\n]*\b(?:stops|no longer)\b[^.\n]*\bstatus\b/iu,
    ],
    slugs: ["cold-email-agent/concepts/lead-lifecycle"],
  },
  {
    note: 'Only very large lists are emailed to you as a download link; any other export downloads straight away. Always write "Very large lists", never just "Large lists" (ENG-25073).',
    reject: [/(?<!\bvery )\blarge lists?\b[^.\n]*\bemail/iu],
    require: [/\bvery large lists?\b/iu],
    slugs: ["crm/faq/how-do-i-export-my-crm-people-list-to-a-spreadsheet"],
  },
  {
    note: 'Call suggestions on a deal need no feature of their own; only the Power Dialer wrap-up section needs the Power Dialer. Never write a feature\'s key, such as "phone_basic", and never say call suggestions outside the Power Dialer are only where turned on (ENG-25087).',
    reject: [/(?<!@)\bphone_basic\b/u],
    rejectSummary: [
      /^(?![^\n]*(?:\bPower Dialer\b|@power_dialer\}))[^\n]*\bCall suggestions\b[^\n]*\b(?:only on workspaces where|turned on)\b/imu,
    ],
    slugs: ["crm/call-suggestions"],
  },
  {
    note: 'Client members see each AI phone call\'s outcome and summary, but not the recording or transcript. When a call wasn\'t placed for a reason about the workspace, such as credits or phone billing, they see "Not called" without the reason. Never say they see "Not called" only for those calls: it shows on every call that wasn\'t placed, and only the reason is hidden (ENG-25114). Two things block changing a thread\'s stage: an "AI SDR paused" status, and the address being on Do not contact. Never say only one of them blocks it. Only the paused one needs a person in the support chat. While the address is on Do not contact, the customer removes it from Do not contact first, themselves: never send a Do not contact stage to support (ENG-25087, ENG-25105).',
    reject: [
      CLIENT_CALLS_NOT_CALLED,
      NOT_CALLED_ONLY_FOR_WORKSPACE_REASON,
      ONLY_PAUSED_BLOCKS_STAGE,
    ],
    rejectSummary: [DO_NOT_CONTACT_TO_SUPPORT, ONLY_PAUSED_BLOCKS_STAGE],
    require: [NOT_CALLED_WITHOUT_REASON],
    slugs: ["ai-sdr/inbox"],
  },
  {
    keepWords: 20,
    note: "Keep the ads-only tip: if the workspace uses an ads-only configuration, ask for a person in the support chat to switch it to the B2B services toolset (ENG-25114).",
    require: [/\bB2B services toolset\b/iu],
    slugs: ["dashboard/faq/where-are-my-campaigns"],
  },
  {
    note: `When the list runs to more than one page, "Select all" picks everyone who matches, and only "Start a sequence", "Send email" and "Send text" work on that wider selection, up to 5,000 people. The page says nothing about phones here: state the rule as the page does, never as what "is not the issue" (ENG-25114). ${ONE_BULK_SEND_NOTE} Asking the Acquisity Agent to send leads by territory is only on workspaces where the Acquisity Agent has been turned on: every summary line about it, its limits included, starts "Only on workspaces where Acquisity Agent has been turned on" (ENG-25660).`,
    reject: [NOT_THE_ISSUE],
    rejectSummary: [ONE_BULK_SEND_UNSCOPED, AGENT_WITHOUT_CONDITION],
    slugs: ["crm/people"],
  },
  {
    note: 'An "Inactive" workspace is set up again from its settings\' "General" page: Owners and Admins open "Settings" > "General", find the "Onboarding" section and click "Reset onboarding". Say "General": the "Onboarding" section is on that page, never a page of its own (ENG-25660).',
    reject: [SETTINGS_ONBOARDING_PAGE],
    require: [/\bGeneral\b[^\n]*\bReset onboarding\b/u],
    slugs: ["workspace-switcher"],
  },
  {
    note: 'Say where a skill\'s shortcut is typed: in the chat box, such as /today. A past run cut it to "run via shortcut like /today" (ENG-25434). Name the starter skills the page names, "Today", "Meeting prep" and "Deal summary", as examples: say "such as", since they are not the full list (ENG-25660, ENG-26189).',
    require: [
      /\bchat box\b/iu,
      /\bDeal summary\b/u,
      STARTER_SKILLS_AS_EXAMPLES,
    ],
    slugs: ["ai-consultant/acquisity-agent/skills"],
  },
  {
    note: `Say it as the page does: for a campaign with a salesperson, the AI SDR never picks another teammate automatically, apart from your default host when "Backup call host" is on. Keep "automatically": when the salesperson can't take bookings it books with the "Call host" first (ENG-25660). The free plan with no API access, and the higher plan reply syncing needs, are plans on the workspace's own sending account, never Acquisity plans: say "on your own sending account" on every line about them, as the troubleshooting does (ENG-25694). ${COLD_EMAIL_TABS_NOTE}`,
    reject: [COLD_EMAIL_TABS_UNSCOPED],
    rejectSummary: [NEVER_PICKS_TEAMMATE, SENDING_PLAN_UNSCOPED],
    require: [/\banother teammate automatically\b/iu],
    slugs: ["ai-sdr"],
  },
  {
    note: `The page has no "Try later" label: it only advises marking a reply asking to be contacted later as "Declined", or handling the thread by hand, with no DNC. Never quote "Try later" as if the app showed it (ENG-26189). ${COLD_EMAIL_TABS_NOTE}`,
    reject: [TRY_LATER_LABEL, COLD_EMAIL_TABS_UNSCOPED],
    slugs: ["crm/faq/what-is-add-to-dnc-in-the-ai-sdr-inbox"],
  },
  {
    note: COLD_EMAIL_TABS_NOTE,
    // The page's own path is the "Cold email" tab, so the condition rides on it (ENG-26201).
    path: '"Settings" > "Acquisity Agent" > "Cold email" (only on workspaces with the Cold Email Agent)',
    reject: [COLD_EMAIL_TABS_UNSCOPED],
    slugs: [
      "workspace-settings/faq/billing-subscriptions/how-do-i-disconnect-my-own-sending-account-from-acquisity",
    ],
  },
];
