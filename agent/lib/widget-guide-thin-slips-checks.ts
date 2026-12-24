/**
 * Checks for the lines Foreman#833's rebuild thinned or widened, from
 * Acquisity c0658e3028c0 (ENG-25705).
 */

/** Watch Calls Live is only on workspaces where it has been turned on. */
export const LIVE_CALLS_GATED =
  /\bonly\b[^\n]*\bworkspaces where\b[^\n]*\bturned on\b/iu;

/** A dash where a person's numbers should be: an owner or admin sets up Floor Command. */
export const FLOOR_COMMAND_SET_UP =
  /^(?=[^\n]*\b(?:owners?|admins?)\b)(?=[^\n]*\bFloor Command\b)(?=[^\n]*\bset (?:it |them )?up\b)(?=[^\n]*\bdash\b)/imu;

/**
 * The 7-day limit and the exceptions after it, on a line about the Cold Email
 * Agent that never names the Acquisity Agent before them: Acquisity's
 * agent-jobs gate applies them only to the Acquisity Agent's background-job
 * asks. The page's own bullet, "It never acts on an ask older than 7 days",
 * names neither and passes.
 */
export const NEVER_ACTS_NOT_ACQUISITY_AGENT =
  /^(?![^\n]*\bAcquisity Agent\b[^\n]*\bnever acts\b)(?=[^\n]*\bCold Email Agent\b[^\n]*\bnever acts on an? (?:ask|request)\b[^\n]*\b(?:7|seven) days\b)/imu;

/** High-volume calling's first step names the whole click path. */
export const HIGH_VOLUME_FIRST_STEP =
  /^\s*1\.[^\n]*"Phone & dialling"[^\n]*"Team calls"/mu;

/** Home's facts Foreman#833's section dropped. */
export const HOME_FACTS = [
  /\btoday\b[^\n]*\btwo years\b|\btwo years\b[^\n]*\btoday\b/iu,
  /"Open pipeline"[^\n]*\b(?:ignores|whatever|regardless of|doesn['’]t change with|does not change with)\b[^\n]*\bperiod\b/iu,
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
  /^(?![^\n]*\b(?:on|into|in) (?:your|the) calendar\b)(?![^\n]*\bCalendly\b)(?=[^\n]*(?:\b(?:cannot|not|never|needs?)\b|n['’]t\b))(?=[^\n]*\bbook)(?=[^\n]*\bcalendar\b)(?=[^\n]*\bmeeting link\b)/imu;

/**
 * A summary line saying the Knowledge Base can't change whether the AI books
 * or sends a link, without the line it does follow: "Never offer times, send
 * this link instead" with exactly one link (ai-sdr/knowledge-base.mdx:100).
 */
export const KB_BOOKING_NO_EXCEPTION =
  /^(?![^\n]*\b(?:Never offer times|one link)\b)(?=[^\n]*\bbooks?\b[^\n]*\blink\b)(?=[^\n]*(?:\b(?:cannot|not)\b|n['’]t\b)[^\n]*\bchang)(?=[^\n]*\bKnowledge Base\b)/imu;
