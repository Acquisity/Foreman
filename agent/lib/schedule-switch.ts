type Env = Record<string, string | undefined>;

/**
 * Whether `FOREMAN_DISABLED_SCHEDULES` lists this schedule. The value is a
 * comma-separated list of schedule file names (`sla-report,ai-sdr-report`).
 * Every schedule shares one Vercel cron route, so this is the only way to stop
 * one without stopping the rest (ENG-22819).
 */
export const scheduleDisabled = (name: string, env: Env = process.env) =>
  (env.FOREMAN_DISABLED_SCHEDULES ?? "")
    .split(",")
    .some((entry) => entry.trim() === name);
