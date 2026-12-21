import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import type { RouteHandlerArgs, Session } from "eve/channels";
import { isUnattended } from "./trust.js";
import { verifiedWidgetContext as scope } from "./widget.fixture.js";
import { askedAtLine } from "./widget-asked-at.js";
import {
  composerInput,
  type GateResult,
  gate as replyGate,
} from "./widget-egress.js";
import { WorkspaceAccessDenied } from "./widget-evidence.js";
import type { WidgetFindings } from "./widget-findings.js";
import { ANSWER_HERE, FEATURE_LOGGED, UNFILED_LINE } from "./widget-handoff.js";
import {
  failWidgetRun,
  finishWidgetRun,
  INVESTIGATE_REDIRECT,
  REFUND_REDIRECT,
  receiveWidgetMessage,
  WIDGET_DEADLINE_MS,
  type WidgetDependencies,
  waitForWidgetInvestigation,
  widgetRunResponse,
  withHistory,
  withReadings,
} from "./widget-investigation.js";
import type { KbAnswer, KbCustomer } from "./widget-kb.js";
import type { WidgetProgress } from "./widget-progress.js";
import type { WidgetAsk } from "./widget-router.js";
import type { WidgetRun } from "./widget-run-store.js";
import { WIDGET_SUPPORT_ISSUER } from "./widget-scope.js";

const runId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const findings: WidgetFindings = {
  confidence: "high",
  facts: [
    {
      claim: "The campaign paused after its inbox disconnected.",
      entityIds: [],
      evidence: { ref: "row-1", tool: "planetscale_execute_read_query" },
    },
  ],
  needsHuman: false,
  recommendation: "Reconnect the inbox.",
  report:
    "The sending inbox is disconnected. Have the customer reconnect it and the campaign resumes.",
};
const allowed: GateResult = {
  decision: "allow",
  findings,
  message: "Your inbox disconnected. Reconnect it and the campaign resumes.",
  reason: "in scope",
};

function setEnv(t: TestContext, key: string, value: string | undefined) {
  const previous = process.env[key];
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
  t.after(() => {
    if (previous === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previous;
    }
  });
}
const SERVICE_SECRET = "s".repeat(40);
const enabled = (t: TestContext) => {
  setEnv(t, "SUPPORT_CHAT_ENABLED", "true");
  setEnv(t, "FOREMAN_DIAGNOSTICS_SECRET", SERVICE_SECRET);
};

function dependencies(gateResult: GateResult = allowed) {
  const run: WidgetRun = {
    completed_at: null,
    created_at: new Date(),
    decision: null,
    findings: null,
    id: runId,
    outcome: null,
    question: "Why did my campaign stop sending?",
    scope,
    session_id: null,
    stream_index: 0,
  };
  const gated: unknown[] = [];
  const deps: WidgetDependencies = {
    answerKb: () => assert.fail("must not answer from the help center"),
    attach: (_id, sessionId, streamIndex) => {
      run.session_id = sessionId;
      run.stream_index = streamIndex;
      return Promise.resolve();
    },
    cancel: () => {
      run.outcome = {
        decision: "block",
        message: null,
        reason: "cancelled",
        status: "failed",
      };
      run.completed_at = new Date();
      return Promise.resolve();
    },
    claim: () => Promise.resolve({ fresh: true, run }),
    claimFinish: () => Promise.resolve(true),
    complete: (_id, outcome, stored) => {
      run.outcome = outcome;
      run.findings = stored;
      run.completed_at = new Date();
      return Promise.resolve(run);
    },
    expire: () => assert.fail("a live run must not be expired"),
    expireAll: () => Promise.resolve([]),
    extract: () => Promise.resolve(findings),
    gate: (_scope, _question, raw) => {
      gated.push(raw);
      return Promise.resolve(gateResult);
    },
    handoffEligible: () =>
      assert.fail("eligibility is never checked with the pilot flag off"),
    history: () => Promise.resolve([]),
    latestScope: () => Promise.resolve(null),
    read: () => Promise.resolve(run),
    readTicket: async () =>
      (await import("./widget-run-store.js")).ticketReceipt(run.findings),
    route: () => Promise.resolve({ asksForHuman: 0, source: "fallback" }),
    verifyAccess: () =>
      Promise.resolve({
        domains: new Set<string>(),
        emails: new Set<string>(),
        slugs: new Set<string>(),
        uuids: new Set<string>(),
      }),
  };
  return { deps, gated, run };
}

/** Like the app, every new message carries its own id unless the test pins one. */
const withMessageId = (body: unknown) =>
  typeof body === "object" &&
  body !== null &&
  !("action" in body && body.action !== "start") &&
  !("message_id" in body)
    ? { ...body, message_id: crypto.randomUUID() }
    : body;
const request = (
  body: unknown,
  authorization = "Bearer signed.user.identity",
  serviceSecret: string | null = SERVICE_SECRET
) =>
  new Request("https://foreman.example/internal/widget/message", {
    body: typeof body === "string" ? body : JSON.stringify(withMessageId(body)),
    headers: {
      authorization,
      "content-type": "application/json",
      ...(serviceSecret === null
        ? {}
        : { "x-acquisity-service-secret": serviceSecret }),
    },
    method: "POST",
  });
const start = {
  conversation_id: scope.conversationId,
  organization_id: scope.organizationId,
  question: "Why did my campaign stop sending?",
};
/** An owner or admin's message with "Investigate my workspace" turned on. */
const investigate = { ...start, mode: "investigate" as const };

type EventStream = Awaited<ReturnType<Session["getEventStream"]>>;
type StreamEvent =
  EventStream extends ReadableStream<infer Event> ? Event : never;
const ASKS_ABOUT_REFUND = /do you want[^.?]*refund/iu;
const TEAM_REFUNDS = /Our team will refund/u;
const event = (type: string, data: unknown = {}) =>
  ({ data, type }) as unknown as StreamEvent;
const session = (events: StreamEvent[], id = "widget-session-1") =>
  ({
    getEventStream: () =>
      Promise.resolve(
        new ReadableStream<StreamEvent>({
          start(controller) {
            for (const item of events) {
              controller.enqueue(item);
            }
            controller.close();
          },
        })
      ),
    id,
  }) as unknown as Session;
const completedSession = (id = "widget-session-1") =>
  session(
    [
      event("message.completed", {
        finishReason: "stop",
        message: "The inbox disconnected; reconnect it to resume sending.",
      }),
      event("turn.completed"),
    ],
    id
  );

const verify = () => Promise.resolve(scope);
const noWork = (): Pick<RouteHandlerArgs, "from" | "waitUntil"> => ({
  from: () => assert.fail("must not start a session"),
  waitUntil: () => assert.fail("must not start background work"),
});

const ASKED_AT_PREFIX = /^ASKED AT: [^\n]*\n\n/u;
const ASKED_AT_FIRST = /^ASKED AT: /u;
const withoutAskedAt = (sent: string) => {
  assert.match(sent, ASKED_AT_PREFIX);
  return sent.replace(ASKED_AT_PREFIX, "");
};

test("disabled, unauthenticated, malformed and oversized requests stop before verification", async (t) => {
  const verified = () => assert.fail("must not verify");
  const { deps } = dependencies();
  const response = await receiveWidgetMessage(
    request(start),
    noWork(),
    1,
    verified,
    deps
  );
  assert.equal(response.status, 404);
  enabled(t);
  assert.equal(
    (
      await receiveWidgetMessage(
        request(start, ""),
        noWork(),
        1,
        verified,
        deps
      )
    ).status,
    401
  );
  assert.equal(
    (
      await receiveWidgetMessage(
        request({ ...start, extra: 1 }),
        noWork(),
        1,
        verified,
        deps
      )
    ).status,
    400
  );
  assert.equal(
    (
      await receiveWidgetMessage(
        request("not json"),
        noWork(),
        1,
        verified,
        deps
      )
    ).status,
    400
  );
  assert.equal(
    (
      await receiveWidgetMessage(
        request({ ...start, question: "x".repeat(900_000) }),
        noWork(),
        1,
        verified,
        deps
      )
    ).status,
    413
  );
});

test("a valid conversation at every schema limit is read whole, not refused as too large", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  // Control characters are the worst case: JSON writes each one as six.
  const text = (length: number) => "\u0001".repeat(length);
  const body = JSON.stringify({
    ...start,
    history: Array.from({ length: 12 }, (_, index) => ({
      citations: Array.from({ length: 4 }, () => ({
        title: text(300),
        url: text(500),
      })),
      role: index % 2 ? "assistant" : "customer",
      text: text(4000),
    })),
    images: Array.from(
      { length: 3 },
      (_, index) => `https://shots.example/${index}${"a".repeat(2025)}`
    ),
    message_id: crypto.randomUUID(),
    question: `a${text(3998)}b`,
    screenshots: Array.from({ length: 3 }, () => `a${text(1498)}b`),
  });
  assert.ok(body.length > 8192);
  const response = await receiveWidgetMessage(
    request(body),
    noWork(),
    1,
    () => Promise.reject(new Error("denied")),
    deps
  );
  // Past the body read and the schema, it reaches workspace verification.
  assert.equal(response.status, 403);
});

test("screenshot links reach the help-center lane beside their readings, and only https links are accepted", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  deps.route = kbRoute;
  const asks: WidgetAsk[] = [];
  deps.answerKb = (ask) => {
    asks.push(ask as WidgetAsk);
    return Promise.resolve(kbAnswer);
  };
  const shot = {
    ...start,
    images: ["https://shots.example/one.jpg"],
    question: "where do i go from here?",
    screenshots: ["[Screenshot] Screen: All Campaigns"],
  };
  const response = await receiveWidgetMessage(
    request(shot),
    noWork(),
    200,
    verify,
    deps
  );
  assert.equal(response.status, 200);
  assert.deepEqual(asks.at(-1)?.images, shot.images);
  assert.deepEqual(asks.at(-1)?.screenshots, shot.screenshots);

  const refused = await receiveWidgetMessage(
    request({ ...shot, images: ["http://shots.example/one.jpg"] }),
    noWork(),
    1,
    () => assert.fail("must not verify"),
    deps
  );
  assert.equal(refused.status, 400);
});

test("a widget request without the Acquisity service secret is refused before the identity is checked", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  const unverified = () => assert.fail("must not verify the identity");
  const send = (serviceSecret: string | null) =>
    receiveWidgetMessage(
      request(start, "Bearer signed.user.identity", serviceSecret),
      noWork(),
      1,
      unverified,
      deps
    );
  // Missing, or the customer's own token in its place: the same 403 as an unverified workspace.
  for (const serviceSecret of [
    null,
    "",
    "signed.user.identity",
    `${SERVICE_SECRET}x`,
  ]) {
    // biome-ignore lint/performance/noAwaitInLoops: each header is its own case.
    const refused = await send(serviceSecret);
    assert.equal(refused.status, 403);
    assert.deepEqual(await refused.json(), {
      error: "Workspace could not be verified.",
    });
  }
  // Foreman without its own secret refuses every request.
  setEnv(t, "FOREMAN_DIAGNOSTICS_SECRET", undefined);
  assert.equal((await send(SERVICE_SECRET)).status, 503);
});

test("with the service secret, a request still needs a verified identity and then proceeds", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const denied = await receiveWidgetMessage(
    request(start),
    noWork(),
    1,
    () => Promise.reject(new Error("denied")),
    deps
  );
  assert.equal(denied.status, 403);
  deps.claim = () => Promise.resolve({ busy: true, fresh: false, run });
  const proceeds = await receiveWidgetMessage(
    request(start),
    { from: () => assert.fail("busy"), waitUntil: () => undefined } as never,
    1,
    verify,
    deps
  );
  assert.equal(proceeds.status, 200);
  assert.deepEqual(await proceeds.json(), { run_id: run.id, status: "busy" });
});

test("an unverified workspace starts nothing", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  const response = await receiveWidgetMessage(
    request(start),
    noWork(),
    1,
    () => Promise.reject(new Error("denied")),
    deps
  );
  assert.equal(response.status, 403);
});

test("a changed identity on an existing conversation is refused, not continued", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  deps.latestScope = () =>
    Promise.resolve({
      ...scope,
      userId: "99999999-9999-4999-8999-999999999999",
    });
  deps.claim = () => assert.fail("drift must not claim a run");
  const response = await receiveWidgetMessage(
    request(start),
    noWork(),
    1,
    verify,
    deps
  );
  assert.equal(response.status, 403);
});

test("a scope whose user is not a member of the workspace is refused before any investigation starts", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  deps.verifyAccess = () => Promise.reject(new Error("not a member"));
  const response = await receiveWidgetMessage(
    request(investigate),
    {
      from: () => assert.fail("a mismatched owner must not reach a session"),
      waitUntil: () => undefined,
    } as never,
    1,
    verify,
    deps
  );
  assert.equal(response.status, 403);
  // Terminal, so the conversation's next message is not handed this run.
  assert.equal(run.outcome?.reason, "workspace_access_denied");
});

test("an owner or admin scope the live database no longer backs is answered in help-center mode, not refused", async (t) => {
  enabled(t);
  const { deps, gated, run } = dependencies();
  deps.verifyAccess = () => Promise.reject(new WorkspaceAccessDenied());
  const customers: (KbCustomer | undefined)[] = [];
  deps.answerKb = (_ask, _log, _deps, customer) => {
    customers.push(customer);
    return Promise.resolve(kbAnswer);
  };
  const response = await receiveWidgetMessage(
    request(investigate),
    noWork(),
    1,
    verify,
    deps
  );
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(response.status, 200);
  assert.equal(body.message, kbAnswer.message);
  assert.deepEqual(gated, []);
  assert.equal(run.outcome?.reason, "kb");
  assert.equal(customers.at(-1)?.canInvestigate, false);
});

test("a follow-up sent while an earlier message is still running is told to wait, never handed that run's answer", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  deps.claim = () => Promise.resolve({ busy: true, fresh: false, run });
  const response = await receiveWidgetMessage(
    request({ ...start, question: "Check inbox health too." }),
    {
      from: () => assert.fail("a waiting message must not start a session"),
      waitUntil: () => undefined,
    } as never,
    1,
    verify,
    deps
  );
  assert.deepEqual(await response.json(), { run_id: run.id, status: "busy" });
});

