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
    run: () => Promise<unknown>
  ) => {
    const original = executorTransport.call;
    const connector = process.env.EXECUTOR_MCP_CONNECTOR_FOREMAN;
    process.env.EXECUTOR_MCP_CONNECTOR_FOREMAN = "executor.test/foreman";
    executorTransport.call = call;
    try {
      return await run();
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

  it("returns a refusal's code, null for a call that ran, and the code of a call that never got an answer (ENG-25864)", async () => {
    const paths: string[] = [];
    assert.deepEqual(
      await withCall(
        ((_wire: unknown, path: string) => {
          paths.push(path);
          return Promise.resolve({ error: { code: "ToolBlocked" }, ok: false });
        }) as never,
        () => probeRule(ctx, probe)
      ),
      { answered: true, code: "ToolBlocked" }
    );
    assert.deepEqual(paths, ["linear-foreman.GetCurrentUser"]);
    assert.equal(
      await withCall(
        (() => Promise.resolve({ data: {}, ok: true })) as never,
        () => probeRule(ctx, probe)
      ),
      null
    );
    assert.deepEqual(
      await withCall(
        (() =>
          Promise.reject(
            new ExecutorError("execution_not_dispatched")
          )) as never,
        () => probeRule(ctx, probe)
      ),
      { answered: false, code: "execution_not_dispatched" }
    );
  });

  it("counts an MCP tool error the app returned as a refusal, and logs every probe's outcome (ENG-25864)", async (t) => {
    const logged = t.mock.method(console, "info", () => undefined);
    assert.equal(
      await withCall(
        (() => Promise.resolve({ data: {}, ok: true })) as never,
        () => probeRule(ctx, probe)
      ),
      null
    );
    assert.deepEqual(
      await withCall(
        (() =>
          Promise.resolve({
            data: {
              content: [{ text: "denied", type: "text" }],
              isError: true,
            },
            ok: true,
          })) as never,
        () => probeRule(ctx, probe)
      ),
      { answered: true, code: "tool_error" }
    );
    assert.deepEqual(
      await withCall(
        (() =>
          Promise.reject(new ExecutorError("execution_unavailable"))) as never,
        () => probeRule(ctx, probe)
      ),
      { answered: false, code: "execution_unavailable" }
    );
    const probeLines = logged.mock.calls
      .map(({ arguments: [text] }) => String(text))
      .filter((text) => text.includes("executor_tool_check.probe"));
    assert.equal(probeLines.length, 3);
    assert.ok(probeLines[0]?.includes('"outcome":"ok"'), probeLines[0]);
    assert.ok(!probeLines[0]?.includes('"code"'), probeLines[0]);
    probeLines.shift();
    assert.ok(probeLines[0]?.includes('"outcome":"refused"'), probeLines[0]);
    assert.ok(probeLines[0]?.includes('"code":"tool_error"'), probeLines[0]);
    assert.ok(
      probeLines[0]?.includes("linear-foreman.GetCurrentUser"),
      probeLines[0]
    );
    assert.ok(probeLines[1]?.includes('"outcome":"no_answer"'), probeLines[1]);
    assert.ok(
      probeLines[1]?.includes('"code":"execution_unavailable"'),
      probeLines[1]
    );
  });
});
