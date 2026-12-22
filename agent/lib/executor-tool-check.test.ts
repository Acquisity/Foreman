import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import type { ExecutorToolkit } from "./executor/endpoint.js";
import { REQUIRED_HELPER_OPERATIONS } from "./executor/operations.js";
import { ExecutorError } from "./executor/transport.js";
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
import type { linearAppRequest } from "./widget-ticket-followup.js";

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
  /`foreman` lane, `sentry-foreman`: its account's sign-in has lapsed and needs reconnecting in Executor \(same account, same method\)\. Foreman calls `sentry-foreman\.get_issue_details` \(binding `sentry\.issueDetails`\)\./u;
const GROUPED_LINE =
  /^- `foreman-support` lane, a fixed caller: calls \d+ tools `planetscale-org` no longer has \(of its 2\): /u;
const NOT_CONFIRMED = /did not confirm the ticket's creation/u;
const LABEL_UNSAVED = /ENG-1 was saved without its label\./u;
const HEALTHY_ROOT = {
  "foreman-stripe-api": { tools: ["customers.readCustomer"] },
  "linear-foreman": { tools: ["CreateIssue", "UpdateIssue"] },
  "planetscale-org": { tools: ["planetscale_execute_read_query"] },
  "sentry-foreman": { tools: ["get_issue_details"] },
};
const incomingBindings = process.env.EXECUTOR_OPERATION_BINDINGS;
after(() => {
  if (incomingBindings === undefined) {
    delete process.env.EXECUTOR_OPERATION_BINDINGS;
  } else {
    process.env.EXECUTOR_OPERATION_BINDINGS = incomingBindings;
  }
});
const deploy = (bindings: Record<string, string>) => {
  process.env.EXECUTOR_OPERATION_BINDINGS = JSON.stringify(
    Object.fromEntries(
      Object.entries(bindings).map(([operation, path]) => [operation, { path }])
    )
  );
};
const lines = (findings: Finding[]) =>
  ticketDescription(findings, NOW)
    .split("\n")
    .filter((line) => line.startsWith("- "));

