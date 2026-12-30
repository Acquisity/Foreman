// Foreman calls company tools by fixed Executor paths. A supplier renaming a
// tool, or an account's sign-in lapsing, broke those calls silently for days
// (ENG-24457, ENG-24462), so once a day each lane's own bot lists the tools of
// every app it reaches and anything gone files or updates one fixy ticket (ENG-24466).
// The manifests' search-only tools count too: Foreman's copies of apps refuse
// any name off their own list, so Linear's rename cut the models off (ENG-25445).
// Listing can't see a copy whose live rule refuses names the repo's rule
// allows, so one read per repo-kept rule is called too: after Linear's rename
// linear-foreman refused every widget ticket for a week while its tools listed
// fine (ENG-25864). A probe only shows its own name is allowed, which catches a
// whole-connector rename like that one, not every stale rule.
import supportManifest from "../../.github/executor/support-toolkit-manifest.json" with {
  type: "json",
};
import toolkitManifest from "../../.github/executor/toolkit-manifest.json" with {
  type: "json",
};
import { operationBindings } from "./executor/bindings.js";
import {
  missingTools,
  splitPath,
  toolsByApp,
  unboundOperations,
} from "./executor/catalog-check.js";
import {
  type ExecutorOutcome,
  invokeProvider,
  LINEAR_ISSUE_UPDATE_PATH,
  LINEAR_TICKET_PATH,
  type ProviderContext,
  refusalOf,
} from "./executor/dispatch.js";
import {
  type ExecutorToolkit,
  FOREMAN_TOOLKIT_SLUG,
  SUPPORT_TOOLKIT,
} from "./executor/endpoint.js";
import { mcpResultText } from "./executor/mcp-result.js";
import type { AppTools } from "./executor/metadata.js";
import { ExecutorError } from "./executor/transport.js";
import {
  FIX_FIELDS,
  type FixResult,
  fieldNames,
  fieldsToFix,
  type IssueFields,
  SAVED_FIELDS,
  type SavedFields,
  stillWrong,
} from "./linear-issue-fields.js";
import { logOpsEvent } from "./ops-log.js";
import { BUG_LABEL, SUPPORT_OWNER } from "./owner-map.js";
import { WIDGET_PATHS } from "./widget-catalog.js";
import {
  INNGEST_READ,
  POSTHOG_READ,
  RECORDING_READS,
} from "./widget-policy.js";
import { linearAppRequest } from "./widget-ticket-followup.js";

export const TICKET_TITLE =
  "Foreman calls Executor tools that are gone or need reconnecting";
/** The Foreman project; Aaron leads it. */
const FOREMAN_PROJECT_ID = "81ad1d9c-7568-4479-9f9f-ee5fba106efc";
const HIGH = 2;
const SIMILAR_NAMES = 3;
const OFFERED_NAMES = 10;
const LISTED_TOOLS = 20;
const MANIFEST_SOURCE =
  "the lane's toolkit manifest (its models find these by search)";

/** Every tool each lane means to use, the ones its models find by search included. */
export const MANIFEST_PATHS: Record<ExecutorToolkit, string[]> = {
  [FOREMAN_TOOLKIT_SLUG]: toolkitManifest.toolkit.paths,
  [SUPPORT_TOOLKIT]: supportManifest.toolkit.paths,
};

/** Copies whose policy allows every tool but the ones it blocks, so a renamed tool still runs there. */
const WILDCARD_APPS = new Set(
  [
    ...toolkitManifest.toolkit.connectionPolicies,
    ...supportManifest.toolkit.connectionPolicies,
  ].flatMap(({ pattern }) =>
    pattern.endsWith(".*") ? [pattern.slice(0, -2)] : []
  )
);

/** A fixed path Foreman calls, and what calls it, for the ticket's line. */
export interface Expected {
  path: string;
  source: string;
}

/**
 * One harmless read each Foreman copy's repo-kept rule allows
 * (`.github/executor/apps/<app>/policy.ts`; its test fails when the rule stops
 * allowing it). A probe passes only when it returns a payload that isn't a
 * denial: anything else is a finding, since a stale linear-foreman rule went
 * unseen on 29 and 30 Dec 2026 while its tools listed (ENG-25864), and the
 * shape of its refusal was never measured. A call that was sent but got no
 * answer is tried once more and reported only if it fails again.
 */
