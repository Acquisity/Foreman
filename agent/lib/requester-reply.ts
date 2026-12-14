import {
  callLinearGraphQL,
  type LinearApiOptions,
  type LinearChannelCredentials,
} from "eve/channels/linear";
import { z } from "zod";
import { fixyLabelled, fixyWorking } from "./fixy-handoff.js";
import {
  decideFollowUp,
  type FollowUpInput,
  type FollowUpOutcome,
  RELAY_HEADER,
  SLACK_PROMPT,
  saidReplies,
} from "./follow-up-decisions.js";
import { askFromName, isTriageIntakeAsk } from "./linear-context.js";
import { migrationFiledReport } from "./migration-ticket-scope.js";
import { withoutReporterUpdates } from "./reporter-updates/copy.js";
import {
  isSupportChatLink,
  isWidgetTicketBody,
  linkedConversation,
  REPORT_WAITS_MS,
  readUntilReport,
  SUPPORT_REPORT_TITLE,
  WIDGET_FEEDBACK_PROJECT_ID,
} from "./widget-support-report.js";
import { isWidgetFiledDescription } from "./widget-ticket-marker.js";

/**
 * Replies to the requester in their Slack thread, as Foreman.
 *
 * @remarks
 * The Asks receiver roots every intake ticket's Slack conversation in one
 * anchor comment ("Slack thread connected in …") and forwards replies under
 * it to the thread, named after the comment's author. Posting with Foreman's
 * own Linear app token makes that author Acquisity Foreman rather than the
 * person whose key backs the shared Linear connection.
 *
 * One reply per requester message: when Foreman already spoke last under the
 * anchor, a second post is refused, so a late result cannot add a recap. A
 * new requester reply opens the next one only when Jev says it needs an
 * answer: every Slack reply wakes Foreman, and a bare mention, a thanks, or a
 * remark that asks nothing must not earn another message in the thread.
 */
// The Acquisity support inbox roots its notes the same way, in "Support
// conversation connected in …", and imports Foreman's reply as a team note.
export const SLACK_ANCHOR_PATTERN = /^Slack thread connected in /u;
// The receiver's prompt into the session, and its copy under the anchor.
const SLACK_REPLY_PROMPT = /^\*\*[^*\n]{1,100}\*\* replied in Slack\.$/u;
const SLACK_REPLY_COPY =
  /^[^\n]{0,300}?\*\*[^*\n]{1,100}\*\* replied in Slack:/u;

/** Whether the trigger is the receiver's relay of a Slack reply, judged from that comment alone. */
const isSlackRelay = (
  comments: readonly ThreadComment[],
  trigger: { commentId: string; prompted: boolean }
): boolean => {
  const source = comments.find((c) => c.id === trigger.commentId);
  if (!source) {
    return false;
  }
  if (trigger.prompted) {
    return SLACK_REPLY_PROMPT.test(source.body.trim());
  }
  // A copy under the anchor, or the top-level copy that tags Foreman.
  const anchor = comments.find((c) => c.id === source.parentId);
  return (
    SLACK_REPLY_COPY.test(source.body) &&
    (source.parentId === null ||
      Boolean(anchor && SLACK_ANCHOR_PATTERN.test(anchor.body)))
  );
};
const ANCHOR_PATTERN = /^(?:Slack thread|Support conversation) connected in /u;

export interface ThreadComment {
  body: string;
  createdAt: string;
  id: string;
  parentId: string | null;
  userId: string | null;
}

export type ReplyPlan =
  | { anchorId: string; followUp: FollowUpInput | null; ok: true }
  | { error: string; ok: false };