test("a claim that never got a session is settled after the deadline, however old, so the conversation is not blocked for good", async (t) => {
  enabled(t);
  const freshId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const stale = (ageMs: number) => {
    const made = dependencies();
    made.run.created_at = new Date(Date.now() - ageMs);
    const settle: WidgetDependencies["expire"] = (_id, outcome, stored) => {
      made.run.outcome = outcome;
      made.run.findings = stored;
      made.run.completed_at = new Date();
      return Promise.resolve(true);
    };
    made.deps.expire = settle;
    made.deps.expireAll = async (owner, outcome, stored) => {
      assert.equal(owner.conversationId, scope.conversationId);
      assert.equal(owner.source, scope.source);
      await settle(made.run.id, outcome, stored, 0);
      return [made.run.id];
    };
    // The partial unique index: an open run of this conversation holds the slot.
    made.deps.claim = () =>
      Promise.resolve({
        busy: true,
        fresh: false,
        run: made.run.completed_at
          ? { ...made.run, created_at: new Date(), id: freshId, outcome: null }
          : made.run,
      });
    return made;
  };
  for (const ageMs of [200_000, 3 * 60 * 60 * 1000]) {
    // Polling the dead run settles it as a handoff instead of pending forever;
    // past the result window its content is still refused.
    const polled = stale(ageMs);
    // biome-ignore lint/performance/noAwaitInLoops: each age is its own case.
    const result = await receiveWidgetMessage(
      request({
        action: "result",
        conversation_id: scope.conversationId,
        organization_id: scope.organizationId,
        run_id: runId,
      }),
      { attachSession: () => assert.fail("no session to attach"), ...noWork() },
      1,
      verify,
      polled.deps
    );
    assert.equal(result.status, ageMs > 7_200_000 ? 503 : 200, `${ageMs}`);
    assert.equal(polled.run.outcome?.reason, "deadline");
    // A new message is no longer told to wait on it: it claims a run of its own.
    const next = stale(ageMs);
    const started = await receiveWidgetMessage(
      request({ ...start, question: "Is it fixed now?" }),
      {
        from: () => assert.fail("still busy"),
        waitUntil: () => undefined,
      } as never,
      1,
      verify,
      next.deps
    );
    assert.equal(next.run.outcome?.reason, "deadline");
    assert.equal(
      ((await started.json()) as { run_id: string }).run_id,
      freshId,
      `${ageMs}`
    );
  }
});

test("a completed investigation is gated, answered with the composed reply, and returns its findings for the inbox note", async (t) => {
  enabled(t);
  const { deps, gated, run } = dependencies();
  const sends: {
    auth: unknown;
    message: string;
    options: Record<string, unknown>;
  }[] = [];
  const response = await receiveWidgetMessage(
    request({
      ...investigate,
      message_id: "66666666-6666-4666-8666-666666666666",
    }),
    {
      from: (address) => {
        assert.equal(
          address,
          `${scope.organizationId}:${scope.conversationId}:${runId}`
        );
        return {
          send: (message: string, options: { auth: unknown }) => {
            sends.push({
              auth: options.auth,
              message,
              options: options as Record<string, unknown>,
            });
            return Promise.resolve(completedSession());
          },
        } as unknown as ReturnType<RouteHandlerArgs["from"]>;
      },
      waitUntil: () => undefined,
    },
    200,
    verify,
    deps
  );
  const [sent] = sends;
  const auth = sent.auth as {
    issuer: string;
    attributes: Record<string, string>;
  };
  assert.equal(withoutAskedAt(sent.message), start.question);
  assert.equal(auth.issuer, WIDGET_SUPPORT_ISSUER);
  assert.equal(isUnattended(auth as never), true);
  assert.equal(auth.attributes.organizationId, scope.organizationId);
  assert.equal("mode" in sent.options, false);
  assert.equal(sent.options.outputSchema, undefined);
  assert.deepEqual(gated, [findings]);
  assert.deepEqual(await response.json(), {
    decision: "allow",
    findings,
    message: allowed.message,
    run_id: runId,
    status: "completed",
  });
  assert.equal(run.session_id, "widget-session-1");
});

const kbRoute = () =>
  Promise.resolve({ asksForHuman: 0, source: "jev" as const });
const kbAnswer = {
  citations: [
    { n: 1, title: "Setup", url: "https://app.acquisity.ai/docs/ai-sdr/setup" },
  ],
  message: "Connect your calendar first [1].",
};

test("a confident knowledge-base route answers with citations and never starts a session or the gate", async (t) => {
  enabled(t);
  const { deps, gated, run } = dependencies();
  deps.route = kbRoute;
  deps.answerKb = () => Promise.resolve(kbAnswer);
  const response = await receiveWidgetMessage(
    request({ ...start, message_id: "77777777-7777-4777-8777-777777777777" }),
    noWork(),
    200,
    verify,
    deps
  );
  assert.deepEqual(await response.json(), {
    citations: kbAnswer.citations,
    decision: "allow",
    message: kbAnswer.message,
    run_id: runId,
    status: "completed",
  });
  assert.deepEqual(gated, []);
  assert.equal(run.outcome?.reason, "kb");
});

test("a request to act skips the investigation, and an ask for a person is answered and files the ticket without one", async (t) => {
  enabled(t);
  const route = (lane: "investigate" | "human") => () =>
    Promise.resolve({
      asksForHuman: lane === "human" ? 0.95 : 0,
      source: "jev" as const,
    });
  const { deps, gated } = dependencies();
  deps.route = route("investigate");
  deps.answerKb = () => Promise.resolve(kbAnswer);
  const acted = await receiveWidgetMessage(
    request({ ...start, message_id: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa" }),
    noWork(),
    200,
    verify,
    deps
  );
  const body = (await acted.json()) as Record<string, unknown>;
  assert.equal(body.message, kbAnswer.message);
  assert.deepEqual(gated, []);

  const human = dependencies();
  human.deps.route = route("human");
  human.deps.answerKb = () => Promise.resolve(kbAnswer);
  const filed: unknown[] = [];
  human.deps.fileTicket = (_scope, input) => {
    filed.push(input);
    return Promise.resolve({
      existing: false,
      identifier: "ENG-1",
      refund: false,
      url: "https://linear.app/acquisity/issue/ENG-1/x",
    });
  };
  const handed = await receiveWidgetMessage(
    request({ ...start, message_id: "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb" }),
    noWork(),
    200,
    verify,
    human.deps
  );
  const handedBody = (await handed.json()) as Record<string, unknown>;
  assert.equal(handedBody.decision, "allow");
  assert.equal(handedBody.message, `${kbAnswer.message}\n\n${ANSWER_HERE}`);
  assert.equal(filed.length, 1);
  assert.deepEqual(human.gated, []);
  assert.equal(human.run.outcome?.reason, "ticket_instead_of_handoff");
  // The app records the filed ticket on the chat from the findings, so the
  // team's answer can be sent into it (ENG-20454).
  const handedFindings = handedBody.findings as Record<string, unknown>;
  assert.deepEqual(handedFindings.ticket, {
    id: "ENG-1",
    url: "https://linear.app/acquisity/issue/ENG-1/x",
  });
  assert.equal(handedFindings.needsHuman, false);
  assert.ok(String(handedFindings.report).length > 0);
});

test("a member or client is answered in help-center mode, never investigated", async (t) => {
  enabled(t);
  for (const role of ["member", "client"] as const) {
    const { deps, gated, run } = dependencies();
    deps.verifyAccess = () =>
      assert.fail("must not check investigation access");
    const customers: (KbCustomer | undefined)[] = [];
    deps.answerKb = (_ask, _log, _deps, customer) => {
      customers.push(customer);
      return Promise.resolve(kbAnswer);
    };
    // biome-ignore lint/performance/noAwaitInLoops: one role at a time keeps failures readable.
    const response = await receiveWidgetMessage(
      request(start),
      noWork(),
      200,
      () => Promise.resolve({ ...scope, role }),
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.decision, "allow");
    // The default route here is a sure "investigate": help-center mode still answers.
    assert.equal(body.message, kbAnswer.message);
    assert.deepEqual(gated, []);
    assert.equal(run.outcome?.reason, "kb");
    assert.deepEqual(customers.at(-1), {
      askedAt: askedAtLine(scope, run.created_at),
      canInvestigate: false,
      role,
      workspace: scope.organizationName,
    });
  }

  const refund = dependencies();
  refund.deps.route = () =>
    Promise.resolve({
      asksForHuman: 0.05,
      refund: true,
      source: "jev",
      ticket: true,
    });
  const memberFiled: { summary: string; title: string }[] = [];
  refund.deps.fileTicket = (_scope, input) => {
    memberFiled.push(input);
    return Promise.resolve({
      existing: false,
      identifier: "ENG-1",
      refund: true,
      url: "https://linear.app/acquisity/issue/ENG-1/x",
    });
  };
  const ticketed = await receiveWidgetMessage(
    request(start),
    noWork(),
    200,
    () => Promise.resolve({ ...scope, role: "member" }),
    refund.deps
  );
  // A member cannot investigate, so the team gets the conversation's ticket.
  assert.equal(
    ((await ticketed.json()) as Record<string, unknown>).message,
    ANSWER_HERE
  );
  assert.equal(refund.run.outcome?.reason, "ticket_instead_of_handoff");
  assert.ok((refund.run.findings as WidgetFindings).report.length > 0);
  assert.deepEqual((refund.run.findings as WidgetFindings).ticket, {
    id: "ENG-1",
    url: "https://linear.app/acquisity/issue/ENG-1/x",
  });
  assert.equal(memberFiled.length, 1);
  assert.ok(memberFiled[0].summary.includes("a workspace member"));

  const unfiled = dependencies();
  unfiled.deps.route = refund.deps.route;
  unfiled.deps.fileTicket = () =>
    Promise.resolve({ error: "Linear did not accept the ticket." });
  const redirected = await receiveWidgetMessage(
    request(start),
    noWork(),
    200,
    () => Promise.resolve({ ...scope, role: "member" }),
    unfiled.deps
  );
  assert.equal(
    ((await redirected.json()) as Record<string, unknown>).message,
    REFUND_REDIRECT
  );
  assert.equal(unfiled.run.outcome?.reason, "refund_redirect");

  const kb = dependencies();
  kb.deps.route = () =>
    Promise.resolve({
      asksForHuman: 0,
      source: "jev",
    });
  kb.deps.answerKb = () => Promise.resolve(kbAnswer);
  const answered = await receiveWidgetMessage(
    request(start),
    noWork(),
    200,
    () => Promise.resolve({ ...scope, role: "member" }),
    kb.deps
  );
  assert.equal(
    ((await answered.json()) as Record<string, unknown>).message,
    kbAnswer.message
  );

  const human = dependencies();
  human.deps.route = () =>
    Promise.resolve({
      asksForHuman: 0.95,
      source: "jev",
    });
  human.deps.answerKb = () => Promise.resolve(kbAnswer);
  human.deps.fileTicket = refund.deps.fileTicket;
  await receiveWidgetMessage(
    request(start),
    noWork(),
    200,
    () => Promise.resolve({ ...scope, role: "client" }),
    human.deps
  );
  assert.equal(human.run.outcome?.reason, "ticket_instead_of_handoff");
  assert.equal(
    human.run.outcome?.message,
    `${kbAnswer.message}\n\n${ANSWER_HERE}`
  );
});

test("a reply that cites nothing is delivered as the answer, with no gate and no session", async (t) => {
  enabled(t);
  const { deps, gated, run } = dependencies();
  deps.route = () =>
    Promise.resolve({ asksForHuman: 0, bug: true, source: "jev" as const });
  deps.answerKb = () =>
    Promise.resolve({ citations: [], message: "You're welcome!" });
  const response = await receiveWidgetMessage(
    request({ ...start, message_id: "cccccccc-3333-4333-8333-cccccccccccc" }),
    noWork(),
    200,
    verify,
    deps
  );
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.message, "You're welcome!");
  assert.equal(body.citations, undefined);
  assert.equal(run.outcome?.reason, "kb");
  assert.deepEqual(gated, []);
});

test("a message without the toggle never offers a screen recording, whatever Jev reads", async (t) => {
  enabled(t);
  for (const role of ["owner", "member"] as const) {
    const { deps } = dependencies();
    deps.route = () =>
      Promise.resolve({
        asksForHuman: 0,
        bug: true,
        recording: true,
        source: "jev" as const,
      });
    const asks: WidgetAsk[] = [];
    deps.answerKb = (ask) => {
      asks.push(ask as WidgetAsk);
      return Promise.resolve(kbAnswer);
    };
    deps.requestRecording = () =>
      assert.fail("only an investigation asks for the recording button");
    // biome-ignore lint/performance/noAwaitInLoops: one role at a time keeps failures readable.
    const response = await receiveWidgetMessage(
      request({
        ...start,
        message_id: crypto.randomUUID(),
        question:
          "The save button is broken, can I send you a screen recording?",
      }),
      noWork(),
      200,
      () => Promise.resolve({ ...scope, role }),
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.request_recording, undefined);
    // The writer is told the button does not show, so it never points to one.
    assert.equal(asks.at(-1)?.recordingOffered, false);
  }
});

test("a toggled investigation asks for the recording button on a bug report, an offer or Jev's judgment, and tells the composer", async (t) => {
  enabled(t);
  const investigated = async (
    route: Partial<{ bug: boolean; recording: boolean }>,
    question: string,
    write: () => Promise<void> = () => Promise.resolve()
  ) => {
    const { deps, run } = dependencies();
    deps.route = () =>
      Promise.resolve({ asksForHuman: 0, ...route, source: "jev" as const });
    deps.requestRecording = () =>
      write().then(() => {
        run.recording_requested = true;
      });
    const offered: boolean[] = [];
    const { gate } = deps;
    deps.gate = (...args) => {
      offered.push(args[7] === true);
      return gate(...args);
    };
    const body = (await (
      await receiveWidgetMessage(
        request({ ...investigate, message_id: crypto.randomUUID(), question }),
        {
          from: () =>
            ({
              send: () => Promise.resolve(completedSession()),
            }) as unknown as ReturnType<RouteHandlerArgs["from"]>,
          waitUntil: () => undefined,
        },
        200,
        verify,
        deps
      )
    ).json()) as Record<string, unknown>;
    return [body.request_recording ?? false, offered[0]];
  };
  assert.deepEqual(
    await investigated({ bug: true }, "The save button does nothing."),
    [true, true]
  );
  // The pattern catches this one without any Jev score.
  assert.deepEqual(
    await investigated({}, "Can I send you a screen recording?"),
    [true, true]
  );
  // The pattern misses this typo; only Jev's judgment catches it.
  assert.deepEqual(
    await investigated(
      { recording: true },
      "i found a bug can i send a screen reco0rding"
    ),
    [true, true]
  );
  assert.deepEqual(
    await investigated({}, "Why did my campaign stop sending?"),
    [false, false]
  );
  // A failed write shows no button, so the reply must not point to one.
  assert.deepEqual(
    await investigated({ bug: true }, "The save button does nothing.", () =>
      Promise.reject(new Error("db"))
    ),
    [false, false]
  );
});

test("the investigation composer is told whether the recording button shows", async () => {
  const offered: boolean[] = [];
  for (const requested of [true, false]) {
    const { deps, run } = dependencies();
    deps.gate = (...args) => {
      offered.push(args[7] === true);
      return Promise.resolve(allowed);
    };
    // biome-ignore lint/performance/noAwaitInLoops: two independent runs, in order.
    await finishWidgetRun(
      { ...run, recording_requested: requested },
      "widget-session-recording",
      { findings: null, status: "completed", text: "The inbox disconnected." },
      deps
    );
  }
  assert.deepEqual(offered, [true, false]);
});

test("the guessed checks are saved as planned before the first real check runs", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  const saved: WidgetProgress[] = [];
  deps.plan = () => Promise.resolve(["inboxes", "campaigns"]);
  deps.progress = (_id, _session, progress) => {
    saved.push(progress);
    return Promise.resolve();
  };
  await receiveWidgetMessage(
    request(investigate),
    {
      from: () =>
        ({
          send: () => Promise.resolve(completedSession()),
        }) as unknown as ReturnType<RouteHandlerArgs["from"]>,
      waitUntil: () => undefined,
    },
    200,
    verify,
    deps
  );
  assert.deepEqual(saved[0], {
    checks: [
      { id: "inboxes", status: "planned" },
      { id: "campaigns", status: "planned" },
    ],
    sequence: 0,
    stage: "investigating",
  });
});

