import assert from "node:assert/strict";
import { it } from "node:test";
import { executorOrigin } from "./endpoint.js";
import { inventoryTools } from "./metadata.js";

// Shapes as Executor answered the lane bots on the QA preview, 14 Dec 2026.
const RESPONSES: Record<string, { status: number; body: unknown }> = {
  "/apps/app_lapsed/accounts/user": {
    body: [{ signIn: { state: "reconnect" } }],
    status: 200,
  },
  "/apps/app_lapsed/tools": { body: { items: [{ name: "a" }] }, status: 200 },
  "/apps/app_loop/tools": { body: { items: [], next: "same" }, status: 200 },
  "/apps/app_loop/tools?cursor=same": {
    body: { items: [], next: "same" },
    status: 200,
  },
  "/apps/app_odd/tools": { body: { items: "not a list" }, status: 200 },
  "/apps/app_ps/accounts/user": { body: [], status: 200 },
  "/apps/app_ps/tools": {
    body: { items: [{ name: "execute_read_query" }], next: "p2" },
    status: 200,
  },
  "/apps/app_ps/tools?cursor=p2": {
    body: { items: [{ name: "get_database" }] },
    status: 200,
  },
  "/apps/app_sentry/tools": {
    body: {
      _tag: "OAuthReconnectRequired",
      message: "The saved sign-in can no longer be used for this account.",
    },
    status: 409,
  },
  "/inventory": {
    body: {
      apps: [
        { id: "app_exec", slug: "executor" },
        { id: "app_ps", slug: "planetscale-org" },
        { id: "app_sentry", slug: "sentry-foreman" },
        { id: "app_loop", slug: "looping" },
        { id: "app_lapsed", slug: "lapsed" },
        { id: "app_odd", slug: "odd" },
      ],
    },
    status: 200,
  },
};

it("lists every app the bot reaches but Executor's own, pages tools, and keeps a refusal's tag", async (t) => {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", (input: string, init: RequestInit) => {
    const path = String(input).replace(
      `${executorOrigin()}/api/organizations/org`,
      ""
    );
    asked.push(path);
    assert.equal(
      (init.headers as Record<string, string>).Authorization,
      "Bearer bot-token"
    );
    const response = RESPONSES[path];
    return Promise.resolve(
      new Response(JSON.stringify(response?.body ?? {}), {
        status: response?.status ?? 404,
      })
    );
  });
  assert.deepEqual(
    await inventoryTools("bot-token", new AbortController().signal, "org"),
    {
      lapsed: { account: "account_reconnect", tools: ["a"] },
      looping: { error: "repeated_cursor" },
      odd: { error: "ZodError" },
      "planetscale-org": { tools: ["execute_read_query", "get_database"] },
      "sentry-foreman": { error: "OAuthReconnectRequired" },
    }
  );
  assert.ok(!asked.some((path) => path.startsWith("/apps/app_exec")));
});
