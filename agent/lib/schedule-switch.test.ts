import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";

process.env.LINEAR_CONNECTOR = "linear/foreman-agent";
// A handler that gets past its guard must not reach Blob, Executor or Slack:
// with no Blob token or store id, and no Executor connector, both refuse
// before any request, and the costs report never gets as far as its post.
for (const name of [
  "BLOB_READ_WRITE_TOKEN",
  "BLOB_STORE_ID",
  "VERCEL_OIDC_TOKEN",
  "EXECUTOR_MCP_CONNECTOR_DISPUTES",
  "EXECUTOR_MCP_CONNECTOR_FOREMAN",
  "EXECUTOR_MCP_CONNECTOR_SUPPORT",
]) {
  delete process.env[name];
}
const outsideCalls: string[] = [];
globalThis.fetch = (input) => {
  outsideCalls.push(String(input));
  return Promise.reject(new Error("no network in this test"));
};

const SCHEDULES = new URL("../schedules/", import.meta.url);

interface Schedule {
  run: (args: never) => unknown;
}

const runSchedule = async (name: string) => {
  const { default: schedule }: { default: Schedule } = await import(
    new URL(`${name}.ts`, SCHEDULES).href
  );
  const calls: string[] = [];
  const pending: Promise<unknown>[] = [];
  await schedule.run({
    appAuth: null,
    to: () => {
      calls.push("to");
      return { send: () => Promise.resolve() };
    },
    waitUntil: (work: Promise<unknown>) => {
      calls.push("waitUntil");
      pending.push(work);
    },
  } as never);
  await Promise.allSettled(pending);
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

test("a listed schedule makes no outside call", () => {
  assert.deepEqual(outsideCalls, []);
});

test("an unlisted costs report still runs under the production list", async () => {
  process.env.FOREMAN_DISABLED_SCHEDULES =
    "sla-report,ai-sdr-report,intercom-handoffs,intercom-followups,reporter-updates";
  assert.deepEqual(await runSchedule("foreman-costs-report"), ["waitUntil"]);
});
