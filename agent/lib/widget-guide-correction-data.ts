import type { GuideLimits } from "./widget-guide-cache.js";
import {
  BRAIN_OFFERS_NEW_TEXT,
  GAP_CORRECTIONS,
} from "./widget-guide-gap-corrections.js";
import { RECORD_SUMMARY_CORRECTIONS } from "./widget-guide-record-summary-corrections.js";
import { REVIEW_CORRECTIONS } from "./widget-guide-review-corrections.js";
import { HELP_CENTRE_SLIP_CORRECTIONS } from "./widget-guide-slip-corrections.js";
import {
  MULTI_START_GATED,
  PHONE_BILLING_FIRST,
  REMINDER_EXCEPTION,
  SUMMARY_HEADING_IN_SECTION,
  SUMMARY_HEADING_NOTE,
  WINDOW_WITHOUT_MEETING_CONDITION,
} from "./widget-guide-ticket-checks.js";

/**
 * Lines a guide regeneration got wrong that the Help Centre gets right
 * (ENG-21059). Each output is cached under a hash of its inputs, so a wrong
 * line stays until something changes them: a correction's note and checks go
 * into its articles' inputs, which redoes those articles and their summary
 * lines only, and the note tells the model what a past run misread. The checks
 * then refuse the wrong line if it comes back: a section that fails is
 * distilled again, and a summary line that fails is dropped, since its article
 * section keeps the fact. A correction's `requireSummary` asks the summary
 * call again when the kept lines lack a fact; the last try is kept and its gaps
 * are reported in the PR body. A correction with a `path` sets the articles'
 * "Get here:" line outright, with no model call. Add one when a guide review
 * finds a line the article contradicts and the article is already clear.
 * A section refused on every try stops the whole regeneration, so a new check
 * refuses the wrong claim only: test it against the article's own text and the
 * last good generated section, and dispatch the widget-guide workflow once it
 * merges (ENG-21344, where a too-strict check stopped three runs).
 */
export interface GuideCorrection {
  /**
   * Words added to the article's allowance for the facts the note asks it to
   * keep, so it keeps them as well as the page's others (ENG-22623).
   */
  keepWords?: number;
  /** What a past run got wrong, in the article's own terms. */
  note?: string;
  /** The "Get here:" path these articles always get. */
  path?: string;
  /** Neither the article's section nor a summary line citing it may match these. */
  reject?: RegExp[];
  /**
   * A summary line citing the article may not match these. A summary line
   * stands alone, so it must carry a rule the section can split over lines.
   */
  rejectSummary?: RegExp[];
  /** The article's section, and only the section, must match each of these. */
  require?: RegExp[];
  /**
   * The article's kept summary lines in each part, taken together, must match
   * each of these: "who" is the role summary the widget repeats to non-owners.
   */
  requireSummary?: Partial<Record<keyof GuideLimits, RegExp[]>>;
  slugs: string[];
}

const CREDITS_NOTE =
  'Only plan credits and one-time packs never expire. No credit resets on the billing date. Say the never-expire rule in its own sentence, apart from monthly packs. Monthly-pack credits carry over only while the pack is active, so also say: "If the pack ends, its credits end with it."';

const NEVER =
  "(?:never|don['’]?t|doesn['’]?t|do not|does not|won['’]?t|will not|aren['’]?t meant to)";

/**
 * A credit never expiring or resetting. Not resetting when the plan renews or
 * on the billing date is true of every credit, so that claim is left alone.
 */
const RENEWAL = String.raw`\b(?:renews|renewal|billing date)\b`;
const NEVER_ENDS = String.raw`(?:\b${NEVER} (?:reset (?:or|and) )?expire|(?<!${RENEWAL}[^.;\n]*)\b${NEVER} reset(?![^.;\n]*${RENEWAL}))`;

const ONLY_PLAN_AND_ONE_TIME = String.raw`\b(?:plan(?:-included)? credits|plan and one-time|one-time|one-off|top-?ups?)\b`;

/** Each claim is judged by its own clause, never by another on the line. */
const CREDITS_CHECKS = {
  reject: [
    new RegExp(
      String.raw`(?<!^#[^\n]*)(?<!${ONLY_PLAN_AND_ONE_TIME}[^.;,\n]*)${NEVER_ENDS}`,
      "imu"
    ),
    new RegExp(String.raw`\bmonthly\b[^.;\n]*${NEVER_ENDS}`, "iu"),
  ],
  require: [
    new RegExp(
      String.raw`(?<!\b${NEVER} (?:\w+ )?)\bend with (?:it|the pack)\b`,
      "iu"
    ),
  ],
};

/**
 * A claim is judged within its clause, which starts a line or follows "." or
 * ";": `CLAUSE + IN_CLAUSE(a) + IN_CLAUSE(b)` needs a and b in one clause.
 */
const CLAUSE = "(?:^|[.;])";
const IN_CLAUSE = (pattern: string) => String.raw`(?=[^.;\n]*${pattern})`;

const BILLING_PLANS = String.raw`\bBilling"?\s*(?:>|→)\s*"?View plans`;
const OTHER_ROLES = String.raw`\b(?:admins?|members?|clients?|everyone|anyone|all (?:roles|users))\b`;
const CANT = String.raw`\b(?:can[’']?t|cannot|can not|unable|not able|don[’']?t|do not)\b`;

/** The agent pausing a campaign, not a campaign that is already paused. */
const PAUSES = String.raw`\b(?:pauses|pausing)\b`;
const LOW_SPACE = String.raw`(?:\b2,?000\b|\b2k\b|\bfree (?:lead )?(?:slots|space)\b|\b(?:running out of|short (?:of|on)|low on) (?:lead )?(?:space|slots|room)\b|\b(?:space|room) is (?:tight|short|low|running out)\b)`;
/** Too little space for more leads: under 2,000 free slots, or nearly full. */
const TOO_LITTLE_SPACE = String.raw`(?:\b(?:under|below|fewer than|less than)\s+(?:2,?000|2k)\b|\b(?:running out of|short (?:of|on)|low on) (?:lead )?(?:space|slots|room)\b|\b(?:space|room|storage) is (?:tight|short|low|full|running (?:out|low))\b|\bworkspace is (?:nearly |almost )?full\b)`;
/** Limited to too little space, as Foreman#374 said of "Clear out old leads". */
const ONLY_LOW_SPACE = String.raw`[^.;\n]*(?<!\bnot )\bonly (?:(?:when|if|once|while|with)\b[^.;\n]{0,40}?)?${TOO_LITTLE_SPACE}`;