export const RULE_PROBES = [
  { app: "linear-foreman", tool: "GetCurrentUser" },
  { app: "planetscale-org", tool: "list_organizations" },
] as const;
export type RuleProbe = (typeof RULE_PROBES)[number];
/** Executor's code for a call an app's rule refused (EXECUTOR-CONTRACT.md). */
export const TOOL_BLOCKED = "ToolBlocked";

/** A probe that didn't pass: refused or answered with no usable payload, or sent and never answered. */
export interface ProbeMiss {
  answered: boolean;
  code: string;
}

const DENIED = /\bdenied\b/iu;

/** The code a probe's answer fails with, or null when it carries a real payload. */
const failureOf = (outcome: ExecutorOutcome): string | null => {
  const refusal = refusalOf(outcome);
  if (refusal || !outcome.ok) {
    return refusal;
  }
  const text = mcpResultText(outcome.data)?.trim();
  if (!text) {
    return "empty_result";
  }
  return DENIED.test(text) ? "denied_result" : null;
};

const callProbe = async (
  ctx: ProviderContext,
  path: string
): Promise<ProbeMiss | null> => {
  try {
    const code = failureOf(await invokeProvider(ctx, path, {}));
    return code ? { answered: true, code } : null;
  } catch (error) {
    // A call that never left Foreman says nothing about the app's rule.
    if (error instanceof ExecutorError && error.dispatched === false) {
      return null;
    }
    return {
      answered: false,
      code: error instanceof ExecutorError ? error.code : "probe_failed",
    };
  }
};

/** Calls one probe as the context's lane, once more when it got no answer: how it failed, or null when it passed. Every outcome is logged. */
export const probeRule = async (
  ctx: ProviderContext,
  { app, tool }: RuleProbe
): Promise<ProbeMiss | null> => {
  const path = `${app}.${tool}`;
  const first = await callProbe(ctx, path);
  const miss = first && !first.answered ? await callProbe(ctx, path) : first;
  let outcome = "ok";
  if (miss) {
    outcome = miss.answered ? "refused" : "no_answer";
  }
  logOpsEvent("executor_tool_check.probe", {
    ...(miss ? { code: miss.code } : {}),
    outcome,
    tool: path,
  });
  return miss;
};

export type Finding =
  | { kind: "lane"; lane: ExecutorToolkit; code: string }
  | ({ kind: "rule"; app: string; tool: string } & ProbeMiss)
  | { kind: "bindings"; code: string }
  | { kind: "unbound"; operation: string }
  | {
      kind: "none";
      lane: ExecutorToolkit;
      app: string;
      named: number;
      installed: number;
    }
  | {
      kind: "app";
      lane: ExecutorToolkit;
      app: string;
      code: string;
      paths: Expected[];
    }
  | {
      kind: "tool";
      lane: ExecutorToolkit;
      app: string;
      tool: string;
      source: string;
      similar: string[];
      offered: string[];
      installed: number;
    };

/**
 * The paths each lane calls by fixed name: the root lane's deployed helper
 * bindings and its ticket write; the widget's catalog and its bug-report
 * reads, which stay off that catalog. Then each manifest path no fixed caller
 * names, which the models find by search.
 */
export const expectedPaths = (
  bindings: Record<string, string>,
  manifests: Record<ExecutorToolkit, string[]> = MANIFEST_PATHS
): Record<ExecutorToolkit, Expected[]> => {
  const fixed = fixedPaths(bindings);
  const withManifest = (lane: ExecutorToolkit) => {
    const named = new Set(fixed[lane].map(({ path }) => path));
    return [
      ...fixed[lane],
      ...manifests[lane]
        .filter((path) => !named.has(path))
        .map((path) => ({ path, source: MANIFEST_SOURCE })),
    ];
  };
  return {
    [FOREMAN_TOOLKIT_SLUG]: withManifest(FOREMAN_TOOLKIT_SLUG),
    [SUPPORT_TOOLKIT]: withManifest(SUPPORT_TOOLKIT),
  };
};