export function planReply(
  comments: readonly ThreadComment[],
  foremanUserId: string
): ReplyPlan {
  const byTime = (a: ThreadComment, b: ThreadComment) =>
    a.createdAt.localeCompare(b.createdAt);
  const anchors = comments
    .filter((c) => c.parentId === null && ANCHOR_PATTERN.test(c.body.trim()))
    .sort(byTime);
  const lastIn = (anchorId: string) =>
    comments
      .filter((c) => c.parentId === anchorId)
      .sort(byTime)
      .at(-1);
  // One issue can carry a Slack thread and several support conversations.
  // The reply belongs to the one whose newest message is still unanswered;
  // with none waiting, the earliest anchor is the intake's own.
  const waiting = anchors
    .map((a) => ({ anchor: a, last: lastIn(a.id) }))
    .filter(({ last }) => last && last.userId !== foremanUserId)
    .sort((a, b) => byTime(a.last as ThreadComment, b.last as ThreadComment))
    .at(-1)?.anchor;
  const anchor = waiting ?? anchors.at(0);
  if (!anchor) {
    return {
      error:
        "This issue has no requester thread (no 'Slack thread connected in' or 'Support conversation connected in' comment), so there is nobody to reply to there.",
      ok: false,
    };
  }
  const thread = comments.filter((c) => c.parentId === anchor.id).sort(byTime);
  if (thread.at(-1)?.userId === foremanUserId) {
    return {
      error:
        "Foreman already replied and the requester has not answered since. Do not post again; put anything new in the investigation document.",
      ok: false,
    };
  }
  const lastReply = thread.map((c) => c.userId).lastIndexOf(foremanUserId);
  const followUp =
    lastReply === -1
      ? null
      : {
          lastReply: thread[lastReply]?.body ?? "",
          replies: thread.slice(lastReply + 1).map((c) => c.body),
        };
  return { anchorId: anchor.id, followUp, ok: true };
}

const FIXY_ANSWERS =
  "Fixy is working this ticket and answers the requester in the Slack thread itself. Post nothing to the requester: no Slack reply, no ticket comment. End the session with one short line.";

/** What the tool tells Foreman when Jev says a follow-up needs no message. */
const SKIP_REASON =
  "Their reply needs nothing from Foreman. Post nothing: no Slack reply, no ticket comment, no document change. End the session with one short line.";

/** Jev down or slow: answering a person beats leaving them unanswered. */
async function followUpOutcome(
  followUp: FollowUpInput,
  signal?: AbortSignal
): Promise<FollowUpOutcome> {
  try {
    return await decideFollowUp(followUp, { signal });
  } catch {
    signal?.throwIfAborted();
    return "respond";
  }
}

const THREAD_QUERY = `query RequesterThread($id: String!) {
  viewer { id displayName url }
  issue(id: $id) {
    id
    identifier
    project { id }
    labels(first: 100) { nodes { name } }
    state { type name }
  }
}`;

const COMMENTS_QUERY = `query IssueComments($id: String!, $after: String) {
  issue(id: $id) {
    comments(first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { id body createdAt updatedAt parent { id } user { id name } }
    }
  }
}`;

/** 1,000 comments is far past any real intake thread. */
const COMMENT_PAGES = 10;

/** One Linear GraphQL request on the caller's own transport and deadline. */
export type LinearRequest = <T>(
  query: string,
  queryName: string,
  variables: NonNullable<Parameters<typeof callLinearGraphQL>[0]["variables"]>
) => Promise<T>;

export interface IssueComment extends ThreadComment {
  updatedAt?: string;
  userName: string | null;
}

const commentsResponseSchema = z.object({
  issue: z
    .object({
      comments: z.object({
        nodes: z.array(
          z.object({
            body: z.string(),
            createdAt: z.string(),
            id: z.string(),
            parent: z.object({ id: z.string() }).nullable(),
            updatedAt: z.string().optional(),
            user: z.object({ id: z.string(), name: z.string() }).nullable(),
          })
        ),
        pageInfo: z.object({
          endCursor: z.string().nullable(),
          hasNextPage: z.boolean(),
        }),
      }),
    })
    .nullable(),
});
type CommentsResponse = z.infer<typeof commentsResponseSchema>;

