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
