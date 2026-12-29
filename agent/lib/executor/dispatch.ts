import type { ToolContext } from "eve/tools";
import { z } from "zod";
import {
  filingScope,
  isCancellable,
  type MigrationTicketScope,
  migrationFiledReport,
  migrationScopeBlock,
  slackThreadPermalink,
} from "../migration-ticket-scope.js";
import {
  BUG_LABEL,
  FALLBACK_OWNER,
  FEATURE_REQUEST_LABEL,
  IMPROVEMENT_LABEL,
  SUPPORT_OWNER,
} from "../owner-map.js";
import { isTriageReplay } from "../triage-replay/mode.js";
import { isQuestionsOnly } from "../trust.js";
import { widgetOperationPolicy } from "../widget-policy.js";
import { isWidgetSupport, requireWidgetContext } from "../widget-scope.js";
import {
  REFUND_TICKET,
  SUPPORT_CHAT_TITLE,
  SUPPORT_REPORT_POINTER,
  supportChatUrl,
  type TicketKind,
  WIDGET_FEEDBACK_PROJECT_ID,
} from "../widget-support-report.js";

import { executorAuth } from "./auth.js";
import { FOREMAN_TOOLKIT_SLUG } from "./endpoint.js";
import { ExecutorError, executorTransport } from "./transport.js";

export type ProviderContext = Pick<ToolContext, "abortSignal" | "getToken"> &
  Partial<Pick<ToolContext, "session">>;
export type ExecutorOutcome = Awaited<
  ReturnType<typeof executorTransport.call>
>;

/**
 * The code a call came back refused with, or null when it ran. A refusal can
 * be a failed outcome, or an MCP app's tool error returned as a result with
 * `isError`, the way a rule's refusal may arrive (ENG-25864).
 */
export const refusalOf = (outcome: ExecutorOutcome): string | null => {
  if (!outcome.ok) {
    return outcome.error.code;
  }
  const result = outcome.data as { isError?: unknown } | null;
  return result?.isError === true ? "tool_error" : null;
};

export const LINEAR_TICKET_PATH = "linear-foreman.CreateIssue";
export const LINEAR_ISSUE_UPDATE_PATH = "linear-foreman.UpdateIssue";
const LINEAR_TICKET_MAX_BYTES = 64 * 1024;

/** The Foreman Linear agent: delegating a ticket to it opens Foreman's triage session. */
export const FOREMAN_LINEAR_AGENT = "d5325c6f-fbc8-451e-9fed-358667e58ad3";

/**
 * Fields every lane's ticket takes from the linear-issue guide (ENG-23747):
 * a type label, a priority (3 is Medium, 2 High for a bug customers hit) and
 * a project. Two of the guide's named exceptions hold here: a ticket
 * delegated to Foreman stays in Triage while Foreman triages it, and
 * `route_ticket` then sets Todo, the area's project and owner; a feature
 * request waits in Backlog for Fixy's feature sweep (FEATURE_TICKET).
 */
const MEDIUM = 3;
const HIGH = 2;
/** The Support project, where a widget case waits until triage routes it to its area's project. */
const SUPPORT_PROJECT = REFUND_TICKET.projectId;
/** The CRM project, where the migration channels' tickets go. */
const MIGRATION_PROJECT = "9c27321a-6027-499c-9235-7c3fcc3e0cd8";
/** CreateIssue takes ids for people and projects and the team by key, never names. */
const ENGINEERING_TEAM = { key: "ENG" } as const;
const USER_ID = {
  [FALLBACK_OWNER]: "a4bf50f4-be15-4ca7-86bf-a8bcaf3ad501",
  [SUPPORT_OWNER]: "7525cd17-5535-4a97-8316-f960a070bd7d",
} as const;
const ref = (id: string) => ({ id }) as const;

/** Linear's CreateIssue input for a ticket a lane files, from its names and ids. */
const createIssueInput = (ticket: {
  assignee: keyof typeof USER_ID;
  delegate?: string;
  description: string;
  labels: readonly string[];
  links: readonly { title: string; url: string }[];
  priority: number;
  project: string;
  state: string;
  title: string;
}) => ({
  assignee: ref(USER_ID[ticket.assignee]),
  ...(ticket.delegate ? { delegate: ref(ticket.delegate) } : {}),
  description: ticket.description,
  labels: ticket.labels.map((name) => ({ name })),
  links: [...ticket.links],
  priority: ticket.priority,
  project: ref(ticket.project),
  state: { name: ticket.state },
  team: ENGINEERING_TEAM,
  title: ticket.title,
});