const fixedPaths = (
  bindings: Record<string, string>
): Record<ExecutorToolkit, Expected[]> => ({
  [FOREMAN_TOOLKIT_SLUG]: [
    ...Object.entries(bindings).map(([operation, path]) => ({
      path,
      source: `binding \`${operation}\``,
    })),
    { path: LINEAR_TICKET_PATH, source: "ticket filing" },
    { path: LINEAR_ISSUE_UPDATE_PATH, source: "duplicate ticket cancel" },
  ],
  [SUPPORT_TOOLKIT]: [
    ...WIDGET_PATHS.map((path) => ({ path, source: "the widget catalog" })),
    { path: LINEAR_TICKET_PATH, source: "widget ticket filing" },
    ...[...Object.values(RECORDING_READS), POSTHOG_READ, INNGEST_READ].map(
      ({ path }) => ({ path, source: "the widget's bug report" })
    ),
  ],
});

const CAMEL = /([a-z0-9])([A-Z])/gu;
const SEPARATOR = /[^a-z0-9]+/u;
const words = (name: string) =>
  new Set(
    name.replace(CAMEL, "$1 $2").toLowerCase().split(SEPARATOR).filter(Boolean)
  );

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

/**
 * Each expected path that's gone, each expected app the lane's bot can't
 * reach, every reached app whose tools won't list, expected or not, since a
 * lapsed sign-in shows up that way, and each app that offers none of the
 * several tools Foreman names for it, which its copy's list then refuses.
 */
