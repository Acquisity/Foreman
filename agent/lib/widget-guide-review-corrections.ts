import { CLAUSE, IN_CLAUSE, NOT } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";
import { WARMING_UP_CAN_SEND } from "./widget-guide-dfy-corrections.js";
import { DOMAIN_18_NOT_PRE_WARMED } from "./widget-guide-inbox-prices-corrections.js";
import {
  DO_NOT_CONTACT_NOTE,
  DO_NOT_CONTACT_UNDER_SCHEDULED,
} from "./widget-guide-label-checks.js";
import {
  AGENT_PERMISSIONS_UNSCOPED,
  AGENT_SETTINGS_NOTE,
  COLD_EMAIL_TABS_UNSCOPED,
  ZOOM_RECORDING_OFF_UNSCOPED,
} from "./widget-guide-part-gate-checks.js";
import {
  CUSTOM_TEXT_CUT_IN_RUN,
  CUSTOM_TEXT_CUT_NOTE,
  CUSTOM_TEXT_CUT_UNSCOPED,
  LOOP_RULES_GARBLED,
  LOOP_RULES_NOTE,
  RECORDS_FIELDS_FACTS,
  RECORDS_FIELDS_NOTE,
  RECORDS_FIELDS_SHAPE_NOTE,
} from "./widget-guide-records-fields-checks.js";
import {
  BELOW_80_ONCE,
  CONSULTANT_HEADER,
} from "./widget-guide-said-once-checks.js";
import {
  FLOOR_COMMAND_SET_UP,
  LIVE_CALLS_GATED,
  LIVE_CALLS_ON_MY_DAY,
  NEEDS_CALENDAR_UNSCOPED,
  ON_YOUR_CALENDAR,
  OPTIONAL_PICTURES,
} from "./widget-guide-thin-slips-checks.js";
import { CANT_CALL_NOW_SKIPPED } from "./widget-guide-ticket-checks.js";

/**
 * A clause giving the second-person message to admins with no word of owners
 * (ENG-22960), or saying someone can change it, or giving it a length or a
 * save button: US calling rules set its words, so nobody can (ENG-24312).
 */