const SEES = String.raw`\b(?:sees?|shows?)\b`;
/** Who may chat with the Acquisity Agent and what it sees, from its "Who Has It" and "Good to Know". */
const AGENT_ACCESS = [
  /\b(?:everyone|all (?:members|users|roles|team members)|anyone)\b[^.;\n]*\bchat/iu,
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
 * Autopilot never asking at all. Never asking before or to do one step is
 * true, unless the step is one that always asks.
 */
const NEVER_ASKS = String.raw`\bnever (?:asks|pauses|waits|checks)\b`;
const ALWAYS_ASKED = String.raw`\b(?:guests?|mailbox|bug|SDR|webhooks?)\b`;
const AUTOPILOT_NEVER_ASKS = new RegExp(
  CLAUSE +
    IN_CLAUSE("Autopilot") +
    IN_CLAUSE(
      String.raw`(?:\basks nothing\b|${NEVER_ASKS}(?![^.;\n]*\b(?:before|to)\b)|${NEVER_ASKS}(?=[^.;\n]*${ALWAYS_ASKED}))`
    ),
  "imu"
);

/** Not after never, not or -n't, so "doesn't ask first" is no always-asks line. */
const NOT_NEGATED = String.raw`(?<!(?:\bnever|\bnot|n['’]t)\s(?:\w+\s)?)`;
/** A character of a "cannot skip asking" list: within its clause, before any exemption. */
const IN_LIST = String.raw`(?:(?!\b(?:but|except|unless|apart from|can skip|go(?:es)? ahead)\b)[^.;\n])`;
/** Each always-asks item; `near` is a character allowed between the AI SDR item's words. */
const ALWAYS_ASKED_EACH = [
  () => String.raw`\bguest`,
  () => String.raw`\b(?:own[- ]mailbox|your mailbox)\b`,
  () => String.raw`\bbug reports?\b`,
  (near: string) =>
    String.raw`(?:\b(?:leads?|questions?)\b${near}{0,40}\bAI SDR\b|\bAI SDR\b${near}{0,20}\b(?:leads?|questions?)\b)`,
];
/** A character after an "always asks" claim: on its line, or on an indented sub-bullet under it. */
const UNDER_CLAIM = String.raw`(?:[^\n]|\n(?=[ \t]+[-*•]))`;
/**
 * The always-asks list, each item on a line that says it holds on every
 * preset: after "always asks" or "asks first" on that line or an indented
 * sub-bullet under it, or in the clause of "cannot skip asking". Each item is
 * looked for on its own, so the four may share a line or take one each
 * (ENG-22702). The AI SDR item is a lead's question.
 */
const ALWAYS_ASKS = new RegExp(
  String.raw`^(?<![\s\S])` +
    ALWAYS_ASKED_EACH.map(
      (item) =>
        String.raw`(?=[\s\S]*?^(?=[^\n]*\b(?:always|(?:every|each|any) (?:preset|setting)|all (?:presets|settings))\b)[^\n]*?` +
        String.raw`(?:${NOT_NEGATED}\b(?:always asks?|asks? first)\b(?=${UNDER_CLAIM}{0,300}${item(String.raw`[^\n]`)})` +
        String.raw`|\b(?:can['’]?t|cannot|never)(?: do:?)? skips? asking\b(?=${IN_LIST}{0,300}${item(IN_LIST)})))`
    ).join(""),
  "imu"
);
/**
 * The Acquisity Agent's setting said to be shared with your team in one
 * clause: only the Cold Email Agent's is (ENG-24404). A clause that turns to
 * another subject with "while", "but" or ", and" first is kept.
 */
const ACQUISITY_AGENT_SHARED =
  /\bAcquisity Agent\b(?:(?!\b(?:while|but|whereas|unlike)\b|,\s*and\b)[^.;\n])*(?<!\b(?:not|never)\s|n['’]t\s)\bshared\b/iu;
const OWN = String.raw`\b(?:yours alone|your own|personal|(?:each|every) (?:person|member|user)['’]s own|their own|only you)\b`;
/** The Acquisity Agent's setting said to be each person's own, in either order (ENG-24404). */
const ACQUISITY_AGENT_OWN = new RegExp(
  String.raw`\bAcquisity Agent\b[^.;\n]*${OWN}|${OWN}[^.;\n]*\bAcquisity Agent\b`,
  "iu"
);
const OWNERS_AND_ADMINS = String.raw`\b(?:Owners?(?:,| and| or| &|\/)\s*Admins?|Admins?(?:,| and| or| &|\/)\s*Owners?)\b`;
/** The Cold Email Agent's setting said to be shared with your team (ENG-24404). */
const COLD_EMAIL_AGENT_SHARED =
  /\bCold Email Agent\b[^.;\n]*\bshared\b|\bshared\b[^.;\n]*\bCold Email Agent\b/iu;
const ONLY_OWNERS_AND_ADMINS = String.raw`(?:\bonly\s+(?:by\s+)?${OWNERS_AND_ADMINS}|${OWNERS_AND_ADMINS}\s+only\b)`;
const NO_OTHER_ROLE = String.raw`(?:(?!\b(?:Members?|Clients?|everyone|anyone)\b)[^.;\n])*`;
/** A change to the setting itself, not to a quoted switch such as "Keep going if I'm busy". */
const CHANGES = String.raw`\b(?:chang|edit)\w*\b(?!\s+")`;
/** Only Owners and Admins said to change the Cold Email Agent's setting, in one clause (ENG-24404). */
const COLD_EMAIL_AGENT_CHANGED_BY_OWNERS = new RegExp(
  String.raw`^(?=[^\n]*\bCold Email Agent\b)[^\n]*(?:${ONLY_OWNERS_AND_ADMINS}${NO_OTHER_ROLE}${CHANGES}|${CHANGES}${NO_OTHER_ROLE}${ONLY_OWNERS_AND_ADMINS})`,
  "imu"
);
const COLD_EMAIL_AGENT_TAB = String.raw`(?:"Cold Email Agent"|\bCold Email Agent)\s+tab\b`;
/**
 * Owners and Admins said to see the Cold Email Agent tab, on one line (ENG-24544).
 * Named as the tab, either order counts; the bare quoted name counts only before
 * "Owners and Admins", so a line about who changes the setting doesn't.
 */
const COLD_EMAIL_AGENT_TAB_FOR_OWNERS = new RegExp(
  String.raw`^[^\n]*(?:"Cold Email Agent"[^\n]*\bOwners?(?:,| and| or| &|\/)\s*Admins?\b|${COLD_EMAIL_AGENT_TAB}[^\n]*${OWNERS_AND_ADMINS}|${OWNERS_AND_ADMINS}[^\n]*${COLD_EMAIL_AGENT_TAB})`,
  "mu"
);
/** The "Acquisity Agent" tab said to be seen by you alone: its setting is (ENG-22702). */
const ACQUISITY_TAB_ONLY_YOU =
  /"Acquisity Agent" tab\b(?![^.;\n]*\b(?:settings?|rows?|presets?)\b)[^.;\n]*\b(?:only you|for you only|you only|visible to you|seen only by you)\b/iu;
/**
 * The Acquisity Agent's three Keep going cases, in one clause: a background
 * job's ask to pause a campaign, switch off one email or lower its limits
 * (ENG-22976).
 */
const BACKGROUND_ASKS = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bbackground\b`) +
    IN_CLAUSE(String.raw`\bpaus`) +
    IN_CLAUSE(String.raw`\bemails?\b`) +
    IN_CLAUSE(String.raw`\blimits?\b`),
  "imu"
);
/** The pause given as the only background ask that goes ahead. */
const ONLY_BACKGROUND_PAUSE = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:emails?|limits?)\b)` +
    IN_CLAUSE(String.raw`\bonly\b`) +
    IN_CLAUSE(String.raw`\bbackground\b`) +
    IN_CLAUSE(String.raw`\bpaus`),
  "imu"
);
/**
 * Lowering limits given as only for hand-set ones: any lowering goes ahead,
 * and only raising hand-set limits waits (Acquisity ENG-22850, ENG-23028). A
 * clause that also takes in other limits ("automatic", "even", "whether") is
 * left alone, and so is a qualifier after "until" or "rais".
 */
const LOWER_HAND_SET = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:automatic|even|including|whether|or not)\b)` +
    String.raw`[^.;\n]*\blower(?:s|ed|ing)?\b(?:(?!\b(?:rais|until\b))[^.;,\n]){0,80}?\b(?:hand[- ]set|set by hand|manually set|set manually)\b`,
  "imu"
);
/** That only those go ahead: "only" with them, or every other ask (or "otherwise") waits. */
const BACKGROUND_ONLY = new RegExp(
  CLAUSE +
    `(?:${IN_CLAUSE(String.raw`\bonly\b`)}${IN_CLAUSE(String.raw`\bbackground\b`)}|${IN_CLAUSE(String.raw`\b(?:(?:every|all|any) other|otherwise)\b`)}${IN_CLAUSE(String.raw`\bwait`)})`,
  "imu"
);
/** Every case "All agents" leaves the Cold Email Agent alone, on one line (ENG-24548). */
const ALL_AGENTS_EVERY_CASE =
  /^(?=[^\n]*"All agents")(?=[^\n]*\bCold Email Agent\b)(?=[^\n]*\b[Mm]embers?\b)(?=[^\n]*\bset up\b)(?=[^\n]*\boff\b)(?=[^\n]*\bpaused\b)(?=[^\n]*\bplan\b)/mu;
/** The Cold Email Agent's Keep going exceptions, as "still wait" or "except". */
const CLEAR_OUT_AND_LOCKED = new RegExp(
  CLAUSE +
    IN_CLAUSE(
      String.raw`\b(?:clear(?:s|ing)?(?: out)? old leads|except(?: for)? (?:old[- ]leads? clearing,? (?:and |or )?locked actions|locked actions,? (?:and |or )?old[- ]leads? clearing))\b`
    ) +
    IN_CLAUSE(String.raw`\blocked\b`) +
    IN_CLAUSE(String.raw`\b(?:wait|except)`),
  "imu"
);
/** Keep going never acting while the Cold Email Agent asks first, isn't changing yet or is off (ENG-24397). */
const NEVER_ACTS_WHILE_COLD_EMAIL_AGENT_WAITS =
  /\bbefore every change\b[^\n]*\bmaking changes yet\b[^\n]*\b(?:switched|turned) off\b/iu;
/**
 * A line saying Keep going goes ahead, naming none of its exceptions on that
 * line or the next, where a section may put them (Help Centre permissions.mdx).
 */
const KEEP_GOING_UNSCOPED =
  /^(?=[^{\n]*Keep going)(?=[^{\n]*(?<!(?:\bnever|\bnot|n['’]t)\s(?:\w+\s)?)\b(?:proceeds?|goes ahead|go ahead|acts? on (?:an? |the |any )?asks?)\b)(?![^{\n]*(?:\n[^{\n]*)?(?:\bpaus|\bbackground\b|\bclear(?:s|ing)? out\b|\blocked\b))/imu;

/**
 * A done-for-you inbox said to be kept out of a live campaign, campaign
 * sending or launch, which the Help Centre says it can join while it warms up
 * (ENG-22613). A paused or other status named before the restriction exempts
 * it. "They" or "it" counts in a clause that names no other status.
 */
const DFY_WORDS = String.raw`\b(?:DFY|done-for-you|warming[- ]up)\b`;
const OTHER_STATUS = String.raw`\b(?:paus|error|verif|unknown|disconnect)`;
const KEPT_OUT = String.raw`\b(?:can[’']?t|cannot|can not|unable|not able|aren[’']?t|isn[’']?t|won[’']?t|never|not allowed|do not|does not|don[’']?t|doesn[’']?t)\b(?!\s+(?:need|have to|wait|prevent|stop|block|only|just)\b)[^.;,\n]*(?:\b(?:live|running|active|launched) campaigns?\b|\bcampaigns? (?:that[’']?s|that is|that are) (?:already )?(?:live|running)\b|\bsend (?:any )?campaign|\blaunch)`;
const DFY_KEPT_OUT = [
  new RegExp(
    CLAUSE +
      IN_CLAUSE(DFY_WORDS) +
      String.raw`(?=(?:(?!${OTHER_STATUS})[^.;\n])*?${KEPT_OUT})`,
    "imu"
  ),
  new RegExp(
    CLAUSE +
      String.raw`(?![^.;\n]*${OTHER_STATUS})` +
      IN_CLAUSE(String.raw`\b(?:they|it)\b`) +
      IN_CLAUSE(KEPT_OUT),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(DFY_WORDS) +
      IN_CLAUSE(
        String.raw`(?:\blaunch(?:es|ing)? (?:is |are )?blocked\b|(?<!(?:\bnot|\bnever|n[’']t)\s)\bblock(?:s|ed)? (?:the )?launch)`
      ),
    "imu"
  ),
];

/**
 * A summary line giving a campaign the 100-person minimum without saying it is
 * for lists found by search: an uploaded list has none (ENG-22960).
 */
const HUNDRED_MINIMUM_UNSCOPED =
  /^(?![^{\n]*\b(?:search\w*|filters?|Find people|Add N people|match\w*|describ\w*|no (?:100[- ](?:person |people )?)?minimum)\b)[^{\n]*(?:\b(?:at least|minimum(?: of)?|smallest[^.;{\n]*?(?:is|of)) 100\b|\b100(?:[- ](?:person|people|leads?))?[- ]minimum\b|\b(?:can[’']?t|cannot|not|no)\b[^.;{\n]*\b(?:fewer|less) than 100\b)/iu;

const CANT_START_CAMPAIGN = String.raw`\b(?:can['’]?t|cannot|can not|unable to)\s+(?:start|create|begin|set up)\s+(?:a\s+|any\s+|the\s+)?(?:new\s+)?campaigns?\b`;
const WITHOUT_ADDRESS = String.raw`\b(?:without|no|until)\b[^.;{\n]*\b(?:sending address|inbox)`;

/**
 * A line saying "New campaign" is greyed out, or a campaign can't be started,
 * with no sending address: the greyed-out button is the Launch step's main
 * button, and "New campaign" still opens the flow (ENG-24426).
 */
const NEW_CAMPAIGN_GREYED = [
  /\bNew campaign["”]?(?:\s+button)?\s+(?:is|stays|remains|will be|appears|becomes|goes)\s+(?:(?!not\b|never\b)\w+\s+)?(?:gr[ae]yed|disabled|inactive|unavailable|unclickable|locked)\b/iu,
  /\b(?:gr[ae]yed[- ]out|disabled|inactive)\s+(?:the\s+)?["“]?New campaign\b/iu,
  /\b(?:can[’']?t|cannot|can not|unable to)\s+(?:click|press|tap|use|open)\s+(?:the\s+)?["“]?New campaign\b/iu,
  new RegExp(
    String.raw`${CANT_START_CAMPAIGN}(?=[^.;{\n]*${WITHOUT_ADDRESS})|${WITHOUT_ADDRESS}[^.;{\n]*${CANT_START_CAMPAIGN}`,
    "iu"
  ),
];

/**
 * A summary line saying a sequence sends nothing until someone presses
 * "Start sequence", without the starts it takes on its own (ENG-22960).
 */
const SEQUENCE_WAITS_FOR_START =
  /^(?![^{\n]*\b(?:by itself|on its own|automatically|events?|by hand|manually|book\w*|meetings?|payments?|unless|except)\b)[^{\n]*(?:\b(?:nothing|no (?:emails?|messages?|steps?))\b[^.;{\n]*\buntil\b[^.;{\n]*\b(?:press\w*|click\w*|starts?)\b|\bonly (?:sends|starts)\b[^.;{\n]*\b(?:press|click))/iu;

const NOT = String.raw`\b(?:not|no|never|cannot|can[’']?t|don[’']?t|doesn[’']?t|aren[’']?t|isn[’']?t|won[’']?t)\b`;

/**
 * Imported leads left out of "Calls booked", where the Help Centre leaves out
 * imported appointments only (ENG-22976).
 */
const IMPORTED_LEADS_LEFT_OUT = [
  /\b(?:not|no|excludes?|excluding|excluded|except|without|ignores?|ignoring|leaves? out)\b[^.;\n]{0,20}\bimported\b(?:\s+(?:leads?|contacts?|people)\b|(?![^.;\n]*?\b(?:appointments?|bookings?|calls?|meetings?|events?)\b))/iu,
  /\bimported (?:leads?|contacts?|people)\b[^.;\n]*\b(?:excluded|left out|don[’']?t count|aren[’']?t counted|not counted)\b/iu,
];

/** "Not available" given without its "with CRM payments" condition (ENG-22976). */
const CASH_NOT_AVAILABLE_UNSCOPED =
  /^(?![^{\n]*\b(?:CRM payments|deal value|deals? won|won deals?|without payments|role)\b)[^{\n]*\bNot available\b[^{\n]*\b(?:Whop|payments?)\b/iu;

/** "Record a refund" grouped with "Reassign" as blocked on link payments (ENG-22976). */
const REFUND = String.raw`(?:"?Record a refund"?|\brefund(?:s|ing| recording)?\b)`;
const REASSIGN = String.raw`"?\bReassign(?:ing)?\b"?`;
const REFUND_BLOCKED_ON_LINKS = new RegExp(
  String.raw`(?:${REFUND}\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:and\s+|or\s+)?${REASSIGN}|${REASSIGN}\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:and\s+|or\s+)?${REFUND})[^.;\n]*${NOT}[^.;\n]*\blink`,
  "iu"
);

const CHANGE = "(?:change|edit|update|modify)";
const OWN_DEALS = String.raw`\bdeals? (?:that )?(?:they|you|the Client) (?:don[’']?t |do not )?own\b`;
/**
 * A Client kept from changing deals they don't own, without the deals that
 * have no owner (ENG-22976).
 */
const CLIENT_DEALS_WITHOUT_UNOWNED = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:no owner|unowned|without an owner|ownerless|nobody owns|no one owns)\b)` +
    IN_CLAUSE(String.raw`\bClients?\b`) +
    IN_CLAUSE(
      String.raw`(?:\b(?:can[’']?t|cannot|can not|don[’']?t|do not|not|unable|only)\b[^.;\n]*\b${CHANGE}\s+(?:only\s+)?(?:the\s+|a\s+|any\s+)?${OWN_DEALS}|\b${CHANGE}\s+only\s+(?:the\s+)?${OWN_DEALS})`
    ),
  "imu"
);

const OWNERS_ONLY_EDIT = String.raw`(?:\bonly (?:an? |the )?(?:workspace )?(?:owners?|admins?)\b[^.;\n]*\b(?:edit|change|update|save)|\b(?:owners?|admins?)(?:\/admins?| and admins?| or admins?)?[- ]only\b[^.;\n]*\b(?:edit|change|update|save)|\b(?:edit|change|update|save)\w*\b[^.;\n]*\b(?:owners?|admins?)(?:\/admins?| and admins?| or admins?)?[- ]only\b)`;
/**
 * The knowledge base said to be for owners or admins to edit, in a clause not
 * about roles, which only owners and admins change (ENG-22976).
 */
const KB_EDIT_OWNERS_ONLY = new RegExp(
  CLAUSE + String.raw`(?![^.;\n]*\broles?\b)` + IN_CLAUSE(OWNERS_ONLY_EDIT),
  "imu"
);

/** 6,000 characters as a limit, not the recommended maximum (ENG-22976). */
const KB_SIX_THOUSAND_LIMIT = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:recommend\w*|suggest\w*|target|aim|ideal|best|keep|good|no (?:hard |strict |set )?(?:limit|cap|maximum)|not a (?:hard |strict )?(?:limit|cap)|isn[’']?t a (?:hard |strict )?(?:limit|cap))\b)` +
    IN_CLAUSE(String.raw`\b(?:6,?000|6k)\b`) +
    IN_CLAUSE(
      String.raw`\b(?:max\w*|limit\w*|cap\w*|at most|up to|exceed\w*|no more than)\b`
    ),
  "imu"
);

/** Chats said not to be shared, beyond support not seeing them (ENG-22976). */
const CHATS_NOT_SHARED = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:support|Feedback|unless|until|Owners?|Admins?|Shared with your team|turns? on|turned on|by default)\b)` +
    IN_CLAUSE(
      String.raw`(?:\bchats?\b[^.;\n]*\b(?:not|never|aren[’']?t|isn[’']?t|can[’']?t be|cannot be|no)\b[^.;\n]*\bshar|\bno (?:chat )?sharing\b)`
    ),
  "imu"
);

/**
 * The "Chat sharing" setting, or chats shared with the team, which shows only
 * on workspaces with the Acquisity Agent (ENG-24525). The support team is the
 * callout's own fact, so it isn't a team here.
 */
const CHAT_SHARING_SETTING = new RegExp(
  String.raw`\bchat sharing\b|\bshared with your team\b|` +
    CLAUSE +
    IN_CLAUSE(String.raw`\bshar\w*`) +
    IN_CLAUSE(String.raw`\bchats?\b`) +
    IN_CLAUSE(
      String.raw`(?<!\bsupport )\b(?:team\w*|workspace|everyone|colleagues)\b`
    ),
  "imu"
);

/**
 * Cancelling the plan said to leave domains and inboxes running, with no word
 * that only those billed on their own stay (ENG-22976).
 */
const BILLED_ON_THEIR_OWN = String.raw`\b(?:(?:billed|bought) on (?:their|its) own|not billed with (?:your|the) plan|bought separately)\b`;
const PLAN_CANCEL_KEEPS_DOMAINS = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*${BILLED_ON_THEIR_OWN})` +
    IN_CLAUSE(
      String.raw`(?:\b(?:does(?:n[’']t| not)|won[’']?t|will not|never)\s+(?:also\s+)?(?:cancel|stop|end|include)\w*\b[^.;\n]*\b(?:domains?|inboxes)\b|\b(?:domains?|inboxes)\b[^.;\n]*\b(?:aren[’']?t|are not|isn[’']?t|is not|not|never)\s+(?:\w+\s+)?(?:cancell?ed|stopped|included|ended)\b)`
    ),
  "imu"
);

/** Deliverability test recipients said to be fixed, on a line not about the weekly test (ENG-22976). */
const RECIPIENTS = String.raw`\b(?:recipients?|receivers?|test (?:inboxes|addresses)|who receives)\b`;
const CANT_PICK = String.raw`\b(?:can[’']?t|cannot) (?:be )?(?:chang|choos|pick|select)\w*`;
const TEST_RECIPIENTS_FIXED = new RegExp(
  String.raw`^(?![^\n]*(?:\bweekly\b|\b(?:every|each) week\b|"Test settings"|\bscheduled\b|\brecurring\b))[^\n]*(?:${RECIPIENTS}[^.;\n]*(?:\bfixed\b|${CANT_PICK}|\bnot (?:configurable|selectable|changeable)\b)|${CANT_PICK}\s+(?:the\s+)?${RECIPIENTS})`,
  "imu"
);

/** Scheduling an email given as a feature only some workspaces have (ENG-22976). */
const EMAIL_SCHEDULING_GATED = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\btexts?\b)` +
    IN_CLAUSE(String.raw`(?:"Schedule send"|"Send later"|\bschedul)`) +
    IN_CLAUSE(
      String.raw`\b(?:if|when|where|only)\b[^.;\n]{0,25}\b(?:enabled|turned on|switched on|available|is on|are on)\b`
    ),
  "imu"
);

/** "Check DNS" put in an inbox row's "…" menu, not the inbox page's (ENG-22976). */
const ELLIPSIS = String.raw`"?(?:…|\.\.\.|⋯)"?`;
const CHECK_DNS_IN_ROW_MENU = [
  new RegExp(
    String.raw`(?<!\b(?:top|page|Open details|details)\b[^.;\n]*)${ELLIPSIS}\s*(?:>|→|menu\s*>?)\s*"Check DNS"(?![^.;\n]*\b(?:top|page|details)\b)`,
    "iu"
  ),
  /\brow\b(?:(?!\b(?:top|page|details)\b)[^.;\n])*"Check DNS"(?![^.;\n]*\b(?:top|page|details)\b)/iu,
];

/**
 * Templates said to show on "New link" only with "Show products when
 * creating payment links" off, where they are always under "Start from" and
 * the setting off leaves templates only (ENG-22986). "Only" has to govern the
 * showing, so "templates are the only options shown" passes.
 */
const SHOWN = String.raw`\b(?:show|shown|appear|available|offered|listed|visible)\w*\b(?! products\b)`;
const TEMPLATES_SHOWN_ONLY_IF_OFF = new RegExp(
  CLAUSE +
    IN_CLAUSE(
      String.raw`\btemplates?\b(?:[^.;\n]*${SHOWN}[^.;\n]*\bonly (?:if|when|while)\b|\s+(?:\w+\s+)?only\s+(?:(?:be|are|get)\s+)?${SHOWN})`
    ) +
    IN_CLAUSE(String.raw`\b(?:if|when|while)\b[^.;\n]*\b(?:off|disabled)\b`),
  "imu"
);

/**
 * Members said to change every record, with nothing in the summary line, or
 * anywhere in the section, saying it is only without Roles & Permissions, the
 * default (ENG-22986). No `m` flag: `^` is the start of the text checked.
 */
const MEMBERS_SCOPED = String.raw`\bby default\b|\bthe default\b(?! role)|\b(?:without|no) Roles & Permissions\b|\bRoles & Permissions\b[^.;\n]*\b(?:off|not on|isn[’']?t on)\b|\bbasic roles\b|\broles? (?:limits?|sets?|decides?|controls?)\b`;
const MEMBERS_EVERY_RECORD_UNSCOPED = new RegExp(
  String.raw`^(?![\s\S]*(?:${MEMBERS_SCOPED}))[\s\S]*\bMembers?\b(?:(?!${NOT})[^.;\n])*\b(?:change|edit|update|modif)\w*\b[^.;\n]*\b(?:every|all|any)\b[^.;\n]*\brecords?\b`,
  "iu"
);

/**
 * "AI SDR bookings paused" tied to no Assigned Call Handler being set, on a
 * line that doesn't also pause it for a handler with no bookable calendar or
 * working link (ENG-22986).
 */
const BOOKINGS_PAUSED_ONLY_WITHOUT_HANDLER =
  /^(?![^\n]*\bnot only\b)(?![^\n]*\bCall Handler\b[^\n]*\b(?:(?:or|nor|and)\b[^\n]*\b(?:has no|have no|without|lacks?|no)|has no|have no|without|lacks?)\b[^\n]*\b(?:calendars?|links?)\b)(?=[^\n]*\bbookings paused\b)(?=[^\n]*(?:\b(?:no|without an?)\s+(?:Assigned\s+)?Call Handler\b|\bCall Handler\b\s+(?:is\s+)?(?:not set|unset|isn[’']?t set|missing)))/imu;

/**
 * Clients said to be unable to get the "Member" role, which owners and admins
 * can give; the article only advises against it as a workaround (ENG-23002).
 */
const CLIENT_NEVER_MEMBER = [
  new RegExp(
    String.raw`${CLAUSE}(?![^.;\n]*\bworkaround\b)[^.;\n]*\bclients?\b[^.;\n]*\b(?:can[’']?t|cannot|can not|unable to|not able to|aren[’']?t allowed to|not allowed to|never)\s+(?:\w+\s+){0,2}?(?:given|get|become|made|changed to|set to|switched to|moved to|promoted to|elevated to|have)\b[^.;\n]*"?\bMember\b(?!s)`,
    "imu"
  ),
  /\bno\b[^.;\n]*"?\bMember\b(?!s)"?[^.;\n]*\bfor (?:end |normal )?clients?\b/iu,
];

/**
 * Partner-level access said not to exist for clients, where the article gives
 * it to a client who helps manage the partner portal (ENG-23002). Advice
 * ("don't give") passes, as does a line scoping it anywhere ("by default").
 */
const NO_PARTNER_ACCESS_FOR_CLIENTS = new RegExp(
  String.raw`^(?![^\n]*\b(?:unless|only (?:if|when|for|to)|manage|by default|normal)\b)[^\n]*?${CLAUSE}` +
    IN_CLAUSE(
      String.raw`\b(?:no|can[’']?t (?:have|get|be given)|cannot (?:have|get|be given)|never (?:have|get))\b[^.;\n]*\bpartner-level access\b`
    ) +
    IN_CLAUSE(String.raw`\bclients?\b`),
  "imu"
);

/**
 * The "Payments" tab tied to Stripe: a missing tab means CRM payments are
 * off, and Stripe isn't supported at all (ENG-23002).
 */
const PAYMENTS_TAB_TIED_TO_STRIPE = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*(?:\bno Stripe (?:\w+ )?(?:needed|required)|\bStripe (?:is )?(?:isn[’']?t|not|never) (?:\w+ )?(?:needed|required)))` +
    IN_CLAUSE(
      String.raw`(?:\b(?:without|no|needs?|requires?|until|unless|once|after|if|when)\b[^.;\n]{0,30}\bStripe\b|\bStripe\b[^.;\n]{0,30}\b(?:connected|required|needed|set up)\b)`
    ) +
    IN_CLAUSE(
      String.raw`"?\bPayments"?\s+tab\b|"?\bPayments"?[^.;\n]*\b(?:appear|show|visible)`
    ),
  "imu"
);

/** Owners and Admins keeping full CRM access whatever their roles say (ENG-24677). */
const OWNERS_ADMINS_FULL_ACCESS =
  /\b(?:Owners? and Admins?|Admins? and Owners?)\b[^.;\n]*\bfull access\b/iu;

/** Which tasks a Client can change, and that they can't reassign others' (ENG-24677). */
const CLIENT_TASKS = [
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\btasks?\b`) +
      IN_CLAUSE(String.raw`\bcreated\b`) +
      IN_CLAUSE(String.raw`\bassigned\b`),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(String.raw`\breassign`) +
      IN_CLAUSE(String.raw`\btasks?\b`),
    "imu"
  ),
];

/** The Client Portal chat when campaigns are shared (ENG-24677). */
const PORTAL_CHAT_SHARED = [
  /"Ask me about your campaigns, meetings, or strategy(?:\.\.\.|…)"/u,
  /"Campaign Progress"/u,
  /"Meetings & Next Steps"/u,
  /"Strategic Consultation"/u,
];

/**
 * Clients said not to see files others uploaded, where they only can't change
 * or remove them (ENG-23024).
 */
const CLIENT_FILES_HIDDEN = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bclients?\b`) +
    IN_CLAUSE(
      String.raw`\b(?:can[’']?t|cannot|can not|unable to|not able to|don[’']?t|do not|never)\s+(?:\w+\s+){0,2}?(?:see|view|open|access|read|download)\s+(?:[\w’'-]+\s+){0,3}?files?\b`
    ),
  "imu"
);

/**
 * Client members said to see "Not called" for calls, where they see each
 * call's outcome and summary and get "Not called" only for a call not placed
 * for a workspace reason (ENG-23024).
 */
const CLIENT_CALLS_NOT_CALLED = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:when|if|unless|wasn[’']?t placed|not placed|isn[’']?t placed|credits?|billing|reason)\b)` +
    IN_CLAUSE(String.raw`\bclients?\b`) +
    IN_CLAUSE(String.raw`\bNot called\b`),
  "imu"
);

/**
 * Deleting a workspace said to cancel its plan, with no word that a plan
 * covering other workspaces stays (ENG-23024).
 */
const DELETE_CANCELS_PLAN = new RegExp(
  CLAUSE +
    String.raw`(?![^.;\n]*\b(?:unless|except|other workspaces?|another workspace|covers?|shared)\b)` +
    IN_CLAUSE(
      String.raw`\bdelet\w*\b[^.;\n]*(?:\b(?:cancels|cancell?ed|ends|stops)\b[^.;\n]*\bplans?\b|\bplans?\b[^.;\n]*\b(?:cancell?ed|ended|stopped)\b)`
    ),
  "imu"
);

/**
 * The campaign row notes the Campaigns page lists, each with its meaning in the
 * same clause, so "Built by agent" as a filter doesn't count as the row note.
 */
const ROW_NOTES = [
  /Last reply/u,
  /days left/u,
  new RegExp(
    CLAUSE +
      IN_CLAUSE("Out of leads today") +
      IN_CLAUSE(String.raw`\b(?:last|runs? out)\b`),
    "mu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE("Auto-pilot") +
      IN_CLAUSE(String.raw`\bManual\b`) +
      IN_CLAUSE(
        String.raw`(?:\b(?:by|on) (?:itself|its own)\b|\b(?:automatically|autonomously)\b)`
      ),
    "mu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE("Built by agent") +
      IN_CLAUSE(
        String.raw`(?:\b(?:agent|it) built\b|\bbuilt by the (?:AI )?agent\b)`
      ) +
      String.raw`(?![^.;\n]*(?:\b[Ff]ilters?\b|\bshows? only\b))`,
    "mu"
  ),
  /Waiting on your approval/u,
];

/**
 * The meanings Foreman guessed in support chats (ENG-23467). The Campaigns page
 * mentions neither preview limits nor writing your own emails, so those are
 * refused anywhere in its section.
 */
const ROW_NOTE_MISREAD = [
  /\bpreview limit\b|\bdaily (?:free )?preview\b/iu,
  new RegExp(
    CLAUSE +
      IN_CLAUSE("Out of leads today") +
      IN_CLAUSE(String.raw`\bdaily limit\b`),
    "imu"
  ),
  /\bwrit(?:e|ing) (?:your|their) own emails?\b/iu,
];

export const GUIDE_CORRECTIONS: readonly GuideCorrection[] = [
  {
    note: `${CREDITS_NOTE} Domains are $18/year only when pre-warmed, so keep "Pre-warmed" on that price. Say in its own "What Acquisity cannot do" line that an invoice marked "Open" is unpaid and nothing was collected for it, and that "Void" or "Uncollectible" invoices weren't charged ("Open does not mean charged"). When calling is first turned on, calls and texts stay off until phone billing is set up, and they start on their own a few minutes after "Finish setup": say both. Keep "(Owners, Admins)" on "Phone costs". Keep that in workspaces billed through a partner the plan row links to the partner's billing ("Manage subscription") and plan changes go through the partner, and what an invoice marked "Refunded" means: the payment went through, then the whole amount was returned to the card (ENG-24353). ${SUMMARY_HEADING_NOTE}`,
    reject: [
      ...CREDITS_CHECKS.reject,
      SUMMARY_HEADING_IN_SECTION,
      /(?<!pre-warmed )\bdomains? (?:cost |are )?\$18/iu,
    ],
    require: [
      ...CREDITS_CHECKS.require,
      PHONE_BILLING_FIRST,
      /\bfew minutes\b/iu,
    ],
    requireSummary: {
      cannot: [
        /\bOpen\b[^.;\n]*(?:\b(?:nothing|no money|not)\b[^.;\n]*\b(?:collected|charged)\b|\b(?:collected|charged)\b[^.;\n]*\b(?:nothing|no money)\b|\bunpaid\b)/iu,
      ],
    },
    slugs: ["workspace-settings/billing"],
  },
  {
    note: CREDITS_NOTE,
    ...CREDITS_CHECKS,
    slugs: [
      "cold-email-agent/concepts/credits",
      "workspace-settings/faq/billing-subscriptions/when-do-my-credits-reset",
    ],
  },
  {
    note: 'No one can split an invoice, the Owner included. Only the Owner sees "Invoices" and "Payment method".',
    reject: [/(?<!\b(?:no one|nobody|not)\s)\bcan split\b/iu],
    slugs: [
      "workspace-settings/faq/billing-subscriptions/can-i-split-an-invoice-into-two",
    ],
  },
  {
    note: "This article is about meeting platforms only. Write no line about skipped leads from it.",
    reject: [/\bskipped\b/iu],
    slugs: ["sales-call-analyzer/faq/can-i-use-google-meet-or-teams"],
  },
  {
    note: "This article is about the AI SDR only. The Acquisity Agent is a different feature and can update a deal when asked, so write no line about the Acquisity Agent from this article.",
    reject: [/Acquisity Agent/iu],
    slugs: ["crm/faq/does-the-ai-sdr-update-crm-deal-stages-automatically"],
  },
  {
    path: '"Settings" > "Members"',
    slugs: [
      "client-portal/faq",
      "client-portal/faq/why-cant-my-client-see-a-tool",
    ],
  },
  {
    note: 'The force-add workaround ("Delete selected" in the other campaign, then re-import) is only for a lead skipped as a duplicate of another campaign. Say so in the same line, and never put it after a list that includes blocked or do-not-contact leads.',
    reject: [
      /^(?=.*(?:blocked|do.not.contact))(?=.*(?:force-add|Delete selected)).*$/imu,
      /^(?!#)(?!.*duplicate)(?=.*(?:force-add|Delete selected[^\n]*re-?import)).*$/imu,
    ],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/import-leads"],
  },
  {
    note: 'Cancelling the subscription cancels only the domains and inboxes billed with your plan. Keep the words "billed with your plan" on the line that says what cancelling does to domains, and keep that domains billed on their own are cancelled from "Email domains and inboxes".',
    reject: [
      new RegExp(
        String.raw`^(?!#)(?=.*\bcancel)(?=.*\bdomain)(?!.*(?:billed with (?:your|the) plan|plan-billed|${BILLED_ON_THEIR_OWN}|"Email domains and inboxes"|\b(?:one|a|single) domain\b|refund)).*$`,
        "imu"
      ),
    ],
    require: [
      /billed with (?:your|the) plan|plan-billed/iu,
      /"Email domains and inboxes"/u,
    ],
    slugs: [
      "workspace-settings/faq/billing-subscriptions/does-pausing-a-campaign-stop-billing",
      "workspace-settings/faq/billing-subscriptions/what-happens-to-my-domains-if-i-cancel",
    ],
  },
  {
    note: 'The support chat ("Feedback") is not on the sign-in page, so a customer who can\'t log in asks someone on their team to ask for them. Keep that.',
    require: [/\b(?:team|teammate)\b/iu],
    slugs: ["account-settings/faq/i-didnt-receive-the-forgot-password-email"],
  },
  {
    keepWords: 30,
    note: 'Clients lose only workspace settings, "Members", "Billing" and credits. They keep personal settings (Profile, Appearance, Security, Availability, Email & Calendar, Conferencing), so say "workspace settings", never just "settings", and list personal settings whenever you list what Clients see. When campaigns are shared, the AI Account Manager\'s placeholder reads "Ask me about your campaigns, meetings, or strategy..." and its help cards are "Campaign Progress", "Meetings & Next Steps" and "Strategic Consultation": keep the placeholder and all three cards, as well as the placeholder for unshared campaigns (ENG-24677).',
    reject: [
      /\b(?:never|no|not|can[’']?t|cannot|don[’']?t|doesn[’']?t)(?: (?:see|open|change|access|use|get|have))?(?: access to)?(?: (?:any|the))? "?settings\b/iu,
      /^(?!#)(?![^{\n]*\bpersonal)[^{\n]*(?:\b(?:sees?|gets?) only\b|\bonly (?:sees?|gets?)\b)[^.;{\n]*"[^.;{\n]*,.*$/imu,
    ],
    require: PORTAL_CHAT_SHARED,
    slugs: ["client-portal"],
  },
  {
    note: 'Anyone can top up AI Website Builder credits from the prompt. Only the "Settings" > "Billing" > "Buy credits" route is for workspace owners, so any line saying only owners buy credits names that route in the same sentence. The workspace limit is 300 generations per hour: keep "per hour" on both limits.',
    reject: [
      /(?:^|[.;])(?![^.;\n]*(?:\b(?:in|via|through|from|under|on) (?:the )?"?(?:Settings|Billing)\b|(?<!\()"Settings" >|(?<![("])\bSettings >))[^.;\n]*\bonly (?:workspace )?owners?\b[^.;\n]*\b(?:buy|top[- ]?up|purchase)/imu,
      /(?:^|[.;])(?![^.;\n]*\bBilling\b)[^.;\n]*\bowners?[- ]only\b/imu,
    ],
    require: [/\b300\b[^.;\n]{0,30}\bper hour\b/iu],
    slugs: ["ai-website-builder/credits-and-limits"],
  },
  {
    note: "A done-for-you inbox can send campaign emails straight away, while it warms up: you can add it to a campaign and launch, or add it to a campaign that's already live. Never say a DFY inbox, warming up or not, can't join a live campaign or send campaign emails.",
    reject: DFY_KEPT_OUT,
    slugs: ["cold-email-agent/email-accounts/dfy-warmup-and-reconnect-errors"],
  },
  { reject: DFY_KEPT_OUT, slugs: ["cold-email-agent/faq/email-accounts"] },
  {
    note: 'Quote the alert levels as the article does, "Poor" and "Good". Only an alert that names inboxes has a "Pause" button. Say plainly that there\'s no screen to set up pause rules yet; never cite "the guide" as a source. Replies and bounces count only once a domain has sent 300 emails, but an inbox with a warm-up score under 90 is flagged whatever the sends. Only workspace owners and admins can pause, and only they see a flagged domain\'s "Pause" button; say so as a "Who can do what" line. The domain "Pause" button hides when every domain bounces over 2% or every domain replies under 1% (check the lead list and emails first), and while the numbers are out of date. The "Domains" tab never pauses anything on its own: say "on its own" wherever you say it never pauses.',
    reject: [
      /\bthe guide says\b/iu,
      /\bnever pauses\b(?![^.;\n]*\b(?:on its own|by itself|itself|automatically)\b)/iu,
    ],
    require: [/\bevery domain\b[^.;\n]*\b(?:bounc|repl)/iu],
    requireSummary: {
      who: [/\bowners?\b[^{\n]*\bpaus|\bpaus[^{\n]*\bowners?\b/iu],
    },
    slugs: ["cold-email-agent/deliverability/alerts-and-pausing"],
  },
  {
    note: 'A domain can be assigned to one website at a time. You change or disconnect a domain yourself under "Manage domain" ("Change website", "Disconnect"). This article says nothing about support, counties or lead location.',
    reject: [
      /\bone domain (?:per|for each|a) website\b/iu,
      /\b(?:each|a|one|per) website\b[^.;\n]{0,30}(?<!(?<!\bno )more than )\bone domain\b/iu,
      /\b(?:no|can[’']?t|cannot|not)\b[^.;\n]*\bwithout (?:contacting |asking )?support\b/iu,
      /(?<!\b(?:no|not|don[’']?t|never)\b[^.;\n]{0,15})\b(?:ask|contact|needs?|requires?)\b[^.;\n]{0,10}\bsupport\b/iu,
      /\bcount(?:y|ies)\b/iu,
      /\blead location\b/iu,
    ],
    slugs: ["ai-website-builder/domains"],
  },
  {
    note: 'While storage is full, existing campaigns can still send, and hitting the limit deletes nothing on its own; say both. "Settings" > "Billing" > "View plans" is for workspace owners only: give it to owners alone, in its own sentence. Then say, a sentence each: owners and admins can use "View plans" in the campaign-lead warning; members use "Compare plans" there; Client users can\'t change the plan.',
    reject: [
      new RegExp(
        String.raw`${CLAUSE}(?:(?![^.;\n]*\bowners?\b)|${IN_CLAUSE(OTHER_ROLES)})[^.;\n]*${BILLING_PLANS}`,
        "imu"
      ),
      new RegExp(
        CLAUSE +
          IN_CLAUSE(String.raw`\bmembers?\b`) +
          `(?![^.;\\n]*(?:Compare plans|${CANT}))` +
          IN_CLAUSE("View plans"),
        "imu"
      ),
      new RegExp(
        String.raw`${CLAUSE}(?:(?!\b(?:doesn[’']?t|does not|don[’']?t|do not|won[’']?t|will not|never|not|no)\b)[^.;\n])*?\bstop(?:s|ped)? sending\b|\b(?:can[’']?t|cannot|can not|won[’']?t|will not|no longer|unable to|blocked from) (?:\w+ )?send(?:s|ing)?\b|\bstill not send(?:s|ing)?\b|\b(?:aren[’']?t|are not|isn[’']?t|is not) sending\b`,
        "imu"
      ),
    ],
    require: [
      new RegExp(
        CLAUSE +
          IN_CLAUSE(String.raw`\bowners?\b`) +
          `(?![^.;\\n]*${OTHER_ROLES})` +
          IN_CLAUSE(BILLING_PLANS),
        "imu"
      ),
      /^(?!#)[^\n]*(?:\bstill\b[^.\n]*\bsend|\bsend(?:ing)?\b[^.\n]*\bstill\b|\bkeeps? sending\b|\bcontinues? (?:to send|sending)\b)/imu,
      /\b(?:nothing|no leads?)\b[^.;\n]*\b(?:auto(?:matically)?[- ]?deleted|deleted automatically)|\b(?:doesn[’']?t|does not|never|won[’']?t|will not)\b[^.;\n]*\bauto(?:matically)?[- ]?delete|\bdeletes? (?:nothing|no leads)\b/iu,
      new RegExp(
        CLAUSE +
          IN_CLAUSE(String.raw`\badmins?\b`) +
          IN_CLAUSE("View plans") +
          IN_CLAUSE(String.raw`\b(?:warning|prompt)\b`),
        "imu"
      ),
      new RegExp(
        CLAUSE +
          IN_CLAUSE(String.raw`\bmembers?\b`) +
          IN_CLAUSE("Compare plans"),
        "imu"
      ),
      new RegExp(
        CLAUSE + IN_CLAUSE(String.raw`\bClients?\b`) + IN_CLAUSE(CANT),
        "imu"
      ),
    ],
    slugs: [
      "cold-email-agent/faq/lead-search/why-does-the-lead-limit-prompt-block-sending-when-i-have-leads-and-credits",
    ],
  },
  {
    note: '"Clear out old leads" removes leads in two cases. Clearing space: when a check finds fewer than 2,000 free lead slots, it removes people who got every email or whose email bounced, from paused or completed campaigns at least 90 days old that haven\'t changed for 30 days. Pausing a campaign: when the agent pauses a campaign, it can remove that campaign\'s bounced leads, however much space you have. A summary line about when it removes leads names both cases. Answer the question with "Not on its own", never a bare "No.": "Clear out old leads" is the exception. Say "haven\'t changed for 30 days" with the 90 days, and that archived campaigns and campaigns others were copied from are left alone. Any deleted lead is gone for good, however it was deleted: never give clearing out old leads as the reason.',
    reject: [
      new RegExp(`${CLAUSE}${IN_CLAUSE(PAUSES)}(?=${ONLY_LOW_SPACE})`, "imu"),
      /\bbecause\b[^.;\n]*\bclear\w* out old leads\b/iu,
    ],
    rejectSummary: [
      new RegExp(String.raw`^(?![^{\n]*${PAUSES})[^{\n]*${LOW_SPACE}`, "iu"),
      new RegExp(
        String.raw`\b(?:remov|delet|clear)[^{\n]*\bonly\b[^{\n]*${TOO_LITTLE_SPACE}`,
        "iu"
      ),
    ],
    require: [
      new RegExp(
        CLAUSE +
          IN_CLAUSE(PAUSES) +
          IN_CLAUSE(
            String.raw`(?<!\b(?:never|not|no(?! matter)|cannot|unable to|[a-z]+n[’']t|keeps?|rather than)\b[^.;\n]*)\b(?:remov|delet|clear)(?!\w*\s+(?:no|none of)\b)`
          ) +
          IN_CLAUSE(String.raw`\bbounc`) +
          `(?!${ONLY_LOW_SPACE})`,
        "imu"
      ),
    ],
    slugs: [
      "cold-email-agent/faq/campaigns/does-acquisity-delete-my-leads-automatically",
    ],
  },
  {
    keepWords: 25,
    note: 'Keep the "Who Has It" and "Good to Know" facts, each on its own line, in the section and as "Who can do what" lines: everyone in the workspace can chat with the Agent; Clients always see only their own chats, even when chats are shared with the team; it only sees the workspace you\'re in, and only what your role can see; a Member sees only the CRM records, tasks and notes the CRM screens show them. Keep "Each reply uses AI credits" in the section. Keep the ways to open the Agent: "Chat" at the top of the left sidebar opens the full chat page; "Ask Acquisity" in the top bar, or Ctrl+J (Cmd+J on a Mac), opens it in a panel on any page (ENG-24353).',
    require: [...AGENT_ACCESS, /\bAI credits\b/iu, /\bAsk Acquisity\b/u],
    requireSummary: { who: AGENT_ACCESS },
    slugs: ["ai-consultant/acquisity-agent"],
  },
  {
    keepWords: 96,
    note: `No preset skips everything: on every setting, "Ask me first", "Co-pilot" and "Autopilot" alike, the Acquisity Agent always asks first before a meeting that invites a guest, an email from your own mailbox, a bug report and an answer to a question a lead asked the AI SDR, and a new webhook waits for "Create webhook". Never write that Autopilot never asks. Keep that list, in the section and as a "What Acquisity cannot do" line. "Keep going if I'm busy" (Owners and Admins change it): the Acquisity Agent goes ahead after a day only when a background job asked to pause a campaign, switch off one email in a campaign, or lower a campaign's daily sending limits, all three in one sentence, and every other ask still waits, such as raising limits set by hand; never say pausing is the only one, and never say only hand-set limits are lowered: any lowering goes ahead; the Cold Email Agent goes ahead after a day, but asks to clear out old leads and locked actions still wait; it never acts on an ask older than 7 days, when you're set to "Ask every time", while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when the campaign's agent settings say "Never" for that change: list every one of these on the line saying when it never acts (ENG-24397). Say these exceptions on any line about "Keep going if I'm busy" going ahead. Also keep what each Acquisity Agent preset does ("Ask me first" asks before any change; "Co-pilot" asks before spending credits or deleting for good; "Autopilot" does everything else straight away), the page's tabs, one for each agent the workspace has ("All agents"; "Acquisity Agent", whose setting is yours alone, as its "Only you" row on "All agents" says, though everyone who opens the page sees the tab; "Cold Email Agent", only Owners and Admins see it; "AI SDR"), and that Client users don't see "Agent permissions". "Agent is on" is the Cold Email Agent's switch; the Acquisity Agent has none. In "Who can do what", say the Acquisity Agent preset is each person's own, and the Cold Email Agent setting is one setting shared with your team that only Owners and Admins change; never say the Acquisity Agent's setting is shared (ENG-24404). List every case "All agents" leaves the Cold Email Agent alone (it isn't set up yet, is off or paused, isn't in your plan, or you're a Member) on one "Who can do what" line and on one "What Acquisity cannot do" line (ENG-24548). ${SUMMARY_HEADING_NOTE}`,
    reject: [
      SUMMARY_HEADING_IN_SECTION,
      AUTOPILOT_NEVER_ASKS,
      KEEP_GOING_UNSCOPED,
      ONLY_BACKGROUND_PAUSE,
      LOWER_HAND_SET,
    ],
    rejectSummary: [ACQUISITY_TAB_ONLY_YOU, ACQUISITY_AGENT_SHARED],
    require: [
      ALWAYS_ASKS,
      /"Create webhook"/u,
      BACKGROUND_ASKS,
      BACKGROUND_ONLY,
      CLEAR_OUT_AND_LOCKED,
      /\b(?:7|seven) days\b/iu,
      /Ask every time/u,
      NEVER_ACTS_WHILE_COLD_EMAIL_AGENT_WAITS,
      /Keep going[^\n]*\b(?:Owners?|Admins?)\b|\b(?:Owners?|Admins?)\b[^\n]*Keep going/iu,
    ],
    requireSummary: {
      cannot: [
        ALWAYS_ASKS,
        /"Create webhook"/u,
        BACKGROUND_ASKS,
        BACKGROUND_ONLY,
        CLEAR_OUT_AND_LOCKED,
        /Ask every time/u,
        ALL_AGENTS_EVERY_CASE,
      ],
      who: [
        ALL_AGENTS_EVERY_CASE,
        ACQUISITY_AGENT_OWN,
        COLD_EMAIL_AGENT_SHARED,
        COLD_EMAIL_AGENT_CHANGED_BY_OWNERS,
        COLD_EMAIL_AGENT_TAB_FOR_OWNERS,
        /\b(?:hidden from|not (?:for|shown to)) Clients?\b|\bClients?\b[^.;\n]*\b(?:don['’]?t|do not|can['’]?t|cannot|never)\s+(?:see|open|access|view)\b/iu,
      ],
    },
    slugs: ["ai-consultant/acquisity-agent/permissions"],
  },
  {
    note: 'The 100-person minimum is only for people found by search ("Add N people"). A list added with "Upload a list instead" (CSV) has no minimum. Never say a campaign or list needs at least 100 people without saying it is for lists found by search. Before launch, read every email and change anything that doesn\'t sound like you, especially the first line of the first email. With no sending addresses at all, the button that stays greyed out is the Launch step\'s main button ("You have no sending addresses that can send yet.", then "Add sending addresses"). "New campaign" is never greyed out for this: it opens the flow, and a sending address is needed only to finish at the Launch step. Never say "New campaign" is greyed out or that a campaign can\'t be started without a sending address; say the Launch step\'s button is greyed out.',
    reject: NEW_CAMPAIGN_GREYED,
    rejectSummary: [HUNDRED_MINIMUM_UNSCOPED],
    slugs: [
      "cold-email-agent/campaigns/create-a-campaign",
      "cold-email-agent/faq/campaigns/what-are-the-step-by-step-instructions-for-creating-a-new-campaign",
    ],
  },
  {
    note: 'Pressing "Start sequence" is how people you put on a sequence by hand start. A sequence can also start on its own from an event picked under "What starts this sequence", such as "When someone books a meeting", "When someone misses their meeting" or "When a payment link is sent". Never write a summary line saying nothing sends until someone presses "Start sequence". Quote the switch as "Opt-out line on the first text". "More starts and checks" (more than one start, and "And only if" checks) is on every workspace, for anyone who can set what starts a team sequence: never tie it to a workspace setting. Wherever you say a step outside the sending windows waits for the next window, say in the same line that a reminder timed before a meeting keeps its exact time when waiting would make it arrive at or after the meeting.',
    reject: [MULTI_START_GATED],
    rejectSummary: [SEQUENCE_WAITS_FOR_START, WINDOW_WITHOUT_MEETING_CONDITION],
    require: [/"Opt-out line on the first text"/u, REMINDER_EXCEPTION],
    slugs: ["crm/sequences"],
  },
  {
    note: '"Calls booked" leaves out imported appointments, not imported leads: a booking from a lead imported into a campaign counts. Say "imported appointments", never "imported leads".',
    reject: IMPORTED_LEADS_LEFT_OUT,
    slugs: [
      "dashboard/faq/why-does-the-dashboard-show-a-booked-call-but-my-inbox-does-not",
    ],
  },
  {
    note: '"Cash collected" says "Not available" until Whop is connected or a payment is recorded only in a workspace with CRM payments; without CRM payments it shows the value of CRM deals won. Any line about "Not available" says "with CRM payments" in the same sentence.',
    rejectSummary: [CASH_NOT_AVAILABLE_UNSCOPED],
    slugs: ["dashboard"],
  },
  {
    path: '"CRM" > "People" or "Deals", open a saved view, click "Power dialler", then "Start calling". "Back a lead" is at the top of the session',
    slugs: ["crm/faq/how-do-i-go-back-a-lead-in-the-power-dialer"],
  },
  {
    note: '"Record a refund" works on every payment, link payments included. Only "Reassign" is blocked for payments that came through a payment link. Say the two in separate sentences. Saved templates are always offered under "Start from" on "New link". Turning off "Show products when creating payment links" (in "Rules") only takes products away, so reps can pick only templates. Never say templates show only when that setting is off. A missing "Payments" tab, or no "Payments" in "Settings", means CRM payments aren\'t turned on for the workspace: ask for a person in the support chat. Stripe isn\'t supported at all, so never tie the tab to Stripe; say the Stripe fact in its own sentence.',
    reject: [
      REFUND_BLOCKED_ON_LINKS,
      TEMPLATES_SHOWN_ONLY_IF_OFF,
      PAYMENTS_TAB_TIED_TO_STRIPE,
    ],
    slugs: ["crm/payments"],
  },
  {
    note: 'Owners and admins can change a Client to a Member and back ("Settings" > "Members", the "Access" dropdown). The article only says not to make an end client a Member as a workaround for app visibility: say "as a workaround" on any line advising against it, and never say clients can\'t be given the "Member" role. Partner-level access exists: give it only to a client who should help manage the whole partner portal. Never say there is no partner-level access for clients.',
    reject: [...CLIENT_NEVER_MEMBER, NO_PARTNER_ACCESS_FOR_CLIENTS],
    slugs: ["white-label-partners/users-workspaces"],
  },
  {
    keepWords: 30,
    note: 'A Client can change a deal they own or one with no owner, and can\'t change who owns a deal. Whenever you say which deals a Client can\'t change, say "no owner" in the same sentence. Members see and change every record only without Roles & Permissions, which is the default; with it on, a member\'s role sets which records they reach. Say "by default" or "without Roles & Permissions" on any line that says Members change every record. Clients see files others uploaded; they only can\'t change or remove files someone else uploaded. Never say Clients can\'t see others\' files. "Reach" exists only when Roles & Permissions is on: say so on the Reach line. Owners and Admins always keep full access, whatever their roles say: say so in the section and in a "Who can do what" line. A Client can change only tasks they created or that are assigned to them, and can\'t reassign a task they didn\'t create: keep both in the Clients line (ENG-24677).',
    reject: [
      CLIENT_DEALS_WITHOUT_UNOWNED,
      MEMBERS_EVERY_RECORD_UNSCOPED,
      CLIENT_FILES_HIDDEN,
    ],
    require: [OWNERS_ADMINS_FULL_ACCESS, ...CLIENT_TASKS],
    requireSummary: { who: [OWNERS_ADMINS_FULL_ACCESS] },
    slugs: ["crm/access-and-roles"],
  },
  {
    note: 'The AI SDR pauses bookings ("AI SDR bookings paused") when neither the campaign\'s call taker nor the workspace "Assigned Call Handler" has a calendar that can take bookings or a working Calendly or saved booking link. That includes an Assigned Call Handler who is set but has neither. Never say bookings pause only when no Assigned Call Handler is set.',
    reject: [BOOKINGS_PAUSED_ONLY_WITHOUT_HANDLER],
    slugs: [
      "crm/faq/how-do-i-connect-a-clients-calendar-to-the-cold-email-agent",
    ],
  },
  {
    note: 'Editing the knowledge base depends on workspace permissions: anyone who can open "Settings" > "AI SDR Agent" and edit the "Business notes" row can update it. Never say only owners or admins can edit it; someone who can\'t asks an owner or admin to check their role.',
    reject: [KB_EDIT_OWNERS_ONLY],
    slugs: [
      "ai-sdr/faq/inbox-replies/where-do-i-find-the-ai-sdr-knowledge-base-in-the-app",
    ],
  },
  {
    keepWords: 90,
    note: 'Around 6,000 characters is the recommended maximum, not a limit: say "recommended maximum" with it. "Suggested rules" are rolling out to workspaces gradually; a workspace that sees none isn\'t included yet. Replies sent from a Gmail or Outlook mailbox you connected yourself aren\'t read for suggestions, and "Teach and reply" answers aren\'t either, because "Teach and reply" already saves the answer to the knowledge base. A dismissed suggestion isn\'t suggested again; no new ones are added while 50 are waiting; at most 25 replies a day are read. Save unsaved "Rules" changes before adding a suggestion. The facts are plain-text, and a clear hand-off instruction is followed. Keep "Teach it something new" (owners and admins, only with Acquisity Brain): it saves one sentence to the Brain as a rule or fact, and the AI SDR follows it from its next reply; "Used in" is "All campaigns" by default, or "Choose campaigns". Resources are separate: "Show advanced settings" > "Resources". What you save in "Business notes" copies into Brain within a minute; if you changed that part in Brain yourself, Brain keeps your version and offers the new text for you to accept: say both (ENG-22419).',
    reject: [KB_SIX_THOUSAND_LIMIT],
    require: [
      BRAIN_OFFERS_NEW_TEXT,
      /Teach it something new/u,
      /\brolling out\b|\bgradual/iu,
      /\bGmail\b[^\n]*\bOutlook\b|\bOutlook\b[^\n]*\bGmail\b/iu,
    ],
    slugs: ["ai-sdr/knowledge-base"],
  },
  {
    note: "The callout means only that support and the AI Consultant don't see each other's chats. Never write that chats aren't shared. Never write about sharing chats with the team or \"Chat sharing\": this page doesn't, and the setting shows only on workspaces with the Acquisity Agent (ENG-24525).",
    reject: [CHATS_NOT_SHARED, CHAT_SHARING_SETTING],
    slugs: [
      "ai-consultant/faq/what-can-the-ai-consultant-do-vs-what-should-i-ask-support",
    ],
  },
  {
    note: 'Domains and inboxes billed with your plan are cancelled when the plan ends, and their billing stops. Only those billed on their own are cancelled separately, in "Email domains and inboxes". Never say cancelling the plan leaves domains and inboxes running without saying it is only the ones billed on their own. An Owner deleting the workspace cancels its domains, inboxes and phone numbers, and its plan unless the plan covers other workspaces: say "unless it covers other workspaces" whenever you say deleting cancels the plan.',
    reject: [PLAN_CANCEL_KEEPS_DOMAINS, DELETE_CANCELS_PLAN],
    slugs: [
      "workspace-settings/faq/billing-subscriptions/how-do-i-cancel-my-acquisity-workspace-and-stop-all-billing",
    ],
  },
  {
    note: 'Client members see each AI phone call\'s outcome and summary, but not the recording or transcript. They see "Not called", without the reason, only when a call wasn\'t placed for a reason about the workspace, such as credits or phone billing. Never say Client members see "Not called" for calls without that reason in the same sentence.',
    reject: [CLIENT_CALLS_NOT_CALLED],
    slugs: ["ai-sdr/inbox"],
  },
  {
    note: 'Only the weekly test\'s recipients are fixed (work addresses at Google and Microsoft). A one-off test lets you choose under "Test inboxes": work and personal addresses at Google and Microsoft. Say "weekly" on any line about fixed recipients.',
    reject: [TEST_RECIPIENTS_FIXED],
    slugs: ["cold-email-agent/deliverability/running-tests"],
  },
  {
    note: 'Everyone can schedule an email ("Schedule send", or "Send later" in some boxes). Only scheduling texts depends on the workspace having phone calling.',
    reject: [EMAIL_SCHEDULING_GATED],
    slugs: ["crm/tasks-and-notes"],
  },
  {
    note: '"Check DNS" is in the "…" menu at the top of the inbox\'s own page (open it from the row\'s "…" > "Open details"). The row\'s "…" menu doesn\'t have it. Say "at the top of the inbox page" wherever you give "Check DNS".',
    reject: CHECK_DNS_IN_ROW_MENU,
    slugs: ["cold-email-agent/email-accounts/domain-provisioning"],
  },
  {
    keepWords: 70,
    note: "A past version dropped the article's list of short notes a campaign row can show, so customers asking what one means got a guess. Keep every note in that list, each with its label and the meaning the article gives it, one line per note.",
    reject: ROW_NOTE_MISREAD,
    require: ROW_NOTES,
    slugs: ["cold-email-agent/campaigns"],
  },
  ...GAP_CORRECTIONS,
  ...HELP_CENTRE_SLIP_CORRECTIONS,
  ...REVIEW_CORRECTIONS,
  ...RECORD_SUMMARY_CORRECTIONS,
];
