import { setTimeout as sleep } from "node:timers/promises";
import { logOpsEvent } from "./ops-log.js";

/**
 * gemini-3.5-flash through the gateway is bimodal, about 2s or a 15 to 20s
 * stall (widget-screenshot.ts), and a failed call used to wait 2 then 4s for
 * the SDK's unlogged retries: the help-center lane took 15 to 45s and chat
 * replies timed out on "Delay was aborted" (2026-09-28). So a call still
 * running after this is raced by a second identical one.
 */
const HEDGE_AFTER_MS = 4000;

/** The failure as a fixed code: the error class and any HTTP status, never a body. */
const modelFailure = (error: unknown) => {
  if (!(error instanceof Error)) {
    return "unknown";
  }
  const status = (error as { statusCode?: unknown }).statusCode;
  return typeof status === "number" ? `${error.name}:${status}` : error.name;
};

/**
 * One help-center model call, hedged like the screenshot read: a call still
 * running after {@link HEDGE_AFTER_MS}, or one that fails, starts a second
 * identical call, and the first to finish wins. Every failed try is logged
 * with its reason, which the SDK's in-place retries used to hide.
 */
export async function hedged<T>(
  step: string,
  signal: AbortSignal,
  call: (signal: AbortSignal) => Promise<T>,
  hedgeAfterMs = HEDGE_AFTER_MS
): Promise<T> {
  const settled = new AbortController();
  const scoped = AbortSignal.any([signal, settled.signal]);
  const startedAt = Date.now();
  const attempt = (n: number) =>
    call(scoped).catch((error: unknown) => {
      if (!settled.signal.aborted) {
        logOpsEvent("widget.kb.model", {
          message: `step=${step} attempt=${n} reason=${modelFailure(error)} ms=${Date.now() - startedAt}`,
          outcome: "error",
        });
      }
      throw error;
    });
  const primary = attempt(1);
  const backup = (async () => {
    await Promise.race([
      sleep(hedgeAfterMs, undefined, { signal: scoped }),
      // A failed primary starts the backup at once; a successful one never
      // does, since the abort below ends the wait first.
      primary.then(
        () => new Promise<never>(() => undefined),
        () => undefined
      ),
    ]);
    return attempt(2);
  })();
  try {
    return await Promise.any([primary, backup]);
  } catch (error) {
    // Both failed: surface the last reason, not "All promises were rejected".
    throw error instanceof AggregateError ? error.errors.at(-1) : error;
  } finally {
    settled.abort();
  }
}
