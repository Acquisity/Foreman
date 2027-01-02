import { escapeRegExp } from "./widget-guide-sidebar.js";
import { WITHOUT_IT } from "./widget-guide-zoom-recording-corrections.js";

// Facts the guide stated outside the feature gate the Help Centre puts them
// in, or the gate put on facts it doesn't cover (ENG-25104). Each pattern is
// one of Foreman#725's wrong lines, checked against the right line too.

/**
 * The Acquisity Agent named with the feature its gate sits inside, such as
 * "where both Cold Email Engine and Acquisity Agent have been turned on" or
 * "with Cold Email Engine and Acquisity Agent both turned on" or "are both on"
 * (ENG-25711).
 */
const WITH_ANOTHER_FEATURE = String.raw`\b(?:with|where) (?:both )?"?[^"\n:;,.]{1,40}?"? and (?:the |your )?"?Acquisity Agent"? (?:(?:have|are) (?:both )?(?:been )?|both )(?:(?:turned|switched) )?on\b`;

/**
 * A line that says which workspaces have the Acquisity Agent, not which lack
 * it. "Start with Acquisity Agent" names its guide, not a condition (ENG-25501).
 */
const WITH_ACQUISITY_AGENT = String.raw`(?:\b(?:(?<!\bstart(?:s|ed|ing)? )with|where|that have|has) (?:the |your )?Acquisity Agent\b(?! (?:has not|hasn['’]t|is not|isn['’]t|was not|wasn['’]t)\b)|\bAcquisity Agent (?:is |has been )?(?:turned|switched) on\b|${WITH_ANOTHER_FEATURE})`;

/**
 * The agent settings page's tabs and the feature each needs, as
 * apps/web/lib/agent-settings/tabs.ts in Acquisity shows them (ENG-26198).
 */
export const AGENT_SETTINGS_TAB_FEATURES = [
  {
    feature: "Acquisity Agent",
    tabs: ["Permissions", "Skills"],
    who: ", never for Client users",
  },
  { feature: "Cold Email Agent", tabs: ["Cold email", "Blocklist"], who: "" },
];

export const AGENT_SETTINGS_TABS = AGENT_SETTINGS_TAB_FEATURES.flatMap(
  ({ tabs }) => tabs
);

/**
 * A line that is only the list of the agent settings' four tabs, which
 * AGENT_SETTINGS_NOTE asks for: four quoted tab names in a row, in any order.
 * Text around the list that names a tab again, says which workspaces have
 * them (a page citation such as {workspace-settings} doesn't), or matches
 * `also`, is a claim that needs its condition: run
 * 52692124484 wrote the list, then gave "Cold email" and "Blocklist" to Cold
 * Email Engine (ENG-26198).
 */
const TAB_NAME = `"(?:${AGENT_SETTINGS_TABS.map(escapeRegExp).join("|")})"`;
const onlyTabList = (also = "(?!)") => {
  const around = String.raw`(?:(?!${TAB_NAME}|(?<![{/])\bworkspaces?\b(?![-/])|${also})[^\n])*`;
  return `${around}${TAB_NAME}(?:(?:,|,? and) ${TAB_NAME}){${AGENT_SETTINGS_TABS.length - 1}}${around}$`;
};

/**
 * Agent permissions, the Help Centre's name for the feature, or the agent
 * settings' "Permissions" tab, one of its own tabs or its Undo link, but not
 * the workspace's "Roles & Permissions" page.
 */
const PERMISSIONS_TAB = String.raw`(?:\bAgent permissions\b|(?<!Roles & )"Permissions"|(?<!Roles & )\bPermissions"? tab\b|"Everywhere"|"On your campaigns"|\bUndo in Permissions\b)`;

/**
 * PERMISSIONS_TAB with no Acquisity Agent condition on the line, other than
 * the four-tab list: the cold email settings page, the AI Agent tab and the
 * workspace settings list put it in an acquisity_agent gate (ENG-25501,
 * ENG-26088).
 */
