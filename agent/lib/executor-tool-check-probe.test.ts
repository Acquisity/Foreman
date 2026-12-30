import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ExecutorError, executorTransport } from "./executor/transport.js";
import { probeRule, RULE_PROBES } from "./executor-tool-check.js";

describe("probeRule", () => {
  const ctx = {
    abortSignal: AbortSignal.timeout(1000),
    getToken: async () => ({ token: "test-token" }),
  } as never;
  const withCall = async (
    call: typeof executorTransport.call,
    probing: () => Promise<unknown>
  ) => {
    const original = executorTransport.call;
    const connector = process.env.EXECUTOR_MCP_CONNECTOR_FOREMAN;
    process.env.EXECUTOR_MCP_CONNECTOR_FOREMAN = "executor.test/foreman";
    executorTransport.call = call;
    try {
      return await probing();
    } finally {
      executorTransport.call = original;
      if (connector === undefined) {
        delete process.env.EXECUTOR_MCP_CONNECTOR_FOREMAN;
      } else {
        process.env.EXECUTOR_MCP_CONNECTOR_FOREMAN = connector;
      }
    }
  };
  const [probe] = RULE_PROBES;

  /** Runs the probe against answers given in order, and counts the calls. */
  const run = async (answers: (() => Promise<unknown>)[]) => {
    let calls = 0;
    const result = await withCall(
      (() => {
        const answer = answers[Math.min(calls, answers.length - 1)];
        calls += 1;
        return answer ? answer() : Promise.reject(new Error("no answer set"));
      }) as never,
      () => probeRule(ctx, probe)
    );
    return { calls, result };
  };
  const text = (value: string) => () =>
    Promise.resolve({
      data: { content: [{ text: value, type: "text" }] },
      ok: true,
    });
  const USER = text('{"id":"user-1","name":"Foreman"}');

  it("passes only a call that returns a real payload (ENG-25864)", async () => {
    assert.deepEqual(await run([USER]), { calls: 1, result: null });
    assert.deepEqual(
      await run([() => Promise.resolve({ data: {}, ok: true })]),
      { calls: 1, result: { answered: true, code: "empty_result" } }
    );
    assert.deepEqual(await run([text("Tool call denied by policy")]), {
      calls: 1,
      result: { answered: true, code: "denied_result" },
    });
    assert.deepEqual(
      await run([
        () =>
          Promise.resolve({
            data: { content: [{ text: "x", type: "text" }], isError: true },
            ok: true,
          }),
      ]),
      { calls: 1, result: { answered: true, code: "tool_error" } }
    );
    assert.deepEqual(
      await run([
        () => Promise.resolve({ error: { code: "ToolBlocked" }, ok: false }),
      ]),
      { calls: 1, result: { answered: true, code: "ToolBlocked" } }
    );
  });

  it("tries a sent call that got no answer once more, and drops one that never left Foreman", async () => {
    const lost = () =>
      Promise.reject(new ExecutorError("execution_unavailable"));
    assert.deepEqual(await run([lost, lost]), {
      calls: 2,
      result: { answered: false, code: "execution_unavailable" },
    });
    assert.deepEqual(await run([lost, USER]), { calls: 2, result: null });
    assert.deepEqual(
      await run([
        () =>
          Promise.reject(
            new ExecutorError("execution_not_dispatched", undefined, {
              dispatched: false,
            })
          ),
      ]),
      { calls: 1, result: null }
    );
  });

  it("logs one line per probe with its outcome and code", async (t) => {
    const logged = t.mock.method(console, "info", () => undefined);
    const lost = () =>
      Promise.reject(new ExecutorError("execution_unavailable"));
    await run([USER]);
    await run([text("denied")]);
    await run([lost, lost]);
    const lines = logged.mock.calls
      .map(({ arguments: [line] }) => String(line))
      .filter((line) => line.includes("executor_tool_check.probe"));
    assert.equal(lines.length, 3);
    assert.ok(lines[0]?.includes('"outcome":"ok"'), lines[0]);
    assert.ok(!lines[0]?.includes('"code"'), lines[0]);
    assert.ok(lines[0]?.includes("linear-foreman.GetCurrentUser"), lines[0]);
    assert.ok(lines[1]?.includes('"outcome":"refused"'), lines[1]);
    assert.ok(lines[1]?.includes('"code":"denied_result"'), lines[1]);
    assert.ok(lines[2]?.includes('"outcome":"no_answer"'), lines[2]);
    assert.ok(lines[2]?.includes('"code":"execution_unavailable"'), lines[2]);
  });
});
