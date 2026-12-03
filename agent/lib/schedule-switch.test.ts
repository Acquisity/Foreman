import assert from "node:assert/strict";
import { test } from "node:test";
import { scheduleDisabled } from "./schedule-switch.js";

test("schedule switch", async (t) => {
  const env = {
    FOREMAN_DISABLED_SCHEDULES: "sla-report, ai-sdr-report,reporter-updates",
  };

  await t.test("stops a listed schedule", () => {
    assert.equal(scheduleDisabled("sla-report", env), true);
    assert.equal(scheduleDisabled("ai-sdr-report", env), true);
  });

  await t.test("keeps an unlisted schedule running", () => {
    assert.equal(scheduleDisabled("foreman-costs-report", env), false);
    assert.equal(scheduleDisabled("sla", env), false);
  });

  await t.test("keeps every schedule running when unset", () => {
    assert.equal(scheduleDisabled("sla-report", {}), false);
  });
});