/** What the router returns when Jev fails after its retry. */
const jevDown = () =>
  Promise.resolve({
    asksForHuman: 0,
    failure: "reason=http_529 ms=3400",
    source: "fallback" as const,
  });

test("a message without the toggle is answered from the help center, whether Jev answered or is down", async (t) => {
  enabled(t);
  for (const route of [kbRoute, jevDown]) {
    const { deps, gated, run } = dependencies();
    deps.route = route;
    deps.answerKb = () => Promise.resolve(kbAnswer);
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({ ...start, message_id: "99999999-9999-4999-8999-999999999999" }),
      {
        from: () => {
          throw new Error("the fast lane must not start a session");
        },
        waitUntil: () => undefined,
      },
      200,
      verify,
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.message, kbAnswer.message);
    assert.deepEqual(gated, []);
    assert.equal(run.outcome?.reason, "kb");
  }
});

test("an owner or admin's refund or ticket request points to the magnifying glass; a member's never does, and everything else reaches the one writer", async (t) => {
  enabled(t);
  const refund = () =>
    Promise.resolve({ asksForHuman: 0, refund: true, source: "jev" as const });
  const ticket = () =>
    Promise.resolve({ asksForHuman: 0, source: "jev" as const, ticket: true });
  for (const [role, route, message, reason] of [
    ["owner", refund, INVESTIGATE_REDIRECT, "investigate_redirect"],
    ["admin", ticket, INVESTIGATE_REDIRECT, "investigate_redirect"],
    ["member", refund, REFUND_REDIRECT, "refund_redirect"],
    ["member", ticket, kbAnswer.message, "kb"],
    ["owner", kbRoute, kbAnswer.message, "kb"],
    ["owner", jevDown, kbAnswer.message, "kb"],
  ] as const) {
    const { deps, gated, run } = dependencies();
    deps.route = route;
    const customers: (KbCustomer | undefined)[] = [];
    deps.answerKb = (_ask, _log, _deps, customer) => {
      customers.push(customer);
      return Promise.resolve(kbAnswer);
    };
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({ ...start, message_id: crypto.randomUUID() }),
      noWork(),
      200,
      () => Promise.resolve({ ...scope, role }),
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.message, message);
    assert.equal(run.outcome?.reason, reason);
    assert.deepEqual(
      customers.map((customer) => customer?.canInvestigate),
      reason === "kb" ? [role !== "member"] : []
    );
    assert.deepEqual(gated, []);
  }
});

test("with the guide lane on, a person, a refund or a ticket request bypasses the first draft, and everything else gets its reply", async (t) => {
  enabled(t);
  const human = () =>
    Promise.resolve({ asksForHuman: 0.95, source: "jev" as const });
  const refund = () =>
    Promise.resolve({ asksForHuman: 0, refund: true, source: "jev" as const });
  const ticket = () =>
    Promise.resolve({ asksForHuman: 0, source: "jev" as const, ticket: true });
  const filedReply = `${kbAnswer.message}\n\n${ANSWER_HERE}`;
  for (const [role, route, message, reason, aborted] of [
    ["owner", human, filedReply, "ticket_instead_of_handoff", [true, false]],
    ["owner", refund, INVESTIGATE_REDIRECT, "investigate_redirect", [true]],
    ["admin", ticket, INVESTIGATE_REDIRECT, "investigate_redirect", [true]],
    ["member", refund, ANSWER_HERE, "ticket_instead_of_handoff", [true]],
    ["member", ticket, ANSWER_HERE, "ticket_instead_of_handoff", [true]],
    ["owner", kbRoute, kbAnswer.message, "kb", [false]],
  ] as const) {
    const { deps, run } = dependencies();
    deps.route = route;
    deps.answerKb = () => assert.fail("the guide lane answers instead");
    deps.fileTicket = () =>
      Promise.resolve({
        existing: false,
        identifier: "ENG-1",
        refund: false,
        url: "https://linear.app/acquisity/issue/ENG-1/x",
      });
    const signals: (AbortSignal | undefined)[] = [];
    deps.answerChat = (_ask, _log, _customer, signal) => {
      signals.push(signal);
      return Promise.resolve(kbAnswer);
    };
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({ ...start, message_id: crypto.randomUUID() }),
      noWork(),
      200,
      () => Promise.resolve({ ...scope, role }),
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.message, message);
    assert.equal(run.outcome?.reason, reason);
    // A draft the router sends elsewhere is aborted, never sent.
    assert.deepEqual(
      signals.map((signal) => signal?.aborted),
      aborted
    );
  }
});

test("a feature ask in ordinary chat files its feature request beside the answer, for any role, and says so only once filed", async (t) => {
  enabled(t);
  const feature = () =>
    Promise.resolve({ asksForHuman: 0, feature: true, source: "jev" as const });
  for (const [role, fails, message] of [
    ["member", false, `${kbAnswer.message}\n\n${FEATURE_LOGGED}`],
    ["owner", false, `${kbAnswer.message}\n\n${FEATURE_LOGGED}`],
    ["owner", true, kbAnswer.message],
  ] as const) {
    const { deps } = dependencies();
    const { fileTicket, filed } = ticketFiler(fails);
    deps.route = feature;
    deps.fileTicket = fileTicket;
    deps.answerChat = () => Promise.resolve(kbAnswer);
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({
        ...start,
        message_id: crypto.randomUUID(),
        question: "Can you add SMS alerts when a lead replies?",
      }),
      noWork(),
      200,
      () => Promise.resolve({ ...scope, role }),
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.message, message);
    assert.equal(filed.length, 1);
    assert.deepEqual(
      {
        feature: (filed[0] as { feature?: true }).feature,
        summary: filed[0]?.summary,
      },
      { feature: true, summary: "Can you add SMS alerts when a lead replies?" }
    );
  }
});

test("a member's ticket request that also asks for a feature files both, and the report carries the earlier turns", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  const filed: { feature?: true; report: string[] }[] = [];
  deps.route = () =>
    Promise.resolve({
      asksForHuman: 0,
      feature: true,
      source: "jev" as const,
      ticket: true,
    });
  deps.fileTicket = (_scope, input) => {
    filed.push(input);
    return Promise.resolve({
      existing: false,
      identifier: `ENG-${filed.length}`,
      refund: false,
      url: `https://linear.app/acquisity/issue/ENG-${filed.length}/x`,
    });
  };
  deps.answerChat = () => Promise.resolve(kbAnswer);
  const response = await receiveWidgetMessage(
    request({
      ...start,
      history: [
        { role: "customer", text: "Can Acquisity send SMS alerts?" },
        { role: "assistant", text: "Not today." },
      ],
      message_id: crypto.randomUUID(),
      question: "Please add that, and open a ticket for my broken inbox",
    }),
    noWork(),
    200,
    () => Promise.resolve({ ...scope, role: "member" }),
    deps
  );
  const feature = filed.find((input) => input.feature);
  assert.ok(feature, "the feature request is filed");
  assert.ok(
    filed.some((input) => !input.feature),
    "the case ticket is filed too"
  );
  assert.ok(
    feature.report.join("\n").includes("Can Acquisity send SMS alerts?")
  );
  assert.ok(feature.report.join("\n").includes("> Please add that"));
  // The case's acknowledgement also says the feature request was passed on.
  const body = (await response.json()) as { message: string };
  assert.ok(body.message.endsWith(FEATURE_LOGGED), body.message);
});

test('a follow-up reaches the router and the fast lane with the earlier turns, so "that" can be resolved', async (t) => {
  enabled(t);
  const history = [
    { role: "customer" as const, text: "how do i add new inboxes?" },
    { role: "assistant" as const, text: "Open Email Accounts [1]." },
  ];
  assert.equal(withHistory("where is that?", []), "where is that?");
  const { deps } = dependencies();
  const seen: unknown[] = [];
  deps.route = (ask) => {
    seen.push(ask);
    return kbRoute();
  };
  deps.answerKb = (ask) => {
    seen.push(ask);
    return Promise.resolve(kbAnswer);
  };
  const response = await receiveWidgetMessage(
    request({
      ...start,
      history,
      message_id: "99999999-9999-4999-8999-999999999999",
      question: "where is that?",
    }),
    noWork(),
    200,
    verify,
    deps
  );
  assert.equal(response.status, 200);
  assert.equal(seen.length, 2);
  for (const ask of seen as { latest: string; turns: unknown[] }[]) {
    // The latest message stands apart from the turns that only give it context.
    assert.equal(ask.latest, "where is that?");
    assert.deepEqual(ask.turns, history);
  }
});

const cited = [
  { title: "Setup", url: "https://app.acquisity.ai/docs/ai-sdr/setup" },
];

test("the previous reply's citations reach the fast lane, whatever the message", async (t) => {
  enabled(t);
  const history = [
    { role: "customer" as const, text: "how do i set up ai sdr?" },
    {
      citations: cited,
      role: "assistant" as const,
      text: "Connect a calendar.",
    },
  ];
  for (const asked of ["okay, what next?", "how do i buy a domain?"]) {
    const { deps } = dependencies();
    deps.route = kbRoute;
    let got: unknown;
    deps.answerKb = (ask) => {
      got = ask;
      return Promise.resolve(kbAnswer);
    };
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    await receiveWidgetMessage(
      request({
        ...start,
        history,
        message_id: crypto.randomUUID(),
        question: asked,
      }),
      noWork(),
      200,
      verify,
      deps
    );
    assert.deepEqual(
      (got as { activeArticles: unknown }).activeArticles,
      cited
    );
  }
});

test("malformed citation history is dropped, not a reason to refuse the message", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  deps.route = kbRoute;
  let got: unknown;
  deps.answerKb = (ask) => {
    got = ask;
    return Promise.resolve(kbAnswer);
  };
  const response = await receiveWidgetMessage(
    request({
      ...start,
      history: [
        {
          citations: [{ url: 7 }],
          role: "assistant",
          text: "Connect a calendar.",
        },
      ],
      message_id: crypto.randomUUID(),
      question: "and then?",
    }),
    noWork(),
    200,
    verify,
    deps
  );
  assert.equal(response.status, 200);
  assert.deepEqual((got as { activeArticles: unknown }).activeArticles, []);
});

test("a blocked investigation returns the raw findings and no customer message", async (t) => {
  enabled(t);
  const blocked: GateResult = {
    decision: "block",
    findings,
    message: null,
    reason: "foreign_identifier:x",
  };
  const { deps } = dependencies(blocked);
  const response = await receiveWidgetMessage(
    request(investigate),
    {
      from: () =>
        ({
          send: () => Promise.resolve(completedSession()),
        }) as unknown as ReturnType<RouteHandlerArgs["from"]>,
      waitUntil: () => undefined,
    },
    200,
    verify,
    deps
  );
  assert.deepEqual(await response.json(), {
    decision: "block",
    findings,
    message: null,
    // Our own guard blocked it: the app asks for a resend, not a teammate.
    retry: true,
    run_id: runId,
    status: "completed",
  });
});

test("internal-artifact blocks request a retry without disclosing the artifact", () => {
  for (const reason of [
    "internal_artifact:dpl_private",
    "composed:internal_artifact:dpl_private",
  ]) {
    const { run } = dependencies();
    run.outcome = {
      decision: "block",
      message: null,
      reason,
      status: "completed",
    };
    assert.deepEqual(widgetRunResponse(run), {
      decision: "block",
      findings: null,
      message: null,
      retry: true,
      run_id: runId,
      status: "completed",
    });
  }
});

test("an unfiled bug report asks the app for a resend, not a teammate", () => {
  const { run } = dependencies();
  run.outcome = {
    decision: "block",
    message: null,
    reason: "bug_report_unfiled",
    status: "completed",
  };
  assert.deepEqual(widgetRunResponse(run), {
    decision: "block",
    findings: null,
    message: null,
    retry: true,
    run_id: runId,
    status: "completed",
  });
});

test("a finished investigation is finished by one caller: the other reports pending, and an unreadable claim still finishes", async (t) => {
  enabled(t);
  const poll = (deps: WidgetDependencies) =>
    receiveWidgetMessage(
      request({
        action: "result",
        conversation_id: scope.conversationId,
        organization_id: scope.organizationId,
        run_id: runId,
      }),
      { attachSession: () => completedSession(), ...noWork() },
      100,
      verify,
      deps
    );
  const claimed = dependencies();
  claimed.run.session_id = "widget-session-1";
  claimed.deps.claimFinish = () => Promise.resolve(false);
  claimed.deps.extract = () =>
    assert.fail("the claimed run must not be finished again");
  assert.equal((await (await poll(claimed.deps)).json()).status, "pending");
  assert.deepEqual(claimed.gated, []);
  assert.equal(claimed.run.outcome, null);

  const unreadable = dependencies();
  unreadable.run.session_id = "widget-session-1";
  unreadable.deps.claimFinish = () => Promise.reject(new Error("no column"));
  assert.equal(
    (await (await poll(unreadable.deps)).json()).status,
    "completed"
  );
  assert.deepEqual(unreadable.gated, [findings]);
});

test("a slow investigation answers pending, then the result action recovers the gated outcome", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const pendingResponse = await receiveWidgetMessage(
    request(investigate),
    {
      from: () =>
        ({
          send: () => Promise.resolve(session([], "widget-session-2")),
        }) as unknown as ReturnType<RouteHandlerArgs["from"]>,
      waitUntil: () => undefined,
    },
    1,
    verify,
    deps
  );
  assert.deepEqual(await pendingResponse.json(), {
    run_id: runId,
    status: "pending",
  });
  assert.equal(run.outcome, null);
  const result = await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    {
      attachSession: (id) => {
        assert.equal(id, "widget-session-2");
        return completedSession();
      },
      ...noWork(),
    },
    100,
    verify,
    deps
  );
  assert.equal((await result.json()).status, "completed");
  assert.equal((run.outcome as { decision: string } | null)?.decision, "allow");
});