/** Every triaged widget ticket is Aaron's, with the work delegated to the Foreman Linear agent. A feature request is the exception (FEATURE_TICKET). */
export const WIDGET_TICKET_OWNER = {
  assignee: SUPPORT_OWNER,
  delegate: FOREMAN_LINEAR_AGENT,
} as const;

/**
 * A widget feature request (ENG-22153) waits in Backlog for Fixy's feature
 * sweep, which makes it its feature's ticket or closes it as a duplicate of
 * that ticket (ENG-23749). It is not delegated, so Foreman's triage never
 * routes it, and it is James's, as the feature requests triage routes are.
 */
/** The line Fixy's feature sweep finds a customer feature ask by, since no label marks one (ENG-23985). */
export const FIXY_FEATURE_REQUEST_LINE = "Fixy kind: feature-request";
const FEATURE_TICKET = {
  assignee: FALLBACK_OWNER,
  labels: [FEATURE_REQUEST_LABEL],
  priority: MEDIUM,
  project: SUPPORT_PROJECT,
  state: "Backlog",
} as const;

/**
 * A migration channel ticket is the form's: James holds it, and the work is
 * delegated to the Foreman Linear agent, which opens triage (ENG-16581).
 */
export const MIGRATION_TICKET_OWNER = {
  assignee: FALLBACK_OWNER,
  delegate: FOREMAN_LINEAR_AGENT,
} as const;

const idOf = (id: string) => z.strictObject({ id: z.literal(id) });
const named = (name: string) => z.strictObject({ name: z.literal(name) });
const labelled = (name: string) => z.tuple([named(name)]);

/** What every ticket a lane files into Foreman's triage shares. */
const triageTicketShape = {
  delegate: idOf(FOREMAN_LINEAR_AGENT),
  description: z.string().min(1).max(16_000),
  state: named("Triage"),
  team: z.strictObject({ key: z.literal(ENGINEERING_TEAM.key) }),
  title: z.string().min(1).max(160),
};
const widgetTicketShape = {
  ...triageTicketShape,
  assignee: idOf(USER_ID[WIDGET_TICKET_OWNER.assignee]),
  links: z.tuple([
    z.strictObject({ title: z.literal(SUPPORT_CHAT_TITLE), url: z.string() }),
  ]),
  priority: z.literal(MEDIUM),
};
/** The migration lane's ticket: the shared shape, its owner, and the thread link. */
const migrationLinearTicketInput = z.strictObject({
  ...triageTicketShape,
  assignee: idOf(USER_ID[MIGRATION_TICKET_OWNER.assignee]),
  labels: z.union([labelled(BUG_LABEL), labelled(IMPROVEMENT_LABEL)]),
  links: z.tuple([
    z.strictObject({
      title: z.string().regex(/^Ask from [^\n]{1,100}$/u),
      url: z.string().max(200),
    }),
  ]),
  priority: z.literal(MEDIUM),
  project: idOf(MIGRATION_PROJECT),
});
/** The only other migration write: cancelling a newer duplicate of this thread the tool verified. */
const migrationCancelInput = z.strictObject({
  issue: z.strictObject({ id: z.uuid() }),
  state: named("Canceled"),
});

/** Whether the input is a migration ticket for this scope's own thread. */
const isOwnMigrationTicket = (
  scope: MigrationTicketScope,
  input: Record<string, unknown>
): boolean => {
  const parsed = migrationLinearTicketInput.safeParse(input);
  const filed = parsed.success
    ? migrationFiledReport(parsed.data.description)
    : null;
  return Boolean(
    parsed.success &&
      filed &&
      parsed.data.description.endsWith(
        migrationScopeBlock(scope, filed.reporter)
      ) &&
      parsed.data.links[0].url ===
        slackThreadPermalink(scope.channelId, scope.threadTs)
  );
};

