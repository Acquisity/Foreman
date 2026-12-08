import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createWidgetTicket,
  invokeProvider,
  WIDGET_TICKET_OWNER,
} from "./executor/dispatch.js";
import { WIDGET_TOOLKIT } from "./executor/endpoint.js";
import { executorTransport } from "./executor/transport.js";
import { verifiedWidgetContext } from "./widget.fixture.js";
import { assertWidgetPath, WIDGET_TICKET_PATH } from "./widget-policy.js";
import { widgetAuth } from "./widget-scope.js";
import {
  REFUND_TICKET,
  WIDGET_FEEDBACK_PROJECT_ID,
} from "./widget-support-report.js";

process.env.ACQUISITY_ORIGIN ??= "https://app.acquisity.ai";
const CHAT = `https://app.acquisity.ai/dashboard/admin/support?conversation=${verifiedWidgetContext.conversationId}`;
const POINTER =
  "The conversation, the verified workspace and the ids are in the Support report document attached to this ticket.";
const link = (url = CHAT) => [{ title: "Support chat", url }];

const initiator = widgetAuth(verifiedWidgetContext);
const ctx = () =>
  ({
    abortSignal: AbortSignal.timeout(1000),
    getToken: async () => ({ token: "test-token" }),
    session: { auth: { current: initiator, initiator } },
  }) as never;

const withTransport = async (run: () => Promise<unknown>) => {
  const original = executorTransport.call;
  const connector = process.env.EXECUTOR_MCP_CONNECTOR_SUPPORT;
  process.env.EXECUTOR_MCP_CONNECTOR_SUPPORT = "executor.test/widget";
  const calls: unknown[][] = [];
  executorTransport.call = ((...args: unknown[]) => {
    calls.push(args);
    return Promise.resolve({ data: {}, ok: true });
  }) as typeof executorTransport.call;
  try {
    await run();
  } finally {
    executorTransport.call = original;
    if (connector === undefined) {
      delete process.env.EXECUTOR_MCP_CONNECTOR_SUPPORT;
    } else {
      process.env.EXECUTOR_MCP_CONNECTOR_SUPPORT = connector;
    }
  }
  return calls;
};

/** The write goes out on the widget toolkit with the session's token, never the shared catalog. */
const assertWidgetWire = (call: unknown[] | undefined) => {
  const wire = call?.[0] as { toolkit?: string; token?: string } | undefined;
  assert.equal(wire?.toolkit, WIDGET_TOOLKIT);
  assert.equal(wire?.token, "test-token");
};

test("the widget ticket is Aaron's, delegated to Foreman, linked to the session's chat, with no ids in its body", async () => {
  const [call] = await withTransport(() =>
    createWidgetTicket(ctx(), {
      body: "Report",
      kind: "case",
      title: "Inbox fails",
    })
  );
  assert.equal(call?.[1], WIDGET_TICKET_PATH);
  assertWidgetWire(call);
  assert.deepEqual(call?.[2], {
    assignee: "Aaron Fraga",
    delegate: WIDGET_TICKET_OWNER.delegate,
    description: `Report\n\n${POINTER}`,
    labels: ["Improvement"],
    links: link(),
    priority: 3,
    project: "P-ENG-20",
    state: "Triage",
    team: "Engineering Team",
    title: "Inbox fails",
  });
});

test("a refund ticket goes to the billing queue, and only in that exact shape", async () => {
  const [call] = await withTransport(() =>
    createWidgetTicket(ctx(), {
      body: "Report",
      kind: "refund",
      title: "Refund request",
    })
  );
  assertWidgetWire(call);
  assert.deepEqual(call?.[2], {
    assignee: "Aaron Fraga",
    delegate: WIDGET_TICKET_OWNER.delegate,
    description: `Report\n\n${POINTER}`,
    labels: [...REFUND_TICKET.labels, "Chore"],
    links: link(),
    priority: 3,
    project: REFUND_TICKET.project,
    state: "Triage",
    team: "Engineering Team",
    title: "Refund request",
  });
  const refused = (error: { code?: string }) =>
    error.code === "customer_scope_required";
  const calls = await withTransport(async () => {
    // Half the refund shape, or another label, is not the billing queue.
    await assert.rejects(
      invokeProvider(ctx(), WIDGET_TICKET_PATH, {
        ...WIDGET_TICKET_OWNER,
        description: "x",
        labels: [...REFUND_TICKET.labels, "Chore"],
        links: link(),
        priority: 3,
        state: "Triage",
        team: "Engineering Team",
        title: "Unsafe",
      }),
      refused
    );
    await assert.rejects(
      invokeProvider(ctx(), WIDGET_TICKET_PATH, {
        ...WIDGET_TICKET_OWNER,
        description: "x",
        labels: [...REFUND_TICKET.labels, "Bug"],
        links: link(),
        priority: 3,
        project: REFUND_TICKET.project,
        state: "Triage",
        team: "Engineering Team",
        title: "Unsafe",
      }),
      refused
    );
  });
  assert.equal(calls.length, 0);
});

