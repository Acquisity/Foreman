import { randomUUID } from "node:crypto";
import { z } from "zod";
import { privateDatabase } from "./private-postgres.js";
import { parseFindings } from "./widget-findings.js";
import {
  type WidgetProgress,
  widgetProgressSchema,
} from "./widget-progress.js";
import {
  sameWidgetOwner,
  type WidgetContext,
  widgetContextSchema,
} from "./widget-scope.js";

/** A pending result stays readable for two hours, then the reference is dead. */
export const WIDGET_RESULT_WINDOW_MS = 2 * 60 * 60 * 1000;

export const widgetOutcomeSchema = z.object({
  // Help-center sources behind a knowledge-base lane answer, numbered to match
  // the [n] markers in `message`. Absent on investigation outcomes.
  citations: z
    .array(
      z.object({
        n: z.number().int().positive(),
        title: z.string(),
        url: z.string(),
      })
    )
    .optional(),
  decision: z.enum(["allow", "rewrite", "block"]),
  message: z.string().nullable(),
  reason: z.string(),
  status: z.enum(["completed", "failed"]),
});
export type WidgetOutcome = z.infer<typeof widgetOutcomeSchema>;

export const widgetRunSchema = z.object({
  completed_at: z.coerce.date().nullable(),
  created_at: z.coerce.date(),
  decision: z.string().nullable(),
  findings: z.unknown().nullable(),
  id: z.uuid(),
  outcome: widgetOutcomeSchema.nullable(),
  progress: widgetProgressSchema.nullish(),
  question: z.string(),
  recording_requested: z.boolean().optional(),
  scope: widgetContextSchema,
  session_id: z.string().nullable(),
  stream_index: z.number().int().nonnegative(),
});
export type WidgetRun = z.infer<typeof widgetRunSchema>;

/** Server-owned confirmation, kept in the existing findings JSON until the run finishes. */
export const widgetTicketReceiptSchema = z.union([
  z.object({
    existing: z.boolean(),
    feature: z.literal(true).optional(),
    identifier: z.string().regex(/^ENG-\d+$/u),
    refund: z.boolean(),
    url: z.string().url().max(500),
  }),
  z.object({
    identifier: z.literal("ENG-0"),
    live: z.literal("simulated: nothing was filed"),
    simulated: z.literal(true),
    url: z.literal(
      "https://linear.app/acquisity/issue/ENG-0/simulated-live-ticket"
    ),
  }),
]);
export type WidgetTicketReceipt = z.infer<typeof widgetTicketReceiptSchema>;

export const ticketReceipt = (
  findings: unknown
): WidgetTicketReceipt | null => {
  const parsed = z
    .object({ ticketReceipt: widgetTicketReceiptSchema })
    .safeParse(findings);
  return parsed.success ? parsed.data.ticketReceipt : null;
};

export async function readWidgetTicketReceipt(
  scope: WidgetContext,
  id: string,
  signal?: AbortSignal
) {
  const run = await readWidgetRun(id, signal);
  assertWidgetRunOwner(run, scope);
  if (run.scope.source !== scope.source) {
    throw new Error("Investigation source mismatch.");
  }
  return ticketReceipt(run.findings);
}

export async function saveWidgetTicketReceipt(
  scope: WidgetContext,
  id: string,
  receipt: WidgetTicketReceipt,
  signal?: AbortSignal
) {
  const rows = await privateDatabase(15_000, signal).query(
    `UPDATE widget_support_runs SET findings = jsonb_set(COALESCE(findings, '{}'::jsonb), '{ticketReceipt}', $4::jsonb)
     WHERE id = $1 AND organization_id = $2 AND conversation_id = $3 AND scope->>'source' = $5
       AND completed_at IS NULL RETURNING id`,
    [
      z.uuid().parse(id),
      scope.organizationId,
      scope.conversationId,
      JSON.stringify(widgetTicketReceiptSchema.parse(receipt)),
      scope.source,
    ]
  );
  if (rows.length !== 1) {
    throw new Error("Ticket confirmation could not be saved for this run.");
  }
}

export function assertWidgetRunOwner(
  run: WidgetRun,
  scope: WidgetContext,
  now = Date.now()
) {
  if (
    !sameWidgetOwner(run.scope, scope) ||
    now >= run.created_at.getTime() + WIDGET_RESULT_WINDOW_MS
  ) {
    throw new Error("Investigation unavailable for this conversation.");
  }
}