export const AGENT_PERMISSIONS_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITH_ACQUISITY_AGENT})(?!${onlyTabList(PERMISSIONS_TAB)})[^\n]*${PERMISSIONS_TAB}`,
  "imu"
);

/**
 * PERMISSIONS_TAB with no Cold Email Engine condition on the line: the cold
 * email settings page puts it in an acquisity_agent gate inside its
 * cold_email_engine one, so it needs both (ENG-26189).
 */
export const AGENT_PERMISSIONS_WITHOUT_ENGINE = new RegExp(
  String.raw`^(?![^\n]*\b(?:Cold Email Engine|Agent mode)\b)[^\n]*${PERMISSIONS_TAB}`,
  "imu"
);

/** The "Permissions" tab's own tabs. */
const PERMISSIONS_TABS = [
  "Everywhere",
  "In chat",
  "On your campaigns",
  "AI SDR",
];

const quotedList = (labels: readonly string[]) =>
  `${labels
    .slice(0, -1)
    .map((label) => `"${label}"`)
    .join(", ")} and "${labels.at(-1)}"`;

const alternation = (labels: readonly string[]) =>
  labels.map(escapeRegExp).join("|");

/**
 * Not in a clause about one campaign: a campaign's "Settings" tab has an
 * "Acquisity Agent" section of its own, with its own settings under it.
 * "campaigns" and "campaign-specific" are about the workspace's defaults.
 */
const NOT_ONE_CAMPAIGN = String.raw`(?<!(?:\b(?:the|a|an|your|one|each|that|this)(?: existing)? campaign(?:['’]s)?\b(?!-)|"Campaigns?"\s*(?:>|→))[^\n.;]*)`;

export const STEP = "(?:>|→|,? then)";

export const AGENT_SETTINGS_PATH = String.raw`${NOT_ONE_CAMPAIGN}\bSettings"?\s*${STEP}\s*"?Acquisity Agent"?`;

/** Words between a step and the label it opens: `then open the "Skills" tab`. */
const OPENS = String.raw`\s*(?:(?:click|open|go to|choose|select)\s+)?(?:the\s+)?`;

/**
 * The step after the page: an arrow, or "then" when a label it opens comes
 * next, not `then turn on "…"`.
 */
const NEXT_STEP = String.raw`(?:\s*(?:>|→)|,? then(?=${OPENS}"))`;

/**
 * A path into "Settings" > "Acquisity Agent" that skips its tab, such as
 * "Usage", a section of the "Cold email" tab (ENG-26103): a next step that
 * isn't one of the four tabs, or a tab named after the path that isn't one of
 * them or the "Permissions" tab's own.
 */
const AGENT_SETTINGS_SKIPPED_TAB = [
  new RegExp(
    String.raw`${AGENT_SETTINGS_PATH}${NEXT_STEP}(?!${OPENS}"?(?:${alternation(AGENT_SETTINGS_TABS)})\b)`,
    "iu"
  ),
  new RegExp(
    String.raw`${AGENT_SETTINGS_PATH}[^"\n.;]{0,30}"(?!(?:${alternation([...AGENT_SETTINGS_TABS, ...PERMISSIONS_TABS])})")[^"\n]+" tab\b`,
    "iu"
  ),
];

/**
 * The agent settings' menus, tabs and sections Acquisity#13345 renamed on 29
 * Dec 2026, which no Help Centre page names since (ENG-26088): "Agent
 * permissions" and "Cold Email Agent" as Settings pages, the "All agents",
 * "Acquisity Agent" and "Cold Email Agent" permission tabs, the campaign's
 * "Cold Email Agent" section and the "Undo in Agent permissions" link. The
 * page is now "Settings" > "Acquisity Agent", with "Permissions", "Skills",
 * "Cold email" and "Blocklist" tabs. "Agent Permissions" alone, quoted or
 * not, is still the Help Centre's name for the setting (its guide's title, and
 * connect-claude-or-chatgpt.mdx's "your Agent Permissions setting"), so only
 * a path to it, opening it, or the quoted name as a place ("in", "under",
 * "on") is refused. So is a path into the page that skips its tab
 * (AGENT_SETTINGS_SKIPPED_TAB).
 */
export const RENAMED_AGENT_SETTINGS = [
  /"All agents"|\bAll agents"? tab\b/iu,
  /"?\b(?:Cold Email Agent|Acquisity Agent)"? tab\b/iu,
  /\bSettings"?\s*(?:>|→|,? then)\s*"?(?:Cold Email Agent|Agent permissions)\b/iu,
  /"?\bCold Email Agent"? section\b/iu,
  /\bUndo in Agent permissions\b/iu,
  /\b(?:scroll(?:s|ing)? (?:down )?to|click(?:s|ing)?|open(?:s|ing)?|go(?:es)? to)(?: the)? "(?:Cold Email Agent|Agent permissions)"/iu,
  /\b(?:in|under|on) (?:the )?"Agent permissions"/iu,
  /\btab"?\s*(?:>|→)\s*"?Cold Email Agent\b|"Cold Email Agent" and "Approvals"/iu,
  ...AGENT_SETTINGS_SKIPPED_TAB,
];

const tabConditions = AGENT_SETTINGS_TAB_FEATURES.map(
  ({ feature, tabs, who }) =>
    `${quotedList(tabs)} are only on workspaces where the ${feature} has been turned on${who}`
).join(". ");

export const AGENT_SETTINGS_NOTE = `The agent's settings are one page, "Settings" > "Acquisity Agent", with ${quotedList(AGENT_SETTINGS_TABS)} tabs. ${tabConditions}: say the Cold Email Agent condition on every line naming "Cold email" or "Blocklist", other than a list of all four tabs. The "Permissions" tab has ${quotedList(PERMISSIONS_TABS)} tabs. A campaign's "Settings" tab has an "Acquisity Agent" section. Never name "Agent permissions", "Cold Email Agent" or "All agents" as a page, menu item, tab or section: the app renamed them.`;

/** A line that says which workspaces have the Cold Email Agent, not which lack it. */
const WITH_COLD_EMAIL_AGENT = String.raw`(?:\b(?:with|where|that have|has) (?:the |your )?Cold Email Agent\b(?! (?:has not|hasn['’]t|is not|isn['’]t|was not|wasn['’]t)\b)|(?<!\bwithout (?:the |your )?)\bCold Email Agent"? (?:(?:is|are|has|have) (?:both )?(?:been )?)?(?:both )?(?:turned|switched) on\b)`;

/**
 * The agent settings' "Cold email" or "Blocklist" tab with no Cold Email Agent
 * condition on the line, other than the list of the page's four tabs
 * (Acquisity's apps/web/lib/agent-settings/tabs.ts, ENG-26198).
 */
export const COLD_EMAIL_TABS_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITH_COLD_EMAIL_AGENT})(?!${onlyTabList()})[^\n]*"(?:Cold email|Blocklist)"`,
  "mu"
);

const COLD_EMAIL_TABS = AGENT_SETTINGS_TAB_FEATURES.filter(
  ({ feature }) => feature === "Cold Email Agent"
).flatMap(({ tabs }) => tabs);

/** The Cold Email Agent condition for a page that names either tab alone (ENG-26201). */
export const COLD_EMAIL_TABS_NOTE = `${quotedList(COLD_EMAIL_TABS)} in "Settings" > "Acquisity Agent" are only on workspaces where the Cold Email Agent has been turned on: say so on every line naming either tab.`;

/**
 * A Help Centre page naming the agent settings' "Cold email" or "Blocklist"
 * tab: its path, or the bold name followed by "tab". Home's bold "Cold email"
 * view (dashboard/index.mdx) is neither.
 */
export const COLD_EMAIL_TAB_MENTION = new RegExp(
  String.raw`\bAcquisity Agent\W{1,8}(?:${alternation(COLD_EMAIL_TABS)})\b|\b(?:${alternation(COLD_EMAIL_TABS)})\**\s+tabs?\b`,
  "u"
);

/** A "Teach it something new" lesson line with no Acquisity Agent condition. */
export const LESSON_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITH_ACQUISITY_AGENT})[^\n]*(?:\bTeach it something new\b|\blessons?\b)`,
  "imu"
);

/**
 * A campaign settings line on asking in chat to change a "Never" action, or
 * on other members being told to ask an owner or admin, with no Acquisity
 * Agent condition: the Help Centre gates it on acquisity_agent inside the
 * cold_email_engine part (ENG-25515).
 */
export const NEVER_ACTION_CHAT_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITH_ACQUISITY_AGENT})[^\n]*(?:"Never"[^\n]*\bchat\b|\bchat\b[^\n]*"Never"|\btold to ask an? (?:owner|admin)\b)`,
  "imu"
);

export const NEVER_ACTION_CHAT_NOTE =
  'Asking the Acquisity Agent in chat to change a "Never" action, and other members being told to ask an owner or admin, are only on workspaces where the Acquisity Agent has been turned on: say that on the same line, in the section and in every summary line about it.';

/**
 * A line that says a version feature's workspace condition (ENG-25111): its
 * gate stays in the page, so the summary has to carry it. Naming the feature
 * alone ("available with Phone Calling") doesn't say which workspaces.
 */
export const SCOPED_TO = (feature: string) =>
  String.raw`(?:\b(?:only|workspaces?)\b[^.;\n]*\b(?:with|where|that have|has) (?:the |your )?${feature}\b(?! (?:has not|hasn['’]t|is not|isn['’]t)\b)|\b${feature} (?:is |has been )?(?:turned|switched) on\b)`;

const PHONE_CALLING_SCOPED = SCOPED_TO("(?:phone )?calling");

/** A billing "Phone costs" line with no Phone Calling condition. */
export const PHONE_COSTS_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${PHONE_CALLING_SCOPED})[^\n]*\bPhone costs\b`,
  "imu"
);

