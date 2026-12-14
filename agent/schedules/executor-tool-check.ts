import { defineSchedule } from "eve/schedules";
import { appProviderContext } from "../lib/executor/app-context.js";
import { executorClient } from "../lib/executor/client.js";
import { checkLanes, reportFindings } from "../lib/executor-tool-check.js";
import { scheduleDisabled } from "../lib/schedule-switch.js";

/** Both lanes' reads and the ticket write; each lane's read takes up to 2 minutes. */
const CHECK_TIMEOUT_MS = 240_000;

/** Reads both lanes as their own bots and files or updates the ticket, with no model turn. */
const runCheck = async (): Promise<void> => {
  const ctx = appProviderContext(AbortSignal.timeout(CHECK_TIMEOUT_MS));
  const findings = await checkLanes(ctx);
  if (!findings.length) {
    console.info("Executor tool check: every fixed tool is installed.");
    return;
  }
  // The override exists only so the Preview bot can file its UAT ticket in the sandbox team.
  const { filed, identifier } = await reportFindings(
    ctx,
    executorClient(ctx),
    findings,
    { team: process.env.EXECUTOR_TOOL_CHECK_TEAM || undefined }
  );
  console.info(
    `Executor tool check: ${findings.length} findings; ${filed ? "filed a ticket" : `updated ${identifier}`}.`
  );
};

/**
 * 06:20 UTC every day (ENG-24466), before the US and European working day, on
 * a minute no other schedule uses: Vercel fires every task sharing a cron
 * string together.
 */
export default defineSchedule({
  cron: "20 6 * * *",
  run({ waitUntil }) {
    if (scheduleDisabled("executor-tool-check")) {
      return;
    }
    waitUntil(
      runCheck().catch((error: unknown) => {
        // The code only: never a provider message, which can echo deployment values.
        console.error(
          `Executor tool check failed (${error instanceof Error && "code" in error ? String(error.code) : "unknown"}).`
        );
      })
    );
  },
});