/** The scope the conversation's most recent run was verified under, for drift checks. */
export async function latestWidgetScope(
  scope: WidgetContext
): Promise<WidgetContext | null> {
  const rows = await privateDatabase().query(
    `SELECT scope FROM widget_support_runs WHERE organization_id = $1 AND conversation_id = $2
     ORDER BY created_at DESC LIMIT 1`,
    [scope.organizationId, scope.conversationId]
  );
  return rows.length ? widgetContextSchema.parse(rows[0].scope) : null;
}

/**
 * Whether any earlier customer run of this conversation filed or reused its
 * ticket: a run whose findings carry one, or a reply that filed it in place of
 * a handoff (today's reason, or the after-hours one before ENG-20301). Read
 * from Foreman's own runs, so it outlasts the history the app sends.
 */
export async function conversationWasFiled(
  scope: Pick<WidgetContext, "conversationId" | "organizationId">,
  signal?: AbortSignal
): Promise<boolean> {
  const rows = await privateDatabase(5000, signal).query(
    `SELECT 1 FROM widget_support_runs
     WHERE organization_id = $1 AND conversation_id = $2
       AND scope->>'source' IS DISTINCT FROM 'inbox'
       AND (findings ? 'ticket' OR outcome->>'reason' LIKE 'ticket_instead_of_handoff%'
         OR outcome->>'reason' LIKE 'after_hours_ticket%')
     LIMIT 1`,
    [scope.organizationId, scope.conversationId]
  );
  return rows.length > 0;
}

const RECENT_TURNS = 4;

/**
 * The earlier turns of this run's conversation, oldest first, rebuilt from the
 * runs themselves: each holds the customer's message and the reply that went
 * out. The reply is often written in a later request than the one that started
 * the run, so the conversation is read here rather than carried from the client.
 * Turns that were blocked have no reply and contribute only the question.
 * A teammate's inbox run is never a turn: its instruction is team-only.
 */
export async function recentWidgetTurns(
  run: Pick<WidgetRun, "created_at" | "id" | "scope">
): Promise<{ role: "customer" | "assistant"; text: string }[]> {
  const rows = await privateDatabase().query(
    `SELECT question, outcome FROM widget_support_runs
     WHERE organization_id = $1 AND conversation_id = $2 AND id <> $3 AND created_at < $4
       AND scope->>'source' IS DISTINCT FROM 'inbox'
     ORDER BY created_at DESC LIMIT ${RECENT_TURNS}`,
    [run.scope.organizationId, run.scope.conversationId, run.id, run.created_at]
  );
  return rows.reverse().flatMap((row) => {
    const reply = widgetOutcomeSchema.nullable().safeParse(row.outcome);
    const message = reply.success ? reply.data?.message : null;
    return [
      { role: "customer" as const, text: String(row.question) },
      ...(message ? [{ role: "assistant" as const, text: message }] : []),
    ];
  });
}

const TEAM_TURN_CHARS = 2000;
const cutTeamTurn = (text: string) =>
  text.length > TEAM_TURN_CHARS
    ? `${text.slice(0, TEAM_TURN_CHARS)} [message cut here]`
    : text;

/**
 * The earlier teammate and Foreman exchange on this conversation, oldest first:
 * each inbox run's question and the report from its findings. Read only for a
 * teammate's own run, so a team-only instruction never reaches a customer lane.
 * A run with no report contributes only the question.
 */
export async function recentInboxTurns(
  run: Pick<WidgetRun, "created_at" | "id" | "scope">
): Promise<{ role: "teammate" | "foreman"; text: string }[]> {
  const rows = await privateDatabase().query(
    `SELECT question, findings FROM widget_support_runs
     WHERE organization_id = $1 AND conversation_id = $2 AND id <> $3 AND created_at < $4
       AND scope->>'source' = 'inbox'
     ORDER BY created_at DESC LIMIT ${RECENT_TURNS}`,
    [run.scope.organizationId, run.scope.conversationId, run.id, run.created_at]
  );
  return rows.reverse().flatMap((row) => {
    const report = parseFindings(row.findings)?.report;
    return [
      { role: "teammate" as const, text: cutTeamTurn(String(row.question)) },
      ...(report ? [{ role: "foreman" as const, text: report }] : []),
    ];
  });
}