/**
 * Every comment on the issue, read page by page in order. Past the page bound
 * the latest replies may be missing, so it refuses rather than return a part.
 */
export function readAllComments(
  issue: string,
  request: LinearRequest
): Promise<IssueComment[]> {
  const page = async (
    after: string | null,
    number: number
  ): Promise<IssueComment[]> => {
    const data = commentsResponseSchema.parse(
      await request<CommentsResponse>(COMMENTS_QUERY, "IssueComments", {
        after,
        id: issue,
      })
    );
    if (!data.issue) {
      throw new Error(`Issue ${issue} was not found.`);
    }
    const { nodes, pageInfo } = data.issue.comments;
    const comments = nodes.map((c) => ({
      body: c.body,
      createdAt: c.createdAt,
      ...(c.updatedAt ? { updatedAt: c.updatedAt } : {}),
      id: c.id,
      parentId: c.parent?.id ?? null,
      userId: c.user?.id ?? null,
      userName: c.user?.name ?? null,
    }));
    if (!pageInfo.hasNextPage) {
      return comments;
    }
    assertThreadComplete(issue, number >= COMMENT_PAGES);
    if (!pageInfo.endCursor) {
      throw new Error(
        `${issue} has more comments but no continuation cursor, so the thread state cannot be checked.`
      );
    }
    return [...comments, ...(await page(pageInfo.endCursor, number + 1))];
  };
  return page(null, 1);
}

const ASK_FROM_QUERY = `query AskFrom($id: String!) {
  issue(id: $id) {
    description
    project { id }
    attachments(first: 50) { nodes { title url } }
    documents(first: 1, filter: { title: { eq: "${SUPPORT_REPORT_TITLE}" } }) { nodes { title content } }
  }
}`;

// A workspace line holds a 500-character name, each character escaped to at most four, and its slug.
const VERIFIED_SCOPE =
  /## Verified scope\n\n((?:[-*] [^\n]{1,2500}\n?){1,10})/u;

const REPORT_CONVERSATION = /^- Support conversation: ([0-9a-f-]{36})$/mu;

/**
 * The verified scope lines from a widget ticket's Support report, which since
 * ENG-21100 hold the workspace id the description no longer carries. Only a
 * ticket linked to a support chat has one.
 */
export const supportReportScope = (
  attachments: { title: string; url: string }[],
  documents: { content: string | null; title: string }[]
): string | null => {
  const chats = new Set(
    attachments
      .filter(isSupportChatLink)
      .map(({ url }) => linkedConversation(url))
  );
  const report = documents.find(({ title }) => title === SUPPORT_REPORT_TITLE);
  const lines = VERIFIED_SCOPE.exec(report?.content ?? "")?.[1]
    ?.trim()
    .replaceAll(/^\* /gmu, "- ");
  // The report's conversation must be the chat Foreman linked the ticket to.
  const conversation = REPORT_CONVERSATION.exec(lines ?? "")?.[1];
  return lines && conversation && chats.has(conversation) ? lines : null;
};

interface AskFromIssue {
  attachments: { nodes: { title: string; url: string }[] };
  description: string | null;
  documents: { nodes: { content: string | null; title: string }[] };
  project: { id: string } | null;
}

/**
 * The intake requester from the issue's 'Ask from <name>' attachment, or null,
 * and whether the ticket is a triage intake ticket: its 'Ask from' link points
 * at a triage ask channel, Foreman linked it to a support chat, or the widget or
 * file_migration_ticket filed it; and a widget ticket's verified scope.
 */