/** Whether a questions-only session's Linear write is one the migration lane may make. */
const isMigrationLaneWrite = (
  ctx: ProviderContext,
  path: string,
  input: Record<string, unknown>
): boolean => {
  const scope = filingScope(ctx.session);
  if (!scope) {
    return false;
  }
  if (path === LINEAR_ISSUE_UPDATE_PATH) {
    const cancel = migrationCancelInput.safeParse(input);
    return cancel.success && isCancellable(scope, cancel.data.issue.id);
  }
  return path === LINEAR_TICKET_PATH && isOwnMigrationTicket(scope, input);
};

const SUPPORT_PROJECT_REF = idOf(SUPPORT_PROJECT);
const widgetLinearTicketInput = z.union([
  z.strictObject({
    ...widgetTicketShape,
    labels: labelled(IMPROVEMENT_LABEL),
    project: SUPPORT_PROJECT_REF,
  }),
  z.strictObject({
    ...widgetTicketShape,
    labels: labelled(REFUND_TICKET.labels[0]),
    project: SUPPORT_PROJECT_REF,
  }),
  z.strictObject({
    ...widgetTicketShape,
    labels: labelled(BUG_LABEL),
    priority: z.literal(HIGH),
    project: SUPPORT_PROJECT_REF,
  }),
  z.strictObject({
    ...widgetTicketShape,
    labels: labelled(IMPROVEMENT_LABEL),
    project: idOf(WIDGET_FEEDBACK_PROJECT_ID),
    state: named("Todo"),
  }),
  z.strictObject({
    assignee: idOf(USER_ID[FEATURE_TICKET.assignee]),
    description: triageTicketShape.description,
    labels: labelled(FEATURE_TICKET.labels[0]),
    links: widgetTicketShape.links,
    priority: z.literal(FEATURE_TICKET.priority),
    project: SUPPORT_PROJECT_REF,
    state: named(FEATURE_TICKET.state),
    team: triageTicketShape.team,
    title: triageTicketShape.title,
  }),
]);

/** The widget lane has its own toolkit; every other session uses the shared toolkit. */
async function connection(
  ctx: ProviderContext,
  policy: ReturnType<typeof widgetOperationPolicy>
) {
  const toolkit = policy?.toolkit;
  // The token comes from this lane's own connector, never the shared one.
  const { token } = await ctx.getToken(
    executorAuth(toolkit ?? FOREMAN_TOOLKIT_SLUG)
  );
  return { signal: ctx.abortSignal, token, toolkit };
}

// A Linear MCP tool that changes something, or the authored GraphQL write API.
// The old connector's names were snake_case verbs; the new one's are PascalCase,
// so anything not named as a read counts as a write.
const LINEAR_WRITE_PATH =
  /^(?:foreman-linear-write-api\.|linear-foreman\.(?:(?:save|create|delete|update|archive|unarchive)_|(?!(?:Aggregate|Check|Describe|Extract|Get|List|Query|Read|Retrieve|Search|Suggest|View)[A-Z])[A-Z]))/u;

function assertLaneOperation(
  ctx: ProviderContext,
  path: string,
  input: Record<string, unknown>
) {
  // A questions-only session writes nothing to Linear, except a ticket-filing
  // channel's own thread ticket in its exact shape (ENG-16581).
  const auth = ctx.session?.auth;
  if (
    auth &&
    (isQuestionsOnly(auth.current) || isQuestionsOnly(auth.initiator)) &&
    LINEAR_WRITE_PATH.test(path) &&
    !isMigrationLaneWrite(ctx, path, input)
  ) {
    throw new ExecutorError("questions_only", 403, { dispatched: false });
  }
  // The widget lane's only write: a ticket linked to its own verified chat.
  if (
    isWidgetSupport(ctx.session?.auth.initiator) &&
    path === LINEAR_TICKET_PATH
  ) {
    const scope = requireWidgetContext(ctx.session?.auth.initiator);
    const parsed = widgetLinearTicketInput.safeParse(input);
    if (
      !(
        parsed.success &&
        parsed.data.links[0].url === supportChatUrl(scope.conversationId)
      )
    ) {
      throw new ExecutorError("customer_scope_required", 403, {
        dispatched: false,
      });
    }
  }
}