describe("laneFindings", () => {
  const root = expectedPaths(BINDINGS)[ROOT];

  it("names the binding, the old tool and PlanetScale's new name after its rename", () => {
    const findings = laneFindings(ROOT, root, {
      ...HEALTHY_ROOT,
      "planetscale-org": { tools: PLANETSCALE_TOOLS },
    });
    assert.deepEqual(lines(findings), [
      "- `foreman` lane, binding `planetscale.readQuery`: calls `planetscale-org.planetscale_execute_read_query`, which `planetscale-org` no longer has. Closest names it offers now: `execute_read_query`, `execute_write_query`, `get_dedicated_read_replica` (of 13 tools).",
    ]);
  });

  it("reports both a lapsed account and a missing tool on the same app", () => {
    const findings = laneFindings(ROOT, root, {
      ...HEALTHY_ROOT,
      "sentry-foreman": { account: "account_reconnect", tools: ["a"] },
    });
    assert.deepEqual(
      findings.map((finding) => [
        finding.kind,
        "app" in finding && finding.app,
      ]),
      [
        ["app", "sentry-foreman"],
        ["tool", "sentry-foreman"],
      ]
    );
    assert.ok(lines(findings)[1]?.includes("it offers `a`"));
  });

  it("puts one app's missing tools for one caller on one line, as PlanetScale's rename needed", () => {
    const support = [
      "planetscale-org.planetscale_execute_read_query",
      "planetscale-org.planetscale_list_branches",
    ].map((path) => ({ path, source: "a fixed caller" }));
    const findings = laneFindings(SUPPORT, support, {
      "planetscale-org": { tools: ["execute_read_query", "get_branch"] },
    });
    assert.equal(findings.length, support.length);
    const rendered = lines(findings);
    assert.equal(rendered.length, 1);
    assert.match(rendered[0] ?? "", GROUPED_LINE);
  });

  it("says plainly when an app timed out on its second read", () => {
    assert.ok(
      lines(
        laneFindings(ROOT, root, {
          ...HEALTHY_ROOT,
          "stripe-foreman": { error: "TimeoutError" },
        })
      )[0]?.includes(
        "the lane's bot's last read of its tools or sign-in state timed out"
      )
    );
  });

  it("lists what the app offers when no name is close", () => {
    const findings = laneFindings(ROOT, root, {
      ...HEALTHY_ROOT,
      "foreman-stripe-api": { tools: ["x.alpha", "y.beta"] },
    });
    assert.deepEqual(lines(findings), [
      "- `foreman` lane, binding `stripe.customers.get`: calls `foreman-stripe-api.customers.readCustomer`, which `foreman-stripe-api` no longer has. No similar name; it offers `x.alpha`, `y.beta` (of 2 tools).",
    ]);
  });

  it("says a missing or unbound tool fails, and only infers it for a refused listing", () => {
    const description = (findings: Finding[]) =>
      ticketDescription(findings, NOW)
        .split("\n")
        .find((line) => line.startsWith("**Who it hits"));
    assert.ok(
      description([{ kind: "unbound", operation: "x" }])?.includes(
        "A call to a missing or unbound tool fails every time"
      )
    );
    const refused = description([
      {
        app: "a",
        code: "account_reconnect",
        kind: "app",
        lane: ROOT,
        paths: [],
      },
    ]);
    assert.ok(
      refused?.includes("inferred from the listing, not from a failed call")
    );
    assert.ok(!refused?.includes("fails every time"));
  });

  it("asks for a reconnect naming the tools Foreman calls there, as sentry-foreman needed", () => {
    const findings = laneFindings(ROOT, root, {
      ...HEALTHY_ROOT,
      "sentry-foreman": { error: "OAuthReconnectRequired" },
    });
    assert.equal(findings.length, 1);
    assert.match(lines(findings)[0] ?? "", RECONNECT_LINE);
  });

  it("reports a lapsed sign-in on an app Foreman calls only by search", () => {
    const findings = laneFindings(ROOT, root, {
      ...HEALTHY_ROOT,
      "posthog-foreman": { error: "OAuthReconnectRequired" },
    });
    assert.deepEqual(lines(findings), [
      "- `foreman` lane, `posthog-foreman`: its account's sign-in has lapsed and needs reconnecting in Executor (same account, same method). Foreman calls none of its tools by fixed name; its model finds them by search.",
    ]);
  });

  it("finds nothing when every app lists and every fixed tool is installed", () => {
    assert.deepEqual(
      laneFindings(ROOT, root, { ...HEALTHY_ROOT, extra: { tools: [] } }),
      []
    );
  });

  it("reports the migration channels' duplicate cancel when Linear drops UpdateIssue", () => {
    const findings = laneFindings(ROOT, root, {
      ...HEALTHY_ROOT,
      "linear-foreman": { tools: ["CreateIssue"] },
    });
    assert.deepEqual(
      findings.map(
        (finding) => finding.kind === "tool" && [finding.tool, finding.source]
      ),
      [["UpdateIssue", "duplicate ticket cancel"]]
    );
  });

  it("reports a fixed app the lane's bot no longer reaches", () => {
    const { "foreman-stripe-api": _gone, ...rest } = HEALTHY_ROOT;
    assert.deepEqual(
      laneFindings(ROOT, root, rest).map(
        (finding) => finding.kind === "app" && [finding.app, finding.code]
      ),
      [["foreman-stripe-api", "app_missing"]]
    );
  });

  it("keeps the support toolkit manifest to exactly what the widget calls", () => {
    const manifest = JSON.parse(
      readFileSync(
        new URL(
          "../../.github/executor/support-toolkit-manifest.json",
          import.meta.url
        ),
        "utf8"
      )
    ) as { toolkit: { paths: string[] } };
    assert.deepEqual(
      [...manifest.toolkit.paths].sort(),
      [...new Set(expectedPaths({})[SUPPORT].map(({ path }) => path))].sort()
    );
  });

  it("checks the support bot's own access to the widget's ticket write and Inngest read", () => {
    const support = expectedPaths({})[SUPPORT];
    const findings = laneFindings(SUPPORT, support, {
      ...Object.fromEntries(
        [...new Set(support.map(({ path }) => path.split(".")[0] ?? ""))]
          .filter((app) => app !== "inngest" && app !== "linear-foreman")
          .map((app) => [
            app,
            {
              tools: support
                .filter(({ path }) => path.startsWith(`${app}.`))
                .map(({ path }) => path.slice(app.length + 1)),
            },
          ])
      ),
      inngest: { tools: ["get_run"] },
      "linear-foreman": { tools: ["get_issue"] },
    });
    assert.deepEqual(
      findings
        .filter(
          (finding) =>
            finding.kind === "tool" &&
            (finding.tool === "list_runs" || finding.tool === "CreateIssue")
        )
        .map(
          (finding) => finding.kind === "tool" && [finding.tool, finding.source]
        ),
      [
        ["CreateIssue", "widget ticket filing"],
        ["list_runs", "the widget's bug report"],
      ]
    );
  });

  it("checks the widget's PostHog read, which stays off the widget catalog", () => {
    const support = expectedPaths({})[SUPPORT];
    const findings = laneFindings(SUPPORT, support, {
      ...Object.fromEntries(
        [...new Set(support.map(({ path }) => path.split(".")[0] ?? ""))].map(
          (app) => [
            app,
            {
              tools: support
                .filter(({ path }) => path.startsWith(`${app}.`))
                .map(({ path }) => path.slice(app.length + 1)),
            },
          ]
        )
      ),
      "posthog-widget": { tools: ["execute_sql"] },
    });
    assert.deepEqual(
      findings.map(
        (finding) => finding.kind === "tool" && [finding.tool, finding.source]
      ),
      [["execute-sql", "the widget's bug report"]]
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
  it("reports a helper operation with no deployed binding though every app lists", async () => {
    const { "planetscale.readQuery": _dropped, ...rest } = BINDINGS;
    deploy(
      Object.fromEntries(
        REQUIRED_HELPER_OPERATIONS.filter(
          (operation) => operation !== "planetscale.readQuery"
        ).map((operation) => [operation, rest["sentry.issueDetails"]])
      )
    );
    const findings = await checkLanes(() =>
      Promise.resolve({
        "linear-foreman": { tools: ["CreateIssue", "UpdateIssue"] },
        "sentry-foreman": { tools: ["get_issue_details"] },
      })
    );
    assert.deepEqual(
      findings.filter(({ kind }) => kind === "unbound"),
      [{ kind: "unbound", operation: "planetscale.readQuery" }]
    );
  });

  it("still checks the support lane when root's bindings are missing", async () => {
    delete process.env.EXECUTOR_OPERATION_BINDINGS;
    const read: ExecutorToolkit[] = [];
    const findings = await checkLanes((lane) => {
      read.push(lane);
      return lane === SUPPORT
        ? Promise.reject(new ExecutorError("OAuthReconnectRequired", 409))
        : Promise.resolve({
            "linear-foreman": { tools: ["CreateIssue", "UpdateIssue"] },
          });
    });
    assert.deepEqual(new Set(read), new Set([ROOT, SUPPORT]));
    assert.deepEqual(findings, [
      { code: "operation_bindings_missing", kind: "bindings" },
      { code: "OAuthReconnectRequired", kind: "lane", lane: SUPPORT },
    ]);
  });
});

describe("reportFindings", () => {
  const finding: Finding = {
    app: "sentry-foreman",
    code: "OAuthReconnectRequired",
    kind: "app",
    lane: ROOT,
    paths: [{ path: "sentry-foreman.get_issue_details", source: "binding" }],
  };
  const LABELS = [
    { id: "label-bug", name: "Bug" },
    { id: "label-fixy", name: "fixy" },
  ];

  /** A Linear that keeps the issues it creates and answers the lookup against them. */
  const fakeLinear = (
    options: { dropLabel?: string; refuse?: boolean } = {}
  ) => {
    const issues: {
      id: string;
      identifier: string;
      description: string;
      team: string;
      title: string;
      type: string;
      labels: string[];
    }[] = [];
    const calls: { name: string; variables: Record<string, unknown> }[] = [];
    const request = (<T>(
      name: string,
      query: string,
      variables: Record<string, unknown>
    ): Promise<T> => {
      calls.push({ name, variables });
      if (name === "ExecutorToolCheckFind") {
        assert.ok(
          query.includes('nin: ["completed", "canceled", "duplicate"]')
        );
        const open = issues.filter(
          (issue) =>
            issue.team === variables.team &&
            issue.title.toLowerCase() ===
              String(variables.title).toLowerCase() &&
            !["completed", "canceled", "duplicate"].includes(issue.type)
        );
        return Promise.resolve({
          issueLabels: { nodes: LABELS },
          issues: {
            nodes: open.map(({ id, identifier, labels }) => ({
              id,
              identifier,
              labels: { nodes: labels.map((label) => ({ id: label })) },
            })),
          },
          teams: { nodes: [{ id: `team-${variables.team}` }] },
          users: { nodes: [{ id: "aaron" }] },
          workflowStates: { nodes: [{ id: "todo" }] },
        } as T);
      }
      if (name === "ExecutorToolCheckCreate") {
        if (options.refuse) {
          return Promise.resolve({ issueCreate: { issue: null } } as T);
        }
        const input = variables.input as Record<string, unknown> & {
          labelIds: string[];
        };
        const issue = {
          description: String(input.description),
          id: `id-${issues.length + 1}`,
          identifier: `ENG-${issues.length + 1}`,
          labels: input.labelIds.filter((id) => id !== options.dropLabel),
          team: String(input.teamId).replace("team-", ""),
          title: String(input.title),
          type: "unstarted",
        };
        issues.push(issue);
        return Promise.resolve({
          issueCreate: {
            issue: {
              ...issue,
              assignee: { id: input.assigneeId },
              labels: { nodes: issue.labels.map((id) => ({ id })) },
              priority: input.priority,
              project: input.projectId ? { id: input.projectId } : null,
              state: { id: input.stateId },
            },
          },
        } as T);
      }
      if (name === "ExecutorToolCheckUpdate") {
        const issue = issues.find(({ id }) => id === variables.id);
        const input = variables.input as {
          addedLabelIds?: string[];
          description: string;
        };
        if (issue) {
          issue.description = input.description;
          issue.labels.push(...(input.addedLabelIds ?? []));
        }
        return Promise.resolve({
          issueUpdate: { success: Boolean(issue) },
        } as T);
      }
      return Promise.resolve({
        issueUpdate: { issue: null, success: false },
      } as T);
    }) as typeof linearAppRequest;
    return { calls, issues, request };
  };
  const { signal } = new AbortController();

  it("files a fixy Bug in the Foreman project, then updates that same ticket the next day", async () => {
    const linear = fakeLinear();
    assert.deepEqual(
      await reportFindings([finding], signal, {
        now: NOW,
        request: linear.request,
      }),
      { filed: true, identifier: "ENG-1" }
    );
    const created = linear.calls.find(
      ({ name }) => name === "ExecutorToolCheckCreate"
    );
    assert.deepEqual(
      { ...(created?.variables.input as object), description: undefined },
      {
        assigneeId: "aaron",
        description: undefined,
        labelIds: ["label-bug", "label-fixy"],
        priority: 2,
        projectId: "81ad1d9c-7568-4479-9f9f-ee5fba106efc",
        stateId: "todo",
        teamId: "team-ENG",
        title: TICKET_TITLE,
      }
    );
    assert.deepEqual(
      await reportFindings([finding], signal, {
        now: new Date("2026-12-15T06:20:00Z"),
        request: linear.request,
      }),
      { filed: false, identifier: "ENG-1" }
    );
    assert.equal(linear.issues.length, 1);
    assert.ok(
      linear.issues[0]?.description.includes("on 2026-12-15 the check found")
    );
  });

  it("files a new ticket once the open one was closed as a duplicate", async () => {
    const linear = fakeLinear();
    await reportFindings([finding], signal, { request: linear.request });
    if (linear.issues[0]) {
      linear.issues[0].type = "duplicate";
    }
    assert.deepEqual(
      await reportFindings([finding], signal, { request: linear.request }),
      { filed: true, identifier: "ENG-2" }
    );
  });

  it("writes a dropped fixy label again, and throws when the repair isn't confirmed", async () => {
    const linear = fakeLinear({ dropLabel: "label-fixy" });
    await assert.rejects(
      reportFindings([finding], signal, { request: linear.request }),
      LABEL_UNSAVED
    );
    const fix = linear.calls.find(
      ({ name }) => name === "ExecutorToolCheckFix"
    );
    assert.deepEqual(fix?.variables, {
      id: "id-1",
      input: { addedLabelIds: ["label-fixy"] },
    });
    assert.deepEqual(linear.issues[0]?.labels, ["label-bug"]);
    assert.deepEqual(
      await reportFindings([finding], signal, { request: linear.request }),
      { filed: false, identifier: "ENG-1" }
    );
    assert.deepEqual(linear.issues[0]?.labels, ["label-bug", "label-fixy"]);
  });

  it("throws when Linear doesn't confirm the create", async () => {
    await assert.rejects(
      reportFindings([finding], signal, {
        request: fakeLinear({ refuse: true }).request,
      }),
      NOT_CONFIRMED
    );
  });

  it("files a sandbox ticket without the fixy label or a project", async () => {
    const linear = fakeLinear();
    await reportFindings([finding], signal, {
      request: linear.request,
      target: { labels: ["Bug"], teamKey: "SAN" },
    });
    const created = linear.calls.find(
      ({ name }) => name === "ExecutorToolCheckCreate"
    );
    const input = created?.variables.input as Record<string, unknown>;
    assert.deepEqual(input.labelIds, ["label-bug"]);
    assert.equal("projectId" in input, false);
    assert.equal(
      linear.calls.some(({ name }) => name === "ExecutorToolCheckFix"),
      false
    );
  });
});
