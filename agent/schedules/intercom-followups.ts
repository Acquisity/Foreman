import { defineSchedule } from "eve/schedules";
import support from "../channels/support.js";
import { scheduleDisabled } from "../lib/schedule-switch.js";
import { runSupportSchedule } from "../lib/support/dispatch.js";

export default defineSchedule({
  cron: "5-59/10 * * * *",
  run({ to, waitUntil, appAuth }) {
    if (scheduleDisabled("intercom-followups")) {
      return;
    }
    waitUntil(
      runSupportSchedule("followups", appAuth, (_claim, auth) =>
        to(support, {}).send(
          "Process the scheduled Intercom case bound to this session.",
          { auth }
        )
      )
    );
  },
});