test("cancel closes an open run and stops its session; a settled run is left alone", async (t) => {
  enabled(t);
  const cancel = (deps: WidgetDependencies, cancelled: string[]) =>
    receiveWidgetMessage(
      request({
        action: "cancel",
        conversation_id: scope.conversationId,
        organization_id: scope.organizationId,
        run_id: runId,
      }),
      {
        attachSession: (id) =>
          ({
            cancel: (...args: unknown[]) => {
              assert.deepEqual(args, []);
              cancelled.push(id);
              return Promise.resolve();
            },
          }) as unknown as Session,
        ...noWork(),
      },
      100,
      verify,
      deps
    );
  const open = dependencies();
  open.run.session_id = "widget-session-1";
  const stopped: string[] = [];
  const body = await (await cancel(open.deps, stopped)).json();
  assert.equal(body.status, "failed");
  assert.equal(open.run.outcome?.reason, "cancelled");
  assert.deepEqual(stopped, ["widget-session-1"]);

  const settled = dependencies();
  settled.run.session_id = "widget-session-1";
  settled.run.outcome = {
    decision: "allow",
    message: allowed.message,
    reason: allowed.reason,
    status: "completed",
  };
  settled.deps.cancel = () => assert.fail("a settled run is never cancelled");
  const untouched: string[] = [];
  await cancel(settled.deps, untouched);
  assert.deepEqual(untouched, []);
});

test("a result read from another user or a duplicate start never starts work", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  const other = await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    noWork(),
    1,
    () =>
      Promise.resolve({
        ...scope,
        userId: "99999999-9999-4999-8999-999999999999",
      }),
    deps
  );
  assert.equal(other.status, 503);
  deps.claim = async () => ({ fresh: false, run: await deps.read(runId) });
  const duplicate = await receiveWidgetMessage(
    request(start),
    noWork(),
    1,
    verify,
    deps
  );
  assert.deepEqual(await duplicate.json(), {
    run_id: runId,
    status: "pending",
  });
});

test("a finish with no prose at all blocks with no findings", async (t) => {
  enabled(t);
  const { deps, gated } = dependencies();
  const response = await receiveWidgetMessage(
    request(investigate),
    {
      from: () =>
        ({
          send: () => Promise.resolve(session([event("turn.completed")])),
        }) as unknown as ReturnType<RouteHandlerArgs["from"]>,
      waitUntil: () => undefined,
    },
    200,
    verify,
    deps
  );
  const body = await response.json();
  assert.deepEqual(
    [body.decision, body.message, body.findings],
    ["block", null, null]
  );
  assert.equal(gated.length, 0);
});

test("a turn ends the wait: completed on turn.completed, failed on a failed, cancelled or input-waiting turn", async () => {
  const message = event("message.completed", {
    message: "Reconnect the inbox.",
  });
  const ends = await Promise.all(
    [
      event("turn.failed"),
      event("turn.cancelled"),
      event("session.failed"),
      event("turn.waiting", { on: "input" }),
    ].map((end) => waitForWidgetInvestigation(session([message, end])))
  );
  for (const outcome of ends) {
    assert.deepEqual(outcome, { status: "failed" });
  }
  const held = await waitForWidgetInvestigation(
    session([
      event("turn.waiting", { on: "tasks" }),
      message,
      event("turn.completed"),
    ])
  );
  assert.equal(held.status, "completed");
  assert.equal(
    held.status === "completed" && held.text,
    "Reconnect the inbox."
  );
  // A session.completed alone no longer marks a turn's end.
  assert.deepEqual(
    await waitForWidgetInvestigation(
      session([message, event("session.completed")])
    ),
    { status: "pending" }
  );
});

test("a failed session blocks its run once", async () => {
  const { deps, run } = dependencies();
  run.session_id = "widget-session-3";
  await failWidgetRun(runId, "widget-session-3", deps);
  assert.deepEqual(run.outcome, {
    decision: "block",
    message: null,
    reason: "session_failed",
    status: "failed",
  });
  deps.complete = () => assert.fail("a completed run is immutable");
  await failWidgetRun(runId, "widget-session-3", deps);
});

test("a filed ticket is taken from the tool's own result, whatever the write-up says", async () => {
  const ticketResult = (output: unknown, extra: object = {}) =>
    event("action.result", {
      result: {
        callId: "call-1",
        kind: "tool-result",
        output,
        toolName: "widget_file_ticket",
        ...extra,
      },
    });
  const url = "https://linear.app/acquisity/issue/ENG-14067/pre-warmed";
  const outcome = await waitForWidgetInvestigation(
    session([
      ticketResult({ existing: false, identifier: "ENG-14067", url }),
      event("message.completed", { message: "Engineering ticket filed." }),
      event("turn.completed"),
    ])
  );
  assert.deepEqual(outcome.status === "completed" && outcome.ticket, {
    id: "ENG-14067",
    url,
  });
  // A failed call, a mismatched link and another tool's output are never a ticket.
  const refused = await Promise.all(
    [
      ticketResult({ error: "Linear did not accept the ticket." }),
      ticketResult({ identifier: "ENG-1", url }),
      ticketResult({ identifier: "ENG-14067", url }, { isError: true }),
      ticketResult({ identifier: "ENG-14067", url }, { toolName: "other" }),
    ].map((result) =>
      waitForWidgetInvestigation(session([result, event("turn.completed")]))
    )
  );
  for (const none of refused) {
    assert.equal(none.status === "completed" && none.ticket, null);
  }
});

test("a reading a tool fired reaches the composer even when the write-up set it aside", async () => {
  const startUp =
    "This campaign was created less than a day ago and has no sends yet.";
  const notFound =
    "Reconnect failed because the email provider reported the mailbox not found.";
  const result = (toolName: string, output: unknown) =>
    event("action.result", {
      result: { callId: toolName, kind: "tool-result", output, toolName },
    });
  const outcome = await waitForWidgetInvestigation(
    session([
      result("widget_campaigns", {
        campaigns: [
          { live: { sendingRules: { reading: startUp } }, name: "Launch" },
          { live: { sendingRules: { reading: null } }, name: "Quiet" },
        ],
      }),
      // A second read of the same campaign states it once.
      result("widget_campaigns", {
        campaigns: [
          { live: { sendingRules: { reading: startUp } }, name: "Launch" },
        ],
      }),
      result("widget_inboxes", { reading: notFound }),
      event("message.completed", {
        message: "The live read says no sends yet; I'm not relying on it.",
      }),
      event("turn.completed"),
    ])
  );
  assert.equal(outcome.status, "completed");
  const { deps, gated, run } = dependencies();
  if (outcome.status === "completed") {
    await finishWidgetRun(run, "widget-session-readings", outcome, deps);
  }
  const [raw] = gated as WidgetFindings[];
  assert.ok(raw);
  // Readings lead the facts, marked for the composer.
  assert.deepEqual(composerInput(raw).facts.slice(0, 2), [
    { claim: `Campaign "Launch": ${startUp}`, reading: true },
    { claim: notFound, reading: true },
  ]);
  assert.deepEqual(
    raw.facts.slice(0, 2).map((fact) => fact.evidence),
    [
      { ref: "reading", tool: "widget_campaigns" },
      { ref: "reading", tool: "widget_inboxes" },
    ]
  );
});

test("what a run could not check is filed after its reply is saved", async () => {
  const result = (toolName: string, output: unknown) =>
    event("action.result", {
      result: { callId: toolName, kind: "tool-result", output, toolName },
    });
  const outcome = await waitForWidgetInvestigation(
    session([
      result("widget_billing", {
        sections: {},
        status: "ok",
        unavailable: [
          { reason: "timeout", section: "stripe" },
          { reason: "feature_off", section: "deliverability" },
        ],
      }),
      result("widget_orders", { status: "denied" }),
      result("report_capability_gap", {
        gap: { area: "orders", fact: "why an order waits", kind: "tool" },
        recorded: true,
      }),
      event("message.completed", { message: "Billing partly read." }),
      event("turn.completed"),
    ])
  );
  assert.equal(outcome.status, "completed");
  const { deps, run } = dependencies();
  const order: string[] = [];
  const filed: unknown[] = [];
  const { complete } = deps;
  deps.complete = (...args) => {
    order.push("complete");
    return complete(...args);
  };
  deps.fileGaps = (gaps, seen) => {
    filed.push({ facts: gaps.map((gap) => gap.fact), seen });
    return new Promise((resolve) =>
      setTimeout(() => {
        order.push("gaps filed");
        resolve();
      }, 5)
    );
  };
  if (outcome.status === "completed") {
    await finishWidgetRun(run, "widget-session-gaps", outcome, deps);
  }
  assert.deepEqual(filed, [
    {
      facts: ["the stripe section could not be read", "why an order waits"],
      seen: {
        conversationId: scope.conversationId,
        organizationId: scope.organizationId,
        runId: run.id,
      },
    },
  ]);
  assert.deepEqual(order, ["complete", "gaps filed"]);
});

test("a fired reading leads the composer's facts and a write-up fact calling it unconfirmed is dropped", () => {
  const fact = (claim: string, ref = "") => ({
    claim,
    entityIds: [],
    evidence: { ref, tool: "widget_inboxes" },
  });
  const notFound =
    "Reconnect failed because the email provider reported the mailbox not found. The mailbox no longer exists at the provider, so Reconnect can't fix it.";
  const likely =
    "New leads come first, so follow-ups wait until those leads get one. This is the likely reason follow-ups are low, not a certainty.";
  const written: WidgetFindings = {
    confidence: "medium",
    facts: [
      fact("All three sending accounts read as error."),
      fact(
        "The inbox read's interpretation says the mailbox was not found at the provider, while the recorded reconnect errors say authorization needs manual attention, so the cause is unconfirmed"
      ),
      fact(
        "The tool's own reading says the mailbox may no longer exist, but the recorded error text does not say that directly, so that cause is unconfirmed"
      ),
      // Unrelated uncertainty stays: only doubt about a reading is dropped.
      fact("Whether the refund covered this order could not be confirmed."),
    ],
    needsHuman: false,
    recommendation: "Stop retrying Reconnect.",
    report: "r",
  };
  const merged = withReadings(
    [fact(notFound, "reading"), fact(likely, "reading")],
    written
  );
  assert.ok(merged);
  assert.deepEqual(composerInput(merged).facts, [
    { claim: notFound, reading: true },
    // The tool's own hedge is kept word for word.
    { claim: likely, reading: true },
    { claim: "All three sending accounts read as error." },
    { claim: "Whether the refund covered this order could not be confirmed." },
  ]);
});

test("a filed refund ticket is the handoff to billing, so the customer gets a reply instead of a person", async () => {
  const { deps, gated, run } = dependencies();
  deps.extract = () => Promise.resolve({ ...findings, needsHuman: true });
  const url = "https://linear.app/acquisity/issue/ENG-15000/refund";
  const finish = (refund: boolean) =>
    finishWidgetRun(
      run,
      "widget-session-refund",
      {
        findings: null,
        status: "completed",
        text: "Refund request filed.",
        ticket: { id: "ENG-15000", url, ...(refund ? { refund } : {}) },
      },
      deps
    );
  await finish(true);
  await finish(false);
  const [refunded, other] = gated as WidgetFindings[];
  assert.equal(refunded?.needsHuman, false);
  // The findings contract carries only the ticket's id and url.
  assert.deepEqual(refunded?.ticket, { id: "ENG-15000", url });
  assert.equal(other?.needsHuman, true);
});

test("a ticket the model claims without a filed ticket result is dropped", async () => {
  const { deps, gated, run } = dependencies();
  deps.extract = () =>
    Promise.resolve({
      ...findings,
      ticket: {
        id: "ENG-15001",
        url: "https://linear.app/acquisity/issue/ENG-15001/made-up",
      },
    });
  await finishWidgetRun(
    run,
    "widget-session-claimed-ticket",
    {
      findings: null,
      status: "completed",
      text: "Filed ENG-15001.",
      ticket: null,
    },
    deps
  );
  const [claimed] = gated as WidgetFindings[];
  assert.equal(claimed?.ticket, undefined);
});

test("the ticket result carries whether Jev read it as a refund", async () => {
  const url = "https://linear.app/acquisity/issue/ENG-15000/refund";
  const outcome = await waitForWidgetInvestigation(
    session([
      event("action.result", {
        result: {
          callId: "call-1",
          kind: "tool-result",
          output: {
            existing: false,
            identifier: "ENG-15000",
            refund: true,
            url,
          },
          toolName: "widget_file_ticket",
        },
      }),
      event("turn.completed"),
    ])
  );
  assert.deepEqual(outcome.status === "completed" && outcome.ticket, {
    id: "ENG-15000",
    refund: true,
    url,
  });
});

test("stream observation starts at the turn's index, resets on a new turn, and reports a timeout as pending", async () => {
  const indexes: number[] = [];
  const stream = (events: StreamEvent[]) =>
    ({
      getEventStream: (options?: { startIndex?: number }) => {
        indexes.push(options?.startIndex ?? -1);
        return session(events).getEventStream();
      },
    }) as Pick<Session, "getEventStream">;
  const outcome = await waitForWidgetInvestigation(
    stream([
      event("result.completed", { result: findings }),
      event("turn.started"),
      event("result.completed", { result: { bad: true } }),
      event("turn.completed"),
    ]),
    7
  );
  assert.deepEqual(outcome, {
    findings: null,
    status: "completed",
    text: null,
    ticket: null,
  });
  assert.deepEqual(indexes, [7]);
  const open = {
    getEventStream: () => Promise.resolve(new ReadableStream<StreamEvent>()),
  } as Pick<Session, "getEventStream">;
  assert.deepEqual(await waitForWidgetInvestigation(open, 0, 5), {
    status: "pending",
  });
});

test("a finish the extractor cannot structure hands the prose to a human", async (t) => {
  enabled(t);
  const { deps, gated } = dependencies();
  deps.extract = () => Promise.resolve(null);
  const prose =
    "Your sending inbox looks disconnected, so nothing is going out right now.";
  const proseSession = session([
    event("message.completed", { finishReason: "stop", message: prose }),
    event("turn.completed"),
  ]);
  const response = await receiveWidgetMessage(
    request(investigate),
    {
      from: () =>
        ({
          send: () => Promise.resolve(proseSession),
        }) as unknown as ReturnType<RouteHandlerArgs["from"]>,
      waitUntil: () => undefined,
    },
    200,
    verify,
    deps
  );
  const body = await response.json();
  assert.equal(body.decision, "block");
  assert.equal(body.message, null);
  assert.equal(body.status, "completed");
  assert.equal(body.findings.needsHuman, true);
  assert.equal(body.findings.report, prose);
  assert.equal(gated.length, 0);
});

test("an overdue run with no answer is force-finished for a human, not left hanging", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  run.session_id = "widget-session-old";
  run.created_at = new Date(Date.now() - WIDGET_DEADLINE_MS - 1000);
  const result = await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    {
      attachSession: () => session([], "widget-session-old"),
      ...noWork(),
    },
    5,
    verify,
    deps
  );
  const body = await result.json();
  assert.equal(body.decision, "block");
  assert.equal(body.status, "completed");
  assert.equal(body.findings.needsHuman, true);
  assert.equal((run.outcome as { reason: string } | null)?.reason, "deadline");
});