export const laneFindings = (
  lane: ExecutorToolkit,
  expected: Expected[],
  seen: AppTools
): Finding[] => {
  const pathsOf = (app: string) =>
    expected.filter(({ path }) => splitPath(path).app === app);
  const findings: Finding[] = Object.entries(seen).flatMap(([app, listed]) => {
    const problem = "error" in listed ? listed.error : listed.account;
    return problem
      ? [
          {
            app,
            code: problem,
            kind: "app" as const,
            lane,
            paths: pathsOf(app),
          },
        ]
      : [];
  });
  for (const [app, tools] of toolsByApp(expected.map(({ path }) => path))) {
    const listed = seen[app];
    if (!listed) {
      findings.push({
        app,
        code: "app_missing",
        kind: "app",
        lane,
        paths: pathsOf(app),
      });
      continue;
    }
    if ("error" in listed) {
      continue;
    }
    const gone = new Set(missingTools(tools, listed.tools));
    // One named tool's rename is already its own line.
    if (tools.size > 1 && gone.size === tools.size) {
      findings.push({
        app,
        installed: listed.tools.length,
        kind: "none",
        lane,
        named: tools.size,
      });
    }
    for (const { path, source } of pathsOf(app)) {
      const { tool } = splitPath(path);
      if (gone.has(tool)) {
        findings.push({
          app,
          installed: listed.tools.length,
          kind: "tool",
          lane,
          offered: listed.tools.slice(0, OFFERED_NAMES),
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

const RECONNECT =
  "its account's sign-in has lapsed and needs reconnecting in Executor (same account, same method)";
const APP_PROBLEMS: Record<string, string> = {
  account_reconnect: RECONNECT,
  app_missing: "the lane's bot can't reach this app any more",
  OAuthReconnectRequired: RECONNECT,
  TimeoutError:
    "the lane's bot's last read of its tools or sign-in state timed out, after one earlier failed read when the check had time to read it again, so Foreman's calls to it are likely timing out too",
};

const ruleLine = (finding: Extract<Finding, { kind: "rule" }>) => {
  const allowed = `\`.github/executor/apps/${finding.app}/policy.ts\``;
  if (!finding.answered) {
    return `- ${code(finding.app)}: Foreman's call to ${code(finding.tool)}, which ${allowed} allows, was sent twice and got no answer (${code(finding.code)}). Whether the app's rule refuses it is unknown: run the tool from the app's Tools tab in Executor, or read its active version's source, before deploying anything.`;
  }
  return finding.code === TOOL_BLOCKED
    ? `- ${code(finding.app)}: the rule live in Executor refused Foreman's call to ${code(finding.tool)} (${code(TOOL_BLOCKED)}), which ${allowed} allows, so the deployed rule is older than the repo's and refuses every name it doesn't list, though its tools still list.`
    : `- ${code(finding.app)}: Foreman's call to ${code(finding.tool)}, which ${allowed} allows, came back without a usable answer (${code(finding.code)}). If the app's Tools tab says "denied" for it, the deployed rule is older than the repo's; otherwise the code names what failed.`;
};

const findingLine = (finding: Finding): string => {
  if (finding.kind === "bindings") {
    return `- \`EXECUTOR_OPERATION_BINDINGS\` couldn't be read (${code(finding.code)}), so no helper binding was checked and every helper call fails.`;
  }
  if (finding.kind === "rule") {
    return ruleLine(finding);
  }
  if (finding.kind === "unbound") {
    return `- ${code(finding.operation)} has no deployed binding in \`EXECUTOR_OPERATION_BINDINGS\`, though Foreman's code calls it.`;
  }
  const lane = `${code(finding.lane)} lane`;
  if (finding.kind === "lane") {
    return `- ${lane}: couldn't read its tools at all (${code(finding.code)}), so nothing in this lane was checked.`;
  }
  if (finding.kind === "none") {
    const app = `- ${lane}, ${code(finding.app)}:`;
    if (!finding.installed) {
      return `${app} it offers no tools now, though Foreman names ${finding.named} for it, so Foreman can use nothing on it.`;
    }
    const offered = `none of the ${finding.installed} tools it offers now is among the ${finding.named} Foreman names for it`;
    return WILDCARD_APPS.has(finding.app)
      ? `${app} ${offered}. Its copy allows every tool but the ones it blocks, so the models can still find and call the new names, but the manifest is out of date.`
      : `${app} ${offered}, so Foreman can use nothing on it: Foreman's copies of apps allow only the tools on their own list, which the manifest mirrors, and refuse the rest. The supplier has most likely renamed its tools.`;
  }
  if (finding.kind === "app") {
    const what = Object.hasOwn(APP_PROBLEMS, finding.code)
      ? APP_PROBLEMS[finding.code]
      : `its tools wouldn't list (${code(finding.code)})`;
    const fixed = finding.paths.filter(
      ({ source }) => source !== MANIFEST_SOURCE
    );
    const searched = finding.paths.length - fixed.length;
    const calls = fixed
      .map(({ path, source }) => `${code(path)} (${source})`)
      .join(", ");
    let used =
      " Foreman calls none of its tools by fixed name; its model finds them by search.";
    if (fixed.length) {
      used = ` Foreman calls ${calls}.${searched ? ` Its models find ${searched} more of its tools by search.` : ""}`;
    } else if (searched) {
      used = ` Foreman calls none of its tools by fixed name; its models find ${searched} of them by search.`;
    }
    return `- ${lane}, ${code(finding.app)}: ${what}.${used}`;
  }
  const now = finding.similar.length
    ? `Closest names it offers now: ${finding.similar.map(code).join(", ")}`
    : `No similar name; it offers ${finding.offered.map(code).join(", ")}`;
  return `- ${lane}, ${finding.source}: calls ${code(`${finding.app}.${finding.tool}`)}, which ${code(finding.app)} no longer has. ${now} (of ${finding.installed} tools).`;
};

type ToolFinding = Extract<Finding, { kind: "tool" }>;

/** One supplier rename can take dozens of tools, so an app's missing tools for one caller share a line. */
const toolGroupLine = (group: ToolFinding[]): string => {
  const [first] = group as [ToolFinding, ...ToolFinding[]];
  if (group.length === 1) {
    return findingLine(first);
  }
  const shown = group
    .slice(0, LISTED_TOOLS)
    .map(({ similar, tool }) =>
      similar.length
        ? `${code(tool)} (closest: ${similar.map(code).join(", ")})`
        : `${code(tool)} (no similar name)`
    )
    .join(", ");
  const more =
    group.length > LISTED_TOOLS
      ? `, and ${group.length - LISTED_TOOLS} more`
      : "";
  const offered = group.some(({ similar }) => !similar.length)
    ? ` It offers ${first.offered.map(code).join(", ")}.`
    : "";
  return `- ${code(first.lane)} lane, ${first.source}: calls ${group.length} tools ${code(first.app)} no longer has (of its ${first.installed}): ${shown}${more}.${offered}`;
};

const findingLines = (findings: Finding[]) => {
  const groups = new Map<string, ToolFinding[]>();
  const lines: (string | ToolFinding[])[] = [];
  for (const finding of findings) {
    if (finding.kind !== "tool") {
      lines.push(findingLine(finding));
      continue;
    }
    const key = `${finding.lane} ${finding.app} ${finding.source}`;
    const group = groups.get(key);
    if (group) {
      group.push(finding);
    } else {
      const fresh = [finding];
      groups.set(key, fresh);
      lines.push(fresh);
    }
  }
  return lines.map((line) =>
    typeof line === "string" ? line : toolGroupLine(line)
  );
};

const impact = (findings: Finding[]) =>
  [
    findings.some(({ kind }) =>
      ["tool", "unbound", "bindings"].includes(kind)
    ) &&
      "A call to a missing or unbound tool fails every time, and the Foreman answer that needed it goes out without that data, in AIA triage, partner Slack channels or the support widget. PlanetScale's rename on 7 Dec 2026 went unnoticed for 7 days this way (ENG-24457).",
    findings.some(
      (finding) =>
        (finding.kind === "none" ||
          (finding.kind === "tool" && finding.source === MANIFEST_SOURCE)) &&
        !WILDCARD_APPS.has(finding.app)
    ) &&
      "A model that finds a tool by search finds the new name, but Foreman's copies of apps refuse any name off their own list, so the model loses that data with no error anyone sees. Linear's rename in Dec 2026 left triage and critic with no Linear reads or writes this way (ENG-25443).",
    findings.some((finding) => finding.kind === "rule" && finding.answered) &&
      "A copy whose live rule refuses a tool Foreman calls fails that call every time, though its tools still list. For example, Linear's rename left `linear-foreman` on its old rule from 21 Dec 2026, so the support widget filed no ticket (ENG-25864).",
    findings.some((finding) => finding.kind === "rule" && !finding.answered) &&
      "A probe that got no answer twice wasn't confirmed either way, so whether Foreman's calls to that app fail is unknown.",
    findings.some(({ kind }) => kind === "app") &&
      "An app whose tools won't list, or whose account needs reconnecting, is likely to refuse Foreman's calls the same way; that's inferred from the listing, not from a failed call.",
    findings.some(({ kind }) => kind === "lane") &&
      "A lane that couldn't be read wasn't checked, so whether its calls fail is unknown.",
  ]
    .filter(Boolean)
    .join(" ");

export const ticketDescription = (findings: Finding[], checkedAt: Date) =>
  [
    "**Background:** Foreman calls company tools through fixed Executor names: the deployed `EXECUTOR_OPERATION_BINDINGS`, its ticket write, and the support widget's catalog, ticket write and bug-report reads. Its models find the rest by search, among the tools its toolkit manifests list, and Foreman's copies of apps allow only the tools on their own lists. Its daily `executor-tool-check` schedule lists, as each lane's own bot, the tools of every app that lane reaches, and compares (ENG-24466, ENG-25445); it also calls one read each repo-kept app rule allows, to catch a live rule older than the repo's (ENG-25864).",
    `**What's happening:** on ${checkedAt.toISOString().slice(0, 10)} the check found:\n\n${findingLines(findings).join("\n")}`,
    "**What should happen:** every name Foreman calls or its manifests list is installed and bound, every app each lane's bot reaches lists its tools, and each app's live rule is the one in `.github/executor/apps/` when the repo keeps it.",
    `**Who it hits and how bad:** ${impact(findings)}`,
    "**How to see it:** open the app's Tools tab in Executor (a lapsed sign-in shows there as a reconnect prompt), or run `pnpm executor:readiness --live` on an operator machine. A refused rule doesn't show in either, since the tools still list: run the named tool from the app's Tools tab, or read the app's active version source, and look for \"denied\". The schedule logs one line at 06:20 UTC in Foreman's Vercel logs.",
    "**What we know so far:** found by the daily check; this description is rewritten with each day's findings while the ticket is open.",
    [
      "+++ For whoever builds it",
      "",
      "* A renamed tool: point its binding at the new name in Vercel's `EXECUTOR_OPERATION_BINDINGS` for Production (and `.github/executor/operation-bindings.json`), or update the path in `agent/lib/widget-catalog.ts`, `agent/lib/widget-policy.ts` and the manifests.",
      "* A renamed tool the models find by search, or an app that offers none of Foreman's names: update the names in `.github/executor/toolkit-manifest.json` (or the support manifest); when the app's copy allows only its own list, also in its rule, which lives in `.github/executor/apps/<app>/policy.ts` when the repo keeps it (else in the app's source in Executor); then in the tool guides that name them. Publishing the app's rule to Executor is a `Needs ticket owner: ` step when the run can't publish it.",
      "* A probe that got no answer: run the tool from the app's Tools tab or read the app's active version's source first; if the live rule lacks the tool, treat it as the refused call below.",
      "* A refused call to a tool the repo's rule allows: deploy `index.ts` and `policy.ts` from `.github/executor/apps/<app>/` to that app in Executor and make it the active version (a `Needs ticket owner: ` step when the run can't deploy apps).",
      "* A lapsed sign-in: reconnect the account in the app's Accounts tab in Executor. Only a person can (a `Needs ticket owner: ` step).",
      "* Close this ticket once a run finds nothing; the next finding files a new one.",
      "",
      "+++",
    ].join("\n"),
  ].join("\n\n");

/** Reads every lane as its own bot, and calls each rule probe beside them. A lane that can't be read, or root's missing bindings, is itself a finding. */
export const checkLanes = async (
  read: (lane: ExecutorToolkit) => Promise<AppTools>,
  probe?: (target: RuleProbe) => Promise<ProbeMiss | null>
): Promise<Finding[]> => {
  const findings: Finding[] = [];
  let bindings: Record<string, string> = {};
  try {
    bindings = operationBindings();
    findings.push(
      ...unboundOperations(bindings).map(
        (operation): Finding => ({ kind: "unbound", operation })
      )
    );
  } catch (error) {
    findings.push({
      code: error instanceof ExecutorError ? error.code : "bindings_unreadable",
      kind: "bindings",
    });
  }
  const expected = expectedPaths(bindings);
  const rules = Promise.all(
    RULE_PROBES.map(async (target): Promise<Finding[]> => {
      const miss = await probe?.(target);
      return miss ? [{ ...target, ...miss, kind: "rule" }] : [];
    })
  );
  const lanes = await Promise.all(
    (Object.keys(expected) as ExecutorToolkit[]).map(
      async (lane): Promise<Finding[]> => {
        try {
          return laneFindings(lane, expected[lane], await read(lane));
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
      }
    )
  );
  return [...findings, ...lanes.flat(), ...(await rules).flat()];
};

/** Where the ticket goes. Production files the real one; tests and the sandbox proof pass their own. */
export interface TicketTarget {
  labels: string[];
  projectId?: string;
  teamKey: string;
}
const PRODUCTION_TARGET: TicketTarget = {
  labels: [BUG_LABEL, "fixy"],
  projectId: FOREMAN_PROJECT_ID,
  teamKey: "ENG",
};

const FIND = `query ExecutorToolCheckFind($team: String!, $title: String!, $labels: [String!]!, $owner: String!) {
  issues(first: 1, filter: { team: { key: { eq: $team } }, title: { eqIgnoreCase: $title }, state: { type: { nin: ["completed", "canceled", "duplicate"] } } }) { nodes { id identifier labels { nodes { id } } } }
  teams(filter: { key: { eq: $team } }) { nodes { id } }
  issueLabels(first: 20, filter: { name: { in: $labels }, or: [{ team: { key: { eq: $team } } }, { team: { null: true } }] }) { nodes { id name } }
  users(filter: { name: { eq: $owner } }) { nodes { id } }
  workflowStates(filter: { team: { key: { eq: $team } }, name: { eq: "Todo" } }) { nodes { id } }
}`;
interface Found {
  issueLabels: { nodes: { id: string; name: string }[] };
  issues: {
    nodes: {
      id: string;
      identifier: string;
      labels: { nodes: { id: string }[] };
    }[];
  };
  teams: { nodes: { id: string }[] };
  users: { nodes: { id: string }[] };
  workflowStates: { nodes: { id: string }[] };
}
const UPDATE = `mutation ExecutorToolCheckUpdate($id: String!, $input: IssueUpdateInput!) {
  issueUpdate(id: $id, input: $input) { success }
}`;
const CREATE = `mutation ExecutorToolCheckCreate($input: IssueCreateInput!) {
  issueCreate(input: $input) { issue { id identifier ${SAVED_FIELDS} } }
}`;

/**
 * Files the ticket with Foreman's own Linear token, never through Executor,
 * so a broken Executor still reports itself; or rewrites the open one's
 * description with today's findings. A create is read back, and a field
 * Linear dropped, the fixy label included, is written again.
 */
export const reportFindings = async (
  findings: Finding[],
  signal: AbortSignal,
  {
    now = new Date(),
    request = linearAppRequest,
    target = PRODUCTION_TARGET,
  }: {
    now?: Date;
    request?: typeof linearAppRequest;
    target?: TicketTarget;
  } = {}
): Promise<{ identifier: string; filed: boolean }> => {
  const description = ticketDescription(findings, now);
  const found = await request<Found>(
    "ExecutorToolCheckFind",
    FIND,
    {
      labels: target.labels,
      owner: SUPPORT_OWNER,
      team: target.teamKey,
      title: TICKET_TITLE,
    },
    signal
  );
  const labelIds = target.labels.flatMap(
    (name) =>
      found.issueLabels.nodes.find((label) => label.name === name)?.id ?? []
  );
  const [open] = found.issues.nodes;
  if (open) {
    // A create whose label repair failed left the ticket without fixy, so a
    // reuse adds any missing label back, as generated-pr-ticket.ts does.
    const has = new Set(open.labels.nodes.map(({ id }) => id));
    const addedLabelIds = labelIds.filter((id) => !has.has(id));
    const updated = await request<{ issueUpdate: { success: boolean } }>(
      "ExecutorToolCheckUpdate",
      UPDATE,
      {
        id: open.id,
        input: {
          description,
          ...(addedLabelIds.length ? { addedLabelIds } : {}),
        },
      },
      signal
    );
    if (!updated.issueUpdate.success) {
      throw new Error(
        `Linear did not confirm the update of ${open.identifier}.`
      );
    }
    return { filed: false, identifier: open.identifier };
  }
  const teamId = found.teams.nodes[0]?.id;
  const assigneeId = found.users.nodes[0]?.id;
  const stateId = found.workflowStates.nodes[0]?.id;
  if (
    !(
      teamId &&
      assigneeId &&
      stateId &&
      labelIds.length === target.labels.length
    )
  ) {
    throw new Error(
      `Linear has no ${target.teamKey} team, Todo state, ${SUPPORT_OWNER} or one of ${target.labels.join(", ")}.`
    );
  }
  const fields: IssueFields = {
    assigneeId,
    labelIds,
    priority: HIGH,
    projectId: target.projectId ?? "",
    stateId,
  };
  const { projectId: _unset, ...withoutProject } = fields;
  const created = await request<{
    issueCreate: {
      issue: ({ id: string; identifier: string } & SavedFields) | null;
    };
  }>(
    "ExecutorToolCheckCreate",
    CREATE,
    {
      input: {
        ...(target.projectId ? fields : withoutProject),
        description,
        teamId,
        title: TICKET_TITLE,
      },
    },
    signal
  );
  const { issue } = created.issueCreate;
  if (!issue) {
    throw new Error("Linear did not confirm the ticket's creation.");
  }
  // A target with no project has nothing to read back for it.
  const fix = fieldsToFix(
    fields,
    target.projectId ? issue : { ...issue, project: { id: "" } }
  );
  const missing =
    fix &&
    stillWrong(
      fields,
      fix,
      await request<FixResult>(
        "ExecutorToolCheckFix",
        FIX_FIELDS,
        { id: issue.id, input: fix },
        signal
      )
    );
  if (missing) {
    throw new Error(
      `${issue.identifier} was saved without its ${fieldNames(missing)}.`
    );
  }
  return { filed: true, identifier: issue.identifier };
};
