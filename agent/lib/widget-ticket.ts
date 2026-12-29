import { z } from "zod";
import { appProviderContext } from "./executor/app-context.js";
import { executorClient } from "./executor/client.js";
import {
  createWidgetTicket,
  type ProviderContext,
  refusalOf,
} from "./executor/dispatch.js";
import { ExecutorError } from "./executor/transport.js";
import {
  findRelatedIssues,
  type LinearGraphqlOptions,
  linearGraphql,
} from "./linear-api.js";
import {
  confirmedIssue,
  formatCustomerReport,
} from "./linear-ticket-report.js";
import { logOpsEvent } from "./ops-log.js";
import { isLiveActive, LIVE_TICKET } from "./widget-live-policy.js";
import { isRefundTicket } from "./widget-next-action.js";
import {
  readWidgetTicketReceipt,
  saveWidgetTicketReceipt,
  type WidgetTicketReceipt,
} from "./widget-run-store.js";
import {
  requireWidgetContext,
  type WidgetContext,
  widgetAuth,
} from "./widget-scope.js";
import {
  type LinkedTicket,
  legacyFeedbackTicket,
  linkedTickets,
  saveSupportReport,
  supportReportContent,
  type TicketKind,
  ticketKind,
  type WidgetEntry,
  withoutIds,
} from "./widget-support-report.js";
import {
  followUpOnTicket,
  ownsConversation,
  type TicketNote,
  ticketNote,
} from "./widget-ticket-followup.js";

interface RoutedIssue {
  issue: {
    labels: { nodes: { id: string; name: string }[] };
    project: { id: string } | null;
  } | null;
}

/**
 * The kind of work an old ticket holds, read from its project and labels. A
 * ticket that cannot be read counts as a case, so a refund is never folded
 * into it.
 */
export async function legacyKind(
  identifier: string,
  opts: LinearGraphqlOptions
): Promise<TicketKind> {
  try {
    const { issue } = await linearGraphql<RoutedIssue>(
      "RouteIssue",
      { id: identifier },
      opts
    );
    return issue ? ticketKind(issue) : "case";
  } catch (error) {
    if (opts.signal?.aborted) {
      throw error;
    }
    return "case";
  }
}

/**
 * A conversation's existing ticket of the same kind is returned instead of a
 * second one. A refund lands only on a ticket in billing's refund queue, so it
 * is routed to billing by construction.
 */
export const existingTicket = (
  issue: Pick<ConversationTicket, "identifier" | "kind" | "url">
) => ({
  existing: true,
  ...(issue.kind === "feature" ? { feature: true as const } : {}),
  identifier: issue.identifier,
  refund: issue.kind === "refund",
  url: issue.url,
});

export type WidgetTicketResult = WidgetTicketReceipt | { error: string };

/** A ticket this conversation owns, with the kind of work it holds. */
export type ConversationTicket = LinkedTicket;

/** How a follow-up comment on a reused ticket opens, by what brought the chat back. */
const FOLLOW_UP_INTRO: Record<WidgetEntry, string> = {
  bug: "The customer reported this again from the support chat:",
  handoff:
    "Foreman passed this conversation to the team again from the support chat:",
  problem: "The customer used Report a problem again in the support chat:",
  tool: "Foreman passed this conversation to the team again from the support chat:",
};

const ticketDependencies = {
  create: createWidgetTicket,
  followUp: followUpOnTicket,
  kind: legacyKind,
  legacyFeedback: legacyFeedbackTicket,
  linked: linkedTickets,
  owns: ownsConversation,
  readReceipt: readWidgetTicketReceipt,
  refund: isRefundTicket,
  report: saveSupportReport,
  saveReceipt: saveWidgetTicketReceipt,
  search: findRelatedIssues,
};
type TicketDependencies = typeof ticketDependencies;

/**
 * Tickets filed before ENG-21100 carry the conversation id in a
 * server-written scope block at the end of the description instead of a
 * support chat link. The search matches the id anywhere, so a hit counts only
 * once its description shows that block.
 */