/** SQL uniqueness, not a process-local lock, arbitrates overlapping HTTP requests. */
export async function claimWidgetRun(
  scope: WidgetContext,
  requestKey: string,
  question: string,
  retry = true
): Promise<{ busy?: boolean; fresh: boolean; run: WidgetRun }> {
  const db = privateDatabase();
  const inserted = await db.query(
    `INSERT INTO widget_support_runs (id, organization_id, conversation_id, request_key, question, scope)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT DO NOTHING RETURNING *`,
    [
      randomUUID(),
      scope.organizationId,
      scope.conversationId,
      requestKey,
      question,
      // The run's own request reads the Help Centre view, and the endpoint list
      // stays on the session stamp, so stored rows keep the shape every reader
      // of this column has (ENG-20296).
      JSON.stringify({ ...scope, endpoints: undefined, helpCenter: undefined }),
    ]
  );
  if (inserted.length) {
    return { fresh: true, run: widgetRunSchema.parse(inserted[0]) };
  }
  const rows = await db.query(
    `SELECT * FROM widget_support_runs WHERE organization_id = $1 AND conversation_id = $2
     AND scope->>'source' = $4
     AND (request_key = $3 OR completed_at IS NULL) ORDER BY (request_key = $3) DESC LIMIT 1`,
    [scope.organizationId, scope.conversationId, requestKey, scope.source]
  );
  if (!rows.length) {
    if (retry) {
      return claimWidgetRun(scope, requestKey, question, false);
    }
    throw new Error("Investigation run could not be claimed.");
  }
  const run = widgetRunSchema.parse(rows[0]);
  assertWidgetRunOwner(run, scope);
  // Another message's run is still open. Its answer belongs to that message, so
  // this caller is told to wait and claim again, never handed the same reply.
  return { busy: rows[0].request_key !== requestKey, fresh: false, run };
}

export async function readWidgetRun(
  id: string,
  signal?: AbortSignal
): Promise<WidgetRun> {
  const rows = await privateDatabase(15_000, signal).query(
    "SELECT * FROM widget_support_runs WHERE id = $1",
    [z.uuid().parse(id)]
  );
  return widgetRunSchema.parse(rows[0]);
}

/** The stream index marks where this turn starts, so recovery on a multi-turn session never replays an older completion. */
export async function attachWidgetRun(
  id: string,
  sessionId: string,
  streamIndex: number
) {
  const rows = await privateDatabase().query(
    `UPDATE widget_support_runs SET session_id = $2, stream_index = $3
     WHERE id = $1 AND (session_id IS NULL OR session_id = $2) RETURNING id`,
    [id, sessionId, streamIndex]
  );
  if (rows.length !== 1) {
    throw new Error("Investigation session ownership mismatch.");
  }
}

/**
 * How long a finish claim holds. Longer than the slowest finish seen (about
 * 100s of model calls), shorter than the web app's 4-minute poll cap, so a
 * finisher that died is taken over while the customer is still waiting.
 */
export const FINISH_CLAIM_SECONDS = 150;

/**
 * Only one caller finishes a run. The background watcher and the result poll
 * both see the investigation end, and each ran the full extract, gate and
 * compose: double the model spend, and two verdicts that could disagree. SQL
 * picks the winner; the loser reports pending and the next poll reads the
 * saved outcome. A stale claim is retaken, so a dead finisher still recovers.
 */
export async function claimWidgetFinish(id: string): Promise<boolean> {
  const rows = await privateDatabase().query(
    `UPDATE widget_support_runs SET finishing_at = now()
     WHERE id = $1 AND completed_at IS NULL AND (finishing_at IS NULL
       OR finishing_at < now() - interval '${FINISH_CLAIM_SECONDS} seconds') RETURNING id`,
    [id]
  );
  return rows.length === 1;
}

/** Terminal result is immutable. Replayed terminal events cannot overwrite another outcome. */
export async function completeWidgetRun(
  id: string,
  outcome: WidgetOutcome,
  findings: unknown,
  sessionId: string
) {
  await privateDatabase().query(
    `UPDATE widget_support_runs SET outcome = $2::jsonb, findings = $3::jsonb, decision = $4,
       completed_at = now(), session_id = COALESCE(session_id, $5)
     WHERE id = $1 AND completed_at IS NULL AND (session_id IS NULL OR session_id = $5)`,
    [
      id,
      JSON.stringify(outcome),
      JSON.stringify(findings),
      outcome.decision,
      sessionId,
    ]
  );
  const run = await readWidgetRun(id);
  if (run.session_id !== sessionId) {
    throw new Error("Investigation session ownership mismatch.");
  }
  return run;
}

