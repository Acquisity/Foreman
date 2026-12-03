import { defineSchedule } from "eve/schedules";
import { runScheduledReporterUpdates } from "../lib/reporter-updates/schedule.js";
import { scheduleDisabled } from "../lib/schedule-switch.js";

export default defineSchedule({
  cron: "*/5 * * * *",
  run({ waitUntil }) {
    if (scheduleDisabled("reporter-updates")) {
      return;
    }
    waitUntil(
      runScheduledReporterUpdates().catch(() => {
        console.error("Reporter updates run failed.");
      })
    );
  },
});