const timedOutStripe = event("action.result", {
  result: {
    callId: "billing",
    kind: "tool-result",
    output: {
      sections: {},
      status: "ok",
      unavailable: [{ reason: "timeout", section: "stripe" }],
    },
    toolName: "widget_billing",
  },
});

test("an overdue run still files what it could not check", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  run.session_id = "widget-session-old";
  run.created_at = new Date(Date.now() - WIDGET_DEADLINE_MS - 1000);
  const filed: string[][] = [];
  deps.fileGaps = (gaps) => {
    filed.push(gaps.map((gap) => gap.fact));
    return Promise.resolve();
  };
  await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    {
      attachSession: () => session([timedOutStripe], "widget-session-old"),
      ...noWork(),
    },
    5,
    verify,
    deps
  );
  assert.equal((run.outcome as { reason: string } | null)?.reason, "deadline");
  assert.deepEqual(filed, [["the stripe section could not be read"]]);
});

test("a turn that fails after a read failed still files that gap", async () => {
  const outcome = await waitForWidgetInvestigation(
    session([timedOutStripe, event("turn.failed")])
  );
  assert.equal(outcome.status, "failed");
  const { deps, run } = dependencies();
  const filed: string[][] = [];
  deps.fileGaps = (gaps) => {
    filed.push(gaps.map((gap) => gap.fact));
    return Promise.resolve();
  };
  await finishWidgetRun(run, "widget-session-failed", outcome, deps);
  assert.deepEqual(filed, [["the stripe section could not be read"]]);
});

test("a teammate's inbox run skips the front door, verifies as staff, and keeps its own session", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const inbox = { ...scope, source: "inbox" as const };
  run.scope = inbox;
  deps.route = () => assert.fail("must not route a teammate's request");
  let verifiedAsStaff: boolean | undefined;
  let address = "";
  const response = await receiveWidgetMessage(
    request({ ...start, question: "can i speak with a human", staff: true }),
    {
      from: (to: string) => {
        address = to;
        return { send: () => Promise.resolve(completedSession()) };
      },
      waitUntil: () => undefined,
    } as unknown as Pick<RouteHandlerArgs, "from" | "waitUntil">,
    200,
    (input) => {
      verifiedAsStaff = input.staff;
      return Promise.resolve(inbox);
    },
    deps
  );
  assert.equal(response.status, 200);
  assert.equal(verifiedAsStaff, true);
  assert.equal(
    address,
    `${scope.organizationId}:${scope.conversationId}:${runId}:inbox`
  );

  // The customer's own token never reads a teammate's run.
  const read = await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    noWork(),
    200,
    verify,
    deps
  );
  assert.equal(read.status, 503);
});

// Both turns were investigated under lane routing (2026-09-20, conversations
// a78ebd97 and 869b6831), blocked at the gate and left the thread in human
// takeover. The router no longer picks a writer, so every turn reaches one.
const loggedRoute = { asksForHuman: 0.02, source: "jev" as const };

const docs = (slug: string) => `https://app.acquisity.ai/docs/${slug}`;
const GOOGLE_BLOCKED =
  "account-settings/faq/google-is-blocking-sign-in-when-connecting-my-email-and-calendar";
const DASHBOARD_TOTALS =
  "dashboard/faq/why-dont-dashboard-and-per-campaign-totals-match";
const SDR_KB =
  "ai-sdr/faq/inbox-replies/where-do-i-find-the-ai-sdr-knowledge-base-in-the-app";

/** A message that does not yet say what is wanted: the writer asks. */
const FRAGMENT = "fragment";

/** Replay one persistent conversation through the front door, turn by turn. */
async function replayThread(
  turns: string[],
  article: (latest: string) => string
) {
  const history: {
    citations?: { title: string; url: string }[];
    role: "assistant" | "customer";
    text: string;
  }[] = [];
  const seen: { cited: string[]; message: unknown; reason?: string }[] = [];
  for (const latest of turns) {
    const { deps, gated, run } = dependencies();
    deps.route = () => Promise.resolve(loggedRoute);
    deps.answerKb = (ask) => {
      const slug = article(typeof ask === "string" ? ask : ask.latest);
      return Promise.resolve(
        slug === FRAGMENT
          ? { citations: [], message: "Which totals do you mean?" }
          : {
              citations: [{ n: 1, title: slug, url: docs(slug) }],
              message: `From ${slug}.`,
            }
      );
    };
    // biome-ignore lint/performance/noAwaitInLoops: turns of one thread run in order.
    const response = await receiveWidgetMessage(
      request({
        ...start,
        history,
        message_id: crypto.randomUUID(),
        question: latest,
      }),
      // No session may start: an investigation is what ended in the takeover.
      noWork(),
      200,
      verify,
      deps
    );
    const body = (await response.json()) as {
      citations?: { url: string }[];
      message: unknown;
    };
    assert.deepEqual(gated, []);
    assert.equal(run.outcome?.decision, "allow", latest);
    assert.equal(
      (run.findings as WidgetFindings | null)?.needsHuman,
      undefined
    );
    const urls = (body.citations ?? []).map((c) => c.url);
    seen.push({
      cited: urls,
      message: body.message,
      reason: run.outcome?.reason,
    });
    history.push(
      { role: "customer", text: latest },
      {
        citations: urls.map((url) => ({ title: url, url })),
        role: "assistant",
        text: String(body.message),
      }
    );
  }
  return seen;
}

test("thread: a Google blocked-app question after a password-reset thread is answered from its own article, and the thread keeps getting replies", async (t) => {
  enabled(t);
  const seen = await replayThread(
    [
      "My password reset email never showed up. What should I check first?",
      "Spam is empty too. What next?",
      "Now Google says the app is blocked when I connect Email and Calendar.",
      "It is the Google blocked-app warning. What do I click next?",
      "okay thanks",
    ],
    (latest) => (latest.includes("Google") ? GOOGLE_BLOCKED : "auth/reset")
  );
  assert.deepEqual(seen[2].cited, [docs(GOOGLE_BLOCKED)]);
  assert.deepEqual(seen[3].cited, [docs(GOOGLE_BLOCKED)]);
  assert.ok(seen.every((turn) => typeof turn.message === "string"));
});

test("thread: an incomplete fragment gets the writer's question, its completion the dashboard article, and a jump to the AI SDR knowledge base a fresh one", async (t) => {
  enabled(t);
  const seen = await replayThread(
    [
      "the forgot-password email",
      "never arrived... what should I check first?",
      "and my dashboard totals",
      "do not match the campaign numbers... why can that happen?",
      "also the AI SDR knowledge base",
      "where do I find it in the app?",
    ],
    (latest) => {
      if (latest === "and my dashboard totals") {
        return FRAGMENT;
      }
      if (latest.startsWith("do not match")) {
        return DASHBOARD_TOTALS;
      }
      return latest.includes("AI SDR") || latest.startsWith("where do I")
        ? SDR_KB
        : "auth/reset";
    }
  );
  assert.equal(seen[2].message, "Which totals do you mean?");
  assert.ok(seen.every((turn) => turn.reason === "kb"));
  assert.deepEqual(seen[3].cited, [docs(DASHBOARD_TOTALS)]);
  assert.deepEqual(seen[5].cited, [docs(SDR_KB)]);
  assert.ok(seen.every((turn) => typeof turn.message === "string"));
});

// Both were investigated under lane routing on FRESH threads (2026-09-20, build fc818fd).
const freshRoute = () =>
  Promise.resolve({ asksForHuman: 0.04, source: "jev" as const });

test("fresh thread: a documented how-to is answered from its article, and a bare fragment gets the writer's question, neither touching the account", async (t) => {
  enabled(t);
  const google = {
    citations: [{ n: 1, title: "Google", url: docs(GOOGLE_BLOCKED) }],
    message: "Choose Advanced, then continue.",
  };
  for (const [asked, lane] of [
    [
      "Now Google says the app is blocked when I connect Email and Calendar.",
      google,
    ],
    [
      "and my dashboard totals",
      { citations: [], message: "Which totals do you mean?" },
    ],
  ] as const) {
    const { deps, gated, run } = dependencies();
    deps.route = freshRoute;
    deps.answerKb = () =>
      Promise.resolve<KbAnswer>({ ...lane, citations: [...lane.citations] });
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({ ...start, message_id: crypto.randomUUID(), question: asked }),
      noWork(),
      200,
      verify,
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.message, lane.message);
    assert.equal(run.outcome?.reason, "kb");
    assert.deepEqual(gated, []);
  }
});

test("an account question is investigated only with the toggle, and then with no help-center try", async (t) => {
  enabled(t);
  for (const toggled of [false, true]) {
    const { deps, gated } = dependencies();
    deps.route = freshRoute;
    let asked = false;
    deps.answerKb = () => {
      asked = true;
      return Promise.resolve(kbAnswer);
    };
    const { args, sends } = startedSessions();
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({
        ...(toggled ? investigate : start),
        message_id: crypto.randomUUID(),
        question: "why is my campaign not sending",
      }),
      args,
      200,
      verify,
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(asked, !toggled);
    assert.equal(sends.length, toggled ? 1 : 0);
    assert.equal(body.message, toggled ? allowed.message : kbAnswer.message);
    assert.deepEqual(gated, toggled ? [findings] : []);
  }
});

const startedSessions = () => {
  const sends: string[] = [];
  const args = {
    from: () =>
      ({
        send: (message: string) => {
          sends.push(message);
          return Promise.resolve(completedSession());
        },
      }) as unknown as ReturnType<RouteHandlerArgs["from"]>,
    waitUntil: () => undefined,
  };
  return { args, sends };
};

test("polls return persisted progress while answer preparation continues in the background", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  run.session_id = "widget-session-1";
  deps.progress = (_id, _session, progress) => {
    run.progress = progress;
    return Promise.resolve();
  };
  const { extract } = deps;
  let release: (() => void) | undefined;
  const paused = new Promise<void>((resolve) => {
    release = resolve;
  });
  deps.extract = async (...args) => {
    await paused;
    return extract(...args);
  };
  const background: Promise<unknown>[] = [];
  const response = await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    {
      attachSession: () => completedSession(),
      from: noWork().from,
      waitUntil: (work) => {
        background.push(work);
      },
    },
    1,
    verify,
    deps
  );
  const body = await response.json();
  assert.equal(body.status, "pending");
  assert.equal(body.progress.stage, "preparing");
  assert.equal(background.length, 1);
  release?.();
  await Promise.all(background);
  assert.equal(run.outcome?.status, "completed");
});

test("result polls do not rewrite progress already saved by the background watcher", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  run.session_id = "widget-session-1";
  run.progress = {
    checks: [{ id: "campaigns", status: "completed" }],
    sequence: 2,
    stage: "investigating",
  };
  let writes = 0;
  deps.progress = () => {
    writes += 1;
    return Promise.resolve();
  };
  const replay = session([
    event("actions.requested", {
      actions: [{ callId: "one", toolName: "widget_campaigns" }],
      sequence: 0,
    }),
    event("action.result", {
      result: { callId: "one", kind: "tool-result", output: {} },
      sequence: 0,
    }),
  ]);
  const response = await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    {
      ...noWork(),
      attachSession: () => replay,
    },
    100,
    verify,
    deps
  );
  assert.equal((await response.json()).status, "pending");
  assert.equal(writes, 0);
});

test("one finish deadline, bounded by the app's last poll and the finish claim, reaches extraction and the gate", async () => {
  const deadlines = async (ageMs: number) => {
    const { deps, run } = dependencies();
    run.created_at = new Date(Date.now() - ageMs);
    const seen: (AbortSignal | undefined)[] = [];
    deps.extract = (input) => {
      seen.push(input.signal);
      return Promise.resolve(findings);
    };
    deps.gate = (...args) => {
      seen.push(args[6]);
      return Promise.resolve(allowed);
    };
    await finishWidgetRun(
      run,
      "widget-session-deadline",
      { findings: null, status: "completed", text: "The inbox disconnected." },
      deps
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    return seen;
  };
  // Past the app's last poll: the finish runs out at once and fails closed.
  const late = await deadlines(280_000);
  assert.equal(late.length, 2);
  assert.equal(late[0], late[1]);
  assert.equal(late[0]?.aborted, true);
  // A fresh run still has most of the finish claim to spend.
  const fresh = await deadlines(0);
  assert.equal(fresh[0]?.aborted, false);
});

test("the finish budget is counted from the claim, history read included, and leaves the completion write inside the lease and the last poll", async () => {
  const LEASE_MS = 150_000;
  const POLL_WINDOW_MS = 285_000;
  const SAVE_MS = 15_000;
  const budget = async (claimAgeMs: number) => {
    const { deps, run } = dependencies();
    const createdAt = 1_000_000;
    run.created_at = new Date(createdAt);
    let now = createdAt + claimAgeMs;
    let granted: { at: number; ms: number } | undefined;
    deps.history = () => {
      now += 14_000;
      return Promise.resolve([]);
    };
    await finishWidgetRun(
      run,
      "widget-session-budget",
      { findings: null, status: "completed", text: "The inbox disconnected." },
      deps,
      {
        now: () => now,
        timeout: (ms) => {
          granted = { at: now, ms };
          return new AbortController().signal;
        },
      }
    );
    assert.ok(granted);
    // The model work may run to the deadline; the completion write then takes
    // up to its own database deadline.
    const savedAt = granted.at + granted.ms + SAVE_MS;
    const claimedAt = createdAt + claimAgeMs;
    assert.ok(savedAt - claimedAt <= LEASE_MS, `lease ${savedAt - claimedAt}`);
    assert.ok(
      savedAt - createdAt <= POLL_WINDOW_MS,
      `poll ${savedAt - createdAt}`
    );
    return granted.ms;
  };
  // An early claim: 14s of history comes out of the 150s lease.
  assert.equal(await budget(0), 119_000);
  // A late claim at run age 169s: the app's last poll is the limit.
  assert.equal(await budget(169_000), 85_000);
});

test("a recording the customer sent skips the front door and binds its id to the investigation", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  deps.route = () => assert.fail("must not route a recording follow-up");
  let auth: { attributes?: Record<string, unknown> } | undefined;
  const response = await receiveWidgetMessage(
    request({
      ...start,
      question: "(The customer sent the screen recording you asked for.)",
      recording: { id: "0f3c9d6e-1b2a-4c5d-8e9f-a0b1c2d3e4f5" },
    }),
    {
      from: () => ({
        send: (_message: string, { auth: sent }: { auth: typeof auth }) => {
          auth = sent;
          return Promise.resolve(completedSession());
        },
      }),
      waitUntil: () => undefined,
    } as unknown as Pick<RouteHandlerArgs, "from" | "waitUntil">,
    200,
    verify,
    deps
  );
  assert.equal(response.status, 200);
  assert.equal(
    auth?.attributes?.recordingId,
    "0f3c9d6e-1b2a-4c5d-8e9f-a0b1c2d3e4f5"
  );
});

