// Foreman calls company tools by fixed Executor paths. A supplier renaming a
// tool, or an account's sign-in lapsing, broke those calls silently for days
// (ENG-24457, ENG-24462), so once a day each lane's own bot lists the tools of
// every app it calls and anything gone files or updates one fixy ticket (ENG-24466).
import { operationBindings } from "./executor/bindings.js";
import {
  type ExecutorOutcome,
  invokeProvider,
  LINEAR_TICKET_PATH,
  type ProviderContext,
  readLaneTools,
} from "./executor/dispatch.js";
import {
  type ExecutorToolkit,
  FOREMAN_TOOLKIT_SLUG,
  SUPPORT_TOOLKIT,
} from "./executor/endpoint.js";
import type { ProviderClient } from "./executor/operations.js";
import type { AppTools } from "./executor/transport.js";
import { ExecutorError } from "./executor/transport.js";
import { linearGraphql } from "./linear-api.js";
import { BUG_LABEL, SUPPORT_OWNER } from "./owner-map.js";
import { SUPPORT_PATHS } from "./support/catalog.js";
import { WIDGET_PATHS } from "./widget-catalog.js";

export const TICKET_TITLE =
  "Foreman calls Executor tools that are gone or need reconnecting";
const ENGINEERING_TEAM = "Engineering Team";
/** The Foreman project; its lead holds the ticket. */
const FOREMAN_PROJECT_ID = "81ad1d9c-7568-4479-9f9f-ee5fba106efc";
const HIGH = 2;
const SIMILAR_NAMES = 3;

/** A fixed path Foreman calls, and what calls it, for the ticket's line. */
export interface Expected {
  path: string;
  source: string;
}

export type Finding =
  | { kind: "lane"; lane: ExecutorToolkit; code: string }
  | {
      kind: "app";
      lane: ExecutorToolkit;
      app: string;
      code: string;
      sources: string[];
    }
  | {
      kind: "tool";
      lane: ExecutorToolkit;
      app: string;
      tool: string;
      source: string;
      similar: string[];
      installed: number;
    };

/**
 * The paths each lane calls by fixed name: the root lane's deployed helper
 * bindings and its ticket write; the support lane's catalog, which the widget's
 * catalog narrows. Paths the model only finds by search aren't fixed, so a
 * rename there needs no ticket.
 */
export const expectedPaths = (
  bindings: Record<string, string>
): Record<ExecutorToolkit, Expected[]> => ({
  [FOREMAN_TOOLKIT_SLUG]: [
    ...Object.entries(bindings).map(([operation, path]) => ({
      path,
      source: `binding \`${operation}\``,
    })),
    { path: LINEAR_TICKET_PATH, source: "ticket filing" },
  ],
  [SUPPORT_TOOLKIT]: [
    ...new Set<string>([...SUPPORT_PATHS, ...WIDGET_PATHS]),
  ].map((path) => ({ path, source: "support catalog" })),
});

export const appOf = (path: string) => path.slice(0, path.indexOf("."));
const toolOf = (path: string) => path.slice(path.indexOf(".") + 1);

const CAMEL = /([a-z0-9])([A-Z])/gu;
const SEPARATOR = /[^a-z0-9]+/u;
const words = (name: string) =>
  new Set(
    name.replace(CAMEL, "$1 $2").toLowerCase().split(SEPARATOR).filter(Boolean)
  );

/** The installed names sharing the most words with a missing one. */
export const similarNames = (missing: string, installed: string[]) => {
  const wanted = words(missing);
  return installed
    .map((name) => ({
      name,
      shared: [...words(name)].filter((word) => wanted.has(word)).length,
    }))
    .filter(({ shared }) => shared > 0)
    .sort((a, b) => b.shared - a.shared || a.name.localeCompare(b.name))
    .slice(0, SIMILAR_NAMES)
    .map(({ name }) => name);
};

/** What's wrong in one lane, given what its bot sees. */
export const laneFindings = (
  lane: ExecutorToolkit,
  expected: Expected[],
  seen: AppTools
): Finding[] => {
  const findings: Finding[] = [];
  const byApp = new Map<string, Expected[]>();
  for (const item of expected) {
    byApp.set(appOf(item.path), [...(byApp.get(appOf(item.path)) ?? []), item]);
  }
  for (const [app, wanted] of byApp) {
    const listed = seen[app];
    if (!listed || "error" in listed) {
      findings.push({
        app,
        code: listed?.error ?? "not_read",
        kind: "app",
        lane,
        sources: [...new Set(wanted.map(({ source }) => source))],
      });
      continue;
    }
    const installed = new Set(listed.tools);
    for (const { path, source } of wanted) {
      const tool = toolOf(path);
      if (!installed.has(tool)) {
        findings.push({
          app,
          installed: listed.tools.length,
          kind: "tool",
          lane,
          similar: similarNames(tool, listed.tools),
          source,
          tool,
        });
      }
    }
  }
  return findings;
};

const code = (text: string) => `\`${text}\``;

const APP_PROBLEMS: Record<string, string> = {
  app_missing: "the lane's bot can't reach this app any more",
  OAuthReconnectRequired:
    "its account's sign-in has lapsed and needs reconnecting in Executor (same account, same method)",
};

