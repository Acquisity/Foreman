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

/** A dash where a person's numbers should be: an owner or admin sets up Floor Command. */
export const FLOOR_COMMAND_SET_UP =
  /^(?=[^\n]*\b(?:owners?|admins?)\b)(?=[^\n]*\bFloor Command\b)(?=[^\n]*\bset (?:it |them )?up\b)(?=[^\n]*\bdash\b)/imu;

/**
 * The 7-day limit said to be the Acquisity Agent's alone: Acquisity's
 * engineMayAct drops a Cold Email Agent ask nobody answered for 7 days too
 * (ENG-25710).
 */
export const SEVEN_DAYS_ACQUISITY_AGENT_ONLY =
  /^(?=[^\n]*\b(?:7|seven) days\b)(?=[^\n]*\b(?:only the Acquisity Agent|Acquisity Agent,? (?:but )?(?:not|never) the Cold Email Agent)\b)/imu;

/**
 * "Ask every time" given to the Cold Email Agent or to both agents, with no
 * Acquisity Agent named before it: it is only the Acquisity Agent's setting
 * (Acquisity#13174, ENG-25710).
 */
export const ASK_EVERY_TIME_NOT_ACQUISITY_AGENT =
  /^(?:(?!\bAcquisity Agent\b)[^\n])*\b(?:Cold Email Agent|neither agent|both agents)\b(?:(?!\bAcquisity Agent\b)[^\n])*\bAsk every time\b/imu;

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