/** The billing role summary's "Phone costs" line, with its condition. */
export const PHONE_COSTS_SCOPED = new RegExp(
  String.raw`^(?=[^\n]*${PHONE_CALLING_SCOPED})[^\n]*\bPhone costs\b`,
  "imu"
);

export const PHONE_COSTS_NOTE =
  '"Phone costs" shows only on workspaces where Phone Calling has been turned on: say that on every summary line about it.';

/** Who you sell to and what you sell in Brain, with no Cold Email Agent condition. */
const BRAIN_FACTS = String.raw`(?:\b(?:who you sell to|what you sell)\b[^\n]*\bBrain\b|\bBrain\b[^\n]*\b(?:who you sell to|what you sell)\b)`;
export const BRAIN_FACTS_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${SCOPED_TO("Cold Email Agent")})[^\n]*${BRAIN_FACTS}`,
  "imu"
);

export const BRAIN_FACTS_NOTE =
  'Who you sell to and what you sell being shared in "Acquisity Brain" is only on workspaces with the Cold Email Agent: say that on the same line.';

/** The condition, as the guide writes a phone_calling gate's note. */
const PHONE_CALLING_GATE = String.raw`only (?:on|in|for) workspaces? (?:where|with|that have) Phone Calling\b`;

/**
 * The Phone numbers facts put behind Phone Calling: every workspace with
 * basic phone adds and manages numbers, and only the link to the Phone
 * Numbers page is gated.
 */
export const PHONE_NUMBERS_GATED = new RegExp(
  [
    String.raw`\bPhone numbers\b[*"]*\s*[(—–:]\s*${PHONE_CALLING_GATE}`,
    String.raw`\bPhone numbers (?:are|is) ${PHONE_CALLING_GATE}`,
    String.raw`^[\s#-]*[*"]*Phone numbers[*"]*[ \t]*\n[ \t]*(?:-[ \t]*)?(?:Note:[ \t]*)?${PHONE_CALLING_GATE}`,
    String.raw`${PHONE_CALLING_GATE}[^.;\n]{0,60}\badds? (?:phone )?numbers\b`,
  ].join("|"),
  "imu"
);

