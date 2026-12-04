import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { appProviderContext } from "./app-context.js";
import { authLane, executorAuth, laneConnector } from "./auth.js";
import { invokeProvider } from "./dispatch.js";
import { ExecutorError } from "./transport.js";

const UNKNOWN_LANE = /Unknown/u;
const LANE_ENV = {
  foreman: "EXECUTOR_MCP_CONNECTOR_FOREMAN",
  "foreman-support": "EXECUTOR_MCP_CONNECTOR_SUPPORT",
} as const;

function withConnectors(t: TestContext, values: Record<string, string>) {
  const prior = Object.fromEntries(
    Object.values(LANE_ENV).map((name) => [name, process.env[name]])
  );
  for (const name of Object.values(LANE_ENV)) {
    delete process.env[name];
  }
  Object.assign(process.env, values);
  t.after(() => {
    for (const [name, value] of Object.entries(prior)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });
}

const notConfigured = (error: unknown) =>
  (error as { reason?: string; code?: string }).reason ===
    "executor_not_configured" ||
  (error instanceof ExecutorError && error.code === "executor_not_configured");

test("each lane resolves only its own connector, with no fallback", (t) => {
  withConnectors(t, {
    EXECUTOR_MCP_CONNECTOR_FOREMAN: "c/foreman",
    EXECUTOR_MCP_CONNECTOR_SUPPORT: "c/support",
  });
  assert.equal(laneConnector("foreman"), "c/foreman");
  assert.equal(laneConnector("foreman-support"), "c/support");
  for (const lane of Object.keys(LANE_ENV) as (keyof typeof LANE_ENV)[]) {
    assert.equal(authLane(executorAuth(lane)), lane);
  }
  assert.equal(authLane(executorAuth()), "foreman");
  assert.throws(() => laneConnector("other" as never), UNKNOWN_LANE);

  // A lane whose connector is missing never borrows another lane's.
  for (const missing of Object.keys(LANE_ENV) as (keyof typeof LANE_ENV)[]) {
    withConnectors(
      t,
      Object.fromEntries(
        Object.entries(LANE_ENV)
          .filter(([lane]) => lane !== missing)
          .map(([lane, name]) => [name, `c/${lane}`])
      )
    );
    assert.equal(laneConnector(missing), undefined);
    assert.throws(() => executorAuth(missing), notConfigured);
  }
});

test("schedule contexts resolve the requested lane only", async (t) => {
  withConnectors(t, { EXECUTOR_MCP_CONNECTOR_FOREMAN: "c/foreman" });
  const ctx = appProviderContext(new AbortController().signal);
  // An auth definition that names no lane gets no token.
  await assert.rejects(ctx.getToken({} as never), notConfigured);
  withConnectors(t, {
    EXECUTOR_MCP_CONNECTOR_FOREMAN: "c/foreman",
    EXECUTOR_MCP_CONNECTOR_SUPPORT: "c/support",
  });
  const support = executorAuth("foreman-support");
  // With the support connector gone, the schedule context does not fall back.
  delete process.env.EXECUTOR_MCP_CONNECTOR_SUPPORT;
  await assert.rejects(ctx.getToken(support as never), notConfigured);
});

test("a call outside a lane policy takes the shared foreman token", async (t) => {
  withConnectors(t, {
    EXECUTOR_MCP_CONNECTOR_FOREMAN: "c/foreman",
    EXECUTOR_MCP_CONNECTOR_SUPPORT: "c/support",
  });
  t.mock.method(globalThis, "fetch", (_url: string, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body));
    if (request.method === "notifications/initialized") {
      return Promise.resolve(new Response(null, { status: 202 }));
    }
    return Promise.resolve(
      Response.json({
        id: request.id,
        jsonrpc: "2.0",
        result:
          request.method === "initialize"
            ? { protocolVersion: "2025-06-18" }
            : {
                structuredContent: {
                  execution: { ok: true, value: { data: {}, ok: true } },
                  status: "completed",
                },
              },
      })
    );
  });
  const lanes: unknown[] = [];
  const ctx = {
    abortSignal: new AbortController().signal,
    getToken: (auth: unknown) => {
      lanes.push(authLane(auth));
      return Promise.resolve({ token: "t" });
    },
  };
  await invokeProvider(ctx as never, "linear-foreman.get_issue", {
    id: "ENG-1",
  });
  assert.deepEqual(lanes, ["foreman"]);
});