test("two runs in one conversation use separate sessions with the second run's recording and auth", async (t) => {
  enabled(t);
  const first = dependencies();
  const second = dependencies();
  second.run.id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const recordingId = "second-run-recording";
  const sends: {
    address: string;
    auth: { attributes: Record<string, unknown> };
  }[] = [];
  const args = {
    from: (address: string) => ({
      send: (
        _message: string,
        { auth }: { auth: { attributes: Record<string, unknown> } }
      ) => {
        sends.push({ address, auth });
        return Promise.resolve(
          completedSession(`widget-session-${sends.length}`)
        );
      },
    }),
    waitUntil: () => undefined,
  } as unknown as Pick<RouteHandlerArgs, "from" | "waitUntil">;
  const initial = await receiveWidgetMessage(
    request(investigate),
    args,
    200,
    verify,
    first.deps
  );
  const followUp = await receiveWidgetMessage(
    request({ ...start, recording: { id: recordingId } }),
    args,
    200,
    verify,
    second.deps
  );
  assert.equal(initial.status, 200);
  assert.equal(followUp.status, 200);
  assert.equal(sends.length, 2);
  assert.notEqual(sends[0].address, sends[1].address);
  assert.equal(sends[1].auth.attributes.recordingId, recordingId);
  assert.equal(sends[1].auth.attributes.widgetRunId, second.run.id);
});

test("a member's recording still takes the help-center front door, and a malformed recording id is refused", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  let routed = false;
  const { route } = deps;
  deps.route = (...args) => {
    routed = true;
    return route(...args);
  };
  await receiveWidgetMessage(
    request({ ...start, recording: { id: "jam-1" } }),
    noWork(),
    200,
    () => Promise.resolve({ ...scope, role: "member" as const }),
    deps
  );
  assert.equal(routed, true);
  const refused = await receiveWidgetMessage(
    request({ ...start, recording: { id: "../jams" } }),
    noWork(),
    1,
    () => assert.fail("must not verify"),
    deps
  );
  assert.equal(refused.status, 400);
});

test("an owner or admin who turns on Investigate my workspace skips the front door and starts an investigation", async (t) => {
  enabled(t);
  const investigated = async (role: "owner" | "admin") => {
    const { deps } = dependencies();
    // Jev scores human and recording requests; no help-center reply is written.
    deps.answerKb = () => assert.fail("must not try the help center");
    let sent = false;
    const response = await receiveWidgetMessage(
      request({ ...start, mode: "investigate" }),
      {
        from: () => ({
          send: () => {
            sent = true;
            return Promise.resolve(completedSession());
          },
        }),
        waitUntil: () => undefined,
      } as unknown as Pick<RouteHandlerArgs, "from" | "waitUntil">,
      200,
      () => Promise.resolve({ ...scope, role }),
      deps
    );
    return response.status === 200 && sent;
  };
  assert.deepEqual(
    await Promise.all([investigated("owner"), investigated("admin")]),
    [true, true]
  );
});

test("a sticky investigation follow-up asking for a person whose ticket cannot be filed still investigates and is told to hand off, so the finish files it", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  deps.route = () =>
    Promise.resolve({
      asksForHuman: 0.99,
      source: "jev",
    });
  deps.fileTicket = () =>
    Promise.resolve({ error: "Linear did not accept the ticket." });
  const { args, sends } = startedSessions();
  const response = await receiveWidgetMessage(
    request({
      ...investigate,
      history: [{ role: "assistant", text: "I checked the campaign." }],
      question: "Can I talk to a person please?",
    }),
    args,
    200,
    verify,
    deps
  );
  assert.equal(response.status, 200);
  assert.equal(sends.length, 1);
  assert.ok(!sends[0].includes("already filed or reused"));
  assert.ok(sends[0].includes("set needsHuman true"));
  assert.notEqual(run.outcome?.reason, "asked_for_human");
});

test("Investigate my workspace from a member, or an owner the live database no longer backs, gets a help-center answer, and an unknown mode is refused", async (t) => {
  enabled(t);
  const member = dependencies();
  let routed = false;
  const { route } = member.deps;
  member.deps.route = (...args) => {
    routed = true;
    return route(...args);
  };
  member.deps.answerKb = () => Promise.resolve(kbAnswer);
  const memberResponse = await receiveWidgetMessage(
    request({ ...start, mode: "investigate" }),
    noWork(),
    200,
    () => Promise.resolve({ ...scope, role: "member" as const }),
    member.deps
  );
  assert.equal(routed, true);
  assert.equal(
    ((await memberResponse.json()) as Record<string, unknown>).message,
    kbAnswer.message
  );

  const denied = dependencies();
  denied.deps.verifyAccess = () => Promise.reject(new WorkspaceAccessDenied());
  const customers: (KbCustomer | undefined)[] = [];
  denied.deps.answerKb = (_ask, _log, _deps, customer) => {
    customers.push(customer);
    return Promise.resolve(kbAnswer);
  };
  const deniedResponse = await receiveWidgetMessage(
    request({ ...start, mode: "investigate" }),
    noWork(),
    200,
    verify,
    denied.deps
  );
  assert.equal(deniedResponse.status, 200);
  assert.equal(
    ((await deniedResponse.json()) as Record<string, unknown>).message,
    kbAnswer.message
  );
  assert.equal(customers.at(-1)?.canInvestigate, false);
  const refused = await receiveWidgetMessage(
    request({ ...start, mode: "kb" }),
    noWork(),
    1,
    () => assert.fail("must not verify"),
    denied.deps
  );
  assert.equal(refused.status, 400);
});

test("a teammate's follow-up reaches the investigator with the earlier team-only exchange", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const inbox = { ...scope, source: "inbox" as const };
  run.scope = inbox;
  deps.route = () => assert.fail("must not route a teammate's request");
  deps.inboxHistory = (asked) => {
    assert.equal(asked.id, runId);
    return Promise.resolve([
      { role: "teammate", text: "Why did campaign A stop sending?" },
      { role: "foreman", text: findings.report },
    ]);
  };
  const { args, sends } = startedSessions();
  const response = await receiveWidgetMessage(
    request({ ...start, question: "Check campaign B too.", staff: true }),
    args,
    200,
    () => Promise.resolve(inbox),
    deps
  );
  assert.equal(response.status, 200);
  assert.equal(sends.length, 1);
  assert.ok(
    withoutAskedAt(sends[0]).startsWith(
      "Check campaign B too.\n\nEARLIER TEAM-ONLY CONVERSATION"
    )
  );
  assert.ok(
    sends[0].endsWith(
      `\nTeammate: Why did campaign A stop sending?\nForeman: ${findings.report}`
    )
  );
});

test("a teammate's request still investigates when the team-only exchange cannot be read", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const inbox = { ...scope, source: "inbox" as const };
  run.scope = inbox;
  deps.inboxHistory = () => Promise.reject(new Error("database down"));
  const { args, sends } = startedSessions();
  const response = await receiveWidgetMessage(
    request({ ...start, question: "Check campaign B too.", staff: true }),
    args,
    200,
    () => Promise.resolve(inbox),
    deps
  );
  assert.equal(response.status, 200);
  assert.equal(sends.length, 1);
  assert.ok(withoutAskedAt(sends[0]).startsWith("Check campaign B too."));
  assert.ok(!sends[0].includes("EARLIER TEAM-ONLY CONVERSATION"));
});

test("a customer's investigation never reads the team-only exchange", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  deps.inboxHistory = () =>
    assert.fail("a customer run must not read inbox runs");
  const { args, sends } = startedSessions();
  const response = await receiveWidgetMessage(
    request(investigate),
    args,
    200,
    verify,
    deps
  );
  assert.equal(response.status, 200);
  assert.match(sends[0], ASKED_AT_FIRST);
  assert.deepEqual(sends.map(withoutAskedAt), [
    withHistory(investigate.question, undefined),
  ]);
});

const closedHours = {
  customerTimeZone: "America/New_York",
  enabled: true,
  nextOpenAt: "2026-10-19T13:00:00.000Z",
  nextOpenText: "Monday, Oct 19 at 9:00 AM EDT",
  open: false,
  replyTimeMinutes: 20,
  replyTimeText: "20 minutes",
  showReplyTime: true,
  timeZone: "America/New_York",
};
const INVITE =
  "Tell me what you need help with and I'll try to sort it out now. Anything I can't, I'll pass to our team, and their answer will come here in this chat.";
const asksForPerson = () =>
  Promise.resolve({ asksForHuman: 0.95, source: "jev" as const });
/** Records each code-filed ticket; `fails` makes Linear refuse it. */
const ticketFiler = (fails = false) => {
  const filed: { body: string; summary: string; title: string }[] = [];
  const fileTicket: NonNullable<WidgetDependencies["fileTicket"]> = (
    _scope,
    input
  ) => {
    filed.push(input);
    return Promise.resolve(
      fails
        ? { error: "Linear did not accept the ticket." }
        : {
            existing: false,
            identifier: "ENG-1",
            refund: false,
            url: "https://linear.app/acquisity/issue/ENG-1/x",
          }
    );
  };
  return { filed, fileTicket };
};

test("an ask for a person, at any hour, is answered and files the conversation's ticket instead of handing off", async (t) => {
  enabled(t);
  for (const officeHours of [
    closedHours,
    { ...closedHours, open: true },
    undefined,
  ]) {
    const { deps, run } = dependencies();
    const { fileTicket, filed } = ticketFiler();
    deps.route = asksForPerson;
    deps.fileTicket = fileTicket;
    deps.answerChat = () => Promise.resolve(kbAnswer);
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({ ...start, question: "Can I talk to a person?" }),
      noWork(),
      200,
      () =>
        Promise.resolve({ ...scope, ...(officeHours ? { officeHours } : {}) }),
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.decision, "allow");
    assert.equal(body.message, `${kbAnswer.message}\n\n${ANSWER_HERE}`);
    assert.deepEqual((body.findings as { ticket?: unknown }).ticket, {
      id: "ENG-1",
      url: "https://linear.app/acquisity/issue/ENG-1/x",
    });
    assert.equal(run.outcome?.reason, "ticket_instead_of_handoff");
    assert.equal(filed.length, 1);
    assert.ok(filed[0].body.includes("Can I talk to a person?"));
    assert.ok(filed[0].body.includes("Connect your calendar first"));
  }
});

test("a question about when a person is available gets the team's schedule in the writer's note, and the answer-comes-here line follows the answer", async (t) => {
  enabled(t);
  const schedule = {
    hoursText: ["Monday–Friday: 9:00 AM–5:00 PM"],
    timeZoneName: "Eastern Time",
    upcomingClosures: [
      { date: "2026-11-26", hours: "Closed all day", label: "Thanksgiving" },
    ],
  };
  for (const [officeHours, scheduled] of [
    [{ ...closedHours, ...schedule }, true],
    [{ ...closedHours, ...schedule, enabled: false }, false],
    [closedHours, false],
  ] as const) {
    const { deps } = dependencies();
    deps.route = () =>
      Promise.resolve({ asksForHuman: 0.93, source: "jev" as const });
    deps.fileTicket = ticketFiler().fileTicket;
    const notes: (string | undefined)[] = [];
    deps.answerChat = (_ask, _log, customer) => {
      notes.push(customer?.officeSchedule);
      return Promise.resolve(kbAnswer);
    };
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({
        ...start,
        question: "What are the times a human is available?",
      }),
      noWork(),
      200,
      () => Promise.resolve({ ...scope, officeHours }),
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    const note = notes.at(-1);
    assert.equal(body.message, `${kbAnswer.message}\n\n${ANSWER_HERE}`);
    if (scheduled) {
      assert.ok(note?.includes("Monday–Friday: 9:00 AM–5:00 PM"));
      assert.ok(note?.includes("Eastern Time"));
      assert.ok(note?.includes("2026-11-26 (Thanksgiving): Closed all day"));
    } else {
      assert.ok(notes.every((n) => n === undefined));
    }
  }
});

test("an ask for a person that states no need gets an invitation, with no ticket, writer, or sources", async (t) => {
  enabled(t);
  for (const mode of [undefined, "investigate"] as const) {
    const { deps, run } = dependencies();
    const { fileTicket, filed } = ticketFiler();
    deps.route = () =>
      Promise.resolve({ asksForHuman: 0.95, noNeed: true, source: "jev" });
    deps.fileTicket = fileTicket;
    deps.answerChat = (_ask, _log, customer) => {
      assert.ok(!customer?.ticketFiling, "no person writer runs");
      return new Promise(() => undefined);
    };
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({
        ...start,
        question: "Can I talk to a person?",
        ...(mode ? { mode } : {}),
      }),
      noWork(),
      200,
      verify,
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.decision, "allow");
    assert.equal(body.message, INVITE);
    assert.deepEqual(run.outcome?.citations ?? [], []);
    assert.equal(run.outcome?.reason, "person_invite");
    assert.equal(filed.length, 0);
  }
});

test("a second bare ask for a person after the invitation files the ticket instead of inviting again", async (t) => {
  enabled(t);
  for (const mode of [undefined, "investigate"] as const) {
    const { deps, run } = dependencies();
    const { fileTicket, filed } = ticketFiler();
    deps.route = () =>
      Promise.resolve({
        asksForHuman: 0.3,
        noNeed: true,
        personAsk: true,
        source: "jev",
      });
    deps.fileTicket = fileTicket;
    deps.answerChat = () => Promise.resolve(kbAnswer);
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    await receiveWidgetMessage(
      request({
        ...start,
        history: [
          { role: "customer", text: "Human agent" },
          { role: "assistant", text: INVITE },
        ],
        question: "I need to speak to a live agent",
        ...(mode ? { mode } : {}),
      }),
      noWork(),
      200,
      verify,
      deps
    );
    assert.notEqual(run.outcome?.reason, "person_invite", mode);
    assert.equal(filed.length, 1, mode);
  }
});

test("the answer-comes-here line is not repeated in a conversation that already has it", async (t) => {
  enabled(t);
  for (const [history, expected] of [
    [
      [
        { role: "customer" as const, text: "can i speak with human" },
        { role: "assistant" as const, text: `Sure. ${ANSWER_HERE}` },
      ],
      kbAnswer.message,
    ],
    [
      [{ role: "customer" as const, text: "can i speak with human" }],
      `${kbAnswer.message}\n\n${ANSWER_HERE}`,
    ],
  ] as const) {
    const { deps } = dependencies();
    const { fileTicket, filed } = ticketFiler();
    deps.route = asksForPerson;
    deps.fileTicket = fileTicket;
    deps.answerChat = () => Promise.resolve(kbAnswer);
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const response = await receiveWidgetMessage(
      request({ ...start, history, question: "a person please" }),
      noWork(),
      200,
      verify,
      deps
    );
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(body.message, expected);
    assert.equal(filed.length, 1);
  }
});