/**
 * A run claimed but never given a session: the process died between the claim
 * and the attach or the front-door reply. Nothing will ever finish it, and it
 * holds the conversation's one open run, so once it is past the deadline it is
 * settled here. The fence leaves a run that got a session or an outcome alone.
 */
export async function expireSessionlessWidgetRun(
  id: string,
  outcome: WidgetOutcome,
  findings: unknown,
  olderThanMs: number
): Promise<boolean> {
  const rows = await privateDatabase().query(
    `UPDATE widget_support_runs SET outcome = $2::jsonb, findings = $3::jsonb, decision = $4,
       completed_at = now()
     WHERE id = $1 AND session_id IS NULL AND completed_at IS NULL
       AND created_at < now() - make_interval(secs => $5::double precision / 1000) RETURNING id`,
    [
      id,
      JSON.stringify(outcome),
      JSON.stringify(findings),
      outcome.decision,
      olderThanMs,
    ]
  );
  return rows.length === 1;
}

/**
 * The same settlement for every dead claim of one conversation and source,
 * before a new message claims its run. It runs ahead of the claim because the
 * claim refuses a run older than the result window, and a dead claim that old
 * would otherwise hold the conversation's open run for good.
 */
export async function expireSessionlessWidgetRuns(
  scope: WidgetContext,
  outcome: WidgetOutcome,
  findings: unknown,
  olderThanMs: number
): Promise<string[]> {
  const rows = await privateDatabase().query(
    `UPDATE widget_support_runs SET outcome = $4::jsonb, findings = $5::jsonb, decision = $6,
       completed_at = now()
     WHERE organization_id = $1 AND conversation_id = $2 AND scope->>'source' = $3
       AND session_id IS NULL AND completed_at IS NULL
       AND created_at < now() - make_interval(secs => $7::double precision / 1000) RETURNING id`,
    [
      scope.organizationId,
      scope.conversationId,
      scope.source,
      JSON.stringify(outcome),
      JSON.stringify(findings),
      outcome.decision,
      olderThanMs,
    ]
  );
  return rows.map((row) => String(row.id));
}

/** The customer reported a bug: the app offers a screen recording next to this run's reply. */
export async function requestWidgetRecording(id: string) {
  await privateDatabase().query(
    "UPDATE widget_support_runs SET recording_requested = true WHERE id = $1",
    [id]
  );
}

/**
 * An owner's toggled refund (ENG-21231), kept on the pending findings beside
 * the ticket receipt so the finish can hand an unfiled refund to Fixy. The
 * finish's own findings replace it.
 */
export async function markWidgetRefund(id: string) {
  await privateDatabase().query(
    `UPDATE widget_support_runs SET findings = jsonb_set(COALESCE(findings, '{}'::jsonb), '{refundAsked}', 'true'::jsonb)
     WHERE id = $1 AND completed_at IS NULL`,
    [id]
  );
}

export const refundAsked = (findings: unknown) =>
  z.object({ refundAsked: z.literal(true) }).safeParse(findings).success;

/** Stopped by the customer. A finish that lands later finds the run settled and changes nothing. */
export async function cancelWidgetRun(id: string) {
  const outcome: WidgetOutcome = {
    decision: "block",
    message: null,
    reason: "cancelled",
    status: "failed",
  };
  await privateDatabase().query(
    `UPDATE widget_support_runs SET outcome = $2::jsonb, decision = 'block', completed_at = now()
     WHERE id = $1 AND completed_at IS NULL`,
    [id, JSON.stringify(outcome)]
  );
}

/** Replayed readers cannot move progress backwards or change a settled run. */
export async function saveWidgetProgress(
  id: string,
  sessionId: string,
  progress: WidgetProgress
) {
  await privateDatabase(1500).query(
    `UPDATE widget_support_runs SET progress = CASE WHEN $5 = 'preparing' AND progress IS NOT NULL
       THEN jsonb_set(progress, '{stage}', '"preparing"'::jsonb) ELSE $3::jsonb END
     WHERE id = $1 AND session_id = $2 AND completed_at IS NULL
       AND (progress IS NULL OR (progress->>'stage' <> 'preparing'
         AND ((progress->>'sequence')::bigint < $4 OR $5 = 'preparing')))`,
    [
      id,
      sessionId,
      JSON.stringify(widgetProgressSchema.parse(progress)),
      progress.sequence,
      progress.stage,
    ]
  );
}