test("a report on a Foreman reply goes to the chat widget project", async () => {
  const [call] = await withTransport(() =>
    createWidgetTicket(ctx(), {
      body: "Report",
      kind: "feedback",
      title: "Foreman named the wrong plan",
    })
  );
  assert.deepEqual(call?.[2], {
    assignee: "Aaron Fraga",
    delegate: WIDGET_TICKET_OWNER.delegate,
    description: `Report\n\n${POINTER}`,
    labels: ["Improvement"],
    links: link(),
    priority: 3,
    project: WIDGET_FEEDBACK_PROJECT_ID,
    state: "Triage",
    team: "Engineering Team",
    title: "Foreman named the wrong plan",
  });
});

test("a feature request waits in Backlog for the feature grouping, undelegated, in only that shape", async () => {
  const [call] = await withTransport(() =>
    createWidgetTicket(ctx(), {
      body: "Report",
      kind: "feature",
      title: "Text alerts on lead replies",
    })
  );
  assertWidgetWire(call);
  assert.deepEqual(call?.[2], {
    assignee: "James Keeble",
    description: `Report\n\n${POINTER}`,
    labels: ["Feature Request", "Needs grouping"],
    links: link(),
    priority: 3,
    project: "P-ENG-20",
    state: "Backlog",
    team: "Engineering Team",
    title: "Text alerts on lead replies",
  });
  const refused = (error: { code?: string }) =>
    error.code === "customer_scope_required";
  const feature = {
    assignee: "James Keeble",
    description: "x",
    labels: ["Feature Request", "Needs grouping"],
    links: link(),
    priority: 3,
    project: "P-ENG-20",
    state: "Backlog",
    team: "Engineering Team",
    title: "Unsafe",
  };
  const calls = await withTransport(async () => {
    // Delegated, so triage would route it; one label short; or in Triage.
    for (const unsafe of [
      { ...feature, delegate: WIDGET_TICKET_OWNER.delegate },
      { ...feature, labels: ["Feature Request"] },
      { ...feature, state: "Triage" },
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: each refusal is checked in turn.
      await assert.rejects(
        invokeProvider(ctx(), WIDGET_TICKET_PATH, unsafe),
        refused
      );
    }
  });
  assert.equal(calls.length, 0);
});

test("a widget session cannot shape the ticket write itself", async () => {
  const refused = (error: { code?: string; dispatched?: unknown }) =>
    error.code === "customer_scope_required" && error.dispatched === false;
  const calls = await withTransport(async () => {
    // No support chat link.
    await assert.rejects(
      invokeProvider(ctx(), WIDGET_TICKET_PATH, {
        ...WIDGET_TICKET_OWNER,
        description: "No link",
        state: "Triage",
        team: "Engineering Team",
        title: "Unsafe",
      }),
      refused
    );
    // Another conversation's chat, or a second link beside this one.
    await assert.rejects(
      invokeProvider(ctx(), WIDGET_TICKET_PATH, {
        ...WIDGET_TICKET_OWNER,
        description: "x",
        links: link(
          "https://app.acquisity.ai/dashboard/admin/support?conversation=00000000-0000-4000-8000-000000000000"
        ),
        state: "Triage",
        team: "Engineering Team",
        title: "Unsafe",
      }),
      refused
    );
    await assert.rejects(
      invokeProvider(ctx(), WIDGET_TICKET_PATH, {
        ...WIDGET_TICKET_OWNER,
        description: "x",
        links: [...link(), { title: "Other", url: "https://example.com" }],
        state: "Triage",
        team: "Engineering Team",
        title: "Unsafe",
      }),
      refused
    );
    // Right link, but a field the lane does not own.
    await assert.rejects(
      invokeProvider(ctx(), WIDGET_TICKET_PATH, {
        ...WIDGET_TICKET_OWNER,
        assignee: "Someone",
        description: "x",
        links: link(),
        state: "Triage",
        team: "Engineering Team",
        title: "Unsafe",
      }),
      refused
    );
    // Another delegate, or none, is not the widget lane's ticket.
    await assert.rejects(
      invokeProvider(ctx(), WIDGET_TICKET_PATH, {
        assignee: WIDGET_TICKET_OWNER.assignee,
        description: "x",
        links: link(),
        state: "Triage",
        team: "Engineering Team",
        title: "Unsafe",
      }),
      refused
    );
  });
  assert.equal(calls.length, 0);
  // The generic provider tool checks the read catalog, which never lists the write.
  assert.throws(() => assertWidgetPath(WIDGET_TICKET_PATH));
});
