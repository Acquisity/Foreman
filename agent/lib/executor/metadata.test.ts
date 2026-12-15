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

it("reads an app once more after every other app when Executor timed out, dropped or 5xx'd it, and reports the second failure", async (t) => {
  const asked: string[] = [];
  const apps = [
    { id: "app_slow", slug: "posthog-widget" },
    { id: "app_drop", slug: "drop" },
    { id: "app_down", slug: "down" },
    { id: "app_gone", slug: "gone" },
    { id: "app_odd", slug: "odd" },
    { id: "app_sentry", slug: "sentry-foreman" },
    { id: "app_late", slug: "late" },
    { id: "app_reconnect", slug: "reconnect" },
  ];
  const once: Record<string, () => Promise<Response>> = {
    "/apps/app_down/tools": () =>
      Promise.resolve(new Response("{}", { status: 503 })),
    "/apps/app_drop/tools": () => Promise.reject(new TypeError("fetch failed")),
    "/apps/app_reconnect/tools": () =>
      Promise.resolve(
        Response.json({ _tag: "OAuthReconnectRequired" }, { status: 503 })
      ),
    "/apps/app_slow/tools": () =>
      Promise.reject(new DOMException("timed out", "TimeoutError")),
  };
  const always: Record<string, Response> = {
    "/apps/app_gone/tools": new Response("{}", { status: 404 }),
    "/apps/app_odd/tools": Response.json({ items: "not a list" }),
    "/apps/app_sentry/tools": Response.json(
      { _tag: "OAuthReconnectRequired" },
      { status: 409 }
    ),
  };
  t.mock.method(globalThis, "fetch", (input: string) => {
    const path = String(input).replace(
      `${executorOrigin()}/api/organizations/org`,
      ""
    );
    const first = !asked.includes(path);
    asked.push(path);
    if (path === "/inventory") {
      return Promise.resolve(Response.json({ apps }));
    }
    const fail = once[path];
    if (fail && first) {
      return fail();
    }
    if (path === "/apps/app_down/tools") {
      return Promise.reject(new DOMException("timed out", "TimeoutError"));
    }
    const response = always[path];
    if (response) {
      return Promise.resolve(response.clone());
    }
    return Promise.resolve(
      Response.json(
        path.endsWith("/accounts/user") ? [] : { items: [{ name: "x" }] }
      )
    );
  });
  assert.deepEqual(
    await inventoryTools("bot-token", new AbortController().signal, "org"),
    {
      down: { error: "TimeoutError" },
      drop: { tools: ["x"] },
      gone: { error: "http_error" },
      late: { tools: ["x"] },
      odd: { error: "ZodError" },
      "posthog-widget": { tools: ["x"] },
      reconnect: { error: "OAuthReconnectRequired" },
      "sentry-foreman": { error: "OAuthReconnectRequired" },
    }
  );
  const reads = (app: string) =>
    asked.filter((path) => path === `/apps/${app}/tools`).length;
  assert.deepEqual(
    [
      "app_slow",
      "app_drop",
      "app_down",
      "app_gone",
      "app_odd",
      "app_sentry",
    ].map(reads),
    [2, 2, 2, 1, 1, 1]
  );
  // The seventh app is in the second batch; the retries come after it.
  assert.ok(
    asked.indexOf("/apps/app_late/accounts/user") <
      asked.lastIndexOf("/apps/app_slow/tools")
  );
});

it("reads nothing again once the check's own deadline has passed", async (t) => {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", (input: string) => {
    const path = String(input).replace(
      `${executorOrigin()}/api/organizations/org`,
      ""
    );
    asked.push(path);
    if (path === "/inventory") {
      return Promise.resolve(
        Response.json({ apps: [{ id: "app_slow", slug: "slow" }] })
      );
    }
    return Promise.reject(new DOMException("timed out", "TimeoutError"));
  });
  const deadline = new AbortController();
  deadline.abort();
  assert.deepEqual(await inventoryTools("bot-token", deadline.signal, "org"), {
    slow: { error: "TimeoutError" },
  });
  assert.equal(
    asked.filter((path) => path === "/apps/app_slow/tools").length,
    1
  );
});

it("keeps the first failure when the deadline cuts the second read off", async (t) => {
  const deadline = new AbortController();
  let reads = 0;
  t.mock.method(globalThis, "fetch", (input: string) => {
    if (String(input).endsWith("/inventory")) {
      return Promise.resolve(
        Response.json({ apps: [{ id: "app_down", slug: "down" }] })
      );
    }
    reads += 1;
    if (reads === 1) {
      return Promise.reject(new TypeError("fetch failed"));
    }
    deadline.abort();
    return Promise.reject(new DOMException("timed out", "TimeoutError"));
  });
  assert.deepEqual(await inventoryTools("bot-token", deadline.signal, "org"), {
    down: { error: "TypeError" },
  });
  assert.equal(reads, 2);
});