async function legacyTickets(
  ctx: ProviderContext,
  scope: WidgetContext,
  deps: Pick<TicketDependencies, "kind" | "owns" | "search">
): Promise<ConversationTicket[]> {
  const opts = { client: executorClient(ctx), signal: ctx.abortSignal };
  const earlier = await deps.search(
    {
      phrases: [scope.conversationId],
      scope: "duplicates",
      windowed: false,
    },
    opts
  );
  const owned: ConversationTicket[] = [];
  for (const issue of earlier.issues) {
    if (
      CLOSED_UNDONE.has(issue.stateType) ||
      // biome-ignore lint/performance/noAwaitInLoops: almost always one hit.
      !(await deps.owns(issue.identifier, scope, ctx.abortSignal))
    ) {
      continue;
    }
    owned.push({
      identifier: issue.identifier,
      kind: await deps.kind(issue.identifier, opts),
      stateType: issue.stateType,
      url: issue.url,
    });
  }
  return owned;
}

/** A ticket someone cancelled or closed as a duplicate no longer covers this conversation. */
const CLOSED_UNDONE = new Set(["canceled", "duplicate"]);

/**
 * A feature request counts as Fixy's feature-report.ts counts it: open, or
 * closed by Fixy's feature sweep as a duplicate of its feature's ticket, which
 * still counts the ask (ENG-23749). A shipped or canceled one is finished, so
 * a new ask files a new report rather than reopening it.
 */
const featureOpen = ({ stateType }: ConversationTicket) =>
  !["completed", "canceled"].includes(stateType);

const normalized = (text: string) =>
  text.replace(/\s+/gu, " ").trim().toLowerCase();

/**
 * One feature request per ask: a repeat joins it, a different ask files its
 * own. A drafted title can word the same ask differently (ENG-23747), so the
 * customer's own words in the ticket's Support report match too; a ticket
 * filed before that matches by title, as it always did.
 */
const sameAsk = (
  ticket: ConversationTicket,
  input: Pick<WidgetTicketInput, "summary" | "title">
) =>
  normalized(ticket.title ?? "") === normalized(withoutIds(input.title)) ||
  (ticket.ask !== undefined &&
    normalized(ticket.ask) === normalized(input.summary));

/** The case first, then the refund: a follow-up with no named kind is most often about the product. */
const KIND_ORDER: TicketKind[] = ["case", "refund"];

/**
 * The conversation's ticket for one kind of work, or, with no kind named, its
 * case and else its refund: first the tickets linked to its support chat,
 * then the old ones whose description ends with its scope block. Feedback is
 * found per reported reply (`feedbackTicket`).
 */