test("an ask for a person whose ticket cannot be filed falls back to the asked_for_human block", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const { fileTicket, filed } = ticketFiler(true);
  deps.route = asksForPerson;
  deps.fileTicket = fileTicket;
  deps.answerChat = () => Promise.resolve(kbAnswer);
  const response = await receiveWidgetMessage(
    request({ ...start, question: "Can I talk to a person?" }),
    noWork(),
    200,
    verify,
    deps
  );
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.decision, "block");
  assert.equal(run.outcome?.reason, "asked_for_human");
  assert.equal((run.findings as WidgetFindings).ticket, undefined);
  assert.equal(filed.length, 1);
});

test("findings that need a person file the ticket, and the gated reply says the answer will come here", async () => {
  const { deps, gated, run } = dependencies();
  const { fileTicket, filed } = ticketFiler();
  deps.extract = () => Promise.resolve({ ...findings, needsHuman: true });
  deps.fileTicket = fileTicket;
  await finishWidgetRun(
    run,
    "widget-session-ticket",
    { findings: null, status: "completed", text: "Needs a person." },
    deps
  );
  assert.equal((gated as WidgetFindings[])[0]?.needsHuman, false);
  // The composer is not told a ticket was filed, so the fixed line is the only one.
  assert.equal((gated as WidgetFindings[])[0]?.ticket, undefined);
  assert.equal(run.outcome?.message, `${allowed.message}\n\n${ANSWER_HERE}`);
  assert.equal(run.outcome?.reason, "ticket_instead_of_handoff in scope");
  assert.deepEqual((run.findings as WidgetFindings).ticket, {
    id: "ENG-1",
    url: "https://linear.app/acquisity/issue/ENG-1/x",
  });
  assert.equal(filed.length, 1);
  assert.ok(filed[0].summary.includes("Why did my campaign stop sending?"));
});

test("a blocked or failed finish files the ticket and says the answer will come here; a retryable block, a teammate's run and an unfiled ticket stay blocked", async () => {
  const finish = async (
    reason: string,
    {
      fails = false,
      inbox = false,
      outcome = {
        findings: null,
        status: "completed",
        text: "Needs a person.",
      } as Parameters<typeof finishWidgetRun>[2],
    } = {}
  ) => {
    const { deps, run } = dependencies({
      decision: "block",
      findings,
      message: null,
      reason,
    });
    const { fileTicket, filed } = ticketFiler(fails);
    if (inbox) {
      run.scope = { ...scope, source: "inbox" };
    }
    deps.extract = () => Promise.resolve(findings);
    deps.fileTicket = fileTicket;
    await finishWidgetRun(run, "widget-session-block", outcome, deps);
    return { filed, run };
  };
  const blocked = await finish("model_gate:unsafe");
  assert.equal(blocked.run.outcome?.decision, "allow");
  assert.equal(blocked.run.outcome?.message, ANSWER_HERE);
  assert.equal(
    blocked.run.outcome?.reason,
    "ticket_instead_of_handoff model_gate:unsafe"
  );
  assert.deepEqual((blocked.run.findings as WidgetFindings).ticket, {
    id: "ENG-1",
    url: "https://linear.app/acquisity/issue/ENG-1/x",
  });
  assert.equal((blocked.run.findings as WidgetFindings).needsHuman, false);
  assert.ok(blocked.filed[0].summary.includes("model_gate:unsafe"));

  const failed = await finish("", { outcome: { status: "failed" } });
  assert.equal(failed.run.outcome?.decision, "allow");
  assert.equal(failed.run.outcome?.message, ANSWER_HERE);
  assert.equal(
    failed.run.outcome?.reason,
    "ticket_instead_of_handoff session_failed"
  );

  for (const [reason, options] of [
    ["gate_unavailable", {}],
    ["model_gate:unsafe", { inbox: true }],
    ["model_gate:unsafe", { fails: true }],
  ] as const) {
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    const kept = await finish(reason, options);
    assert.equal(kept.run.outcome?.decision, "block");
    assert.equal(kept.run.outcome?.reason, reason);
    assert.equal(kept.filed.length, "fails" in options ? 1 : 0);
  }
});

test("an overdue investigation files the ticket instead of asking for a resend", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const { fileTicket, filed } = ticketFiler();
  deps.fileTicket = fileTicket;
  run.session_id = "widget-session-old";
  run.created_at = new Date(Date.now() - WIDGET_DEADLINE_MS - 1000);
  const result = await receiveWidgetMessage(
    request({
      action: "result",
      conversation_id: scope.conversationId,
      organization_id: scope.organizationId,
      run_id: runId,
    }),
    {
      attachSession: () => session([], "widget-session-old"),
      ...noWork(),
    },
    5,
    verify,
    deps
  );
  const body = await result.json();
  assert.equal(body.decision, "allow");
  assert.equal(body.message, ANSWER_HERE);
  assert.equal(body.retry, undefined);
  assert.equal(run.outcome?.reason, "ticket_instead_of_handoff deadline");
  assert.equal(filed.length, 1);
});

test("a toggled ask for a person files the ticket and still investigates", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const { fileTicket, filed } = ticketFiler();
  deps.route = asksForPerson;
  deps.fileTicket = fileTicket;
  const { args, sends } = startedSessions();
  await receiveWidgetMessage(
    request({ ...investigate, question: "Can I talk to a person please?" }),
    args,
    200,
    verify,
    deps
  );
  assert.equal(filed.length, 1);
  assert.equal(sends.length, 1);
  assert.ok(
    withoutAskedAt(sends[0]).startsWith("Can I talk to a person please?")
  );
  assert.ok(sends[0].includes("already filed or reused this conversation"));
  assert.notEqual(run.outcome?.reason, "asked_for_human");
});

test("a persisted filing receipt appends the answer-comes-here line to resolved, eligibility-cleared, and clarify finishes", async (t) => {
  setEnv(t, "WIDGET_NEXT_ACTION", "jev");
  const receipt = {
    existing: false,
    identifier: "ENG-42",
    refund: false,
    url: "https://linear.app/acquisity/issue/ENG-42/support",
  };
  for (const kind of ["resolved", "eligibility", "clarify"] as const) {
    const { deps, run } = dependencies();
    // A fresh poll reconstructs this run from its persisted findings JSON.
    run.findings = { ticketReceipt: receipt };
    deps.extract = () =>
      Promise.resolve({ ...findings, needsHuman: kind === "eligibility" });
    deps.handoffEligible = () => Promise.resolve(false);
    deps.fileTicket = () =>
      assert.fail("the confirmed ticket must not be filed again");
    // biome-ignore lint/performance/noAwaitInLoops: each branch uses its own run and mocks.
    await finishWidgetRun(
      run,
      "session-filed",
      {
        findings: null,
        status: "completed",
        text: "Done.",
        ...(kind === "clarify" ? { asked: "Which setting did you open?" } : {}),
      },
      deps
    );
    assert.equal(run.outcome?.message, `${allowed.message}\n\n${ANSWER_HERE}`);
    assert.equal((run.findings as WidgetFindings).needsHuman, false);
    // A toggled ask filed this receipt; the findings record it on the chat.
    assert.deepEqual((run.findings as WidgetFindings).ticket, {
      id: "ENG-42",
      url: "https://linear.app/acquisity/issue/ENG-42/support",
    });
  }
});

test("a confirmed refund ticket adds the answer-comes-here line without another write", async () => {
  const { deps, run } = dependencies(allowed);
  // The investigator's confirmed ticket is the one recorded, not a saved receipt.
  run.findings = {
    ticketReceipt: {
      existing: true,
      identifier: "ENG-7",
      refund: false,
      url: "https://linear.app/acquisity/issue/ENG-7/other",
    },
  };
  deps.extract = () => Promise.resolve({ ...findings, needsHuman: true });
  deps.fileTicket = () => assert.fail("a confirmed refund is already filed");
  await finishWidgetRun(
    run,
    "session-refund",
    {
      findings: null,
      status: "completed",
      text: "Refund filed.",
      ticket: {
        id: "ENG-42",
        refund: true,
        url: "https://linear.app/acquisity/issue/ENG-42/refund",
      },
    },
    deps
  );
  assert.equal(run.outcome?.message, `${allowed.message}\n\n${ANSWER_HERE}`);
  assert.equal((run.findings as WidgetFindings).needsHuman, false);
  assert.equal((run.findings as WidgetFindings).ticket?.id, "ENG-42");
  assert.equal(run.outcome?.decision, "allow");
});

test("only an explicit-person route restarts the guide draft with the server's person note", async (t) => {
  enabled(t);
  for (const kind of ["person", "question"] as const) {
    const { deps, run } = dependencies();
    const customers: (KbCustomer | undefined)[] = [];
    deps.answerChat = (_ask, _log, customer) => {
      customers.push(customer && { ...customer });
      return Promise.resolve(kbAnswer);
    };
    deps.route = () =>
      Promise.resolve({
        asksForHuman: kind === "question" ? 0 : 0.95,
        source: "jev" as const,
      });
    deps.fileTicket = ticketFiler().fileTicket;
    // biome-ignore lint/performance/noAwaitInLoops: compare each route's writer inputs independently.
    await receiveWidgetMessage(request(start), noWork(), 200, verify, deps);
    const ordinary = {
      askedAt: askedAtLine(scope, run.created_at),
      canInvestigate: true,
      role: scope.role,
      workspace: scope.organizationName,
    };
    assert.deepEqual(
      customers,
      kind === "person"
        ? [ordinary, { ...ordinary, ticketFiling: true }]
        : [ordinary]
    );
  }
});

test("an unreadable filing receipt still returns the allowed reply", async () => {
  const { deps, run } = dependencies();
  deps.readTicket = () => Promise.reject(new Error("db down"));
  await finishWidgetRun(
    run,
    "session-receipt",
    { findings: null, status: "completed", text: "Done." },
    deps
  );
  assert.equal(run.outcome?.decision, allowed.decision);
  assert.equal(run.outcome?.message, allowed.message);
});

test("a follow-up in a conversation that was filed gives the writer the status alone and the investigator the closing note; any other turn reads nothing", async (t) => {
  enabled(t);
  const note = {
    forInvestigator: "Status. The team's closing note: fixed the sync.",
    forWriters: "Status.",
  };
  const filed = [
    { role: "customer" as const, text: "my campaign stopped" },
    { role: "assistant" as const, text: `Checked it. ${ANSWER_HERE}` },
  ];
  const kb = dependencies();
  const reads: string[] = [];
  kb.deps.ticketNote = (verified) => {
    reads.push(verified.conversationId);
    return Promise.resolve(note);
  };
  const customers: (KbCustomer | undefined)[] = [];
  kb.deps.answerChat = (_ask, _log, customer) => {
    customers.push(customer);
    return Promise.resolve(kbAnswer);
  };
  kb.deps.route = kbRoute;
  await receiveWidgetMessage(
    request({ ...start, history: filed, question: "any news?" }),
    noWork(),
    200,
    verify,
    kb.deps
  );
  assert.equal(customers.at(-1)?.ticketNote, note.forWriters);
  for (const [id, history] of [
    ["cccccccc-3333-4333-8333-cccccccccccc", undefined],
    [
      "dddddddd-4444-4444-8444-dddddddddddd",
      [{ role: "assistant" as const, text: kbAnswer.message }],
    ],
  ] as const) {
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
    await receiveWidgetMessage(
      request({
        ...start,
        message_id: id,
        question: "next",
        ...(history ? { history: [...history] } : {}),
      }),
      noWork(),
      200,
      verify,
      kb.deps
    );
  }
  assert.equal(reads.length, 1);

  const looked = dependencies();
  looked.deps.ticketNote = () => Promise.resolve(note);
  const { args, sends } = startedSessions();
  await receiveWidgetMessage(
    request({ ...investigate, history: filed, question: "any news?" }),
    args,
    200,
    verify,
    looked.deps
  );
  assert.ok(
    sends[0].includes(
      `NOTE FROM THE APP, not written by the customer: ${note.forInvestigator}`
    )
  );
});

test("a member or client who presses the magnifying glass or reports a bug gets the conversation's ticket with the answer, or is told nothing was passed on", async (t) => {
  enabled(t);
  const bugRoute = () =>
    Promise.resolve({ asksForHuman: 0, bug: true, source: "jev" as const });
  for (const role of ["member", "client"] as const) {
    for (const [mode, route, fails] of [
      ["investigate", kbRoute, false],
      [undefined, bugRoute, false],
      [undefined, bugRoute, true],
    ] as const) {
      const { deps, run } = dependencies();
      const { fileTicket, filed } = ticketFiler(fails);
      deps.route = route;
      deps.fileTicket = fileTicket;
      deps.verifyAccess = () => assert.fail("a member is never investigated");
      const customers: (KbCustomer | undefined)[] = [];
      deps.answerChat = (_ask, _log, customer) => {
        customers.push(customer && { ...customer });
        return Promise.resolve(kbAnswer);
      };
      // biome-ignore lint/performance/noAwaitInLoops: each case needs its own fresh run.
      const response = await receiveWidgetMessage(
        request({
          ...start,
          message_id: crypto.randomUUID(),
          question: "My campaign stopped sending",
          ...(mode ? { mode } : {}),
        }),
        noWork(),
        200,
        () => Promise.resolve({ ...scope, role }),
        deps
      );
      const body = (await response.json()) as Record<string, unknown>;
      assert.equal(
        body.message,
        `${kbAnswer.message}\n\n${fails ? UNFILED_LINE : ANSWER_HERE}`
      );
      assert.equal(
        run.outcome?.reason,
        fails ? "kb" : "ticket_instead_of_handoff"
      );
      assert.equal(
        (run.findings as WidgetFindings | null)?.ticket?.id,
        fails ? undefined : "ENG-1"
      );
      if (!fails) {
        assert.ok((run.findings as WidgetFindings).report.length > 0);
      }
      assert.equal(filed.length, 1);
      assert.ok(filed[0].summary.includes(`a workspace ${role}`));
      assert.equal(customers.at(-1)?.ticketFiling, true);
    }
  }
});

const CITES_TRACE = /evidence reference/u;
const CITES_TIMELINE = /tool user_timeline/u;
const TRACE_URL =
  "https://app.axiom.co/acquisity-3nbk/trace?traceId=4bf92f3577b34da6a3ce929d0e0e4736";
const timeline = {
  callSteps: [{ elapsedMs: 6100, step: "sdk_connect", stepMs: 4200 }],
  networkTypes: ["3g"],
};
type Verify = NonNullable<Parameters<typeof receiveWidgetMessage>[3]>;
const verifyWithTimeline = (
  verified: Awaited<ReturnType<Verify>>,
  asked: (boolean | undefined)[],
  summary: Record<string, unknown> = timeline
): Verify =>
  ((input) => {
    asked.push(input.timeline);
    if (input.timeline) {
      input.onTimeline?.(summary);
    }
    return Promise.resolve(verified);
  }) as Verify;

