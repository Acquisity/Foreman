import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutorToolkit } from "./executor/endpoint.js";
import type { ProviderClient } from "./executor/operations.js";
import {
  checkLanes,
  expectedPaths,
  type Finding,
  laneFindings,
  reportFindings,
  similarNames,
  TICKET_TITLE,
  ticketDescription,
} from "./executor-tool-check.js";

// planetscale-org's tools as Executor listed them on 14 Dec 2026, after
// PlanetScale renamed `planetscale_execute_read_query` (ENG-24457).
const PLANETSCALE_TOOLS = [
  "ask_documentation_question",
  "execute_read_query",
  "execute_write_query",
  "get_branch",
  "get_branch_schema",
  "get_database",
  "get_dedicated_read_replica",
  "get_postgres_logs",
  "list_branches",
  "list_databases",
  "list_dedicated_read_replicas",
  "list_query_error_executions",
  "search_documentation",
];
const BINDINGS = {
  "planetscale.readQuery": "planetscale-org.planetscale_execute_read_query",
  "sentry.issueDetails": "sentry-foreman.get_issue_details",
  "stripe.customers.get": "foreman-stripe-api.customers.readCustomer",
};
const ROOT = "foreman" satisfies ExecutorToolkit;
const SUPPORT = "foreman-support" satisfies ExecutorToolkit;
const NOW = new Date("2026-12-14T06:20:00Z");
const RECONNECT_LINE =
  /`sentry-foreman`: its account's sign-in has lapsed and needs reconnecting in Executor/u;
const WRITE_REFUSED = /ticket_write_refused/u;
const ctx = {
  abortSignal: new AbortController().signal,
  getToken: () => Promise.reject(new Error("no token in this test")),
};

describe("laneFindings", () => {
  const root = expectedPaths(BINDINGS)[ROOT];

  it("names the binding, the old tool and PlanetScale's new name after its rename", () => {
    const findings = laneFindings(ROOT, root, {
      "foreman-stripe-api": { tools: ["customers.readCustomer"] },
      "linear-foreman": { tools: ["save_issue"] },
      "planetscale-org": { tools: PLANETSCALE_TOOLS },
      "sentry-foreman": { tools: ["get_issue_details"] },
    });
    assert.equal(findings.length, 1);
    const [finding] = findings;
    assert.equal(finding?.kind, "tool");
    assert.equal(
      finding?.kind === "tool" && finding.similar[0],
      "execute_read_query"
    );
    assert.equal(
      ticketDescription(findings, NOW)
        .split("\n")
        .find((line) => line.startsWith("- ")),
      "- `foreman` lane, binding `planetscale.readQuery`: calls `planetscale-org.planetscale_execute_read_query`, which `planetscale-org` no longer has. Closest names it offers now: `execute_read_query`, `execute_write_query`, `get_dedicated_read_replica` (of 13 tools)."
    );
  });

  it("asks for a reconnect when an app's sign-in has lapsed, as sentry-foreman's had", () => {
    const findings = laneFindings(ROOT, root, {
      "foreman-stripe-api": { tools: ["customers.readCustomer"] },
      "linear-foreman": { tools: ["save_issue"] },
      "planetscale-org": { tools: ["planetscale_execute_read_query"] },
      "sentry-foreman": { error: "OAuthReconnectRequired" },
    });
    assert.deepEqual(findings, [
      {
        app: "sentry-foreman",
        code: "OAuthReconnectRequired",
        kind: "app",
        lane: ROOT,
        sources: ["binding `sentry.issueDetails`"],
      },
    ]);
    assert.match(ticketDescription(findings, NOW), RECONNECT_LINE);
  });

  it("finds nothing when every fixed tool is installed", () => {
    assert.deepEqual(
      laneFindings(ROOT, root, {
        "foreman-stripe-api": { tools: ["customers.readCustomer", "x"] },
        "linear-foreman": { tools: ["save_issue"] },
        "planetscale-org": { tools: ["planetscale_execute_read_query"] },
        "sentry-foreman": { tools: ["get_issue_details"] },
      }),
      []
    );
  });

  it("reports an app the lane's bot no longer reaches, or that wasn't read", () => {
    const findings = laneFindings(ROOT, root, {
      "linear-foreman": { tools: ["save_issue"] },
      "planetscale-org": { tools: ["planetscale_execute_read_query"] },
      "sentry-foreman": { error: "app_missing" },
    });
    assert.deepEqual(
      findings.map(
        (finding) => finding.kind === "app" && [finding.app, finding.code]
      ),
      [
        ["sentry-foreman", "app_missing"],
        ["foreman-stripe-api", "not_read"],
      ]
    );
  });
});

describe("similarNames", () => {
  it("ranks a renamed verb by shared words", () => {
    assert.deepEqual(
      similarNames("customers.readCustomer", [
        "charges.readCharge",
        "customers.getCustomer",
        "invoices.listCustomerInvoices",
      ]),
      [
        "customers.getCustomer",
        "charges.readCharge",
        "invoices.listCustomerInvoices",
      ]
    );
  });
});