export async function readAskFrom(
  issue: string,
  credentials: LinearChannelCredentials,
  api?: LinearApiOptions,
  waits: number[] = REPORT_WAITS_MS
): Promise<{
  requester: string | null;
  supportScope: string | null;
  triageIntake: boolean;
}> {
  const read = async () =>
    (
      await callLinearGraphQL<{ issue: AskFromIssue | null }>({
        api,
        credentials,
        query: ASK_FROM_QUERY,
        queryName: "AskFrom",
        variables: { id: issue },
      })
    ).issue;
  const found = await readUntilReport(
    read,
    (answer) =>
      !isWidgetTicketBody(answer?.description ?? null) ||
      (answer?.attachments.nodes.some(isSupportChatLink) === true &&
        answer.documents.nodes.length > 0),
    waits
  );
  const attachments = found?.attachments.nodes ?? [];
  const description = found?.description ?? null;
  // A ticket file_migration_ticket filed is delegated as it is created, so
  // its session can open before Linear has added the 'Ask from' link; its
  // server-written Slack scope block names the reporter and channel already.
  const migration = migrationFiledReport(description);
  // A customer's report on a Foreman reply is linked to the chat too, but it
  // runs the widget-feedback route, not triage intake.
  const widgetCase =
    attachments.some(isSupportChatLink) &&
    found?.project?.id !== WIDGET_FEEDBACK_PROJECT_ID;
  return {
    requester:
      askFromName(attachments.map((node) => node.title)) ??
      migration?.reporter ??
      null,
    supportScope: supportReportScope(attachments, found?.documents.nodes ?? []),
    // A widget ticket is linked to its support chat; older ones end their
    // description with the scope block instead.
    triageIntake:
      isTriageIntakeAsk(attachments) ||
      widgetCase ||
      isWidgetFiledDescription(description) ||
      migration !== null,
  };
}

const REPLY_MUTATION = `mutation RequesterReply($input: CommentCreateInput!) {
  commentCreate(input: $input) { success comment { id url } }
}`;

interface ThreadResponse {
  issue: {
    id: string;
    identifier: string;
    labels: { nodes: { name: string }[] };
    project: { id: string } | null;
    state: { name: string; type: string };
  } | null;
  viewer: ForemanUser;
}

interface ReplyResponse {
  commentCreate: {
    comment: { id: string; url: string } | null;
    success: boolean;
  };
}

export type ReplyResult =
  | { commentId: string; posted: true; url: string }
  | {
      outcome: "fixy" | "skip";
      posted: false;
      reason: string;
    };

/**
 * The ids of every comment on the issue, so decide_triage can check that a
 * comment link given as change evidence names a comment this ticket carries.
 */
export async function ticketCommentIds(
  issue: string,
  accessToken: string
): Promise<string[]> {
  const api: LinearApiOptions = {
    fetch: (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }),
  };
  const comments = await readAllComments(issue, (query, queryName, variables) =>
    callLinearGraphQL({
      api,
      credentials: { accessToken },
      query,
      queryName,
      variables,
    })
  );
  return comments.map((comment) => comment.id);
}

/** Foreman's own Linear app user, as the thread read's viewer. */
export interface ForemanUser {
  displayName: string;
  id: string;
  url: string;
}

async function readThread(
  issue: string,
  credentials: LinearChannelCredentials
): Promise<{
  comments: ThreadComment[];
  fixyDone: boolean;
  fixyOwned: boolean;
  foreman: ForemanUser;
  issueId: string;
  plan: ReplyPlan;
  widgetFeedback: boolean;
}> {
  const api: LinearApiOptions = {
    fetch: (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }),
  };
  const thread = await callLinearGraphQL<ThreadResponse>({
    api,
    credentials,
    query: THREAD_QUERY,
    queryName: "RequesterThread",
    variables: { id: issue },
  });
  if (!thread.issue) {
    throw new Error(`Issue ${issue} was not found.`);
  }
  // The whole history, up to the page bound; past it the latest reply may be
  // missing, so the read refuses rather than risk a second message.
  const comments = withoutReporterUpdates(
    await readAllComments(issue, (query, queryName, variables) =>
      callLinearGraphQL({ api, credentials, query, queryName, variables })
    ),
    thread.viewer.id,
    thread.issue.identifier
  );
  return {
    comments,
    fixyDone: fixyLabelled(thread.issue) && !fixyWorking(thread.issue),
    fixyOwned: fixyWorking(thread.issue),
    foreman: thread.viewer,
    issueId: thread.issue.id,
    plan: planReply(comments, thread.viewer.id),
    widgetFeedback: thread.issue.project?.id === WIDGET_FEEDBACK_PROJECT_ID,
  };
}

