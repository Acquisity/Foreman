import assert from "node:assert/strict";
import { test } from "node:test";
import { verifiedWidgetContext as scope } from "./widget.fixture.js";
import type { WidgetTicketReceipt } from "./widget-run-store.js";
import type { LinkedTicket } from "./widget-support-report.js";
import { ask, created, linkedTicket } from "./widget-ticket.fixture.js";
import { fileTicketFor } from "./widget-ticket.js";

// Feature requests the widget files (ENG-22153), split from
// widget_file_ticket.test.ts to keep each file under 1,000 lines.

process.env.ACQUISITY_ORIGIN ??= "https://app.acquisity.ai";

const featureAsk = (summary: string) => ({
  ...ask(summary),
  feature: true as const,
  title: summary,
});
const featureTicket = (
  identifier: string,
  title: string,
  stateType = "backlog",
  grouping = true
): LinkedTicket => ({
  ...linkedTicket(identifier, "feature", stateType),
  grouping,
  title,
});
/** The filer's dependencies with these linked tickets; records what it creates, follows up and saves. */
const featureDeps = (
  linked: LinkedTicket[],
  saved: WidgetTicketReceipt | null = null
) => {
  const seen = {
    created: [] as string[],
    followedUp: [] as { identifier: string; stateType: string }[],
    read: 0,
    saved: 0,
  };
  const deps = {
    create: (_ctx: unknown, input: { kind: string }) => {
      seen.created.push(input.kind);
      return created("ENG-22")();
    },
    followUp: (ticket: { identifier: string; stateType: string }) => {
      seen.followedUp.push({
        identifier: ticket.identifier,
        stateType: ticket.stateType,
      });
      return Promise.resolve();
    },
    linked: () => Promise.resolve(linked),
    readReceipt: () => {
      seen.read += 1;
      return Promise.resolve(saved);
    },
    refund: () => assert.fail("a feature request is never a refund"),
    report: () => Promise.resolve(true),
    saveReceipt: () => {
      seen.saved += 1;
      return Promise.resolve();
    },
    search: () =>
      Promise.resolve({ createdAfter: null, issues: [], truncated: false }),
  };
  return { deps: deps as never, seen };
};
const RUN = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";

test("a feature request beside the chat's bug ticket files its own report, never asking the refund check", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    Promise.reject(new Error("unexpected transport"))
  );
  const { deps, seen } = featureDeps([linkedTicket("ENG-20", "case")]);
  const filed = await fileTicketFor(
    scope,
    featureAsk("Can it text me when a lead replies?"),
    new AbortController().signal,
    RUN,
    deps
  );
  assert.deepEqual(filed, {
    existing: false,
    feature: true,
    identifier: "ENG-22",
    refund: false,
    url: "https://linear.app/acquisity/issue/ENG-22/x",
  });
  assert.deepEqual(seen.created, ["feature"]);
});

test("the same ask joins the chat's feature report without reopening it; a different ask files its own", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    Promise.reject(new Error("unexpected transport"))
  );
  const sms = "Can it text me when a lead replies?";
  const repeat = featureDeps([featureTicket("ENG-22", sms)]);
  const again = await fileTicketFor(
    scope,
    featureAsk(` ${sms.toUpperCase()} `),
    new AbortController().signal,
    RUN,
    repeat.deps
  );
  assert.equal("identifier" in again && again.identifier, "ENG-22");
  assert.equal("feature" in again && again.feature, true);
  assert.deepEqual(repeat.seen.created, []);
  // Followed up as started, so a report the sweep closed is never moved back to Todo.
  assert.deepEqual(repeat.seen.followedUp, [
    { identifier: "ENG-22", stateType: "started" },
  ]);
  const other = featureDeps([featureTicket("ENG-22", sms)]);
  await fileTicketFor(
    scope,
    featureAsk("Please add a Zapier export"),
    new AbortController().signal,
    RUN,
    other.deps
  );
  assert.deepEqual(other.seen.created, ["feature"]);
});

test("a repeat ask whose drafted title is worded differently still joins the report that quotes the same words (ENG-23747)", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    Promise.reject(new Error("unexpected transport"))
  );
  const sms = "Can it text me when a lead replies?";
  const quoted = {
    ...featureTicket("ENG-22", "Text me when a lead replies"),
    ask: sms,
  };
  const repeat = featureDeps([quoted]);
  const again = await fileTicketFor(
    scope,
    {
      ...featureAsk(sms),
      title: "Let me get a text alert when a lead replies",
    },
    new AbortController().signal,
    RUN,
    repeat.deps
  );
  assert.equal("identifier" in again && again.identifier, "ENG-22");
  assert.deepEqual(repeat.seen.created, []);
  const other = featureDeps([quoted]);
  await fileTicketFor(
    scope,
    { ...featureAsk("Please add a Zapier export"), title: "Export to Zapier" },
    new AbortController().signal,
    RUN,
    other.deps
  );
  assert.deepEqual(other.seen.created, ["feature"]);
});

test("a shipped feature report is finished, so the ask files anew; one Canceled but still waiting to be grouped is joined", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    Promise.reject(new Error("unexpected transport"))
  );
  const sms = "Can it text me when a lead replies?";
  for (const [ticket, files] of [
    [featureTicket("ENG-22", sms, "completed", false), true],
    [featureTicket("ENG-22", sms, "canceled", false), true],
    [featureTicket("ENG-22", sms, "canceled", true), false],
  ] as const) {
    const { deps, seen } = featureDeps([ticket]);
    // biome-ignore lint/performance/noAwaitInLoops: each case needs its own filer.
    await fileTicketFor(
      scope,
      featureAsk(sms),
      new AbortController().signal,
      RUN,
      deps
    );
    assert.deepEqual(
      seen.created,
      files ? ["feature"] : [],
      `${ticket.stateType} grouping=${ticket.grouping}`
    );
  }
});

test("in a mixed turn a feature request neither takes the run's receipt nor saves one, so the fault still files", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    Promise.reject(new Error("unexpected transport"))
  );
  const bugReceipt = {
    existing: false,
    identifier: "ENG-20",
    refund: false,
    url: "https://linear.app/acquisity/issue/ENG-20/x",
  };
  const { deps, seen } = featureDeps(
    [linkedTicket("ENG-20", "case")],
    bugReceipt
  );
  const filed = await fileTicketFor(
    scope,
    featureAsk("Can it text me when a lead replies?"),
    new AbortController().signal,
    RUN,
    deps
  );
  assert.equal("identifier" in filed && filed.identifier, "ENG-22");
  assert.equal(seen.saved, 0);
  assert.equal(seen.read, 0);
});