/** The single authored operation entry: choose policy before dispatching. */
export async function invokeProvider(
  ctx: ProviderContext,
  path: string,
  input: Record<string, unknown>,
  options: { maxBytes?: number; timeoutMs?: number } = {}
): Promise<ExecutorOutcome> {
  if (isTriageReplay()) {
    throw new ExecutorError("triage_replay_closed", 503, { dispatched: false });
  }
  assertLaneOperation(ctx, path, input);
  const policy = widgetOperationPolicy(ctx);
  policy?.assert(path, input);
  return executorTransport.call(
    await connection(ctx, policy),
    path,
    input,
    options
  );
}

/** Where each kind of widget ticket lands, and who holds it, beside the team every one shares. */
const TRIAGED = {
  ...WIDGET_TICKET_OWNER,
  priority: MEDIUM,
  state: "Triage",
} as const;
const KIND_FIELDS: Record<
  TicketKind | "bug",
  Omit<
    Parameters<typeof createIssueInput>[0],
    "description" | "links" | "title"
  >
> = {
  // A bug customers hit is High. A case never takes Bug here: on an intake
  // ticket Bug starts Fixy's bug flow, so only triage decides it.
  bug: {
    ...TRIAGED,
    labels: [BUG_LABEL],
    priority: HIGH,
    project: SUPPORT_PROJECT,
  },
  case: { ...TRIAGED, labels: [IMPROVEMENT_LABEL], project: SUPPORT_PROJECT },
  feature: { ...FEATURE_TICKET, labels: [...FEATURE_TICKET.labels] },
  // The widget-feedback route comments and closes only a report whose
  // reply was right or whose fix is live, so it waits in Todo, not Triage.
  feedback: {
    ...TRIAGED,
    labels: [IMPROVEMENT_LABEL],
    project: WIDGET_FEEDBACK_PROJECT_ID,
    state: "Todo",
  },
  refund: {
    ...TRIAGED,
    labels: [...REFUND_TICKET.labels],
    project: SUPPORT_PROJECT,
  },
};

/**
 * The widget lane's one provider write. Team, state and the chat it is
 * linked to come only from the session initiator; the body carries no ids.
 */
export async function createWidgetTicket(
  ctx: ProviderContext,
  input: { body: string; kind: TicketKind | "bug"; title: string }
): Promise<ExecutorOutcome> {
  const scope = requireWidgetContext(ctx.session?.auth.initiator);
  return await invokeProvider(
    ctx,
    LINEAR_TICKET_PATH,
    createIssueInput({
      ...KIND_FIELDS[input.kind],
      description: [
        input.body,
        ...(input.kind === "feature" ? [FIXY_FEATURE_REQUEST_LINE] : []),
        SUPPORT_REPORT_POINTER,
      ].join("\n\n"),
      links: [
        {
          title: SUPPORT_CHAT_TITLE,
          url: supportChatUrl(scope.conversationId),
        },
      ],
      title: input.title,
    }),
    { maxBytes: LINEAR_TICKET_MAX_BYTES, timeoutMs: 15_000 }
  );
}

/**
 * A ticket-filing questions-only channel's one provider write (ENG-16581).
 * Owner, team and state are fixed here; the description already ends with the
 * server-written Slack scope block, which the lane gate above re-checks.
 */
export async function createMigrationTicket(
  ctx: ProviderContext,
  input: {
    description: string;
    /** Bug for something broken (a workaround included), Improvement for something worth improving. */
    label: typeof BUG_LABEL | typeof IMPROVEMENT_LABEL;
    link: { title: string; url: string };
    title: string;
  }
): Promise<ExecutorOutcome> {
  return await invokeProvider(
    ctx,
    LINEAR_TICKET_PATH,
    createIssueInput({
      ...MIGRATION_TICKET_OWNER,
      description: input.description,
      labels: [input.label],
      links: [input.link],
      priority: MEDIUM,
      project: MIGRATION_PROJECT,
      state: "Triage",
      title: input.title,
    }),
    { maxBytes: LINEAR_TICKET_MAX_BYTES, timeoutMs: 15_000 }
  );
}

/** Cancels a newer duplicate this process just filed for the same thread, by the issue's UUID. */
export async function cancelMigrationTicket(
  ctx: ProviderContext,
  issueId: string
): Promise<ExecutorOutcome> {
  return await invokeProvider(
    ctx,
    LINEAR_ISSUE_UPDATE_PATH,
    { issue: { id: issueId }, state: { name: "Canceled" } },
    { maxBytes: LINEAR_TICKET_MAX_BYTES, timeoutMs: 15_000 }
  );
}