/**
 * What a relayed Slack reply needs from Foreman, whether it opened a session
 * or was prompted into the ticket's existing one, decided
 * before the model runs so a skip costs one read and one Jev call instead of
 * a full turn. A person writing to Foreman directly is judged in full only on
 * a chat widget ticket (ENG-14674); on every other ticket only a status move
 * is returned (ENG-16055), and anything else returns null.
 */
export async function relayedFollowUpOutcome(
  issue: string,
  trigger: { commentId: string; prompted: boolean },
  credentials: LinearChannelCredentials,
  signal?: AbortSignal,
  decide: (followUp: FollowUpInput) => Promise<FollowUpOutcome> = (followUp) =>
    decideFollowUp(followUp, { signal })
): Promise<FollowUpOutcome | "fixy" | null> {
  return judgeFollowUp(await readThread(issue, credentials), trigger, decide);
}

/**
 * Judges the follow-up a trigger names. A person writing to Foreman directly
 * on an ordinary ticket is acted on only when the whole ask is a status move
 * (ENG-16055); anything else there runs as a normal session, as before.
 */
export async function judgeFollowUp(
  thread: {
    comments: readonly ThreadComment[];
    fixyDone?: boolean;
    fixyOwned?: boolean;
    foreman: ForemanUser;
    plan: ReplyPlan;
    widgetFeedback: boolean;
  },
  trigger: { commentId: string; prompted: boolean },
  decide: (followUp: FollowUpInput) => Promise<FollowUpOutcome>
): Promise<FollowUpOutcome | "fixy" | null> {
  const { comments, foreman, plan, widgetFeedback } = thread;
  // Fixy's Linear bot wakes Fixy's run with every Slack reply on a ticket it
  // is still working, so Foreman answering too would speak for Fixy
  // (ENG-19547). Once Fixy's part is over, Foreman answers (ENG-19978).
  if (thread.fixyOwned && isSlackRelay(comments, trigger)) {
    return "fixy";
  }
  const relayed = trigger.prompted
    ? promptedFollowUp(comments, plan, trigger.commentId)
    : relayedFollowUp(comments, plan, trigger.commentId);
  const followUp = relayed ?? directFollowUp(comments, foreman, trigger);
  if (followUp === null) {
    return null;
  }
  const outcome = await decide(followUp);
  if (!(relayed || widgetFeedback)) {
    return outcome === "status" ? outcome : null;
  }
  // Before Foreman has spoken there is nothing a reply could leave settled,
  // so only a status move is acted on; anything else runs as before.
  if (followUp.lastReply === "" && outcome === "skip") {
    return null;
  }
  // Once Fixy's part is over, the answer comes from Fixy's closing comment,
  // not Foreman's earlier reply, and no state moves: Fixy owns the ticket's
  // state (ENG-19978).
  if (thread.fixyDone && (outcome === "restate" || outcome === "status")) {
    return "respond";
  }
  // A restatement needs an answer to restate, and a widget-feedback playbook
  // never replies to the requester.
  return outcome === "restate" && (followUp.lastReply === "" || widgetFeedback)
    ? "respond"
    : outcome;
}

/**
 * The follow-up to judge when a relayed Slack reply opened the session.
 * Before Foreman has replied, lastReply is empty and every reply under the
 * anchor is judged, so a close-out that lands first is still seen.
 */