test("a teammate's investigation reads the user's timeline and is told to name the slow step and cite its trace", async (t) => {
  enabled(t);
  const { deps, run } = dependencies();
  const inbox = { ...scope, source: "inbox" as const };
  run.scope = inbox;
  const asked: (boolean | undefined)[] = [];
  const { args, sends } = startedSessions();
  const staffTimeline = {
    ...timeline,
    callSteps: [{ ...timeline.callSteps[0], traceUrl: TRACE_URL }],
  };
  const response = await receiveWidgetMessage(
    request({ ...start, question: "why was this call slow?", staff: true }),
    args,
    200,
    verifyWithTimeline(inbox, asked, staffTimeline),
    deps
  );
  assert.equal(response.status, 200);
  assert.deepEqual(asked, [true]);
  assert.equal(sends.length, 1);
  assert.ok(withoutAskedAt(sends[0]).startsWith("why was this call slow?"));
  assert.ok(sends[0].includes(JSON.stringify(staffTimeline)));
  assert.match(sends[0], CITES_TRACE);
  assert.match(sends[0], CITES_TIMELINE);
  assert.equal(run.question.includes(TRACE_URL), false);
});

test("a message that stays at the front door never asks for the timeline", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  deps.route = () => Promise.resolve({ asksForHuman: 0, source: "jev" });
  deps.answerKb = () => Promise.resolve(kbAnswer);
  const asked: (boolean | undefined)[] = [];
  await receiveWidgetMessage(
    request(start),
    noWork(),
    200,
    verifyWithTimeline({ ...scope, role: "member" }, asked),
    deps
  );
  assert.deepEqual(asked, [false]);
});

test("a write-up that lists what it could not check files one gap per fact with no report_capability_gap call (ENG-20478)", async () => {
  const notLinked = event("action.result", {
    result: {
      callId: "site",
      kind: "tool-result",
      output: { status: "feature_off" },
      toolName: "widget_website",
    },
  });
  const outcome = await waitForWidgetInvestigation(
    session([
      timedOutStripe,
      notLinked,
      event("message.completed", {
        message: "Inboxes read. What I couldn't check: several things.",
      }),
      event("turn.completed"),
    ])
  );
  assert.equal(outcome.status, "completed");
  const { deps, gated, run } = dependencies();
  deps.extract = () =>
    Promise.resolve({
      ...findings,
      unchecked: [
        {
          area: "orders",
          fact: "why a managed domain is suspended",
          kind: "tool",
        },
        {
          area: "orders",
          fact: "whether sam@acme.com still has mailboxes",
          kind: "tool",
        },
        // The billing read failed and the website read was refused by design.
        {
          area: "billing",
          fact: "whether the latest invoice was paid",
          kind: "tool",
        },
        { area: "website", fact: "whether the site is live", kind: "tool" },
      ],
    });
  const filed: unknown[] = [];
  deps.fileGaps = (gaps) => {
    filed.push(
      gaps.map(({ area, details, fact, source }) => ({
        area,
        details,
        fact,
        source,
      }))
    );
    return Promise.resolve();
  };
  if (outcome.status === "completed") {
    await finishWidgetRun(run, "widget-session-unchecked", outcome, deps);
  }
  assert.deepEqual(filed, [
    [
      {
        area: "billing",
        details: undefined,
        fact: "the stripe section could not be read",
        source: "code",
      },
    ],
    [
      // The billing read failed, so its fact rides on that gap; the website
      // read was refused by design, so its tool fact files nothing.
      {
        area: "billing",
        details: ["whether the latest invoice was paid"],
        fact: "the stripe section could not be read",
        source: "code",
      },
      {
        area: "orders",
        details: [],
        fact: "why a managed domain is suspended",
        source: "reply",
      },
      // A fact that named workspace data goes on the area's general ticket.
      {
        area: "orders",
        details: ["one item that named workspace data, left out"],
        fact: "something a reply said could not be checked",
        source: "reply",
      },
    ],
  ]);
  // The list is for filing only: the gate and the stored findings never carry it.
  assert.equal(gated.length, 1);
  assert.equal("unchecked" in (gated[0] as object), false);
  assert.equal(JSON.stringify(run.findings).includes("unchecked"), false);
});

test("an area counts as refused only while its latest read refused the whole check", async () => {
  const read = (callId: string, output: unknown) =>
    event("action.result", {
      result: {
        callId,
        kind: "tool-result",
        output,
        toolName: "widget_website",
      },
    });
  const retried = await waitForWidgetInvestigation(
    session([
      read("a", { status: "invalid_input" }),
      read("b", { projects: [] }),
      event("turn.completed"),
    ])
  );
  assert.equal(retried.status === "completed" && retried.refused, undefined);
  const refused = await waitForWidgetInvestigation(
    session([read("a", { status: "feature_off" }), event("turn.completed")])
  );
  assert.deepEqual(refused.status === "completed" && refused.refused, [
    "website",
  ]);
});

test("the reply's facts are filed only after the tool gaps finish", async () => {
  const outcome = await waitForWidgetInvestigation(
    session([
      timedOutStripe,
      event("message.completed", { message: "I couldn't check the invoice." }),
      event("turn.completed"),
    ])
  );
  const { deps, run } = dependencies();
  deps.extract = () =>
    Promise.resolve({
      ...findings,
      unchecked: [
        { area: "billing", fact: "whether an invoice was paid", kind: "tool" },
      ],
    });
  const order: string[] = [];
  deps.fileGaps = (gaps) => {
    const label = gaps[0]?.details ? "reply" : "tools";
    order.push(`${label} started`);
    return new Promise((resolve) =>
      setTimeout(() => {
        order.push(`${label} done`);
        resolve();
      }, 5)
    );
  };
  if (outcome.status === "completed") {
    await finishWidgetRun(run, "widget-session-order", outcome, deps);
  }
  assert.deepEqual(order, [
    "tools started",
    "tools done",
    "reply started",
    "reply done",
  ]);
});

test("a reply about an area the workspace's features close files nothing (ENG-20478, ENG-20514)", async () => {
  const outcome = await waitForWidgetInvestigation(
    session([
      event("message.completed", {
        message: "I couldn't read your site's status.",
      }),
      event("turn.completed"),
    ])
  );
  const { deps, run } = dependencies();
  run.scope = {
    ...run.scope,
    areasOff: ["website"],
    featuresOff: ["ai website creator"],
  };
  deps.extract = () =>
    Promise.resolve({
      ...findings,
      unchecked: [
        {
          area: "website",
          fact: "site status and publish state",
          kind: "tool",
        },
      ],
    });
  const filed: unknown[] = [];
  deps.fileGaps = (gaps) => {
    filed.push(gaps);
    return Promise.resolve();
  };
  assert.equal(outcome.status, "completed");
  await finishWidgetRun(run, "widget-session-closed", outcome, deps);
  assert.deepEqual(filed, []);
});

test("an orders read whose next step is a refund never ends in a reply asking whether to refund (ENG-20615)", async () => {
  const orderId = "4ca90c58-0000-4000-8000-000000000000";
  const ordersRead = event("action.result", {
    result: {
      callId: "orders",
      kind: "tool-result",
      output: {
        sections: {
          attention: [
            {
              kind: "finished",
              nextStep: "refund_unfinished",
              orderId,
              unfinishedInboxCount: 9,
            },
          ],
        },
        status: "ok",
        unavailable: [],
      },
      toolName: "widget_orders",
    },
  });
  const outcome = await waitForWidgetInvestigation(
    session([
      ordersRead,
      event("message.completed", {
        message:
          "The order finished with 27 of 36 inboxes; its next step is a refund.",
      }),
      event("turn.completed"),
    ])
  );
  assert.equal(outcome.status, "completed");
  const { deps, run } = dependencies();
  deps.extract = () =>
    Promise.resolve({
      confidence: "high",
      facts: [
        {
          claim:
            "The 5 October order finished with 27 of 36 inboxes, and its next step is that the team refunds what couldn't be set up.",
          entityIds: [orderId],
          evidence: {
            ref: "attention.nextStep:refund_unfinished",
            tool: "widget_orders",
          },
        },
      ],
      needsHuman: false,
      recommendation:
        "Ask the customer whether they want the 9 missing inboxes refunded.",
      report: "Order parked with refund_unfinished.",
    });
  const composed: string[] = [];
  deps.gate = (gateScope, gateQuestion, gateFindings) =>
    replyGate(gateScope, gateQuestion, gateFindings, {
      compose: () => {
        composed.push("x");
        return Promise.resolve(
          composed.length === 1
            ? "Your order finished with 27 of 36 inboxes. Do you want the 9 missing inboxes refunded?"
            : "Your order finished with 27 of 36 inboxes. Our team will refund the 9 that couldn't be set up, so you don't need to do anything."
        );
      },
      judge: () => Promise.resolve({ decision: "allow", reason: "in scope" }),
      resolve: () =>
        Promise.resolve({
          domains: new Set<string>(),
          emails: new Set<string>(),
          slugs: new Set<string>(),
          uuids: new Set([orderId]),
        }),
    });
  await finishWidgetRun(run, "widget-session-refund", outcome, deps);
  const message =
    (run.outcome as { message: string | null } | null)?.message ?? "";
  assert.equal(composed.length, 2);
  assert.doesNotMatch(message, ASKS_ABOUT_REFUND);
  assert.match(message, TEAM_REFUNDS);
});

test("what the turn's workspace reads returned reaches the gate to vouch for their identifiers (ENG-20659)", async () => {
  const outcome = await waitForWidgetInvestigation(
    session([
      event("action.result", {
        result: {
          callId: "kb",
          kind: "tool-result",
          output: {
            sections: { knowledgeBase: { text: "Podcast on youtube.com" } },
            status: "ok",
          },
          toolName: "widget_ai_generation",
        },
      }),
      event("action.result", {
        result: {
          callId: "issues",
          kind: "tool-result",
          output: { issues: [{ text: "Seen on rival-agency.com" }] },
          toolName: "widget_known_issues",
        },
      }),
      event("message.completed", {
        message: "The knowledge base names youtube.com.",
      }),
      event("turn.completed"),
    ])
  );
  assert.equal(outcome.status, "completed");
  const vouched = outcome.status === "completed" ? outcome.vouched : undefined;
  assert.deepEqual(vouched?.domains, ["youtube.com"]);
  const { deps, run } = dependencies();
  const passed: unknown[] = [];
  deps.gate = (...args) => {
    passed.push(args.at(-1));
    return Promise.resolve(allowed);
  };
  await finishWidgetRun(run, "widget-session-vouch", outcome, deps);
  assert.deepEqual(passed, [vouched]);
});

test("an owner's inbox question redrafts with the Google-suspended counts; other turns, members and failed reads keep the plain draft", async (t) => {
  enabled(t);
  const found = {
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 6,
    inboxes: 18,
    named: { other: [], suspended: [] },
    otherErrors: 0,
  };
  const ordinary = {
    canInvestigate: true,
    role: scope.role,
    workspace: scope.organizationName,
  };
  const cases = [
    {
      expected: [ordinary, { ...ordinary, googleSuspended: found }],
      question: "Google suspended 18 inboxes",
      read: () => Promise.resolve(found),
      reads: 1,
    },
    {
      expected: [ordinary],
      question: "How do I add a lead to a campaign?",
      read: () => Promise.resolve(found),
      reads: 0,
    },
    {
      expected: [ordinary],
      question: "4 of my inboxes aren't working",
      read: () => Promise.resolve(null),
      reads: 1,
    },
    {
      expected: [ordinary],
      question: "4 of my inboxes aren't working",
      read: () => Promise.reject(new Error("app down")),
      reads: 1,
    },
    {
      expected: [{ ...ordinary, canInvestigate: false, role: "member" }],
      question: "Google suspended 18 inboxes",
      read: () => Promise.resolve(found),
      reads: 0,
      role: "member" as const,
    },
  ];
  for (const { expected, question, read, reads, role } of cases) {
    const { deps, run } = dependencies();
    const customers: (KbCustomer | undefined)[] = [];
    let calls = 0;
    deps.answerChat = (_ask, _log, customer) => {
      customers.push(customer && { ...customer });
      return Promise.resolve(kbAnswer);
    };
    deps.googleSuspended = (verified) => {
      calls += 1;
      assert.equal(verified.organizationId, scope.organizationId);
      return read();
    };
    deps.route = () => Promise.resolve({ asksForHuman: 0, source: "jev" });
    // biome-ignore lint/performance/noAwaitInLoops: compare each case's writer inputs independently.
    const response = await receiveWidgetMessage(
      request({ ...start, question }),
      noWork(),
      200,
      role ? () => Promise.resolve({ ...scope, role }) : verify,
      deps
    );
    assert.equal(response.status, 200, question);
    assert.equal(calls, reads, question);
    assert.deepEqual(
      customers,
      expected.map((customer) => ({
        askedAt: askedAtLine(scope, run.created_at),
        ...customer,
      })),
      question
    );
  }
});

test("a ticket-filing turn that also finds suspended domains redrafts once with both notes", async (t) => {
  enabled(t);
  const found = {
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 2,
    inboxes: 6,
    named: { other: [], suspended: [] },
    otherErrors: 1,
  };
  const { deps, run } = dependencies();
  const customers: (KbCustomer | undefined)[] = [];
  deps.answerChat = (_ask, _log, customer) => {
    customers.push(customer && { ...customer });
    return Promise.resolve(kbAnswer);
  };
  deps.googleSuspended = () => Promise.resolve(found);
  deps.route = () =>
    Promise.resolve({ asksForHuman: 0.95, source: "jev" as const });
  deps.fileTicket = ticketFiler().fileTicket;
  await receiveWidgetMessage(
    request({ ...start, question: "my inboxes are dead, I want a person" }),
    noWork(),
    200,
    verify,
    deps
  );
  const ordinary = {
    askedAt: askedAtLine(scope, run.created_at),
    canInvestigate: true,
    role: scope.role,
    workspace: scope.organizationName,
  };
  assert.deepEqual(customers, [
    ordinary,
    { ...ordinary, googleSuspended: found, ticketFiling: true },
  ]);
});

test("a front-door turn that drops the guide draft cancels the suspension read", async (t) => {
  enabled(t);
  const { deps } = dependencies();
  let readSignal: AbortSignal | undefined;
  deps.answerChat = () => Promise.resolve(kbAnswer);
  deps.googleSuspended = (_verified, _named, signal) => {
    readSignal = signal;
    return new Promise(() => undefined);
  };
  deps.route = () =>
    Promise.resolve({ asksForHuman: 0, refund: true, source: "jev" as const });
  deps.fileTicket = ticketFiler().fileTicket;
  await receiveWidgetMessage(
    request({ ...start, question: "refund the inboxes Google suspended" }),
    noWork(),
    200,
    verify,
    deps
  );
  assert.equal(readSignal?.aborted, true);
});