describe("checkLanes", () => {
  it("reads each lane's own apps under that lane, and a lane that can't be read is a finding", async () => {
    process.env.EXECUTOR_OPERATION_BINDINGS = JSON.stringify(
      Object.fromEntries(
        Object.entries(BINDINGS).map(([k, path]) => [k, { path }])
      )
    );
    const asked: [ExecutorToolkit, string[]][] = [];
    const findings = await checkLanes(ctx, (_ctx, lane, slugs) => {
      asked.push([lane, slugs]);
      if (lane === SUPPORT) {
        return Promise.reject(new Error("no"));
      }
      return Promise.resolve(
        Object.fromEntries(
          slugs.map((slug) => [slug, { error: "OAuthReconnectRequired" }])
        )
      );
    });
    assert.deepEqual(asked[0], [
      ROOT,
      [
        "planetscale-org",
        "sentry-foreman",
        "foreman-stripe-api",
        "linear-foreman",
      ],
    ]);
    assert.equal(asked[1]?.[0], SUPPORT);
    assert.ok(asked[1]?.[1].includes("autumn-foreman"));
    assert.deepEqual(findings.at(-1), {
      code: "lane_unreadable",
      kind: "lane",
      lane: SUPPORT,
    });
    assert.equal(findings.filter((finding) => finding.lane === ROOT).length, 4);
  });

  it("reports missing deployed bindings without reading any lane", async () => {
    delete process.env.EXECUTOR_OPERATION_BINDINGS;
    const findings = await checkLanes(ctx, () => {
      throw new Error("must not read");
    });
    assert.deepEqual(findings, [
      { code: "operation_bindings_missing", kind: "lane", lane: ROOT },
    ]);
  });
});

describe("reportFindings", () => {
  const finding: Finding = {
    app: "sentry-foreman",
    code: "OAuthReconnectRequired",
    kind: "app",
    lane: ROOT,
    sources: ["binding `sentry.issueDetails`"],
  };
  const linear =
    (identifiers: string[], filters: unknown[]): ProviderClient =>
    (request) => {
      filters.push(
        "input" in request &&
          (request.input as { variables: { filter: unknown } }).variables.filter
      );
      return Promise.resolve({
        data: {
          data: {
            issues: {
              nodes: identifiers.map((identifier) => ({
                assignee: null,
                createdAt: "2026-12-14T00:00:00Z",
                id: "1",
                identifier,
                labels: { nodes: [] },
                parent: null,
                state: { name: "Todo", type: "unstarted" },
                title: TICKET_TITLE,
                url: "https://linear.app/x",
              })),
              pageInfo: { endCursor: null, hasNextPage: false },
            },
          },
        },
        status: 200,
      });
    };

  it("files a fixy Bug in the Foreman project when no ticket is open", async () => {
    const saved: Record<string, unknown>[] = [];
    const filters: unknown[] = [];
    const result = await reportFindings(ctx, linear([], filters), [finding], {
      now: NOW,
      save: (input) => {
        saved.push(input);
        return Promise.resolve({ data: {}, ok: true });
      },
    });
    assert.deepEqual(result, { filed: true, identifier: undefined });
    assert.deepEqual(filters, [
      {
        state: { type: { nin: ["completed", "canceled"] } },
        team: { name: { eq: "Engineering Team" } },
        title: { eq: TICKET_TITLE },
      },
    ]);
    assert.deepEqual(
      { ...saved[0], description: undefined },
      {
        assignee: "Aaron Fraga",
        description: undefined,
        labels: ["Bug", "fixy"],
        priority: 2,
        project: "81ad1d9c-7568-4479-9f9f-ee5fba106efc",
        state: "Todo",
        team: "Engineering Team",
        title: TICKET_TITLE,
      }
    );
  });

  it("updates the open ticket's description instead of filing another", async () => {
    const saved: Record<string, unknown>[] = [];
    const result = await reportFindings(ctx, linear(["ENG-1"], []), [finding], {
      now: NOW,
      save: (input) => {
        saved.push(input);
        return Promise.resolve({ data: {}, ok: true });
      },
    });
    assert.deepEqual(result, { filed: false, identifier: "ENG-1" });
    assert.deepEqual(Object.keys(saved[0] ?? {}).sort(), ["description", "id"]);
    assert.equal(saved[0]?.id, "ENG-1");
  });

  it("files a Preview ticket in another team without fixy or the ENG project", async () => {
    const saved: Record<string, unknown>[] = [];
    await reportFindings(ctx, linear([], []), [finding], {
      save: (input) => {
        saved.push(input);
        return Promise.resolve({ data: {}, ok: true });
      },
      team: "sandbox",
    });
    assert.deepEqual(saved[0]?.labels, ["Bug"]);
    assert.equal(saved[0]?.project, undefined);
  });

  it("throws when Linear refuses the write", async () => {
    await assert.rejects(
      reportFindings(ctx, linear([], []), [finding], {
        save: () => Promise.resolve({ data: { isError: true }, ok: true }),
      }),
      WRITE_REFUSED
    );
  });
});