export function relayedFollowUp(
  comments: readonly ThreadComment[],
  plan: ReplyPlan,
  commentId: string
): FollowUpInput | null {
  if (!plan.ok) {
    return null;
  }
  const followUp = plan.followUp ?? {
    lastReply: "",
    replies: comments
      .filter((c) => c.parentId === plan.anchorId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((c) => c.body),
  };
  const said = (body: string) => body.replace(RELAY_HEADER, "").trim();
  const trigger = comments.find((c) => c.id === commentId);
  // The receiver writes the copy under the anchor first; until it is there,
  // the thread does not include this reply and must not be judged without it.
  return trigger &&
    RELAY_HEADER.test(trigger.body) &&
    followUp.replies.some((r) => said(r) === said(trigger.body))
    ? followUp
    : null;
}

/**
 * The follow-up to judge when the receiver prompted the ticket's Foreman
 * session. Replies that arrived before the session's previous prompt were
 * already judged or handled, so they go to Jev as context only; judging them
 * again let one old question wake every later reply in a burst (ENG-14396).
 */
export function promptedFollowUp(
  comments: readonly ThreadComment[],
  plan: ReplyPlan,
  promptId: string
): FollowUpInput | null {
  const prompt = comments.find((c) => c.id === promptId);
  if (!(plan.ok && prompt && SLACK_PROMPT.test(prompt.body.trim()))) {
    return null;
  }
  const handledAt = comments
    .filter(
      (c) =>
        c.parentId === prompt.parentId &&
        c.id !== prompt.id &&
        c.createdAt < prompt.createdAt &&
        SLACK_PROMPT.test(c.body.trim())
    )
    .map((c) => c.createdAt)
    .sort()
    .at(-1);
  const thread = comments
    .filter((c) => c.parentId === plan.anchorId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const since = plan.followUp
    ? thread.slice(thread.length - plan.followUp.replies.length)
    : thread;
  // A reply after this prompt belongs to the next prompt's judgment.
  const eligible = since.filter((c) => c.createdAt <= prompt.createdAt);
  const earlier = eligible.filter((c) => handledAt && c.createdAt <= handledAt);
  const fresh = eligible.filter((c) => !earlier.includes(c));
  if (fresh.length === 0) {
    return null;
  }
  return {
    lastReply: plan.followUp?.lastReply ?? "",
    replies: fresh.map((c) => c.body),
    ...(earlier.length > 0 ? { earlier: earlier.map((c) => c.body) } : {}),
  };
}

/**
 * The follow-up to judge when a person wrote to Foreman directly on a chat
 * widget ticket: a reply in a session thread, or a comment that mentions it.
 * Only that one comment is judged, against the last thing Foreman said on the
 * ticket. Delegation opens its session on Linear's own thread comment, which
 * carries no mention and is never judged, and neither is a bare mention: both
 * ask for the diagnosis itself.
 */
export function directFollowUp(
  comments: readonly ThreadComment[],
  foreman: ForemanUser,
  trigger: { commentId: string; prompted: boolean }
): FollowUpInput | null {
  const comment = comments.find((c) => c.id === trigger.commentId);
  if (
    !comment ||
    comment.userId === foreman.id ||
    // A relayed reply or its prompt belongs to the requester-thread gate.
    RELAY_HEADER.test(comment.body) ||
    SLACK_PROMPT.test(comment.body.trim())
  ) {
    return null;
  }
  const text = comment.body
    .replaceAll(`@${foreman.displayName}`, "@Foreman")
    .replaceAll(foreman.url, "@Foreman")
    .trim();
  if (
    !(trigger.prompted || text.includes("@Foreman")) ||
    // Punctuation around a mention says nothing: "@Foreman," is still bare.
    text.replaceAll("@Foreman", "").replace(/[\s\p{P}]/gu, "") === ""
  ) {
    return null;
  }
  const lastReply = comments
    .filter((c) => c.userId === foreman.id && c.createdAt < comment.createdAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
  return {
    lastReply: lastReply?.body ?? "",
    replies: [text],
  };
}

export class ThreadIncompleteError extends Error {
  constructor(issue: string) {
    super(
      `${issue} has more than 1,000 comments, so the thread state cannot be checked; reply in Slack by hand.`
    );
    this.name = "ThreadIncompleteError";
  }
}

export function assertThreadComplete(issue: string, hasNextPage: boolean) {
  if (hasNextPage) {
    throw new ThreadIncompleteError(issue);
  }
}

export interface ThreadCommentInput {
  api?: Parameters<typeof callLinearGraphQL>[0]["api"];
  body: string;
  credentials: LinearChannelCredentials;
  id?: string;
  issueId: string;
  parentId: string;
}

export async function createThreadComment(
  input: ThreadCommentInput
): Promise<{ id: string; url: string }> {
  const created = await callLinearGraphQL<ReplyResponse>({
    api: input.api,
    credentials: input.credentials,
    query: REPLY_MUTATION,
    queryName: "RequesterReply",
    variables: {
      input: {
        body: input.body,
        issueId: input.issueId,
        parentId: input.parentId,
        ...(input.id ? { id: input.id } : {}),
      },
    },
  });
  const { comment, success } = created.commentCreate;
  if (!(success && comment)) {
    throw new Error("Linear did not create the reply.");
  }
  return comment;
}

/** Asked after a restated answer, so the requester says what is still wrong (ENG-18836). */
export const RESTATE_QUESTION =
  "If this doesn't solve it, tell me what's still wrong.";

/** The posted text: the writer's rewording, then the restate question in code so no rewrite can drop it. */
export async function replyBody(
  message: string,
  outcome: FollowUpOutcome,
  rewrite?: (message: string) => Promise<string>
): Promise<string> {
  const body = rewrite ? await rewrite(message) : message;
  return outcome === "restate" && !body.trimEnd().endsWith(RESTATE_QUESTION)
    ? `${body.trimEnd()}\n\n${RESTATE_QUESTION}`
    : body;
}

export async function replyToRequester(
  issue: string,
  message: string,
  accessToken: string,
  signal?: AbortSignal,
  /** Rewords the message once Jev has said a reply is needed (ENG-15226). */
  rewrite?: (message: string) => Promise<string>,
  restateFollowUp = false
): Promise<ReplyResult> {
  const credentials = { accessToken };
  const { comments, fixyOwned, issueId, plan } = await readThread(
    issue,
    credentials
  );
  if (!plan.ok) {
    throw new Error(plan.error);
  }
  // Fixy checks the account and answers in the Slack thread within minutes, so
  // a triage note from Foreman there ("a person must decide") only contradicts
  // it (ENG-24459). Support inbox notes never reach Fixy, so Foreman keeps them.
  const anchor = comments.find((c) => c.id === plan.anchorId);
  if (fixyOwned && anchor && SLACK_ANCHOR_PATTERN.test(anchor.body.trim())) {
    return { outcome: "fixy", posted: false, reason: FIXY_ANSWERS };
  }
  // A stamped turn was already judged a bare bump by the channel; judging it
  // again could drop the restatement the turn was dispatched to send. A reply
  // that arrived since then is judged afresh with the rest.
  let outcome: FollowUpOutcome = "respond";
  if (restateFollowUp && saidReplies(plan.followUp?.replies).length === 1) {
    outcome = "restate";
  } else if (plan.followUp) {
    outcome = await followUpOutcome(plan.followUp, signal);
  }
  if (outcome === "skip") {
    return { outcome, posted: false, reason: SKIP_REASON };
  }
  const created = await createThreadComment({
    body: await replyBody(message, outcome, rewrite),
    credentials,
    issueId,
    parentId: plan.anchorId,
  });
  return { commentId: created.id, posted: true, url: created.url };
}
