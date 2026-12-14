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
import { supportOperationPolicy } from "../support/policy.js";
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
import { type ExecutorToolkit, FOREMAN_TOOLKIT_SLUG } from "./endpoint.js";
import { ExecutorError, executorTransport } from "./transport.js";

export type ProviderContext = Pick<ToolContext, "abortSignal" | "getToken"> &
  Partial<Pick<ToolContext, "session">>;
export type ExecutorOutcome = Awaited<
  ReturnType<typeof executorTransport.call>
>;

export const LINEAR_TICKET_PATH = "linear-foreman.save_issue";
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
const SUPPORT_PROJECT = REFUND_TICKET.project;
/** The CRM project, where the migration channels' tickets go. */
const MIGRATION_PROJECT = "9c27321a-6027-499c-9235-7c3fcc3e0cd8";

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

/** What every ticket a lane files into Foreman's triage shares. */
const triageTicketShape = {
  delegate: z.literal(FOREMAN_LINEAR_AGENT),
  description: z.string().min(1).max(16_000),
  state: z.literal("Triage"),
  team: z.literal("Engineering Team"),
  title: z.string().min(1).max(160),
};
const widgetTicketShape = {
  ...triageTicketShape,
  assignee: z.literal(WIDGET_TICKET_OWNER.assignee),
  links: z.tuple([
    z.strictObject({ title: z.literal(SUPPORT_CHAT_TITLE), url: z.string() }),
  ]),
  priority: z.literal(MEDIUM),
};
/** The migration lane's ticket: the shared shape, its owner, and the thread link. */
const migrationLinearTicketInput = z.strictObject({
  ...triageTicketShape,
  assignee: z.literal(MIGRATION_TICKET_OWNER.assignee),
  labels: z.tuple([z.enum([BUG_LABEL, IMPROVEMENT_LABEL])]),
  links: z.tuple([
    z.strictObject({
      title: z.string().regex(/^Ask from [^\n]{1,100}$/u),
      url: z.string().max(200),
    }),
  ]),
  priority: z.literal(MEDIUM),
  project: z.literal(MIGRATION_PROJECT),
});
/** The only other migration write: cancelling a newer duplicate of this thread the tool verified. */
const migrationCancelInput = z.strictObject({
  id: z.string().regex(/^ENG-\d{1,7}$/u),
  state: z.literal("Canceled"),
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
  if (!scope || path !== LINEAR_TICKET_PATH) {
    return false;
  }
  const cancel = migrationCancelInput.safeParse(input);
  return cancel.success
    ? isCancellable(scope, cancel.data.id)
    : isOwnMigrationTicket(scope, input);
};

const widgetLinearTicketInput = z.union([
  z.strictObject({
    ...widgetTicketShape,
    labels: z.tuple([z.literal(IMPROVEMENT_LABEL)]),
    project: z.literal(SUPPORT_PROJECT),
  }),
  z.strictObject({
    ...widgetTicketShape,
    labels: z.tuple([z.literal(REFUND_TICKET.labels[0])]),
    project: z.literal(REFUND_TICKET.project),
  }),
  z.strictObject({
    ...widgetTicketShape,
    labels: z.tuple([z.literal(BUG_LABEL)]),
    priority: z.literal(HIGH),
    project: z.literal(SUPPORT_PROJECT),
  }),
  z.strictObject({
    ...widgetTicketShape,
    labels: z.tuple([z.literal(IMPROVEMENT_LABEL)]),
    project: z.literal(WIDGET_FEEDBACK_PROJECT_ID),
    state: z.literal("Todo"),
  }),
  z.strictObject({
    assignee: z.literal(FEATURE_TICKET.assignee),
    description: triageTicketShape.description,
    labels: z.tuple([z.literal(FEATURE_TICKET.labels[0])]),
    links: widgetTicketShape.links,
    priority: z.literal(FEATURE_TICKET.priority),
    project: z.literal(FEATURE_TICKET.project),
    state: z.literal(FEATURE_TICKET.state),
    team: triageTicketShape.team,
    title: triageTicketShape.title,
  }),
]);

type OperationPolicy =
  | ReturnType<typeof supportOperationPolicy>
  | ReturnType<typeof widgetOperationPolicy>;

/** Lanes with their own toolkit select it here; every other session uses the shared toolkit. */
const operationPolicy = (ctx: ProviderContext): OperationPolicy =>
  supportOperationPolicy(ctx) ?? widgetOperationPolicy(ctx);

async function connection(ctx: ProviderContext, policy: OperationPolicy) {
  const toolkit = policy?.toolkit;
  // The token comes from this lane's own connector, never the shared one.
  const { token } = await ctx.getToken(
    executorAuth(toolkit ?? FOREMAN_TOOLKIT_SLUG)
  );
  const authorization = policy ? { version: await policy.authorize() } : null;
  return {
    authorization,
    wire: { signal: ctx.abortSignal, token, toolkit },
  };
}

// A Linear MCP tool that changes something, or the authored GraphQL write API.
const LINEAR_WRITE_PATH =
  /^(?:foreman-linear-write-api\.|linear-foreman\.(?:save|create|delete|update|archive|unarchive)_)/u;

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

/** The single authored operation entry: choose policy before authorizing or dispatching. */
export async function invokeProvider(
  ctx: ProviderContext,
  path: string,
  input: Record<string, unknown>,
  operationKey?: string,
  options: { maxBytes?: number; timeoutMs?: number } = {}
): Promise<ExecutorOutcome> {
  if (isTriageReplay()) {
    throw new ExecutorError("triage_replay_closed", 503, { dispatched: false });
  }
  assertLaneOperation(ctx, path, input);
  const policy = operationPolicy(ctx);
  policy?.assert(path, input);
  const { wire, authorization } = await connection(ctx, policy);
  const key =
    policy && authorization
      ? policy.writeKey(path, input, authorization.version, operationKey)
      : null;
  if (!(policy && key)) {
    return executorTransport.call(wire, path, input, options);
  }
  const reserved = await policy.reserve(key);
  if (!reserved.fresh) {
    const result = reserved.result as ExecutorOutcome;
    await policy.record(path, result);
    return result;
  }
  const result = await executorTransport
    .call(wire, path, input, options)
    .catch(async (error: unknown) => {
      if (error instanceof ExecutorError && error.dispatched === false) {
        await policy.complete(
          key,
          { error: { code: error.code }, ok: false },
          "failed"
        );
      }
      throw error;
    });
  if (result.ok) {
    const data = result.data as {
      isError?: boolean;
      errors?: unknown[];
    } | null;
    if (data?.isError || data?.errors?.length) {
      throw new ExecutorError("ambiguous_provider_write");
    }
    await policy.complete(key, result, "done");
    await policy.record(path, result);
  } else if (
    [400, 401, 403, 404, 422, 429].includes(result.error.status ?? 0)
  ) {
    await policy.complete(key, result, "failed");
  }
  return result;
}

/** Each app's installed tools as this lane's own bot sees them (ENG-24466). Metadata only, no session. */
export async function readLaneTools(
  ctx: Pick<ProviderContext, "abortSignal" | "getToken">,
  lane: ExecutorToolkit,
  slugs: string[]
) {
  const { token } = await ctx.getToken(executorAuth(lane));
  return executorTransport.appTools(
    { signal: ctx.abortSignal, token, toolkit: lane },
    slugs
  );
}

export async function describeProvider(ctx: ProviderContext, path: string) {
  const policy = operationPolicy(ctx);
  // Describing a dispatcher is permitted; operation arguments are checked only when called.
  policy?.describe(path);
  const { wire } = await connection(ctx, policy);
  return executorTransport.describe(wire, path);
}

/** Where each kind of widget ticket lands, and who holds it, beside the team every one shares. */
const TRIAGED = {
  ...WIDGET_TICKET_OWNER,
  priority: MEDIUM,
  state: "Triage",
} as const;
const KIND_FIELDS: Record<TicketKind | "bug", Record<string, unknown>> = {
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
    project: REFUND_TICKET.project,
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
    {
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
      team: "Engineering Team",
      title: input.title,
    },
    undefined,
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
    {
      ...MIGRATION_TICKET_OWNER,
      description: input.description,
      labels: [input.label],
      links: [input.link],
      priority: MEDIUM,
      project: MIGRATION_PROJECT,
      state: "Triage",
      team: "Engineering Team",
      title: input.title,
    },
    undefined,
    { maxBytes: LINEAR_TICKET_MAX_BYTES, timeoutMs: 15_000 }
  );
}

/** Cancels a newer duplicate this process just filed for the same thread. */
export async function cancelMigrationTicket(
  ctx: ProviderContext,
  identifier: string
): Promise<ExecutorOutcome> {
  return await invokeProvider(
    ctx,
    LINEAR_TICKET_PATH,
    { id: identifier, state: "Canceled" },
    undefined,
    { maxBytes: LINEAR_TICKET_MAX_BYTES, timeoutMs: 15_000 }
  );
}