const SECOND_PERSON_ADMINS_ONLY =
  /^(?![^{\n]*\bowners?\b)[^\n]*?(?:^|[.;])(?=[^.;\n]*Message when a second person answers)(?=[^.;\n]*\badmins?\b)/imu;
const SECOND_PERSON_EDITABLE =
  /(?:^|[.;])(?=[^.;\n]*(?:Message when a second person answers|\bsecond(?:[- ]person| answerer)['’]?s? message\b))(?=[^.;\n]*\b(?:chang\w*|edit\w*|customi[sz]\w*|rewrite|Save message|\d+ characters)\b)(?![^.;\n]*\b(?:not|never|nobody|no one|cannot|can[’']?t|isn[’']?t|fixed|read-only)\b)/imu;

/**
 * A clause saying the "Lines at once" setting itself drops near the limit,
 * with no negation and no word of the one session that dropped too many of its
 * own answers after its first 30: near the limit the dialer only rings fewer
 * people and leaves the rep's choice as set (ENG-24643). The drop word must sit
 * next to the label, so "we reduce the number ringing" doesn't count, and the
 * label must follow a quote or bold mark, so "2 lines at once" doesn't either.
 */
const LINES_AT_ONCE_DROPS_NEAR_LIMIT =
  /(?:^|[.;])(?=[^.;\n]*(?:["“*]Lines at once["”*]*\s+(?:\w+\s+){0,2}?(?:drops?|lowers?|goes down|falls?|is (?:lowered|reduced))\b|\b(?:drops?|lowers?|reduces?)\s+["“*]Lines at once))(?=[^.;\n]*\b(?:limit|near|close to|3%))(?![^.;\n]*(?:\b(?:not|never|session|first 30|30th|after 30|own answers)\b|n['’]t\b|\b(?:unchanged|stays? (?:as (?:you )?set|the same))\b))/imu;

const SENDING_SET_UP = String.raw`\bset(?:ting)? up sending\b|\bsending (?:is |has been )?set up\b`;
const BOTH_KINDS = String.raw`\b(?:done-for-you|DFY|both|either|each card)\b`;
/**
 * A line giving the set-up-sending rule for pre-warmed inboxes alone: since
 * Acquisity#13449 done-for-you needs sending set up too (ENG-26303).
 */
const PRE_WARMED_ONLY_NEEDS_SENDING = new RegExp(
  String.raw`^(?=[^\n]*\bpre-warmed\b)(?=[^\n]*(?:${SENDING_SET_UP}))(?![^\n]*(?:${BOTH_KINDS}))`,
  "imu"
);
const BOTH_KINDS_NEED_SENDING = new RegExp(
  String.raw`^(?=[^\n]*(?:${BOTH_KINDS}))(?=[^\n]*(?:${SENDING_SET_UP}))`,
  "imu"
);
/** Main's old line: "Choose done-for-you" stays available without sending set up (ENG-26303). */
const DFY_WITHOUT_SENDING = /\bdone-for-you\b[^.;\n]*\bstays? available\b/iu;

const FIRST_TAB = String.raw`\b(?:(?:first|other|old|original|earlier) (?:tab|window|computer)|first one)\b`;
const TAB_STOPS = String.raw`\b(?:stops?|stopped)\b`;
const TAKEOVER_STEP = String.raw`\b(?:click\w*|select\w*|press\w*|choos\w*|pick\w*|only (?:after|when|once|if)|then|until|not|never)\b|n['’]t\b`;
/**
 * A clause saying the first or other tab stops, with no click of "Resume
 * session" (or a negation) in that clause: the first tab stops only after
 * "Resume session" is clicked in the new one (ENG-24353, ENG-24900).
 */
const FIRST_TAB_STOPS = new RegExp(
  String.raw`^(?:[^\n]*[.;]\s*)?(?![^.;\n]*(?:${TAKEOVER_STEP}))[^.;\n]*(?:${FIRST_TAB}[^.;\n]*${TAB_STOPS}|${TAB_STOPS}[^.;\n]*${FIRST_TAB})`,
  "imu"
);
/** A line giving an unsaved view as the only reason "Power dialler" is missing, or the only way it shows (ENG-24900). */
const MISSING_BUTTON_ONE_CAUSE =
  /^(?=[^\n]*Power diall?er)(?=[^\n]*\b(?:missing|no|isn['’]?t there|not there|doesn['’]?t show)\b)(?![^\n]*\b(?:may|might|also|turned (?:on|off)|off for)\b)[^\n]*\b(?:because|means|due to|caused by|unless)\b[^.;\n]*\b(?:saved view|sav\w* (?:a |the |any |your )?(?:view|changes))\b/imu;

const CHOOSES_OUTCOMES = String.raw`\bwhich outcomes\b|\b(?:choose|chooses|pick|picks|select|selects|set|sets) (?:the )?outcomes\b`;
/** "Settings" > "Calling" sets which outcomes a list shows, not only their order (ENG-24900). */
const OUTCOME_ORDER_ONLY = new RegExp(
  String.raw`^(?![^\n]*(?:${CHOOSES_OUTCOMES}))(?:[^\n]*[.;]\s*)?(?![^.;\n]*\b(?:can['’]?t|cannot|never|not)\b)[^.;\n]*\border of (?:the |their )?outcomes?\b`,
  "imu"
);
/** A clause saying owners or admins choose the outcomes, with no negation before the choice. */
const OUTCOME_CHOICE = new RegExp(
  String.raw`(?:^|[.;]\s*)(?=[^.;\n]*\b(?:owners?|admins?)\b)(?:(?!\b(?:can['’]?t|cannot|never|not)\b)[^.;\n])*?(?:${CHOOSES_OUTCOMES})`,
  "imu"
);

const NOT_DROPPED = String.raw`(?:\b(?:without|not|never)|n['’]t)\s(?:(?:being|been|get|getting|ever)\s)?dropped\b`;
const ANSWERED_NOT_DROPPED = String.raw`[^.\n]{0,30}?\banswer\w*\b[^.\n]{0,40}?${NOT_DROPPED}`;
const BACK_UP = String.raw`\b(?:back up|by itself|on its own|goes up|recover\w*)\b`;
const WHEN = String.raw`\b(?:as|when|once|while|if|after)\b`;
const NOT_SLOWDOWN = String.raw`(?![^.\n]*?\b(?:sooner|slow\w*|fewer|\d+%)[^.\n]*?${BACK_UP})`;

/**
 * A sentence giving the 15 seconds with going back up tied to more people
 * answering without being dropped: the condition follows the recovery after
 * "as", "when" and the like, or comes first and opens the sentence or such a
 * clause with no word of the slowdown before the recovery, so the 30% answered
 * fact or a "not dropped" about something else in the same sentence can't
 * stand in for it (ENG-24656).
 */
const BACKS_UP_AS_PEOPLE_ANSWER = new RegExp(
  String.raw`(?:^|\.)(?=[^.\n]*\b15\s?(?:s|secs?|seconds)\b)(?:(?=[^.\n]*?${BACK_UP}[^.\n]*?${WHEN}${ANSWERED_NOT_DROPPED})|(?=[^.\n]*?${WHEN}${NOT_SLOWDOWN}${ANSWERED_NOT_DROPPED}[^.\n]*?${BACK_UP})|(?=[\s*-]*${NOT_SLOWDOWN}${ANSWERED_NOT_DROPPED}[^.\n]*?${BACK_UP}))`,
  "imu"
);

/** Going over 3% or the dropped-call limit, so "over the last 30 days" doesn't count. */
const OVER_LIMIT = String.raw`\b(?:over|above|exceed\w*|(?<!\bno |\bnot )more than)\s+(?:(?:the|that|your|its)\s+)?(?:3\s?%|(?:dropped-call\s+)?(?:limit|cap)\b)`;

/**
 * A summary line giving "Paused" with the limit's own "at or below 3%" and no
 * word of going over it, which reads as pausing while drops are under 3%: the
 * pause comes when ringing more would push drops over 3% (ENG-24670). A
 * clause about paused choices coming back may give the under-3% side, but a
 * come-back sentence beside the wrong clause doesn't excuse it.
 */
const PAUSED_UNDER_LIMIT = new RegExp(
  String.raw`^(?![^\n]*${OVER_LIMIT})(?=[^\n]*\bPaused\b)[^\n]*?(?:^|[.;()])(?![^.;()\n]*(?:\b(?:come|comes|coming|came) back\b|\breturns?\b|\bresumes?\b))[^.;()\n]*?(?:\b(?:at or below|under|below|at most|no more than|not more than|up to|within)\s+3\s?%|≤\s?3\s?%|\b3\s?%\s+or\s+(?:less|lower|fewer|under)\b)`,
  "imu"
);

/** The limits summary's "Paused" line with the over-3% condition it pauses on. */
const PAUSED_OVER_LIMIT = new RegExp(
  String.raw`^(?=[^\n]*\bPaused\b)[^\n]*${OVER_LIMIT}`,
  "imu"
);

/**
 * Each fact of "Why fewer people ring than you picked", tied to its effect on
 * one line, so a stray number elsewhere in the section doesn't stand in for it
 * (ENG-24643).
 */
const FEWER_RING_FACTS = [
  /^(?=[^\n]*\b2%)(?=[^\n]*\b(?:at most 2|2 at (?:once|a time)|2 people)\b)/imu,
  /^(?=[^\n]*\b2\.8%)(?=[^\n]*\b(?:one|1) at a time\b)/imu,
  /^(?=[^\n]*\b30%)(?=[^\n]*\b(?:sooner|earlier)\b)/imu,
  BACKS_UP_AS_PEOPLE_ANSWER,
  /^(?=[^\n]*Lines at once)(?=[^\n]*\b(?:stays?|unchanged|keeps?)\b)/imu,
  /^(?=[^\n]*\bfirst 30\b)(?=[^\n]*\b(?:too many|more than|over)\b)(?=[^\n]*\bdrop\w*)/imu,
  /Now calling 2 at a time/u,
  /\braise\w*\b[^\n]*\bagain\b/iu,
];

/**
 * A clause limiting "Duplicate" to personal templates: the limit follows it
 * before any word of sharing, or covers both ("Duplicate and Share with team",
 * "those two"), or says only personal templates can be duplicated. A limit on
 * sharing alone is right, and so is one naming every template or the
 * workspace (ENG-24326).
 */
const PERSONAL_ONLY = String.raw`(?:\b(?:only|just) (?:with|on|for|in|to) (?:your (?:own )?)?personal\b|\bpersonal(?: templates?)? only\b(?! +\w)|\bpersonal-only\b)`;
const DUPLICATE_CLAUSE = String.raw`(?:^|[.;])(?![^.;\n]*\b(?:every|any|all|workspace|team and personal)\b)`;
const NO_SHARING = String.raw`(?:(?!\bshar\w*)[^.;\n])*?`;
const DUPLICATE_PERSONAL_ONLY = [
  new RegExp(
    String.raw`${DUPLICATE_CLAUSE}[^.;\n]*?\bduplicat\w*${NO_SHARING}(?:${PERSONAL_ONLY}|\b(?:limited|restricted) to personal\b|\bonly (?:your )?personal\b)`,
    "imu"
  ),
  new RegExp(
    String.raw`${DUPLICATE_CLAUSE}(?=[^.;\n]*\bduplicate\b)(?=[^.;\n]*(?:\b(?:those two|these two|last two|both options)\b|\bduplicate\b\W+(?:and|or)\W+share\b))[^.;\n]*?${PERSONAL_ONLY}`,
    "imu"
  ),
  new RegExp(
    String.raw`${DUPLICATE_CLAUSE}[^.;\n]*?(?:\bonly (?:your )?personal templates?\b${NO_SHARING}\bduplicat|\bonly (?:duplicate|copy) (?:your )?personal\b)`,
    "imu"
  ),
];

/**
 * The "On shift" switch is on a member's row inside a team, never on the team's
 * own row (crm/contact-hours-and-calling-settings, ENG-24348).
 */
const ON_SHIFT_TEAM_ROW =
  /\bOn shift\b(?:(?!\b(?:not|never|isn['’]?t)\b)[^.;\n])*\bteam(?:['’]s)? rows?\b/iu;

/**
 * What an agent can do with templates, each stated as the page says it rather
 * than its words anywhere on the line (ENG-24518).
 */
const AGENT_TEMPLATE_FACTS = [
  /\bagents?\b[^.;\n]*\bcan\b(?!['’]t|not)[^.;\n]*\bedit\w*\b[^.;\n]*\bdelete\b[^.;\n]*\bshare\b (?:email (?:and|or|&) )?text\b/iu,
  /^(?=[^\n]*\bagents?\b)[^\n]*\btext\b(?:(?!\b(?:without|not|don['’]?t|doesn['’]?t|never)\b)[^.;\n])*\b(?:only|needs?|requires?)\b(?:(?!\b(?:without|not)\b)[^.;\n])*\bphone calling\b/imu,
  /^(?=[^\n]*\bagents?\b)[^\n]*\b(?:can['’]?t|cannot|can not|never)\b(?:(?!\bbut\b|\bcan\b(?!['’]t|not))[^.;\n])*\bchange\b[^.;\n]*\b(?:attachments?|files)\b/imu,
];

const OWN_PROVIDER_FIXED =
  /\bown (?:email )?provider\b(?:(?!\b(?:not|never|can['’]?t|cannot|isn['’]?t)\b)[^.;\n])*\bfixed\b|(?<!\b(?:never|not|cannot) |n['’]t )\bfixed in (?:that|your own|your|its) (?:email )?provider\b|(?<!\b(?:never|not|cannot|to) |n['’]t )\bfix it in your own (?:email )?provider\b(?![^.;\n]*\bor\b[^.;\n]*\bsupport\b)/iu;

const BY_INBOX = String.raw`\b(?:connected\b[^.;\n]*\b(?:yourself|from there)|you connected|platform-managed|Acquisity set up)\b`;
const OWNER_ROUTE = String.raw`(?:\bown (?:email )?provider\b|${BY_INBOX})`;
const EITHER_OR = String.raw`\bprovider\b[^.;\n]*\bor\b[^.;\n]*\bsupport\b`;

/**
 * A summary line sending an inbox in "Error" to its email provider or the
 * support chat with no word of which inbox goes where (ENG-24587).
 */
const PROVIDER_OR_SUPPORT = new RegExp(
  String.raw`^(?![^\n]*${BY_INBOX})[^\n]*${EITHER_OR}`,
  "imu"
);

/**
 * The Health page's Error row: one line says which inboxes their own
 * provider fixes and, in the same breath, sends the rest to support, never
 * one either-or (ENG-24587). Brackets bound it, so another status's support
 * line doesn't count.
 */
const ERROR_ROUTE_BY_INBOX = new RegExp(
  String.raw`^(?![^\n]*${EITHER_OR})[^\n]*?(?:${OWNER_ROUTE}[^()\n]*?\bsupport\b|\bsupport\b[^()\n]*?${OWNER_ROUTE})`,
  "imu"
);

const AGENT_ON = String.raw`\b(?:if|when|while|with|only)\b(?:(?!\boff\b)[^.;\n])*\bagent\b(?:['’]s)?\s+(?:is\s+)?(?:turned\s+|switched\s+)?on\b`;
const TRIGGER = String.raw`\b(?:(?:a|one) third or more|at least (?:a|one) third)\b`;
const STOPS_LEADS = String.raw`\b(?:stops?|pauses?|halts?)\b[^.;\n]*\badd(?:ing)? (?:new )?leads\b|\badds no (?:new )?leads\b`;
const STOPS_CAMPAIGNS = String.raw`\b(?:stops?|pauses?|halts?)\b[^.;\n]*\b(?:build|creat|start|mak)\w* (?:any )?new campaigns?\b|\b(?:builds?|creates?|starts?|makes?) no new campaigns?\b`;
const ASKED_FOR = String.raw`\b(?:you ask(?: (?:the )?agent)? for|asked[- ]for|you request\w*|requested)\b`;
const NEGATED = String.raw`(?<!\b(?:not|never)\s|n['’]t\s)`;
const GOES_THROUGH = String.raw`\b(?:aren['’]?t|are not|isn['’]?t|is not|not|never)\s+(?:held back|paused|blocked|stopped|affected)\b|\bstill\s+(?:go|goes|get|gets|run|runs|happen|happens)\b|${NEGATED}\bgo(?:es)? through\b|${NEGATED}\bunaffected\b|${NEGATED}\bexempt\b`;
const ASKED_EXEMPT = String.raw`(?:^|[.;])(?=[^.;\n]*${ASKED_FOR})(?=[^.;\n]*\bleads?\b)(?=[^.;\n]*\bcampaigns?\b)(?![^.;\n]*${NEGATED}\bheld back\b)(?=[^.;\n]*(?:${GOES_THROUGH}))`;
const FEWER_THAN_A_THIRD = String.raw`\b(?:(?:fewer|less) than|under|below) (?:a|one) third\b`;
const DAILY_RESTART = String.raw`\bdaily\b[^.;\n]*${FEWER_THAN_A_THIRD}|${FEWER_THAN_A_THIRD}[^.;\n]*\bdaily\b`;
const ALERT_FIXED = String.raw`\bmark\w*\b[^.;\n]*\balert\b[^.;\n]*\bfixed\b|\balert\b[^.;\n]*\bmarked (?:as )?fixed\b`;

/**
 * The cold email agent's pause, as health-and-troubleshooting.mdx states it:
 * only with the agent on, while a third or more inboxes can't send it stops
 * adding leads and building new campaigns, asked-for leads and campaigns go
 * through, and it starts again after a daily check finds fewer than a third
 * not sending or when the alert is marked fixed (ENG-24587).
 */
const PAUSE_PARTS = [
  AGENT_ON,
  TRIGGER,
  STOPS_LEADS,
  STOPS_CAMPAIGNS,
  ASKED_EXEMPT,
  DAILY_RESTART,
  ALERT_FIXED,
];
const AGENT_PAUSE_FACTS = PAUSE_PARTS.map((part) => new RegExp(part, "imu"));

/**
 * A summary line on the pause stands alone, so it lacking any part of the
 * rule leaves the widget quoting half of it.
 */
const AGENT_PAUSE_PARTIAL = new RegExp(
  String.raw`^(?=[^\n]*${TRIGGER})(?:${PAUSE_PARTS.map((part) => String.raw`(?![^\n]*(?:${part}))`).join("|")})`,
  "imu"
);

/**
 * Client users don't see a campaign's "Campaign brief" or "Settings" tab
 * (cold-email-agent/campaigns/managing-campaigns): a line hiding both and no
 * other tab, or a clause giving them every tab but "Settings" alone
 * (ENG-24564).
 */
const EVERY_TAB_BUT = String.raw`\b(?:every|all(?: the)?)\s+(?:\w+\s+)?tabs?\s+(?:except|but)\s+(?:the\s+)?`;
const TAB_JOIN = String.raw`"?(?:\s+tabs?)?\s*\(?\s*(?:,|\b(?:and|or)\b)\s*(?:the\s+)?"?`;
const BRIEF_LISTED = String.raw`Campaign brief\b(?!"?\s+(?:tab\s+)?(?:is|isn['’]?t|are|aren['’]?t)\b)`;
const BEFORE_BUT = String.raw`(?:(?!\bbut\b)[^.;\n])*`;
const OTHER_TAB = String.raw`\b(?:Analytics|AI Agent|Leads|Sequence)\b`;
const CLIENT_HIDDEN_TABS = new RegExp(
  String.raw`\bClient users?\b[^\n]*?\b(?:don['’]?t|do not|can['’]?t|cannot|never)\s+see\b(?!${BEFORE_BUT}${OTHER_TAB})(?=(?:(?!\bbut\b)[^\n])*\bCampaign brief\b)(?=(?:(?!\bbut\b)[^\n])*\bSettings\b)|\bClient users?\b[^.;\n]*${EVERY_TAB_BUT}(?:"?Settings${TAB_JOIN}${BRIEF_LISTED}|"?Campaign brief${TAB_JOIN}Settings\b)(?!${BEFORE_BUT}${OTHER_TAB})|(?:^|[.;])(?=[^.;\n]*\bCampaign brief\b)(?=[^.;\n]*\bSettings\b)[^.;\n]*\b(?:hidden from|not (?:shown|visible) to) Client users?\b`,
  "imu"
);
const EVERY_TAB_BUT_SETTINGS = new RegExp(
  String.raw`${EVERY_TAB_BUT}"?Settings\b(?!${TAB_JOIN}${BRIEF_LISTED})`,
  "iu"
);

/**
 * A line about outcomes that names calls with no word of calling: outcomes
 * follow a call only when the workspace has calling (ENG-24594). The whole
 * line, since the guide's terse bullets split "Outcomes" from its gloss with
 * "." or ";".
 */
const CALL_OUTCOMES_UNCONDITIONAL =
  /^(?=[^\n]*\boutcomes?\b)(?=[^\n]*\bcalls?\b)(?![^\n]*\bcalling\b)/imu;

/**
 * The Status Changed and Custom Field Changed triggers called filters that
 * start or run, as main's "… filters aren't started by imports" line did
 * (ENG-25114). Each trigger's own filter ("Old Status", "Field") is real.
 */
const CHANGED_TRIGGERS_AS_FILTERS =
  /\b(?:Status|Custom Field) Changed"?\s+filters?\b[^.;\n]*\b(?:start(?:s|ed)?|runs?|fire[sd]?)\b/iu;
/** A single-record API update starts the Changed triggers (ENG-25114). */
const STATUS_CHANGED_SINGLE_API_UPDATE = /\bsingle[- ]record\b/iu;
/**
 * A Changed trigger said not to start from a CRM workflow step, a lead form
 * or an API update, as the Help Centre said before Acquisity 3a127620b88c
 * (ENG-25146). Read within one clause, and only until a word that turns to
 * what does start it ("but a lead form starts them"). A workflow's own steps
 * or HTTP Request step not starting that same workflow is true, and so is a
 * lead form creating a record not starting it.
 */
const TURN = String.raw`\b(?:but|though|while|whereas|starts|(?:do|does) start)\b`;
const UNTIL_TURN = String.raw`(?:(?!${TURN})[^.;\n])*?`;
const SKIPPED_START = String.raw`(?<!\b(?:own|same workflow['’]s)(?: CRM)? )\b(?:(?:CRM )?workflow steps?|lead forms?(?!\s+creat)|(?<!\b(?:batch|step|step['’]s) )API updates?)\b`;
const CHANGED_TRIGGERS_SKIP_STEPS = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\b(?:Status|Custom Field) Changed\b`) +
    String.raw`[^.;\n]*?(?:${NOT}${UNTIL_TURN}${SKIPPED_START}|${SKIPPED_START}${UNTIL_TURN}${NOT})`,
  "imu"
);

/** Job title named as the one personal setting that differs by workspace (ENG-22419). */
const JOB_TITLE_EXCEPTION =
  /\b(?:except|apart from|other than|but not|besides)\b[^.;\n]*\bjob title\b|\bjob title\b[^.;\n]*\b(?:is the|is an|the only) exception\b/iu;

/** The settings panel's own word for an Error inbox it can't reconnect (ENG-22419). */
const PANEL_SAYS_CONTACT_SUPPORT =
  /\b(?:can['’]?t|cannot) be reconnected\b[^.;\n]*\bsupport\b|\bpanel\b[^.;\n]*\b(?:contact|ask) support\b/iu;

/** The scope the page gives "Everyone": what you are allowed to see. */
const EVERYONE_SCOPE = String.raw`\b(?:allowed to see|you (?:can|may) see)\b`;

/** "Everyone" said to be only for people who see every conversation (ENG-22419). */
const EVERYONE_SEE_ALL_ONLY = new RegExp(
  String.raw`^(?![^\n]*${EVERYONE_SCOPE})(?=[^\n]*\bEveryone\b)[^\n]*\bonly\b[^\n]*\bsee every conversation\b`,
  "mu"
);

const EVERYONE_ALLOWED = new RegExp(
  String.raw`\bEveryone"?[^\n]*${EVERYONE_SCOPE}`,
  "u"
);

const UNASSIGNED_NOTE =
  '"Unassigned" shows only to people who can see every conversation: owners, admins and anyone else whose role sees every conversation. Never say it is for admins. "Everyone" is every conversation in the workspace you are allowed to see, for every role that has it: never say "Everyone" is only for people who see every conversation (ENG-22419).';
/**
 * "Unassigned" shown only in some workspaces: the Help Centre now puts it in
 * a conversations_responsible_mine part, whose lines state that condition
 * (ENG-25111).
 */
const SOME_WORKSPACES = /\bsome workspaces\b/iu;
const UNASSIGNED_FOR_ADMINS =
  /^(?![^\n]*\b(?:owners?|anyone|everyone)\b)[^\n]*\bUnassigned\b[^.;\n]*\bfor admins\b/imu;

/**
 * Pausing the inbox itself, which stops its warmup, where the Help Centre says
 * to pause it from campaigns and leave warmup running (ENG-22613).
 */
const PAUSE_INBOX_ITSELF = [
  /(?<!(?:\bnot|\bnever|n[’']t)\s)\bpause (?:the |this |that |those |these |your )?(?:inbox(?:es)?|it|them)\b(?!\s+(?:\w+\s+){0,2}(?:from|in)\s+(?:all\s+|every\s+|its\s+|their\s+|the\s+)?campaigns?\b)/iu,
  /(?<!(?:\bnot|\bnever|n[’']t)\s)\bpause\b(?!\s+(?:\w+\s+){0,3}(?:from|in)\s+(?:all\s+|every\s+|its\s+|their\s+|the\s+)?campaigns?\b|\s+(?:campaigns?|sending|sends)\b)[^.;{\n]*\b(?:keep|leave)\b[^.;{\n]*\bwarm-?up\b/iu,
];

/**
 * A clause giving the 5 MB or 600 KB text attachment limit to each file
 * rather than the whole text, with no word of a total (ENG-24349).
 */
export const TEXT_LIMIT_PER_FILE =
  /(?:^|[.;])(?![^.;\n]*\b(?:total|combined|altogether|together)\b)[^.;\n]*?(?:\b(?:5 ?MB|600 ?KB)\b[^.;\n]*?\b(?:each|apiece|per (?:file|image|attachment))\b|\beach (?:other )?(?:image|file|attachment)s?\b[^.;\n]*?\b(?:5 ?MB|600 ?KB)\b)/imu;

/**
 * A summary line saying the AI SDR asks prospects for their times when no slot
 * fits in 14 or 60 days: with no usable time in 60 days and no booking link it
 * pauses and alerts "No meeting times available" (ENG-24674). A line saying it
 * pauses, or that a full calendar doesn't make it ask, is right; "does not
 * offer slots" isn't a denial of asking.
 */
const ASKS_FOR_TIMES_WHEN_NONE_FREE =
  /^(?=[^\n]*\b(?:14|60)[- ]days?\b)(?![^\n]*\bpaus)(?![^\n]*\b(?:doesn['’]?t|does not|never|won['’]?t)\b(?:(?!\boffer)[^\n.;,])*\bask)[^\n]*\bask(?:s|ing)?\s+(?:the\s+)?(?:prospects?|them)\s+(?:for|to share)\b[^\n]*\btimes?\b/iu;

/**
 * The pause after 60 days, on a line that names the booking link it comes
 * after, so a customer with a saved link isn't told it pauses (ENG-24674).
 */
const PAUSES_AFTER_60_DAYS =
  /^(?=[^\n]*\b60[- ]days?\b)(?=[^\n]*\bpaus)(?=[^\n]*\b(?:booking )?link\b)[^\n]*No meeting times available/imu;

/** MCP and the public APIs reach the Cold Email Agent, not only CRM records (ENG-24674). */
const MCP_COVERS_COLD_EMAIL_AGENT =
  /\bMCP\b[^\n]*\bCold Email Agent\b|\bCold Email Agent\b[^\n]*\bMCP\b/u;

/**
 * The warm-up limits as a bare list with no week after them, such as
 * "20/35/50 weekly" (ENG-25040). A list the weeks follow ("20, 35 and 50 a
 * day in the first, second and third weeks") is right.
 */
const SEP = String.raw`\s*(?:[/,\-–→]|,? and)\s*`;
const WARM_UP_LIST = new RegExp(
  String.raw`\b20${SEP}35${SEP}50\b(?![^\d\n]{0,40}\b(?:first|1st|weeks? (?:1|one))\b)`,
  "iu"
);

/** The three limits, then their weeks in the same order. */
const LIMITS_THEN_WEEKS = String.raw`\b20${SEP}35${SEP}50\b[^\d\n]{0,40}\bfirst${SEP}second${SEP}third\b`;

/**
 * A warm-up limit beside its week, as "first week", "its first" or "week 1",
 * either way round, or the three limits followed by their three weeks.
 */
const inWeek = (limit: number, ordinal: string, n: number, word: string) => {
  const week = `(?:${ordinal}(?: week)?|week (?:${n}|${word}))`;
  return new RegExp(
    String.raw`\b${limit}\b[^\d\n]{0,40}?\b${week}\b|\b${week}\b[^\d\n]{0,25}?\b${limit}\b|${LIMITS_THEN_WEEKS}`,
    "iu"
  );
};

/** Each warm-up limit with its week. */
const WARM_UP_WEEKS = [
  inWeek(20, "first", 1, "one"),
  inWeek(35, "second", 2, "two"),
  inWeek(50, "third", 3, "three"),
];

/** After the warm-up only the workspace limit applies (ENG-25040). */
const AFTER_WARM_UP =
  /\bafter (?:3|three) weeks\b[^\n]*\bworkspace\b|\bworkspace\b[^\n]*\bafter (?:3|three) weeks\b/iu;
/** Reads as if calls stop after week 3 (ENG-25058). */
const NONE_AFTER_WARM_UP = /\bnone after (?:3|three) weeks\b/iu;
/** The workspace limit: 50 unless changed, at most 75. */
const WORKSPACE_LIMIT = /\bworkspace\b[^\n]*\b50\b[^\n]*\b75\b/iu;
/** A number's daily limit is the smaller of the workspace and warm-up limits, on one line (ENG-25080). */
const DAILY_LIMIT_SMALLER =
  /^(?=[^\n]*\b(?:smaller|lower|lesser) of\b)(?=[^\n]*\bworkspace\b)[^\n]*\bwarm[- ]?up limits?\b/imu;
/** A "Watch" number gets half its limit. */
const WATCH_HALVES =
  /"Watch"[^\n]*\bhal(?:f|ves?)\b|\bhal(?:f|ves?)\b[^\n]*"Watch"/iu;

/** A retired number nobody was using (ENG-25051). */
const UNUSED = String.raw`\b(?:nobody|no one|unused|not (?:being )?used|(?:was|is)n['’]?t (?:being )?used|not in use)\b`;
/** Someone was using this number. */
const USED = String.raw`\b(?:someone|anyone|a rep)\s+(?:was|is|has been)\s+using (?:it|the number|that number)\b|\b(?:it|the number|that number) (?:was|is) (?:in use|being used)\b`;
const REPLACED = String.raw`\b(?:replac(?:ed|es|ement)|bought|buys?|purchas(?:ed|es)|gets? a new (?:one|number))\b`;
/** Not replaced or bought, with the negation on the verb itself. */
const NOT_REPLACED = String.raw`(?:\b(?:not|never)\s+(?:be\s+|get\s+)?|\b(?:is|are|was|does|do|wo|will)n['’]t\s+(?:be\s+|get\s+)?)(?:replac\w*|bought)\b|\bno replacement\b|\bnothing is bought\b`;
/**
 * A retired number nobody was using is not replaced, or is replaced only if
 * someone was using it (ENG-25051).
 */
const NOT_REPLACED_UNLESS_USED = String.raw`${UNUSED}[^\n.;,]*?(?:${NOT_REPLACED})|(?:${NOT_REPLACED})[^\n.;]*\b(?:if|when)\b[^\n.;]*${UNUSED}|\b(?:replac\w*|bought)\b[^\n.;]*\bonly (?:if|when)\b[^\n.;]*(?:${USED})|\bonly (?:if|when)\b[^\n.;]*(?:${USED})[^\n.;]*\b(?:replac\w*|bought)\b`;
const UNUSED_NOT_REPLACED = new RegExp(NOT_REPLACED_UNLESS_USED, "iu");
/**
 * A line saying a retired number is replaced or a new one bought, without
 * saying one nobody was using is not (ENG-25051).
 */
const RETIRED_ALWAYS_REPLACED = new RegExp(
  String.raw`^(?=[^\n]*\bretire[ds]?\b)(?![^\n]*(?:${NOT_REPLACED_UNLESS_USED}))[^\n]*${REPLACED}`,
  "imu"
);
/** Replacements are bought only in the US. */
const US_ONLY =
  /^(?![^\n]*\boutside\b)[^\n]*(?:\bonly\b[^\n]*\b(?:US|United States)\b|\b(?:US|United States)\b[^\n]*\bonly\b)/mu;
const LOW_FUNDS = String.raw`\bfunds?\b[^\n]*(?<!\bnot (?:too )?)\b(?:too low|low|insufficient|run out)\b|(?<!\bnot )\b(?:not enough|insufficient)\b[^\n]*\bfunds?\b`;
/** Nothing is bought when phone funds are too low, or only with enough funds. */
const FUNDS_TOO_LOW = new RegExp(
  String.raw`(?:${LOW_FUNDS})[^\n]*(?:${NOT_REPLACED})|(?:${NOT_REPLACED})[^\n]*(?:${LOW_FUNDS})|\b(?:needs?|requires?|with|only if there are) enough (?:phone )?funds\b`,
  "iu"
);
/** A "Watch" number's half limit is rounded down: 50 becomes 25. */
const WATCH_ROUNDED_DOWN =
  /\bWatch\b[^\n]*\b(?:rounded|rounds?|rounding) down\b|\bWatch\b[^\n]*\b50\b[^\n]*\b25\b/iu;

/** The "Numbers for each rep" list, which only High-volume Calling has (ENG-25058). */
const NUMBERS_FOR_EACH_REP =
  /^(?=[^\n]*\b[Hh]igh-volume\b)(?=[^\n]*\bNumbers for each rep\b)/mu;
/** What each rep in that list shows. */
const ENOUGH_OR_NEEDS_MORE =
  /^(?=[^\n]*\bEnough numbers\b)(?=[^\n]*\bNeeds N more\b)/imu;
/** "Assign Numbers" says how many unused numbers it will use and how many it will buy, before it buys. */
const ASSIGN_SAYS_FIRST =
  /^(?=[^\n]*\bAssign Numbers\b)(?=[^\n]*\b(?:first|before)\b)(?=[^\n]*\bhow many\b)(?=[^\n]*\bunused\b)[^\n]*\b(?:buy|buys|bought|purchase)\b/imu;
/** It never buys more numbers than you confirm. */
const BUYS_ONLY_CONFIRMED =
  /\b(?:never buys? more than|(?:buys?|purchases?) (?:only|no more than)|only (?:buys?|purchases?))\b[^\n]{0,30}\bconfirm/iu;
/** A number with fewer than 30 calls in the last 3 days keeps its word. */
const FEW_CALLS_KEEPS_WORD =
  /^(?=[^\n]*\b(?:fewer than|under|less than|below) 30 calls\b)(?=[^\n]*\b(?:3|three) days\b)(?=[^\n]*\bkeeps?\b)/imu;
/** What "All your calling numbers have reached their daily limit" means, and what to do. */
const ALL_NUMBERS_AT_LIMIT =
  /^(?=[^\n]*\breached their daily limit\b)(?=[^\n]*\b(?:every|each|all(?: the)?) numbers? (?:the|a) rep can call from\b[^\n]*\bWatch\b[^\n]*\blimit\b)(?=[^\n]*\badd (?:another|a new|more|a)\b[^\n]{0,10}\bnumbers?\b)/imu;
/** We ask the phone company to remove a spam label. */
const ASK_LABEL_REMOVED =
  /^(?=[^\n]*\blabel)(?=[^\n]*\bask\w*\b[^\n]{0,40}\b(?:company|carrier)\b[^\n]{0,20}\bremov)/imu;
/** Still labelled after about 3.5 days, we ask again. */
const ASK_AGAIN_AFTER_DAYS =
  /^(?=[^\n]*\b3\.5 days\b)(?=[^\n]*\b(?:again|second|re-?asks?)\b)/imu;

/** A teammate word (ENG-25060). */
const TEAMMATE = String.raw`\b(?:teammates?|team members?|colleagues?)\b`;
/** A sentence's start: a line start, or a full stop not ending "e.g." or "i.e.". */
const SENTENCE_START = String.raw`(?:^|\n|(?<!\b(?:e\.g|i\.e))\.(?=\s|$))`;
/** A character inside the same sentence. */
const IN_SENTENCE = String.raw`(?:[^.\n]|\.(?=\S)|(?<=\b(?:e\.g|i\.e))\.)`;
const ALL_TIME_TO_THIS_MONTH = String.raw`${IN_SENTENCE}*\bAll time\b${IN_SENTENCE}*\bThis month\b`;
/**
 * A sentence saying a counts filter on "All time" becomes "This month" with
 * no teammate: it changes only when a teammate is picked (ENG-25060).
 */
const ALL_TIME_ALWAYS_THIS_MONTH = new RegExp(
  `${SENTENCE_START}(?!${IN_SENTENCE}*${TEAMMATE})${ALL_TIME_TO_THIS_MONTH}`,
  "iu"
);
/** Picking a teammate turns "All time" into "This month", in one sentence. */
const TEAMMATE_ALL_TIME = new RegExp(
  `${SENTENCE_START}(?=${IN_SENTENCE}*${TEAMMATE})${ALL_TIME_TO_THIS_MONTH}`,
  "iu"
);

/**
 * Viewing campaigns tied to the Cold Email Agent and the AI SDR both: either
 * one, enabled for clients, is enough (ENG-25228). A clause that also says
 * either one, or "or", is left alone.
 */
const BOTH_AGENTS_TO_VIEW_CAMPAIGNS = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*(?:\beither\b|\bone of\b|\bAI SDR or\b|\bor (?:the )?(?:AI SDR|Cold Email Agent|both)\b))` +
    IN_CLAUSE(
      String.raw`(?:\bCold Email Agent (?:and|plus|&) (?:the )?AI SDR\b|\bboth\b)`
    ) +
    IN_CLAUSE(String.raw`\bview\w* campaigns\b`),
  "imu"
);

/**
 * A summary line making the AI Account Manager a Client's only AI tool, with
 * no read-only "Chat" beside it: Clients on an Acquisity workspace with the
 * Agent have that too, and a summary line stands alone (ENG-22637).
 */
const ACCOUNT_MANAGER_ONLY_AI =
  /^(?![^\n]*\bChat\b)[^\n]*\b(?:no (?:other )?AI tools?|only AI tool)\b/iu;

/**
 * The "Permissions" tab of "Settings" > "Acquisity Agent" is in an
 * acquisity_agent gate on every page that is shown without that feature
 * (ENG-25501, ENG-26088).
 */
const AGENT_PERMISSIONS_NOTE = `${AGENT_SETTINGS_NOTE} The "Permissions" tab is only on workspaces where the Acquisity Agent has been turned on: say that condition on every line naming it or its tabs, sub-points included, never only on a heading above them (ENG-25501).`;

/**
 * "I don't know yet" tied to the Acquisity Brain in one clause: the button
 * leaves the answer for the first campaign, and only given answers are saved
 * to the Brain (onboarding/index.mdx, ENG-25703).
 */
const DONT_KNOW_TO_BRAIN =
  /\bI don['’]t know yet\b[^.;\n]*\bAcquisity Brain\b|\bAcquisity Brain\b[^.;\n]*\bI don['’]t know yet\b/iu;

const NO_CALENDAR = String.raw`\bwithout\b[^\n]*\b(?:calendar|meeting link)\b`;

/**
 * A line saying the AI SDR can book without a calendar or meeting link, in
 * either order, that doesn't say it's with Calendly (onboarding/index.mdx's
 * Calendly gate, ENG-25703). A line saying it can't, or needs both, is the
 * page's own limit for every workspace.
 */
const BOOKS_WITHOUT_CALENDAR_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*\bCalendly\b)(?![^\n]*(?:\b(?:cannot|not|never|needs?|until|unless)\b|n['’]t\b))[^\n]*(?:\bbook\w*\b[^\n]*${NO_CALENDAR}|${NO_CALENDAR}[^\n]*\bbook\w*\b)`,
  "imu"
);

/**
 * Corrections for the Help Centre facts Foreman#518's reviews found dropped or
 * garbled and the guide on main still lacks (ENG-23227). Each has a note, and
 * a check only where one can catch the missing label or wrong claim alone.
 */
export const REVIEW_CORRECTIONS: GuideCorrection[] = [
  {
    note: `Without the Acquisity Agent it can't read your campaigns, CRM or call recordings: say to paste the exact campaign numbers, email copy, call notes or lead-list context in. It reads who you sell to, what you sell and your website from Acquisity Brain only on workspaces with the Cold Email Agent: say with the Cold Email Agent on every line naming the Brain (ENG-24353). The page's header no longer says "AI Consultant": never describe the header (ENG-26189). ${AGENT_PERMISSIONS_NOTE}`,
    reject: [
      AGENT_PERMISSIONS_UNSCOPED,
      COLD_EMAIL_TABS_UNSCOPED,
      CONSULTANT_HEADER,
    ],
    rejectSummary: [
      /^(?![^\n]*(?:\bCold Email Agent\b|\bwhere (?:it (?:is|has been) |it['’]s )?turned on\b))[^\n]*\bAcquisity Brain\b/iu,
    ],
    require: [/\bcall notes\b/iu],
    slugs: ["ai-consultant"],
  },
  {
    note: AGENT_PERMISSIONS_NOTE,
    reject: [AGENT_PERMISSIONS_UNSCOPED, COLD_EMAIL_TABS_UNSCOPED],
    slugs: [
      "ai-consultant/faq",
      "ai-consultant/faq/what-are-the-ai-consultant-modes",
      "workspace-settings",
    ],
  },
  {
    keepWords: 100,
    note: 'Keep the burnt-inbox steps in order: remove the inbox from active campaigns (switching "Enabled" off also stops warmup); check the list, the copy, whether it sent before it was ready, and SPF, DKIM and DMARC; buy a pre-warmed inbox (fastest) or a DFY inbox; swap the inboxes on each affected campaign\'s "Settings" tab; let the old inbox rest for weeks, or cancel its domain in "Settings" > "Billing" > "Email domains and inboxes". Keep the whole cold email agent pause rule: only if the cold email agent is on, while a third or more inboxes can\'t send it stops adding leads and building new campaigns; leads or a new campaign you ask the agent for aren\'t held back; it starts again after a daily check finds fewer than a third not sending, or when you mark the alert as fixed. Keep one line in the limits list with the whole pause rule: the agent on, a third or more, leads and new campaigns stopped, asked-for leads and campaigns going through, and both ways it starts again. On "Error" with no "Reconnect": an inbox you connected from your own email provider is fixed in that provider; otherwise ask for a person in the support chat. Never "fix it in your email provider or ask support" for every inbox (ENG-24587). Say "Replace if it drops below 80%" once, not again as its own "Below 80%" rule (ENG-26189).',
    rejectSummary: [AGENT_PAUSE_PARTIAL, PROVIDER_OR_SUPPORT],
    require: [
      BELOW_80_ONCE,
      /\bSettings"?\s+tab\b/iu,
      /\bweeks\b/iu,
      OWN_PROVIDER_FIXED,
      ERROR_ROUTE_BY_INBOX,
      ...AGENT_PAUSE_FACTS,
    ],
    requireSummary: { cannot: [new RegExp(TRIGGER, "iu")] },
    slugs: ["cold-email-agent/email-accounts/health-and-troubleshooting"],
  },
  {
    note: 'Disconnecting an Outlook account asks what happens to the emails it already copied in: "Keep them" leaves every email and person where it is; "Remove them" deletes those emails and the people added from them, except emails linked to a deal, emails a teammate\'s connected account also received, and people with deals, tasks, notes, other emails or changes by your team. Removing can\'t be undone.',
    require: [/Remove them/u],
    slugs: ["crm/faq/how-do-i-keep-personal-emails-out-of-my-crm"],
  },
  {
    note: 'When you disconnect a connected account, you choose whether to keep the emails it already copied into your CRM or remove them. Say that next to the disconnect line. Personal settings follow you across all workspaces except your job title, which you can set differently in each workspace: say that exception in the line that says settings follow you (ENG-22419). With the "Zoom" meeting link type, Acquisity creates meetings with automatic recording off only on workspaces without Zoom Cloud Recordings: say "without Zoom Cloud Recordings" on that line (ENG-25104).',
    rejectSummary: [ZOOM_RECORDING_OFF_UNSCOPED],
    require: [JOB_TITLE_EXCEPTION],
    slugs: ["account-settings"],
  },
  {
    note: '"Merge all" leaves in the list the other pairs with two different real names or different owners: the word "other" matters, because two named people who are the only two on a phone number, and the "Brenda" and "Brenda G" case, merge even with different owners. Keep "other" in every "Merge all" line.',
    rejectSummary: [
      /\bMerge all\b(?![^\n]*\bother\b)[^\n]*\bdifferent owners\b/iu,
    ],
    slugs: ["crm/merging-records"],
  },
  {
    note: 'Clients get no AI tools beyond the Client Portal\'s AI Account Manager, and, on an Acquisity workspace with the Acquisity Agent, its read-only "Chat", never on a white-label partner portal. On a white-label portal the partner can turn on the Cold Email Agent or the AI SDR for clients: say that exception on the "Client" line. Clients can view campaigns when the partner enables either one: say "or" on every line about viewing campaigns, never that both are needed (ENG-25228).',
    reject: [BOTH_AGENTS_TO_VIEW_CAMPAIGNS],
    rejectSummary: [ACCOUNT_MANAGER_ONLY_AI],
    require: [/\bwhite-label\b/iu],
    slugs: ["workspace-settings/members"],
  },
  {
    note: 'Close and GoHighLevel also connect with "Paste a key instead" (a Close key, or a GoHighLevel private integration token and the sub-account\'s "Location ID"). A card that says "Could not check" means we couldn\'t reach the old CRM just now and nothing was disconnected: click "Check again".',
    require: [/Paste a key instead/u, /Check again/u],
    slugs: ["crm/moving-from-another-crm"],
  },
  {
    note: 'Say "call type or meeting type" wherever you say what to check, as the article does.',
    require: [/\bmeeting type\b/iu],
    slugs: [
      "ai-sdr/faq/scheduling-calendar/why-is-the-ai-sdr-booking-30-minute-events-when-i-set-it-to-15-minutes",
    ],
  },
  {
    note:
      "The 100-person minimum is only for people you describe or find with filters. A CSV upload (name, email and industry for each person) has no minimum and uses no credits. Put the minimum beside described people, never after both sources. " +
      WARMING_UP_CAN_SEND,
    reject: [
      /^(?![^\n]*\b(?:no minimum|free)\b)[^\n]*\bCSV\b[^\n]*\bor\b[^\n(]*,\s*(?:minimum|min\.?|at least) 100\b/imu,
    ],
    slugs: ["cold-email-agent/getting-started/your-first-campaign"],
  },
  {
    note: 'Keep the condition: when the campaign playbook starts a workflow on a yes and the same reply asks whether it\'s an AI, the workflow still starts, and the email with its result answers the question first. If that workflow places an AI phone call, it doesn\'t start and the conversation comes to you. Say "a workflow the campaign starts when a prospect says yes", never "yes-workflow".',
    require: [/\bworkflow\b[^\n]*\byes\b|\byes\b[^\n]*\bworkflow\b/iu],
    slugs: [
      "ai-sdr/faq/inbox-replies/what-does-the-ai-sdr-say-when-someone-asks-if-its-an-ai",
    ],
  },
  {
    keepWords: 25,
    note: 'Name the screens "Get started" and "Ready", and keep every screen between them: the website screen ("I don\'t have one yet"), the workspace screen (workspace name, full name and job title), "What do you sell?", "Pick your plan" and the calendar and meeting link screen. On the paid plan\'s setup page, keep both "Check again" and "Try again" (ENG-25660). Keep: if activation fails, use the same activation button again, then ask in the support chat. Onboarding does not create a cold email campaign, CRM contacts or client workspace data; but connecting email with email access shows your last 90 days of emails with people already in your CRM on their records. Never say it creates no CRM data. "I don\'t know yet" means your AI SDR asks when you create your first campaign: say that on its line, never that "I don\'t know yet" sends anything to the "Acquisity Brain". Answers you give are saved to "Settings" > "Acquisity Brain" on Cold Email Agent workspaces, for everyone except Clients, in a sentence of their own. In the Calendly part, say "If you use Calendly" on the line about booking without a calendar or meeting link (ENG-25703). The page\'s own limit is about booking on your calendar: on any line saying meetings can\'t be booked without a calendar and a meeting link, say "on your calendar" (ENG-25705). Keep the optional workspace and profile pictures on the workspace screen (ENG-25707).',
    partPaths: {
      calendly_integration:
        '"Campaigns" > the campaign\'s "Settings" tab > "Booking and replies" > "Who takes the calls"',
    },
    reject: [
      /\b(?:no|not?|doesn['’]t|does not|never)\b[^.;\n]*\bCRM data\b/iu,
      DONT_KNOW_TO_BRAIN,
      BOOKS_WITHOUT_CALENDAR_UNSCOPED,
    ],
    rejectSummary: [NEEDS_CALENDAR_UNSCOPED],
    require: [
      /\b(?:activation|button)\b[^\n]*\bagain\b[^\n]*\bsupport\b/iu,
      /\bI don['’]t have one yet\b/u,
      /\bworkspace\b[^\n]*(?:\n[^\n]*)?\bjob title\b|\bjob title\b[^\n]*(?:\n[^\n]*)?\bworkspace\b/iu,
      /\bcalendar\b[^\n]*(?:\n[^\n]*)?\bmeeting link\b|\bmeeting link\b[^\n]*(?:\n[^\n]*)?\bcalendar\b/iu,
      /\bCheck again\b[^\n]*(?:\n[^\n]*)?\bTry again\b|\bTry again\b[^\n]*\bCheck again\b/u,
      OPTIONAL_PICTURES,
    ],
    requireSummary: { cannot: [ON_YOUR_CALENDAR] },
    slugs: ["onboarding"],
  },
  {
    note: `${UNASSIGNED_NOTE} "Unassigned" is shown only in some workspaces: say so. ${DO_NOT_CONTACT_NOTE}`,
    partConditions: {
      conversations_responsible_mine: {
        checks: [SOME_WORKSPACES],
        says: "Only in some workspaces",
      },
    },
    reject: [UNASSIGNED_FOR_ADMINS, DO_NOT_CONTACT_UNDER_SCHEDULED],
    rejectSummary: [EVERYONE_SEE_ALL_ONLY],
    require: [EVERYONE_ALLOWED, SOME_WORKSPACES, /\bUnassigned\b/u],
    slugs: ["crm/conversations"],
  },
  {
    note: UNASSIGNED_NOTE,
    reject: [UNASSIGNED_FOR_ADMINS],
    rejectSummary: [EVERYONE_SEE_ALL_ONLY],
    require: [EVERYONE_ALLOWED],
    slugs: ["crm/conversations-mine"],
  },
  {
    keepWords: 60,
    note: `Keep: if nobody answers a question within 24 hours, the agent goes ahead with its plan only in "Autopilot" and only when that kind of change is set to "Run automatically", in one sentence. "Run actions when approvals expire" acts only when that switch is on. A new rule in "What you've taught it" is for your campaigns only by default, until you change who follows it. ${AGENT_PERMISSIONS_NOTE} There, only Owners and Admins can use "Undo" in "Settings" > "Acquisity Agent" > "Permissions", and only they see the "Undo in Permissions" link on the "Agent activity" page.`,
    reject: [
      AGENT_PERMISSIONS_UNSCOPED,
      COLD_EMAIL_TABS_UNSCOPED,
      /^(?![^\n]*Run automatically)[^\n]*\bonly in "?Autopilot\b/imu,
      /^(?![^\n]*\b(?:until|by default|unless)\b)[^\n]*\bnew rules?\b[^.;\n]*\bonly\b[^.;\n]*\b(?:Cold Email Agent|campaigns?)\b/imu,
    ],
    require: [
      /\bAutopilot\b[^\n]*\bRun automatically\b|\bRun automatically\b[^\n]*\bAutopilot\b/u,
    ],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/ai-agent"],
  },
  {
    keepWords: 15,
    note: 'Client users don\'t see the "Campaign brief" or "Settings" tabs: say both in a sentence of its own, and never that they see every tab but "Settings" (ENG-24564). Never put "(not for Client users)" after the tab list, which reads as if they see no tab. "Cancel launch" stops the queued launch and the campaign stays a Draft: say both. Keep that Client users don\'t see the header buttons (ENG-24553).',
    reject: [
      /^[^\n]*\bTabs?\b[^\n]*"Settings"\s*\((?:not for|hidden from|except(?: for)?) Client users?\)/imu,
      EVERY_TAB_BUT_SETTINGS,
    ],
    require: [
      CLIENT_HIDDEN_TABS,
      /\bCancel launch\b[^.;,\n]*\b(?<!")(?:stop|cancel)|\b(?<!")(?:stop|cancel)\w*[^.;,\n]*\bCancel launch\b/iu,
      /\bCancel launch\b[^\n]*\bDraft\b/iu,
    ],
    requireSummary: { who: [CLIENT_HIDDEN_TABS] },
    slugs: ["cold-email-agent/campaigns/managing-campaigns"],
  },
  {
    keepWords: 30,
    note: 'The "Status" filter has "Now" (current status) or "At any time" (current or any earlier status) at the top: say it whenever you describe filtering by status. Keep "Delete all" in the toolbar line. List all eleven skip reasons: duplicates in the file, already in another campaign in this workspace, already emailed in an earlier campaign, behind a company email filter, on the do-not-contact list, on the cold email blocklist, no email address, a broken email address, failed email verification, missing required info, and already in this campaign or weren\'t uploaded.',
    require: [
      /At any time/u,
      /\banother (?:of your )?campaigns?\b[^.;\n]*\bin (?:this|your) workspace\b|\banother of your campaigns\b/iu,
      /\b(?:weren['’]t|were not) uploaded\b/iu,
    ],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/leads"],
  },
  {
    note: 'Catch-all emails are kept aside for free, not added: a campaign adds and emails them only once "Send to catch-all emails" is on in its Settings tab, and each then costs 2 credits. Never say a kept catch-all costs credits before it is added.',
    reject: [
      /\bkept\b(?![^.;\n]*\b(?:free|once|added)\b)[^.;\n]*\b2 credits\b/iu,
    ],
    slugs: [
      "cold-email-agent/faq/lead-search/why-did-my-local-search-find-fewer-businesses-than-the-preview",
    ],
  },
  {
    keepWords: 80,
    note: 'On the "Calling" page, "Queues" and "Outcomes" both show only when the Power Dialer is on. Texts you send by hand still go out outside contact hours. Keep the per-team settings: the "Team" picker at the top of "Calling" chooses the whole workspace or one team; "Change for this team only" (on "Inbound", "Confirmation" and each calling list under "Queues") gives that team its own settings, and "Go back to workspace settings" undoes it. A team is also reached from "Settings" > "Phone & dialling" > "Team calls" > "Edit". Say "Queues" and "Outcomes" in one phrase. Keep: team ringing ("Ring available teammates") works for teams of up to 11 people; the four "Confirmation" settings ("Text people to confirm their booked call", "Send the text", "Call people who haven\'t replied by", "The text"); texts sent by a Sequence follow the text hours in Sequences settings (ENG-22370). Owners and admins turn a teammate off shift with the "On shift" switch on that member\'s row inside a team ("Settings" > "Teams", then pick the team) (ENG-24348).',
    rejectSummary: [ON_SHIFT_TEAM_ROW],
    require: [
      /Change for this team only/iu,
      /\bQueues"? and "?Outcomes\b[^\n]*\bPower Dialer\b/iu,
      /\bup to 11\b/iu,
      /Text people to confirm their booked call/u,
      /Call people who haven['’]t replied by/u,
      /Go back to workspace settings/u,
      /Send the text/u,
      /\bThe text\b/u,
      /"?Team"? picker\b/iu,
      /\bSequences?\b[^\n]*\btext hours\b|\btext hours\b[^\n]*\bSequences?\b/iu,
    ],
    slugs: ["crm/contact-hours-and-calling-settings"],
  },
  {
    note: 'Keep both banners whole: "Provisioning failed" means setup stopped and isn\'t being retried automatically, so click "Retry". "We\'ve refunded your order" says how the money came back where we can confirm it: to your card (banks usually take 5-10 business days to show it), as account credit, or as a new credit in place of a discount you used. Say the refund rule in full: "Domains aren\'t refundable once registered." A past run cut it to "domains aren\'t once registered", which says nothing. The Acquisity Agent, and your own tools through an API key, buy pre-warmed domains and inboxes only: say "pre-warmed" on the lines about buying from the agent or API (ENG-24353). Keep the "Provider" column\'s fact in full: it shows a Google icon, because pre-warmed inboxes all use Google (ENG-25660). Both kinds of inbox, pre-warmed and done-for-you, need sending set up before you can buy them: say so on the summary line, never only "pre-warmed", and never that "Choose done-for-you" stays available (ENG-26303).',
    reject: [
      /\b(?:aren['’]?t|are not) once registered\b/iu,
      DOMAIN_18_NOT_PRE_WARMED,
      DFY_WITHOUT_SENDING,
    ],
    rejectSummary: [PRE_WARMED_ONLY_NEEDS_SENDING],
    require: [
      /\bretried automatically\b/iu,
      /\bbusiness days\b/iu,
      /\bpre-warmed\b[^\n]*\bGoogle\b|\bGoogle\b[^\n]*\bpre-warmed\b/iu,
    ],
    requireSummary: { cannot: [BOTH_KINDS_NEED_SENDING] },
    slugs: ["cold-email-agent/email-accounts/buying-inboxes"],
  },
  {
    keepWords: 50,
    note: 'The message a second person hears ("Message when a second person answers") is the same for every workspace, and nobody can change it, because US calling rules set its words. Owners and admins can see it in "Settings" > "Phone & dialling", on the "Team calls" tab. Never say anyone can change, edit or save it, or give it a character limit or a "Save message" button. Never say only admins see it. Keep "Why fewer people ring than you picked" whole: as dropped calls near the 3% limit, the dialer rings at most 2 people at once from 2% dropped and one at a time from 2.8%, a little sooner when 30% or more answer, and goes back up by itself within about 15 seconds as more people answer without being dropped. The rep\'s choice in "Lines at once" stays as set. Only when one session drops too many of its own answers after its first 30 does "Lines at once" drop by one, with "Now calling 2 at a time" (or 1), and the rep can raise it again. Never say "Lines at once" drops whenever the limit is near (ENG-24643). "Paused" on "2 at once" or "3 at once" means ringing that many would push dropped calls over 3% of people who answered in the last 30 days: give that as its condition, never the limit\'s "at or below 3%" on its own (ENG-24670).',
    reject: [
      SECOND_PERSON_ADMINS_ONLY,
      SECOND_PERSON_EDITABLE,
      LINES_AT_ONCE_DROPS_NEAR_LIMIT,
    ],
    rejectSummary: [PAUSED_UNDER_LIMIT],
    require: FEWER_RING_FACTS,
    requireSummary: { cannot: [PAUSED_OVER_LIMIT] },
    slugs: ["crm/calling-several-people-at-once"],
  },
  {
    note: 'Every workspace has Local business leads, with nothing to turn on, unless a white-label partner hides it from its workspaces. Never say it is hidden, off or unavailable on white-label partner workspaces without "unless a partner hides it".',
    reject: [
      /^(?![^\n]*(?:\b(?:unless|if|when|whether|can|may|chooses?|decides?|hides|has hidden|have hidden)\b|\bhidden by\b))(?=[^\n]*\bwhite-label\b)[^\n]*\b(?:hidden|not (?:available|shown)|unavailable|off)\b/imu,
    ],
    slugs: ["cold-email-agent/campaigns/local-business-leads"],
  },
  {
    note: 'Only a local search that stopped before it found any emails added and charged nothing. A search that stopped partway, such as running out of lead credits, kept the leads it had added and charged 2 credits for each; the card says how many leads are waiting, and "Add the rest" adds them after a top-up. Never say a search that stopped early charged nothing without "before it found any emails".',
    reject: [
      /^(?![^\n]*(?:\bbefore\b[^\n]*\bemails?\b|\b(?:no|any) emails?\b|\b(?:if|when|and) nothing (?:was |is )?added\b|\b\d+ credits?\b|\b(?:charged|paid) for\b))(?=[^\n]*(?:\bstop(?:s|ped)? (?:early|partway|short)\b|\bdid(?:n['’]?t| not) finish\b))[^\n]*\b(?:nothing|not|no|weren['’]?t|wasn['’]?t)\b[^\n]*\b(?:charg\w*|paid|pay|cost\w*)\b/imu,
    ],
    slugs: [
      "cold-email-agent/faq/lead-search/what-does-the-local-search-breakdown-card-mean",
    ],
  },
  {
    keepWords: 30,
    note: 'In a workspace with personal templates, "Duplicate" (makes your own personal copy) shows on every template, team and personal, and "Share with team" only on personal templates you can edit. The page\'s "show only when your workspace has personal templates" is about the workspace, not the template: without personal templates every template is a team template and neither option shows. Never say "Duplicate" is only on personal templates or that a team template can\'t be duplicated. A text template takes up to 10 files, with images up to 5 MB in total and other files up to 600 KB in total: the limits are for the whole text, never each file. Say "Duplicate" makes your own personal copy, and "Delete" leaves the text of messages already sent unchanged. Say "Duplicate" and "Share with team" show only when the workspace has personal templates, never that they need personal templates. Only an agent can\'t add an email template once the workspace has 1,000 of them: say "an agent". The email limit, 20 files and 20 MB in total, is for email template attachments: say "template" on that line (ENG-24353). On the agent line say all three: an agent can edit, delete and share email and text templates, it can use text templates only when the workspace has phone calling, and it can\'t add or change attachments (ENG-24518).',
    reject: [
      ...DUPLICATE_PERSONAL_ONLY,
      /\bDuplicate\b[^.;\n]*\bneeds? (?:your )?personal templates?\b/iu,
      TEXT_LIMIT_PER_FILE,
      /(?:^|[.;])(?=[^.;\n]*\bteam\b)(?![^.;\n]*\b(?:but|without|workspace)\b)[^.;\n]*?(?:\b(?:can(?:no|['’])?t|not|never) (?:be )?duplicat\w*|\bduplicate\b\W+(?:is not|isn['’]t|doesn['’]t show|never shows?)\b)/imu,
    ],
    rejectSummary: [
      /^(?![^\n]*(?:\btemplates?\b|Attach files))[^\n]*\b20 files\b/iu,
      /^(?![^\n]*\bagents?\b)[^\n]*\b1,000\b/iu,
    ],
    require: AGENT_TEMPLATE_FACTS,
    slugs: ["workspace-settings/messaging"],
  },
  {
    keepWords: 70,
    note: 'Put the skip reasons under the article\'s "Who gets skipped" heading, by name. Keep that people you can\'t call right now are skipped. Keep: "Save any changes first" to the saved view before "Power dialler"; on the start screen, check the Caller ID and the ring time before "Start calling". In another browser tab the next call waits until you come back, unless you turn on "Keep calling when I switch tabs", your own setting, off to begin with; typing, an open pop-up or an open text still hold it (ENG-22_370). For owners and admins, name the controls as the app shows them: "Settings" > "Calling", the "Team" menu at the top of that page, and its "Whole workspace" choice. The article\'s bold "Which outcomes a calling list shows" and "Which team you are editing" start its list items and are not labels in the app, so never quote them (ENG-24534). Opening the Power Dialer in a second tab or on another computer does not stop the first: the first tab stops only after "Resume session" is clicked in the new one. The "Power dialler" button shows only where the Power Dialer is turned on for the workspace and phone calling is set up. Where it is on and the button is missing, say to open a saved view of "People" or "Deals" and save any changes first; never say that is the only reason it can be missing, or that it is missing "unless" you do it. "Settings" > "Calling" sets which outcomes a calling list shows, their order and what happens after each: say "which", never only "the order". Start each of the article\'s parts ("Waiting for the next call", "Who Gets Skipped", "Text after no answer or voicemail", "For Owners and Admins", "If something goes wrong") with its name as a bold line of its own, such as **Who Gets Skipped**, never as a "- " bullet (ENG-24900).',
    reject: [
      /"Which (?:outcomes a calling list shows|team you are editing)"/iu,
    ],
    rejectSummary: [
      FIRST_TAB_STOPS,
      MISSING_BUTTON_ONE_CAUSE,
      OUTCOME_ORDER_ONLY,
    ],
    require: [
      /Who gets skipped/iu,
      /\bsave (?:any |your )?changes first\b/iu,
      /\bCaller ID\b/iu,
      /\bring time\b/iu,
      /Keep calling when I switch tabs/u,
      CANT_CALL_NOW_SKIPPED,
      /\btab\b[^\n]*\bwaits?\b|\bwaits?\b[^\n]*\btab\b/iu,
      /"Whole workspace"/u,
    ],
    requireSummary: { who: [OUTCOME_CHOICE] },
    slugs: ["crm/calling-a-list"],
  },
  {
    note: 'In the people search, "Business type" has six options: Marketing or creative agency, Software (SaaS), IT services, Consulting, Staffing and recruiting, and Manufacturer. List all six, or say "such as" when you list fewer (ENG-24348).',
    slugs: ["cold-email-agent/campaigns/lead-search-filters"],
  },
  {
    keepWords: 60,
    note: 'Keep the "What Each Status Means" labels with what each means: "Talking", "Ringing" (with how many people when more than one), "Writing notes", "Paused" and "Between calls". Keep the "If something goes wrong" rows: a dash where the numbers should be means Floor Command isn\'t set up for that person, so ask an owner or admin to set it up; a rep shows on the board only while they have the Power Dialer open (ENG-24348). Watching live calls is only on workspaces where Power Dialer has been turned on (the page\'s own condition); never name My Day as a condition of it, alone or beside Power Dialer, in the section or the summary, since My Day only holds the steps to "Calling now" (ENG-25718). In the summary, say that condition on a "What Acquisity cannot do" line, adding that "Calling now" opens from "My Day" if you name My Day (ENG-25714), and on a "Who can do what" line that an owner or admin sets up Floor Command for a person whose numbers show a dash (ENG-25705).',
    reject: [LIVE_CALLS_ON_MY_DAY],
    requireSummary: {
      cannot: [LIVE_CALLS_GATED],
      who: [FLOOR_COMMAND_SET_UP],
    },
    slugs: ["crm/watching-calls-live"],
  },
  {
    note: 'The 100MB and 20,000-row cap is for each campaign CSV upload. A CRM import takes up to 50 MB and 100,000 rows. Say "campaign" on every line giving the 100MB cap (ENG-24353).',
    reject: [/^(?![^\n]*\b(?:campaign|File too large)\b)[^\n]*\b100 ?MB\b/imu],
    slugs: [
      "workspace-settings/faq/billing-subscriptions/is-there-a-limit-on-how-many-leads-i-can-upload-or-store",
    ],
  },
  {
    keepWords: 200,
    note: 'The article is for reps too. Only "Phone & dialling", where the "Numbers" tab and its health words are, is for owners and admins, so a rep asks an owner or admin to check a number\'s health word. Never say the article or the health words are for owners and admins only without naming "Phone & dialling" (ENG-24353). Give each warm-up limit with its week: a new number calls at most 20 new people a day in its first week, 35 in its second week and 50 in its third week, and after 3 weeks only the workspace limit applies. Keep the workspace limit (50 unless changed, at most 75) and that "Watch" halves the limit. Never write the three numbers as a bare list such as "20/35/50" (ENG-25040). A retired number is replaced only when someone was using it: say "A retired number nobody was using is not replaced", that new numbers are bought this way only in the United States, and that nothing is bought when phone funds are too low or no number with that area code is free. Never say every retired number is replaced. Say once that a "Watch" number gets half its limit, rounded down (50 becomes 25) (ENG-25051). Say after 3 weeks only the workspace limit applies in those words, never "none after 3 weeks", which reads as if calls stop. Keep the page\'s how-to and troubleshooting parts, not only the health words (ENG-25058): we ask the phone company to remove a spam label and ask again if it is still there after about 3.5 days; owners with High-volume Calling see "Numbers for each rep" on the "Numbers" tab, where each rep shows "Enough numbers" or "Needs N more"; "Assign Numbers" fills every rep who is short, first says how many unused numbers it will use and how many it will buy from phone funds, and never buys more than you confirm; a number with fewer than 30 calls in the last 3 days keeps its word; and "All your calling numbers have reached their daily limit" means every number the rep can call from is a "Watch" number at its limit, so add another number. Write each of those facts whole, on one line of its own. Under "What Acquisity cannot do", keep one summary line each for the daily-limit rule (the smaller of the workspace limit or the warm-up limit), the warm-up limits with their weeks, and the "Watch" half limit (ENG-25080).',
    reject: [
      WARM_UP_LIST,
      NONE_AFTER_WARM_UP,
      /^(?![^\n]*Phone & dialling)(?:[^\n]*\b(?:article|page|Keeping Your Numbers Healthy|health words?)\b[^.;\n]*\b(?:(?:is|are) for owners?(?:\/| and | or )admins? only|only for owners? (?:and|or) admins?)\b|\s*(?:-\s+)?Owners?(?:\/| and | or )admins? only\.)/imu,
    ],
    rejectSummary: [RETIRED_ALWAYS_REPLACED],
    require: [
      ...WARM_UP_WEEKS,
      AFTER_WARM_UP,
      WORKSPACE_LIMIT,
      WATCH_HALVES,
      WATCH_ROUNDED_DOWN,
      UNUSED_NOT_REPLACED,
      US_ONLY,
      FUNDS_TOO_LOW,
      ASK_LABEL_REMOVED,
      ASK_AGAIN_AFTER_DAYS,
      NUMBERS_FOR_EACH_REP,
      ENOUGH_OR_NEEDS_MORE,
      ASSIGN_SAYS_FIRST,
      BUYS_ONLY_CONFIRMED,
      FEW_CALLS_KEEPS_WORD,
      ALL_NUMBERS_AT_LIMIT,
    ],
    requireSummary: {
      cannot: [DAILY_LIMIT_SMALLER, ...WARM_UP_WEEKS, WATCH_HALVES],
    },
    slugs: ["crm/keeping-your-numbers-healthy"],
  },
  {
    note: 'The article says "Small differences can still happen" after you compare on "All time". Never put "Small gaps can remain" in quotes as if the page said it (ENG-24353).',
    reject: [/"Small gaps can remain"/u],
    slugs: ["dashboard/faq/why-dont-dashboard-and-per-campaign-totals-match"],
  },
  {
    note: 'Opening the Power Dialer in a second tab or on another computer does not stop the first one: the new tab shows a card with "Resume session". The session moves only when you click "Resume session" in the tab you keep. Never say the other tab stops on its own (ENG-24353).',
    rejectSummary: [FIRST_TAB_STOPS],
    slugs: ["crm/faq/why-does-the-power-dialer-show-take-over-here"],
  },
  {
    note: 'Who the step runs as depends on how it runs: from a schedule or a trigger, with the access of the person who published the live version; when someone presses "Run", as them. Say both on the "Runs as" line (ENG-24353).',
    reject: [
      /^(?![^\n]*(?:\bschedul|\btrigger|\bon its own\b|\bpress))[^\n]*\bruns? as (?:the )?publisher\b/imu,
    ],
    slugs: ["ai-consultant/acquisity-agent/automations"],
  },
  {
    keepWords: 35,
    note: 'Only a platform-managed inbox in "Error" gets "Reconnect". If one has no "Reconnect", ask for a person in the support chat to repair it. An inbox from your own email provider ("Your own") is fixed in that provider, not by support: say so. Never say to ask the support chat for every other inbox (ENG-24518). When a platform-managed inbox in "Error" can\'t be reconnected from the app, its settings panel says to contact support: keep that (ENG-22419).',
    require: [OWN_PROVIDER_FIXED, PANEL_SAYS_CONTACT_SUPPORT],
    slugs: ["cold-email-agent/email-accounts"],
  },
  {
    keepWords: 20,
    note:
      'When the warm-up score drops, pause the inbox from all campaigns and leave warmup running. Never say to pause the inbox itself: a paused inbox stops warmup too. On the "Error" step: "Reconnect"; if it has none, a platform-managed inbox goes to a person in the support chat, and an inbox from your own email provider is fixed in that provider. Never send every inbox without "Reconnect" to the support chat (ENG-24522). ' +
      WARMING_UP_CAN_SEND,
    reject: PAUSE_INBOX_ITSELF,
    require: [OWN_PROVIDER_FIXED],
    slugs: ["cold-email-agent/email-accounts/warmup"],
  },
  {
    keepWords: 100,
    note: `Outcomes are one shared list of results the team logs after a meeting, and after a call too only when the workspace has calling. Never say outcomes cover calls without "when the workspace has calling" (ENG-24594). "Contact Status Changed", "Company Status Changed", "Contact Custom Field Changed" and "Company Custom Field Changed" are workflow triggers, each with its own filter ("Old Status", "New Status", "New Status name"; "Field", "Old value", "New value"): never call the triggers themselves filters. "Deal Custom Field Changed" is a trigger too. Give each trigger's own start in its own sentence: a Status changed in the record's header Status, its fields list or a table cell starts Status Changed; a custom field changed in the fields list or a table cell starts Custom Field Changed, and Status fields never start it. Both are also started by a single-record API update, a CRM workflow step or a lead form, and neither by creating a record, imports, bulk edits or API batch requests; a workflow's own steps never start that same workflow. Never say workflow steps, lead forms or API updates don't start them (ENG-25146). ${RECORDS_FIELDS_NOTE} ${CUSTOM_TEXT_CUT_NOTE} ${LOOP_RULES_NOTE} ${RECORDS_FIELDS_SHAPE_NOTE}`,
    reject: [
      CALL_OUTCOMES_UNCONDITIONAL,
      CHANGED_TRIGGERS_AS_FILTERS,
      CHANGED_TRIGGERS_SKIP_STEPS,
      ...CUSTOM_TEXT_CUT_UNSCOPED,
    ],
    rejectSummary: LOOP_RULES_GARBLED,
    require: [
      STATUS_CHANGED_SINGLE_API_UPDATE,
      CUSTOM_TEXT_CUT_IN_RUN,
      ...RECORDS_FIELDS_FACTS,
    ],
    slugs: ["workspace-settings/records-and-fields"],
  },
  {
    note: 'When no slot in the next 14 days fits, the AI SDR looks up to 60 days ahead, then sends your saved booking link. With no usable time in the next 60 days and no booking link saved, it pauses the conversation and alerts you once with "No meeting times available": say that on the same line as the 60-day search and the booking link. Never say it asks prospects for their times when nothing in 14 or 60 days fits. It asks for their times only when it couldn\'t read your calendar, after a "No meeting times available" alert until the conversation is handed back, or when the prospect asks for your booking link and none is saved (ENG-24674).',
    rejectSummary: [ASKS_FOR_TIMES_WHEN_NONE_FREE],
    requireSummary: { cannot: [PAUSES_AFTER_60_DAYS] },
    slugs: [
      "ai-sdr/faq/scheduling-calendar/why-is-the-ai-sdr-asking-prospects-for-their-times-instead-of-offering-slots",
    ],
  },
  {
    keepWords: 20,
    note: 'Public REST APIs and MCP cover CRM records and the "Cold Email Agent": MCP connects Claude, Codex and Cursor to Cold Email Agent tools and supported CRM records. Keep that on one line naming MCP and the Cold Email Agent, so nobody reads Claude as reaching only the CRM (ENG-24674).',
    require: [MCP_COVERS_COLD_EMAIL_AGENT],
    slugs: [
      "account-settings/faq/can-i-connect-acquisity-to-claude-zapier-slack-or-ghl",
    ],
  },
  {
    keepWords: 10,
    note: 'A counts filter set to "All time" changes to "This month" only when you pick a teammate on it. Say so in one sentence naming the teammate, as the Help Centre does: When you pick a teammate on a filter set to "All time", it changes to "This month". Never say a counts filter on "All time" becomes "This month" without the teammate, so nobody is told they cannot count over all time (ENG-25060).',
    reject: [ALL_TIME_ALWAYS_THIS_MONTH],
    require: [TEAMMATE_ALL_TIME],
    slugs: ["crm/views-and-filters"],
  },
];
