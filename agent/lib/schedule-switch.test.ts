import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";

process.env.LINEAR_CONNECTOR = "linear/foreman-agent";

const SCHEDULES = new URL("../schedules/", import.meta.url);

interface Schedule {
  run: (args: never) => unknown;
}

const runSchedule = async (name: string) => {
  const { default: schedule }: { default: Schedule } = await import(
    new URL(`${name}.ts`, SCHEDULES).href
  );
  const calls: string[] = [];
  await schedule.run({
    appAuth: null,
    to: () => {
      calls.push("to");
      return { send: () => Promise.resolve() };
    },
    waitUntil: (work: Promise<unknown>) => {
      calls.push("waitUntil");
      return work;
    },
  } as never);
  return calls;
};

const scheduleNames = readdirSync(SCHEDULES)
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
  .map((file) => file.slice(0, -".ts".length));

for (const name of scheduleNames) {
  test(`a listed ${name} does no work`, async () => {
    process.env.FOREMAN_DISABLED_SCHEDULES = `other, ${name} ,more`;
    assert.deepEqual(await runSchedule(name), []);
  });
}

test("an unlisted schedule still runs", async () => {
  // reporter-updates stops at its own feature flag, so the run stays local.
  delete process.env.REPORTER_UPDATES_ENABLED;
  process.env.FOREMAN_DISABLED_SCHEDULES = "sla-report,ai-sdr-report";
  assert.deepEqual(await runSchedule("reporter-updates"), ["waitUntil"]);
});
