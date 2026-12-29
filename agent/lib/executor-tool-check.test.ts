import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { FOREMAN_LINEAR_TOOLS } from "../../.github/executor/apps/linear-foreman/policy.js";
import { FOREMAN_READ_TOOLS } from "../../.github/executor/apps/planetscale-org/policy.js";
import { LINEAR_TICKET_PATH } from "./executor/dispatch.js";
import type { ExecutorToolkit } from "./executor/endpoint.js";
import { REQUIRED_HELPER_OPERATIONS } from "./executor/operations.js";
import { ExecutorError, executorTransport } from "./executor/transport.js";
import {
  checkLanes,
  expectedPaths,
  type Finding,
  laneFindings,
  MANIFEST_PATHS,
  probeRule,
  RULE_PROBES,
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
const LINEAR_MANIFEST_LINE =
  /^- `foreman` lane, the lane's toolkit manifest \(its models find these by search\): calls 5 tools `linear-foreman` no longer has \(of its 6\): `get_issue` \(closest: /u;
const OLD_NAME = /`old_\d+`/gu;
const OTHER_REFUSAL_LINE =
  /`planetscale-org`: Foreman's call to `list_organizations`, which `\.github\/executor\/apps\/planetscale-org\/policy\.ts` allows, came back refused \(`tool_error`\)/u;
const RULE_LINE =
  /`linear-foreman`: the rule live in Executor refused Foreman's call to `GetCurrentUser` \(`ToolBlocked`\), which `\.github\/executor\/apps\/linear-foreman\/policy\.ts` allows, so the deployed rule is older than the repo's/u;
const RULE_FIX =
  /deploy `index\.ts` and `policy\.ts` from `\.github\/executor\/apps\/<app>\/`/u;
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
const NO_MANIFESTS = { [ROOT]: [], [SUPPORT]: [] };
// Five of the snake_case names the toolkit manifest listed for
// linear-foreman, and some of the 183 names Linear's connector offered
// instead on 22 Dec 2026 (ENG-25443).
const LINEAR_OLD = [
  "get_issue",
  "list_issues",
  "list_teams",
  "save_comment",
  "save_issue",
];
const LINEAR_NOW = [
  "CreateIssue",
  "ListIssues",
  "ListTeams",
  "PostComment",
  "RetrieveEntities",
  "UpdateIssue",
];
const manifestFindings = (
  manifest: string[],
  seen: Parameters<typeof laneFindings>[2],
  bindings: Record<string, string> = {}
) =>
  laneFindings(
    ROOT,
    expectedPaths(bindings, { ...NO_MANIFESTS, [ROOT]: manifest })[ROOT],
    seen
  );
const lines = (findings: Finding[]) =>
  ticketDescription(findings, NOW)
    .split("\n")
    .filter((line) => line.startsWith("- "));

describe("laneFindings", () => {
  const root = expectedPaths(BINDINGS, NO_MANIFESTS)[ROOT];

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
    assert.equal(findings.length, support.length + 1);
    const rendered = lines(findings);
    assert.equal(rendered.length, 2);
    assert.ok(rendered[0]?.includes("none of the 2 tools it offers now"));
    assert.match(rendered[1] ?? "", GROUPED_LINE);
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
      [
        ...new Set(
          expectedPaths({}, NO_MANIFESTS)[SUPPORT].map(({ path }) => path)
        ),
      ].sort()
    );
  });

  it("checks the support bot's own access to the widget's ticket write and Inngest read", () => {
    const support = expectedPaths({}, NO_MANIFESTS)[SUPPORT];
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
    const support = expectedPaths({}, NO_MANIFESTS)[SUPPORT];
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

describe("manifest tools", () => {
  const linearManifest = LINEAR_OLD.map((tool) => `linear-foreman.${tool}`);
  const healthy = {
    "foreman-stripe-api": { tools: ["customers.readCustomer"] },
    "linear-foreman": { tools: ["CreateIssue", "UpdateIssue"] },
    "sentry-foreman": { tools: ["get_issue_details", "search_issues"] },
  };

  it("reports manifest tools left on Linear's old names once its ticket write moved", () => {
    const findings = manifestFindings(
      [...linearManifest, "sentry-foreman.search_issues"],
      { ...healthy, "linear-foreman": { tools: LINEAR_NOW } }
    );
    assert.deepEqual(
      findings.map((finding) => finding.kind === "tool" && finding.tool),
      LINEAR_OLD
    );
    const rendered = lines(findings);
    assert.equal(rendered.length, 1);
    assert.match(rendered[0] ?? "", LINEAR_MANIFEST_LINE);
  });

  it("says an app offers none of Foreman's names when a rename took them all", () => {
    assert.equal(
      lines(
        manifestFindings(linearManifest, {
          ...healthy,
          "linear-foreman": { tools: ["ListIssues", "PostComment"] },
        })
      )[0],
      "- `foreman` lane, `linear-foreman`: none of the 2 tools it offers now is among the 7 Foreman names for it, so Foreman can use nothing on it: Foreman's copies of apps allow only the tools on their own list, which the manifest mirrors, and refuse the rest. The supplier has most likely renamed its tools."
    );
  });

  it("names a manifest path that's also fixed once, under its fixed caller", () => {
    const paths = expectedPaths(BINDINGS, {
      ...NO_MANIFESTS,
      [ROOT]: [
        "sentry-foreman.get_issue_details",
        "linear-foreman.save_issue",
        "sentry-foreman.search_issues",
      ],
    })[ROOT];
    assert.deepEqual(
      paths
        .filter(({ path }) => path.startsWith("sentry-foreman."))
        .map(({ path, source }) => [path, source]),
      [
        ["sentry-foreman.get_issue_details", "binding `sentry.issueDetails`"],
        [
          "sentry-foreman.search_issues",
          "the lane's toolkit manifest (its models find these by search)",
        ],
      ]
    );
    assert.equal(
      paths.filter(({ path }) => path === "linear-foreman.save_issue").length,
      1
    );
  });

  it("finds nothing when every manifest tool is still offered", () => {
    assert.deepEqual(
      manifestFindings(
        ["sentry-foreman.search_issues", "linear-foreman.ListIssues"],
        {
          ...healthy,
          "linear-foreman": { tools: LINEAR_NOW },
        }
      ),
      []
    );
  });

  it("reports an app only the manifest names when the lane's bot can't reach it", () => {
    assert.deepEqual(
      manifestFindings(["openrouter.list-models"], healthy).map(
        (finding) => finding.kind === "app" && [finding.app, finding.code]
      ),
      [["openrouter", "app_missing"]]
    );
  });

  it("doesn't call an app's one named tool both gone and the app unusable", () => {
    const findings = manifestFindings(["exa.web_search_exa"], {
      ...healthy,
      exa: { tools: ["web_search"] },
    });
    assert.deepEqual(
      findings.map(({ kind }) => kind),
      ["tool"]
    );
  });

  it("lists at most 20 of a big rename's tools on its line", () => {
    const old = Array.from({ length: 30 }, (_, at) => `old_${at}`);
    const [, line] = lines(
      manifestFindings(
        old.map((tool) => `posthog-foreman.${tool}`),
        { ...healthy, "posthog-foreman": { tools: ["OldTool"] } }
      )
    );
    assert.equal(line?.match(OLD_NAME)?.length, 20);
    assert.ok(line?.endsWith(", and 10 more."));
  });

  it("says a renamed search-only tool cuts the models off, as Linear's rename did", () => {
    const description = ticketDescription(
      manifestFindings(linearManifest, {
        ...healthy,
        "linear-foreman": { tools: LINEAR_NOW },
      }),
      NOW
    );
    assert.ok(description.includes("refuse any name off their own list"));
  });

  it("counts a lapsed app's search-only tools instead of listing every one", () => {
    const vercel = Array.from(
      { length: 352 },
      (_, at) => `foreman-vercel-api.op${at}`
    );
    assert.deepEqual(
      lines(
        manifestFindings(vercel, {
          ...healthy,
          "foreman-vercel-api": { error: "OAuthReconnectRequired" },
        })
      ),
      [
        "- `foreman` lane, `foreman-vercel-api`: its account's sign-in has lapsed and needs reconnecting in Executor (same account, same method). Foreman calls none of its tools by fixed name; its models find 352 of them by search.",
      ]
    );
    const [sentry] = lines(
      manifestFindings(
        ["sentry-foreman.search_issues"],
        {
          ...healthy,
          "sentry-foreman": {
            account: "account_reconnect",
            tools: ["get_issue_details", "search_issues"],
          },
        },
        BINDINGS
      )
    );
    assert.ok(
      sentry?.endsWith(
        "Foreman calls `sentry-foreman.get_issue_details` (binding `sentry.issueDetails`). Its models find 1 more of its tools by search."
      )
    );
  });

  it("calls a rename on a copy that allows every unblocked tool manifest drift, not refused calls", () => {
    const findings = manifestFindings(
      [
        "foreman-vercel-api.projects.getProject",
        "foreman-vercel-api.deployments.getDeployment",
      ],
      {
        ...healthy,
        "foreman-vercel-api": {
          tools: ["projects.readProject", "deployments.readDeployment"],
        },
      }
    );
    assert.equal(
      lines(findings)[0],
      "- `foreman` lane, `foreman-vercel-api`: none of the 2 tools it offers now is among the 2 Foreman names for it. Its copy allows every tool but the ones it blocks, so the models can still find and call the new names, but the manifest is out of date."
    );
    assert.ok(
      !ticketDescription(findings, NOW).includes(
        "refuse any name off their own list"
      )
    );
  });

  it("says an app that lists no tools offers none, rather than counting 'of its 0'", () => {
    const [first] = lines(
      manifestFindings(["jam-foreman.getDetails", "jam-foreman.listJams"], {
        ...healthy,
        "jam-foreman": { tools: [] },
      })
    );
    assert.equal(
      first,
      "- `foreman` lane, `jam-foreman`: it offers no tools now, though Foreman names 2 for it, so Foreman can use nothing on it."
    );
  });

  it("loads both lanes' manifests as deployed", () => {
    for (const [lane, file] of [
      [ROOT, "toolkit-manifest.json"],
      [SUPPORT, "support-toolkit-manifest.json"],
    ] as const) {
      const manifest = JSON.parse(
        readFileSync(
          new URL(`../../.github/executor/${file}`, import.meta.url),
          "utf8"
        )
      ) as { toolkit: { paths: string[] } };
      assert.deepEqual(MANIFEST_PATHS[lane], manifest.toolkit.paths);
      assert.ok(manifest.toolkit.paths.length > 0);
    }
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
    // Root's bot lists every tool its manifest and ticket write name.
    const rootTools: Record<string, { tools: string[] }> = {};
    for (const path of [...MANIFEST_PATHS[ROOT], LINEAR_TICKET_PATH]) {
      const [app = ""] = path.split(".");
      rootTools[app] ??= { tools: [] };
      rootTools[app].tools.push(path.slice(app.length + 1));
    }
    const findings = await checkLanes((lane) => {
      read.push(lane);
      return lane === SUPPORT
        ? Promise.reject(new ExecutorError("OAuthReconnectRequired", 409))
        : Promise.resolve(rootTools);
    });
    assert.deepEqual(new Set(read), new Set([ROOT, SUPPORT]));
    assert.deepEqual(findings, [
      { code: "operation_bindings_missing", kind: "bindings" },
      { code: "OAuthReconnectRequired", kind: "lane", lane: SUPPORT },
    ]);
  });
});

describe("rule probes", () => {
  const listsEverything = () => {
    const tools: Record<string, { tools: string[] }> = {};
    for (const lane of [ROOT, SUPPORT] as ExecutorToolkit[]) {
      for (const path of [...MANIFEST_PATHS[lane], LINEAR_TICKET_PATH]) {
        const [app = ""] = path.split(".");
        tools[app] ??= { tools: [] };
        tools[app].tools.push(path.slice(app.length + 1));
      }
    }
    return Promise.resolve(tools);
  };
  const rules = (findings: Finding[]) =>
    findings.filter(({ kind }) => kind === "rule");

  it("probes only tools each app's repo rule allows", () => {
    const allowed: Record<string, ReadonlySet<string>> = {
      "linear-foreman": FOREMAN_LINEAR_TOOLS,
      "planetscale-org": FOREMAN_READ_TOOLS,
    };
    for (const { app, tool } of RULE_PROBES) {
      assert.ok(allowed[app]?.has(tool), `${app}.${tool}`);
    }
  });

  it("reports a copy whose live rule refuses a tool the repo's rule allows, though its tools list", async () => {
    deploy(BINDINGS);
    const probed: string[] = [];
    const findings = await checkLanes(listsEverything, (target) => {
      probed.push(`${target.app}.${target.tool}`);
      return Promise.resolve(
        target.app === "linear-foreman" ? "ToolBlocked" : null
      );
    });
    assert.deepEqual(probed, [
      "linear-foreman.GetCurrentUser",
      "planetscale-org.list_organizations",
    ]);
    assert.deepEqual(rules(findings), [
      {
        app: "linear-foreman",
        code: "ToolBlocked",
        kind: "rule",
        tool: "GetCurrentUser",
      },
    ]);
    const description = ticketDescription(
      rules(findings),
      new Date("2026-12-28T06:20:00Z")
    );
    assert.match(description, RULE_LINE);
    assert.match(description, RULE_FIX);
  });

  it("names any other refusal's code without calling the rule stale", async () => {
    deploy(BINDINGS);
    const findings = await checkLanes(listsEverything, (target) =>
      Promise.resolve(target.app === "planetscale-org" ? "tool_error" : null)
    );
    const description = ticketDescription(rules(findings), NOW);
    assert.match(description, OTHER_REFUSAL_LINE);
    assert.ok(
      !description.includes("deployed rule is older than the repo's and")
    );
  });

  it("starts the probes beside the listing, so a slow listing can't run them out of time", async () => {
    deploy(BINDINGS);
    let probes = 0;
    const gate: { open?: () => void } = {};
    const listed = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    const checked = checkLanes(
      async () => {
        await listed;
        return listsEverything();
      },
      () => {
        probes += 1;
        return Promise.resolve(null);
      }
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(probes, RULE_PROBES.length);
    gate.open?.();
    assert.deepEqual(rules(await checked), []);
  });
});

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

  it("returns the code a refused call came back with, and null for a call that ran or never got an answer", async () => {
    const paths: string[] = [];
    assert.equal(
      await withCall(
        ((_wire: unknown, path: string) => {
          paths.push(path);
          return Promise.resolve({ error: { code: "ToolBlocked" }, ok: false });
        }) as never,
        () => probeRule(ctx, probe)
      ),
      "ToolBlocked"
    );
    assert.deepEqual(paths, ["linear-foreman.GetCurrentUser"]);
    assert.equal(
      await withCall(
        (() => Promise.resolve({ data: {}, ok: true })) as never,
        () => probeRule(ctx, probe)
      ),
      null
    );
    assert.equal(
      await withCall(
        (() =>
          Promise.reject(
            new ExecutorError("execution_not_dispatched")
          )) as never,
        () => probeRule(ctx, probe)
      ),
      null
    );
  });

  it("counts an MCP tool error the app returned as a refusal, and logs every probe's outcome (ENG-25864)", async (t) => {
    const logged = t.mock.method(console, "info", () => undefined);
    assert.equal(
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
      "tool_error"
    );
    assert.equal(
      await withCall(
        (() =>
          Promise.reject(new ExecutorError("execution_unavailable"))) as never,
        () => probeRule(ctx, probe)
      ),
      null
    );
    const probeLines = logged.mock.calls
      .map(({ arguments: [text] }) => String(text))
      .filter((text) => text.includes("executor_tool_check.probe"));
    assert.equal(probeLines.length, 2);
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