/** Said of workspaces without Phone Calling, where sequences hold emails only. */
const WITHOUT_PHONE_CALLING = String.raw`(?:\bwithout Phone Calling\b|\bPhone Calling (?:has not|hasn['’]t|is not|isn['’]t)(?: been)? (?:turned |switched )?on\b)`;

/** "Write it for me" is only in the email-only sequence window. */
export const WRITE_IT_FOR_ME_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${WITHOUT_PHONE_CALLING})[^\n]*\bWrite it for me\b`,
  "imu"
);

/**
 * Zoom meetings created with recording off, said of every workspace: it is
 * only so where Zoom Cloud Recordings isn't on, as on the AI SDR setup page.
 */
export const ZOOM_RECORDING_OFF_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*(?:${WITHOUT_IT}|\bwithout Zoom Cloud Recordings\b))[^\n]*\bautomatic recording\b[^\n]*\boff\b`,
  "imu"
);

/** "Keep going if I'm busy": only in the cold_email_engine part of Agent Permissions. */
export const KEEP_GOING = /\bKeep going if I['’]m busy\b/iu;

/**
 * A bounce, which the Cold Email Agent settings page names only inside its
 * cold_email_engine (Agent mode) part: the 8% bounce pause and its alert.
 */
export const BOUNCES = /\bbounc/iu;
