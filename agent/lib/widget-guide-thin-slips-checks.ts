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
 * The 7-day limit and the exceptions after it given to the Cold Email Agent:
 * Acquisity's agent-jobs gate applies them only to the Acquisity Agent's
 * background-job asks. The page's own bullet, "It never acts on an ask older
 * than 7 days", names neither agent and passes.
 */
export const NEVER_ACTS_NOT_ACQUISITY_AGENT =
  /\bCold Email Agent\b(?:(?!\bAcquisity Agent\b)[^\n;])*\bnever acts on (?:an? (?:ask|request)|asks|requests)\b[^\n]*\b(?:7|seven) days\b/iu;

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
