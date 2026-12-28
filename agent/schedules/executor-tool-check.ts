import { defineSchedule } from "eve/schedules";
import { appProviderContext } from "../lib/executor/app-context.js";
import { executorAuth } from "../lib/executor/auth.js";
import { invokeProvider } from "../lib/executor/dispatch.js";
import { inventoryTools } from "../lib/executor/metadata.js";
import { ExecutorError } from "../lib/executor/transport.js";
import { checkLanes, reportFindings } from "../lib/executor-tool-check.js";
import { scheduleDisabled } from "../lib/schedule-switch.js";

// The reads get most of the 240s, and the ticket write keeps its own budget,
// so a slow Executor that uses up the reads, a second pass included, still
// reports itself (ENG-24616).
const READ_TIMEOUT_MS = 190_000;
const REPORT_TIMEOUT_MS = 50_000;

/**
 * Reads both lanes as their own bots, with no model turn. Only Production
 * files or updates the ticket; a Preview run logs what it found, so a Preview
 * can never touch the real ticket or start Fixy's run.
 */
const runCheck = async (): Promise<void> => {
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const ctx = appProviderContext(signal);
  const findings = await checkLanes(
    async (lane) =>
      inventoryTools((await ctx.getToken(executorAuth(lane))).token, signal),
    async ({ app, tool }) => {
      const outcome = await invokeProvider(ctx, `${app}.${tool}`, {});
      return outcome.ok
        ? { ok: true }
        : { code: outcome.error.code, ok: false };
    }
  );
  if (!findings.length) {
    console.info(
      "Executor tool check: every app lists its tools and every fixed tool is installed."
    );
    return;
  }
  if (process.env.VERCEL_ENV !== "production") {
    console.info(
      `Executor tool check: ${findings.length} findings, not filed outside Production: ${JSON.stringify(findings)}`
    );
    return;
  }
  const { filed, identifier } = await reportFindings(
    findings,
    AbortSignal.timeout(REPORT_TIMEOUT_MS)
  );
  console.info(
    `Executor tool check: ${findings.length} findings; ${filed ? "filed" : "updated"} ${identifier}.`
  );
};

/**
 * 06:20 UTC every day (ENG-24466), before the US and European working day.
 * Vercel fires every task sharing a cron string together, and no other
 * schedule uses this one.
 */
export default defineSchedule({
  cron: "20 6 * * *",
  run({ waitUntil }) {
    if (scheduleDisabled("executor-tool-check")) {
      return;
    }
    waitUntil(
      runCheck().catch((error: unknown) => {
        // An Executor failure logs its code only, never a provider message,
        // which can echo deployment values; Linear's own messages don't.
        console.error(
          `Executor tool check failed (${error instanceof ExecutorError ? error.code : String(error).slice(0, 300)}).`
        );
      })
    );
  },
});
