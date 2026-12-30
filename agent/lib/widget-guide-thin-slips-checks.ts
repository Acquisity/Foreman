/**
 * Checks for the lines Foreman#833's rebuild thinned or widened, from
 * Acquisity c0658e3028c0 (ENG-25705).
 */

/**
 * Watching live calls is only on workspaces where it has been turned on: a
 * line naming live calls, not another feature's gate such as My Day's.
 */
export const LIVE_CALLS_GATED =
  /^(?=[^\n]*\b(?:live calls|Watch Calls Live)\b)(?![^\n]*\bwhere "?My Day\b)[^\n]*\bonly\b[^\n]*\bworkspaces where\b[^\n]*\bturned on\b/imu;

/**
 * A line gating watching live calls on My Day, alone or beside Power Dialer:
 * the page's condition is Power Dialer, and My Day only holds the steps to
 * "Calling now". Refused in the section too, since a reused section saying it
 * kept the summary saying it (ENG-25718).
 */
export const LIVE_CALLS_ON_MY_DAY =
  /^(?=[^\n]*\b(?:live calls|Watch Calls Live)\b)[^\n]*\bonly\b[^\n]*\bworkspaces where\b[^\n]*"?My Day"? (?:has|have|is|are) (?:been )?turned on\b/imu;

/** A dash where a person's numbers should be: an owner or admin sets up Floor Command. */
export const FLOOR_COMMAND_SET_UP =
  /^(?=[^\n]*\b(?:owners?|admins?)\b)(?=[^\n]*\bFloor Command\b)(?=[^\n]*\bsets? (?:it |them )?up\b)(?=[^\n]*\bdash\b)/imu;

/**
 * Owners and Admins change "Keep going if I'm busy", a fact main's guide gave
 * the cold_email_engine part's summary and Foreman#839's dropped (ENG-25714).
 */
export const KEEP_GOING_OWNERS =
  /\bKeep going if I['’]m busy\b[^\n]*\b(?:Owners?|Admins?)\b|\b(?:Owners?|Admins?)\b[^\n]*\bKeep going if I['’]m busy\b/iu;

/**
 * Without what you sell saved, the cold email agent never makes an offer up:
 * Acquisity Brain's cold_email_engine fact Foreman#839's summary dropped
 * (ENG-25714).
 */
export const OFFER_NEVER_MADE_UP =
  /\bwhat you sell\b[^\n]*\b(?:never|not|[a-z]+n['’]t)\b[^\n]*\b(?:mak\w*|invent\w*) (?:up )?(?:an |any )?offers?\b/iu;

/** A negation right before what it negates: "never removes", "don't wait". */
const NEGATED = "(?:never|not|no need to|[a-z]+n['’]t)";

/**
 * On Cold Email Engine workspaces "Clear out old leads" is the exception to
 * Acquisity never deleting leads by itself; a line that only says what it
 * never removes doesn't state it (ENG-25714).
 */
export const CLEAR_OUT_EXCEPTION = new RegExp(
  String.raw`^(?=[^\n]*\bClear out old leads\b)[^\n]*(?:\bexcept(?:ion)?\b|(?<!\b${NEGATED} )\b(?:can (?:also )?(?:remove|delete)|removes? (?:leads|people|bounced|them))\b)`,
  "imu"
);

const LATER_CAMPAIGNS = String.raw`(?:(?:new|future) campaigns|campaigns (?:(?:that )?(?:are |were )?(?:created|started|launched|made)|you (?:create|start|launch|make)) (?:later|after that|after(?:wards?)?))\b`;
const TAKES_EFFECT = String.raw`(?:affect|apply|reach|change|count)\w*`;
const OWN_SETTINGS = String.raw`\b(?:(?:its|their) own settings|settings of (?:its|their) own)\b`;
/**
 * A default change taking effect only on campaigns created afterward: true
 * when ENG-25714 required it, reversed by Acquisity bd054bdf6f0a, where a
 * campaign follows the defaults until it has settings of its own (ENG-26245).
 * "Only" must limit the change's effect, so "Only owners and admins change
 * the defaults for future campaigns" passes. The settings page's email
 * templates do apply to new campaigns only, and stay allowed.
 */
export const DEFAULTS_ONLY_NEW_CAMPAIGNS = new RegExp(
  String.raw`^(?=[^\n]*\bdefaults?\b)(?![^\n]*\btemplates?\b)[^\n]*(?:\b${TAKES_EFFECT}(?: to| for)? only (?:to |for )?(?:the )?${LATER_CAMPAIGNS}|\bonly ${TAKES_EFFECT}(?: to| for)? (?:the )?${LATER_CAMPAIGNS}|${LATER_CAMPAIGNS} only\b)`,
  "imu"
);

/**
 * A campaign follows the defaults until it has settings of its own: said of
 * the campaign, not only of its "Run automatically" and "Ask first" choices
 * (ENG-26245).
 */
export const DEFAULTS_UNTIL_OWN_SETTINGS = new RegExp(
  String.raw`\bcampaigns?\b(?:(?!\b(?:choices|Run automatically|Ask first|${NEGATED})\b)[^.;\n])*?\bfollows?\b[^.;\n]*\bdefaults?\b[^.;\n]*\buntil\b[^.;\n]*${OWN_SETTINGS}`,
  "iu"
);

/**
 * Once a campaign has its own settings, a default change leaves its "AI
 * campaign management" switch, actions and speed alone (ENG-26245).
 */
export const OWN_SETTINGS_KEPT = new RegExp(
  String.raw`^(?=[^\n]*${OWN_SETTINGS})(?![^\n]*\b${NEGATED} keeps?\b)(?=[^\n]*\b(?:(?:doesn['’]t|does not|won['’]t|never) change|keeps?)\b)[^\n]*\bAI campaign management\b[^.;\n]*\bactions\b[^.;\n]*\bspeed\b`,
  "imu"
);

/**
 * Once a campaign has its own settings, its "Run automatically" and "Ask
 * first" choices still follow the defaults until it saves them (ENG-26245).
 */
export const APPROVALS_FOLLOW_DEFAULTS = new RegExp(
  String.raw`^(?=[^\n]*\bRun automatically\b)(?=[^\n]*\bAsk first\b)(?![^\n]*\b${NEGATED} follow)[^\n]*\bstill follows?\b[^.;\n]*\bdefaults?\b`,
  "imu"
);

/** `label`'s edits wait for "Save changes", said without "don't wait" or "no need". */
const waitsForSave = (label: string) =>
  new RegExp(
    String.raw`^(?![^\n]*\b${NEGATED} (?:need|wait|click)\b)(?:[^\n]*${label}[^\n]*\bSave changes\b|[^\n]*\bSave changes\b[^\n]*${label})`,
    "mu"
  );

/** Edits to "How your emails sign off" wait for "Save changes" (ENG-25714). */
export const SIGN_OFF_WAITS = waitsForSave("How your emails sign off");

/** Changes in "What goes in your emails" wait for "Save changes" (ENG-25714). */
export const WHAT_GOES_WAITS = waitsForSave("What goes in your emails");

/**
 * The campaigns, or both places, named as sharing a setting, not excluded from
 * it. The Cold Email Agent is the campaigns' old name (Acquisity#13345).
 */
const CAMPAIGNS_TOO = String.raw`\b(?:(?<!\b(?:not|never) (?:the |on |on your )?)(?:campaigns?|Cold Email Agent)|neither|both)\b`;
const SEVEN_DAYS = String.raw`\b(?:7|seven) days\b`;
/** The campaigns joined to the 7-day limit after it, as in "and neither do your campaigns". */
const CAMPAIGNS_JOINED = String.raw`${SEVEN_DAYS},? (?:(?:and|or|nor|neither) )+(?:(?:do|does|on|for|in) )?(?:your |the )?campaigns?\b`;

/**
 * A sentence giving the 7-day limit to chat with the campaigns named neither
 * before it nor joined to it: Acquisity's engineMayAct drops a campaign ask
 * nobody answered for 7 days too (ENG-25710). Campaigns named in a later
 * "while it asks before every change on your campaigns" clause don't share
 * the limit. Since Acquisity#13345 one agent works in both places, so a line
 * naming only the Acquisity Agent is right (ENG-26088).
 */
export const SEVEN_DAYS_CHAT_ALONE = new RegExp(
  String.raw`(?:^|[.;])(?=(?:(?!${CAMPAIGNS_TOO})[^.;\n])*\bchat\b(?:(?!${CAMPAIGNS_TOO})[^.;\n])*${SEVEN_DAYS})(?![^.;\n]*${CAMPAIGNS_JOINED})`,
  "imu"
);

/** Chat, or the agent named as its own subject, as the guide wrote it before Acquisity#13345. */
const CHAT = String.raw`\b(?:chat|Acquisity Agent)\b`;
/** The campaigns as a place or setting, not "a campaign" in a chat example. */
const CAMPAIGNS_PLACE = String.raw`(?:\b(?:on|for|in) (?:your |the )?campaigns\b|"On your campaigns"|\bcampaign setting\b|\byour campaigns\b|(?<!\b(?:not|never) (?:the )?)\bCold Email Agent\b|\b(?:neither|both)\b)`;

/**
 * "Ask every time" given to the campaigns or to both places: it is only the
 * chat setting (Acquisity#13174, ENG-25710, ENG-26088). Within one sentence
 * that names no chat between the campaigns and it, or on a line whose subject
 * is the campaigns and which names chat nowhere before it.
 */
export const ASK_EVERY_TIME_NOT_CHAT = [
  new RegExp(
    String.raw`(?:^|[.;])[^.;\n]*?${CAMPAIGNS_PLACE}(?:(?!${CHAT})[^.;\n])*\bAsk every time\b`,
    "imu"
  ),
  new RegExp(
    String.raw`^(?:(?!${CHAT})[^\n])*(?:"On your campaigns"|\bCold Email Agent\b)(?:(?!${CHAT})[^\n])*\bAsk every time\b`,
    "imu"
  ),
];

/** High-volume calling's first step names the whole click path. */
export const HIGH_VOLUME_FIRST_STEP =
  /^\s*1\.(?=[^\n]*\bworkspace name\b)(?=[^\n]*"Settings")(?=[^\n]*"Phone & dialling")(?=[^\n]*"Team calls")(?=[^\n]*\bHigh-volume calling\b)/imu;

/** Home's facts Foreman#833's section dropped. */
export const HOME_FACTS = [
  /\btoday\b[^\n]*\b(?:two|2) years\b|\b(?:two|2) years\b[^\n]*\btoday\b/iu,
  /^(?=[^\n]*"Open pipeline")(?=[^\n]*\bperiod\b)(?=[^\n]*\b(?:ignores|whatever|regardless of|(?:doesn['’]t|does not|don['’]t|do not) (?:change|affect))\b)/imu,
  /"Get inboxes"/u,
  /"Launch a campaign"/u,
  /"Turn on the AI SDR"/u,
  /"Connect your calendar"/u,
];

/**
 * A summary line saying meetings can't be booked without a calendar and a
 * meeting link, without "on your calendar" or Calendly: onboarding/index.mdx:81
 * limits only booking on your calendar, and with Calendly the AI SDR books
 * without them.
 */
export const NEEDS_CALENDAR_UNSCOPED =
  /^(?![^\n]*\b(?:on|into|in) (?:your|the) calendar\b)(?![^\n]*\bCalendly\b)(?=[^\n]*(?:\b(?:cannot|not|never|needs?)\b|n['’]t\b))(?=[^\n]*\b(?:book|schedul))(?=[^\n]*\bcalendar\b)(?=[^\n]*\bmeeting link\b)/imu;

/** The page's no-calendar limit, said of booking on your calendar. */
export const ON_YOUR_CALENDAR = /\b(?:on|into) your calendar\b/iu;

/**
 * A summary line saying the Knowledge Base can't change whether the AI books
 * or sends a link, without the line it does follow: "Never offer times, send
 * this link instead" with exactly one link (ai-sdr/knowledge-base.mdx:100).
 */
export const KB_BOOKING_NO_EXCEPTION =
  /^(?![^\n]*\b(?:Never offer times|one link)\b)(?=[^\n]*\bbooks?\b)(?=[^\n]*\blink\b)(?=[^\n]*(?:\b(?:cannot|not)\b|n['’]t\b)[^\n]*\bchang)(?=[^\n]*\bKnowledge Base\b)/imu;

/** The one link line the Knowledge Base does follow. */
export const KB_ONE_LINK = /\bNever offer times\b|\bexactly one link\b/iu;

/**
 * The workspace screen's optional pictures, which Foreman#839's rebuild
 * dropped (onboarding/index.mdx:13, ENG-25707).
 */
export const OPTIONAL_PICTURES =
  /\boptional\b[^\n]*\b(?:pictures?|photos?)\b|\b(?:pictures?|photos?)\b[^\n]*\boptional\b/iu;

/**
 * "Calls booked" leaves out imported appointments, which Foreman#839's
 * summary dropped (dashboard/index.mdx:45, ENG-25707).
 */
export const IMPORTED_APPOINTMENTS = /\bimported appointments\b/iu;