const findingLine = (finding: Finding): string => {
  const lane = `${code(finding.lane)} lane`;
  if (finding.kind === "lane") {
    return `- ${lane}: couldn't read its tools at all (${code(finding.code)}), so nothing in this lane was checked.`;
  }
  if (finding.kind === "app") {
    const what = Object.hasOwn(APP_PROBLEMS, finding.code)
      ? APP_PROBLEMS[finding.code]
      : `its tools wouldn't list (${code(finding.code)})`;
    return `- ${lane}, ${code(finding.app)}: ${what}. Used by ${finding.sources.join(", ")}.`;
  }
  const now = finding.similar.length
    ? `Closest names it offers now: ${finding.similar.map(code).join(", ")}`
    : "No similar name";
  return `- ${lane}, ${finding.source}: calls ${code(`${finding.app}.${finding.tool}`)}, which ${code(finding.app)} no longer has. ${now} (of ${finding.installed} tools).`;
};

export const ticketDescription = (findings: Finding[], checkedAt: Date) =>
  [
    "**Background:** Foreman calls company tools through fixed Executor names: the deployed `EXECUTOR_OPERATION_BINDINGS`, its ticket write, and the support lane's catalog. Its daily `executor-tool-check` schedule lists each lane's apps as that lane's own bot and compares (ENG-24466).",
    `**What's happening:** on ${checkedAt.toISOString().slice(0, 10)} the check found:\n\n${findings.map(findingLine).join("\n")}`,
    "**What should happen:** every name Foreman calls is installed, and every app it calls lists its tools for each lane's bot.",
    "**Who it hits and how bad:** every Foreman answer that needs one of these reads fails it and answers without the data, in AIA triage, partner Slack channels and the support widget. PlanetScale's rename on 7 Dec 2026 went unnoticed for 7 days this way (ENG-24457).",
    [
      "+++ For whoever builds it",
      "",
      "* A renamed tool: point its binding at the new name in Vercel's `EXECUTOR_OPERATION_BINDINGS` for Production (and `.github/executor/operation-bindings.json`), or update the path in `agent/lib/support/catalog.ts` and the manifests.",
      "* A lapsed sign-in: reconnect the account in the app's Accounts tab in Executor. Only a person can (a `Needs ticket owner: ` step).",
      "* This ticket is updated in place each day while it's open; the check runs again at 06:20 UTC, so close it once a run finds nothing.",
      "",
      "+++",
    ].join("\n"),
  ].join("\n\n");

/** Reads every lane under its own bot; a lane that can't be read is itself a finding. */
export const checkLanes = async (
  ctx: Pick<ProviderContext, "abortSignal" | "getToken">,
  read: typeof readLaneTools = readLaneTools
): Promise<Finding[]> => {
  let bindings: Record<string, string>;
  try {
    bindings = operationBindings();
  } catch (error) {
    return [
      {
        code:
          error instanceof ExecutorError ? error.code : "bindings_unreadable",
        kind: "lane",
        lane: FOREMAN_TOOLKIT_SLUG,
      },
    ];
  }
  const expected = expectedPaths(bindings);
  const lanes = Object.keys(expected) as ExecutorToolkit[];
  const findings = await Promise.all(
    lanes.map(async (lane): Promise<Finding[]> => {
      try {
        const seen = await read(ctx, lane, [
          ...new Set(expected[lane].map(({ path }) => appOf(path))),
        ]);
        return laneFindings(lane, expected[lane], seen);
      } catch (error) {
        return [
          {
            code:
              error instanceof ExecutorError ? error.code : "lane_unreadable",
            kind: "lane",
            lane,
          },
        ];
      }
    })
  );
  return findings.flat();
};

/** The open ticket this check filed, by its fixed title, so each day updates it rather than filing another. */
const openTicket = async (
  client: ProviderClient,
  team: string,
  signal: AbortSignal
): Promise<string | undefined> => {
  const data = await linearGraphql<{
    issues: { nodes: { identifier: string }[] };
  }>(
    "RelatedIssues",
    {
      after: null,
      filter: {
        state: { type: { nin: ["completed", "canceled"] } },
        team: { name: { eq: team } },
        title: { eq: TICKET_TITLE },
      },
      first: 1,
      includeArchived: false,
    },
    { client, signal }
  );
  return data.issues.nodes[0]?.identifier;
};

/** Files the ticket, or rewrites the open one's description with today's findings. */
export const reportFindings = async (
  ctx: Pick<ProviderContext, "abortSignal" | "getToken">,
  client: ProviderClient,
  findings: Finding[],
  {
    now = new Date(),
    save = (input) => invokeProvider(ctx, LINEAR_TICKET_PATH, input),
    team = ENGINEERING_TEAM,
  }: {
    now?: Date;
    save?: (input: Record<string, unknown>) => Promise<ExecutorOutcome>;
    team?: string;
  } = {}
): Promise<{ identifier: string | undefined; filed: boolean }> => {
  const description = ticketDescription(findings, now);
  const open = await openTicket(client, team, ctx.abortSignal);
  const result = await save(
    open
      ? { description, id: open }
      : {
          assignee: SUPPORT_OWNER,
          description,
          priority: HIGH,
          state: "Todo",
          team,
          title: TICKET_TITLE,
          // The fixy label starts Fixy's run on the ticket, so a Preview test
          // ticket in another team gets neither it nor the ENG project.
          ...(team === ENGINEERING_TEAM
            ? { labels: [BUG_LABEL, "fixy"], project: FOREMAN_PROJECT_ID }
            : { labels: [BUG_LABEL] }),
        }
  );
  const data = result.ok
    ? (result.data as { errors?: unknown[]; isError?: boolean } | null)
    : null;
  if (!result.ok || data?.isError || data?.errors?.length) {
    throw new ExecutorError(
      result.ok ? "ticket_write_refused" : result.error.code,
      result.ok ? undefined : result.error.status
    );
  }
  return { filed: !open, identifier: open };
};