export async function conversationTicket(
  ctx: ProviderContext,
  kind?: Exclude<TicketKind, "feedback">,
  overrides: Partial<
    Pick<TicketDependencies, "kind" | "linked" | "owns" | "search">
  > = {}
): Promise<ConversationTicket | undefined> {
  const tickets = await conversationTickets(ctx, kind ?? "case", overrides);
  for (const wanted of kind ? [kind] : KIND_ORDER) {
    const found = tickets.find((ticket) => ticket.kind === wanted);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/**
 * The conversation's open case and refund tickets, linked ones first. Old
 * tickets are searched only when no linked ticket is of the kind wanted.
 */
export async function conversationTickets(
  ctx: ProviderContext,
  /** The kind a filing needs; absent, as for a follow-up note, old tickets of either kind are read too. */
  wanted: Exclude<TicketKind, "feedback"> | undefined,
  overrides: Partial<
    Pick<TicketDependencies, "kind" | "linked" | "owns" | "search">
  > = {}
): Promise<ConversationTicket[]> {
  const deps = { ...ticketDependencies, ...overrides };
  const scope = requireWidgetContext(ctx.session?.auth.initiator);
  const open = (tickets: ConversationTicket[]) =>
    tickets.filter((ticket) =>
      ticket.kind === "feature"
        ? featureOpen(ticket)
        : ticket.kind !== "feedback" && !CLOSED_UNDONE.has(ticket.stateType)
    );
  const linked = open(await deps.linked(scope.conversationId, ctx.abortSignal));
  if (wanted && linked.some(({ kind }) => kind === wanted)) {
    return linked;
  }
  const seen = new Set(linked.map(({ identifier }) => identifier));
  const legacy = open(await legacyTickets(ctx, scope, deps));
  return [
    ...linked,
    ...legacy.filter(({ identifier }) => !seen.has(identifier)),
  ];
}

/**
 * A customer's report on one Foreman reply ("none" for the whole chat) lands
 * on the ticket already filed for that reply, so each reply is diagnosed on
 * its own ticket: one linked to the chat whose report names it, else the one
 * Acquisity filed for it before ENG-21100, which it names.
 */
async function feedbackTicket(
  scope: WidgetContext,
  report: NonNullable<WidgetTicketInput["feedback"]>,
  signal: AbortSignal,
  deps: Pick<TicketDependencies, "legacyFeedback" | "linked">
): Promise<ConversationTicket | undefined> {
  const feedback = (await deps.linked(scope.conversationId, signal)).filter(
    ({ kind }) => kind === "feedback"
  );
  const named = feedback.find(({ reported }) => reported === report.message);
  const earlier =
    !named && report.earlier
      ? await deps.legacyFeedback(
          report.earlier,
          scope.conversationId,
          report.message,
          signal
        )
      : null;
  // A ticket whose report never landed is taken up by the next report, which
  // writes it, so a failed write is repaired rather than filed again.
  return (
    named ?? earlier ?? feedback.find(({ reported }) => reported === undefined)
  );
}

/**
 * One widget ticket, as every entry point hands it over: a title and plain
 * body from the one drafting call, and what goes in its Support report.
 */
export interface WidgetTicketInput {
  /** The plain body, with no ids and no code block. */
  body: string;
  entry: WidgetEntry;
  /** A request for something the product does not do (ENG-22153): filed for Fixy's feature sweep, never classified. */
  feature?: true;
  /**
   * For a customer's Report a problem: the reply it is about ("none" for the
   * whole chat), and the ticket Acquisity filed for that reply before
   * ENG-21100, when it has one.
   */
  feedback?: { earlier?: string; message: string };
  /** The caller already knows this is a refund request, so no classifier decides it. */
  refund?: true;
  /** The Support report's sections after its verified scope: conversation, findings, evidence. */
  report: string[];
  /** Keys a reused ticket's follow-up comment when there is no run, so a retry adds nothing. */
  retryKey?: string;
  /** What the refund check reads beside the title. */
  summary: string;
  title: string;
}

/** The kind a filing is, before anything is read: a bug, a report on a reply, a feature request, or a refund or other case. */
const filingKind = async (
  input: WidgetTicketInput,
  refund: TicketDependencies["refund"],
  signal: AbortSignal
): Promise<TicketKind | "bug"> => {
  if (input.entry === "bug") {
    return "bug";
  }
  if (input.entry === "problem") {
    return "feedback";
  }
  if (input.feature) {
    return "feature";
  }
  if (input.refund) {
    return "refund";
  }
  // Only the ask itself: the body and report also carry earlier turns.
  const ask = { summary: input.summary, title: input.title };
  return (await refund(ask, signal)) ? "refund" : "case";
};

/** A follow-up comment on the chat's ticket of this kind, keyed so a retry adds nothing. */
async function addToTicket(
  ctx: ProviderContext,
  input: WidgetTicketInput,
  existing: ConversationTicket,
  kind: TicketKind | "bug",
  key: string | undefined,
  deps: TicketDependencies
): Promise<WidgetTicketReceipt> {
  // A retry taking up its own ticket, whose report never landed, has nothing new to say.
  const adopted = kind === "feedback" && existing.reported === undefined;
  if (key && !adopted) {
    await deps.followUp(
      // A report on a Foreman reply, or a feature request the sweep groups, only
      // adds to its ticket, whatever its state.
      kind === "feedback" || kind === "feature"
        ? { ...existing, stateType: "started" }
        : existing,
      withoutIds(input.body),
      key,
      ctx.abortSignal,
      FOLLOW_UP_INTRO[input.entry]
    );
  }
  return existingTicket(existing);
}

/** A new ticket of this kind, linked to the chat, with no ids in its title or body. */
async function createTicket(
  ctx: ProviderContext,
  input: WidgetTicketInput,
  kind: TicketKind | "bug",
  deps: TicketDependencies,
  log: { conversationId: string; runId: string | undefined }
): Promise<WidgetTicketReceipt | { error: string }> {
  const result = await deps.create(ctx, {
    body: withoutIds(formatCustomerReport(input.body)),
    kind,
    title: withoutIds(input.title),
  });
  const refusal = refusalOf(result);
  if (!result.ok || refusal) {
    logOpsEvent("widget.ticket.unfiled", { code: refusal, ...log });
    return { error: "Linear did not accept the ticket." };
  }
  try {
    return {
      existing: false,
      ...(kind === "feature" ? { feature: true as const } : {}),
      refund: kind === "refund",
      ...confirmedIssue(result.data),
    };
  } catch {
    return {
      error:
        "Linear accepted the request but did not return a confirmed ticket. Do not retry automatically.",
    };
  }
}

/** The chat's ticket this filing adds to, if it has one: per reply for feedback, per ask for a feature request, else per kind. */
async function existingFor(
  ctx: ProviderContext,
  scope: WidgetContext,
  input: WidgetTicketInput,
  kind: TicketKind | "bug",
  deps: TicketDependencies
): Promise<ConversationTicket | undefined> {
  if (kind === "feedback") {
    return input.feedback
      ? await feedbackTicket(scope, input.feedback, ctx.abortSignal, deps)
      : undefined;
  }
  if (kind === "feature") {
    return (await conversationTickets(ctx, "feature", deps)).find(
      (ticket) => ticket.kind === "feature" && sameAsk(ticket, input)
    );
  }
  return await conversationTicket(ctx, kind === "bug" ? "case" : kind, deps);
}

/**
 * File this verified conversation's ticket for this kind of work, or return
 * the one it already has. Every widget ticket is filed here: the
 * investigator's widget_file_ticket, the handoff and blocked replies, the bug
 * button, refunds and the customer's Report a problem. A chat with a bug and
 * a refund gets a ticket for each, both linked to the chat.
 */
export async function fileWidgetTicket(
  ctx: ProviderContext,
  input: WidgetTicketInput,
  overrides: Partial<TicketDependencies> = {}
): Promise<WidgetTicketResult> {
  const deps = { ...ticketDependencies, ...overrides };
  if (isLiveActive() && !overrides.readReceipt && !overrides.saveReceipt) {
    const { liveRunStore } = await import("./widget-live-store.js");
    const store = liveRunStore();
    deps.readReceipt = store.readTicket;
    deps.saveReceipt = store.saveTicket;
  }
  const scope = requireWidgetContext(ctx.session?.auth.initiator);
  // The active turn's auth changes on each run; the initiator may be an earlier run.
  const runId = z
    .uuid()
    .optional()
    .parse(ctx.session?.auth.current?.attributes?.widgetRunId);
  try {
    const saved =
      runId && !input.feature
        ? await deps.readReceipt(scope, runId, ctx.abortSignal)
        : null;
    // A run files once: a second ask of another kind files on the next message.
    // A feature request is outside that rule, so it never takes a fault's place
    // in a mixed turn; its own lookup keeps it to one report per ask.
    if (saved) {
      return saved;
    }
    // The ticket exists once Linear confirms it, so a failed receipt save
    // must not turn it into an unconfirmed outcome.
    const confirm = async (receipt: WidgetTicketReceipt) => {
      if (runId && !input.feature) {
        await deps
          .saveReceipt(scope, runId, receipt, ctx.abortSignal)
          .catch((error) => {
            if (ctx.abortSignal.aborted) {
              throw error;
            }
            logOpsEvent("widget.ticket.receipt_unsaved", {
              conversationId: scope.conversationId,
              runId,
            });
          });
      }
      return receipt;
    };
    if (isLiveActive()) {
      return await confirm(LIVE_TICKET);
    }
    const kind = await filingKind(input, deps.refund, ctx.abortSignal);
    const key = runId ?? input.retryKey;
    const report = (identifier: string) =>
      deps.report(
        identifier,
        supportReportContent(scope, input.entry, input.report, runId),
        {
          key: key ?? identifier,
          text: [`## Added ${new Date().toISOString()}`, ...input.report].join(
            "\n\n"
          ),
        },
        scope
      );
    const existing = await existingFor(ctx, scope, input, kind, deps);
    const outcome = existing
      ? await addToTicket(ctx, input, existing, kind, key, deps)
      : await createTicket(ctx, input, kind, deps, {
          conversationId: scope.conversationId,
          runId,
        });
    if ("error" in outcome) {
      return outcome;
    }
    // Without a run or retry key there is no fixed id, so a reused ticket gets nothing added.
    const confirmed = await confirm(outcome);
    const unsaved = (!existing || key) && !(await report(outcome.identifier));
    // A report on a Foreman reply is acknowledged only once its evidence is
    // stored; the customer's retry takes up this ticket and writes it.
    return unsaved && kind === "feedback"
      ? { error: "The report could not be saved." }
      : confirmed;
  } catch (error) {
    if (ctx.abortSignal.aborted) {
      throw error;
    }
    // A ticket may exist by now, so this is not counted as unfiled.
    logOpsEvent("widget.ticket.unconfirmed", {
      code: error instanceof ExecutorError ? error.code : "filing_failed",
      conversationId: scope.conversationId,
      runId,
    });
    return {
      error:
        "The ticket outcome could not be confirmed. Do not retry automatically.",
    };
  }
}

/** The investigator session's provider context, rebuilt from the verified scope under the app principal. */
export const appTicketContext = (
  scope: WidgetContext,
  signal: AbortSignal,
  runId?: string
): ProviderContext => {
  const initiator = widgetAuth(scope, runId);
  return {
    ...appProviderContext(signal),
    // Providers read only the session's auth; there is no session id or turn here.
    session: { auth: { current: initiator, initiator } },
  } as unknown as ProviderContext;
};

/** Filed from code, outside a session: a live re-run files nothing, as its ticket tool does. */
export const fileTicketFor = (
  scope: WidgetContext,
  input: WidgetTicketInput,
  signal: AbortSignal,
  runId?: string,
  deps: Partial<typeof ticketDependencies> = {}
): Promise<WidgetTicketResult | typeof LIVE_TICKET> =>
  fileWidgetTicket(appTicketContext(scope, signal, runId), input, deps);

const NOTE_MS = 5000;

/**
 * For a follow-up: the conversation's ticket, where it stands and the team's
 * closing comment, as server-owned notes for the writers and the
 * investigator (see `ticketNote`). Null with no ticket, on a teammate's run,
 * or when it cannot be read in time; a follow-up is answered without it
 * rather than late.
 */
export async function conversationTicketNote(
  scope: WidgetContext,
  signal: AbortSignal,
  deps = { note: ticketNote, tickets: conversationTickets }
): Promise<TicketNote | null> {
  if (scope.source !== "widget" || isLiveActive()) {
    return null;
  }
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(NOTE_MS)]);
  try {
    const tickets = await deps.tickets(
      appTicketContext(scope, bounded),
      undefined
    );
    const notes = await Promise.all(
      KIND_ORDER.flatMap((kind) => {
        // A case relabelled as a feature request still answers "any news?".
        const ticket =
          tickets.find((found) => found.kind === kind) ??
          (kind === "case"
            ? tickets.find((found) => found.kind === "feature")
            : undefined);
        return ticket ? [deps.note(ticket.identifier, bounded)] : [];
      })
    );
    const [first, second] = notes;
    const refund = tickets.some((found) => found.kind === "refund")
      ? { refund: true as const }
      : {};
    if (!(first && second)) {
      const only = first ?? second;
      return only ? { ...only, ...refund } : null;
    }
    // A chat with a product ticket and a refund hears about each by name.
    return {
      forInvestigator: `About the problem they reported: ${first.forInvestigator} About their refund request: ${second.forInvestigator}`,
      forWriters: `About the problem they reported: ${first.forWriters} About their refund request: ${second.forWriters}`,
      ...refund,
    };
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    return null;
  }
}
