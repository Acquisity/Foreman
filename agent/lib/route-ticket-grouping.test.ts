import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeTicket } from "./route-ticket.js";
import { type FakeIssue, fakeLinear } from "./route-ticket-fixtures.js";

const ANUJ = { id: "u-anuj", name: "Anuj Bhatt" };
const FRESH = "2026-10-20T00:00:00.000Z";

/**
 * ENG-30 is an open master with report ENG-20 under it, ENG-40 a lone report
 * (ENG-15932's shape: closed, nothing under it), and ENG-80 a master that is
 * already Done.
 */
const ISSUES: Record<string, FakeIssue> = {
  "ENG-20": { labels: ["Customer reported"], parent: "ENG-30" },
  "ENG-30": { assignee: ANUJ, createdAt: FRESH, master: true },
  "ENG-40": { createdAt: FRESH, stateType: "completed" },
  "ENG-80": {
    assignee: ANUJ,
    createdAt: FRESH,
    master: true,
    stateType: "completed",
  },
  "ENG-81": {
    assignee: ANUJ,
    createdAt: FRESH,
    master: true,
    parent: "ENG-30",
    stateType: "completed",
  },
  "ENG-82": { labels: ["Customer reported"], parent: "ENG-81" },
};

const GROUPING = { id: "l-grouping", name: "Needs grouping" };
const NEVER_JOINS = /never joins a master/u;

/** ENG-1 as each classification leaves it: the labels the decision put on it. */
const CLASSIFIED: Record<string, { id: string; name: string }[]> = {
  Bug: [{ id: "l-bug", name: "Bug" }],
  "Feature Request": [{ id: "l-fr", name: "Feature" }],
  "Platform Limitation": [{ id: "l-cr", name: "Customer reported" }],
  "User Error": [{ id: "l-cr", name: "Customer reported" }],
};

const linear = (over: Parameters<typeof fakeLinear>[0] = {}) =>
  fakeLinear({ issues: ISSUES, teamLabels: [GROUPING], ...over });

const updateOf = (fake: ReturnType<typeof fakeLinear>) =>
  fake.updates()[0]?.variables.input as Record<string, unknown> | undefined;

const labelIdsOf = (fake: ReturnType<typeof fakeLinear>) =>
  (updateOf(fake)?.labelIds ?? []) as string[];

/** The feature request close guard's refusal (ENG-23988: keyed on the recorded decision). */
const FEATURE_CLOSE = /is a Feature Request, which never closes in triage/u;
/** A ticket this session's triage decided is a customer feature request. */
const FEATURE = { featureDecided: true } as const;
const RELATED_LANDED =
  /related link to ENG-40 was recorded.*Call route_ticket again with the same input, duplicateOf ENG-40 included/su;
const WITHOUT_DUPLICATE = /without duplicateOf/u;
const RELATED_RETRY =
  /Call route_ticket again with the same input, relatedTo ENG-40 included/u;
const DUPLICATE_FIELD = /duplicateOf/u;
const RELATED_CLOSE = /relatedTo keeps the report open/u;
const STALE_PARENT = /was created before 2026-10-25T00:00:00.000Z/u;
const BECAME_BACKLOG = /closing state became Backlog/u;
const RESTORED = /moved back to Triage/u;
const NOT_CONFIRMED = /could not be confirmed under ENG-30/u;
const DUPLICATE_NEEDS_MASTER = /Duplicate only under an open master/u;

describe("route_ticket never closes a bare duplicate (ENG-17138)", () => {
  for (const [classification, ticketLabels] of Object.entries(
    CLASSIFIED
  ).filter(([name]) => name !== "Feature Request")) {
    it(`leaves a ${classification} duplicate of a lone closed report open and related, with no Needs grouping label`, async () => {
      const fake = linear({ ticketLabels });
      const result = await routeTicket(
        {
          addLabels: ["Customer reported"],
          duplicateOf: "ENG-40",
          issue: "ENG-1",
          priority: 4,
          state: "Duplicate",
        },
        { client: fake.fetchStub }
      );
      assert.deepEqual(fake.relations, ["i-1>i-ENG-40"]);
      assert.deepEqual(fake.relationTypes, ["related"]);
      const update = updateOf(fake);
      assert.equal(update?.stateId, "s-backlog");
      assert.equal(update?.parentId, undefined);
      assert.equal(labelIdsOf(fake).includes("l-grouping"), false);
      assert.equal(result.duplicateOf, null);
      assert.equal(result.grouping, "needs-grouping");
      assert.ok(
        result.warnings.some((w) => w.includes("stays open for a person"))
      );
    });
  }

  it("treats a master that is already closed as no master", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["User Error"] });
    const result = await routeTicket(
      { duplicateOf: "ENG-80", issue: "ENG-1", state: "Duplicate" },
      { client: fake.fetchStub }
    );
    assert.deepEqual(fake.relationTypes, ["related"]);
    assert.equal(updateOf(fake)?.stateId, "s-backlog");
    assert.equal(result.grouping, "needs-grouping");
  });

  it("joins a second report to an open report Fixy is working, as its master (ENG-21101)", async () => {
    const fake = linear({
      issues: {
        ...ISSUES,
        "ENG-50": { createdAt: FRESH, labels: ["Bug", "fixy"] },
      },
      ticketLabels: CLASSIFIED["User Error"],
    });
    const result = await routeTicket(
      { duplicateOf: "ENG-50", issue: "ENG-1", state: "Duplicate" },
      { client: fake.fetchStub }
    );
    assert.deepEqual(fake.relationTypes, ["duplicate"]);
    assert.equal(updateOf(fake)?.parentId, "i-ENG-50");
    assert.equal(updateOf(fake)?.stateId, "s-duplicate");
    assert.equal(result.grouping, "joined");
  });

  it("closes a duplicate under an open master and reads the parent back before success", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["User Error"] });
    const result = await routeTicket(
      { duplicateOf: "ENG-20", issue: "ENG-1", state: "Duplicate" },
      { client: fake.fetchStub }
    );
    assert.deepEqual(fake.relationTypes, ["duplicate"]);
    assert.equal(updateOf(fake)?.parentId, "i-ENG-30");
    assert.equal(updateOf(fake)?.stateId, "s-duplicate");
    assert.equal(result.parentIdentifier, "ENG-30");
    assert.equal(result.grouping, "joined");
  });

  it("fails a Duplicate whose read-back does not show the master as parent", async () => {
    const fake = linear({ dropParent: true, ticketLabels: CLASSIFIED.Bug });
    await assert.rejects(
      routeTicket(
        { duplicateOf: "ENG-20", issue: "ENG-1", state: "Duplicate" },
        { client: fake.fetchStub }
      ),
      NOT_CONFIRMED
    );
  });

  it("refuses the Duplicate state with no match unless the parent is an open master", async () => {
    for (const parent of [undefined, "ENG-40", "ENG-80"]) {
      const fake = linear({ ticketLabels: CLASSIFIED["User Error"] });
      // biome-ignore lint/performance/noAwaitInLoops: each case reads its own fake in turn.
      await assert.rejects(
        routeTicket(
          { issue: "ENG-1", ...(parent ? { parent } : {}), state: "Duplicate" },
          { client: fake.fetchStub }
        ),
        DUPLICATE_NEEDS_MASTER,
        String(parent)
      );
      assert.deepEqual(fake.writes(), [], String(parent));
    }
  });
});

describe("route_ticket keeps a related report open", () => {
  it("never parents a feature request, even under its match's open master: Fixy's feature sweep places it (ENG-23749)", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
    const result = await routeTicket(
      { issue: "ENG-1", relatedTo: "ENG-20", state: "Backlog" },
      { ...FEATURE, client: fake.fetchStub }
    );
    assert.deepEqual(fake.relationTypes, ["related"]);
    assert.equal(updateOf(fake)?.parentId, undefined);
    assert.equal(updateOf(fake)?.stateId, "s-backlog");
    assert.equal(result.grouping, "needs-grouping");
    assert.ok(
      result.warnings.some((w) =>
        w.includes("Fixy's feature sweep closes it as a duplicate")
      )
    );
  });

  it("refuses an explicit master parent on a feature request, before any write (ENG-23749)", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
    await assert.rejects(
      routeTicket(
        { issue: "ENG-1", parent: "ENG-30", state: "Backlog" },
        { ...FEATURE, client: fake.fetchStub }
      ),
      NEVER_JOINS
    );
    assert.deepEqual(fake.writes(), []);
  });

  it("parents an engineer's own Feature ticket under its master: the label alone marks no customer ask (ENG-23988)", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
    const result = await routeTicket(
      { issue: "ENG-1", relatedTo: "ENG-20", state: "Todo" },
      { client: fake.fetchStub }
    );
    assert.equal(updateOf(fake)?.parentId, "i-ENG-30");
    assert.equal(result.grouping, "joined");
  });

  it("leaves a feature request related to a lone report in Backlog with no Needs grouping label", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
    const result = await routeTicket(
      { issue: "ENG-1", relatedTo: "ENG-40", state: "Backlog" },
      { ...FEATURE, client: fake.fetchStub }
    );
    assert.deepEqual(fake.relationTypes, ["related"]);
    assert.equal(updateOf(fake)?.stateId, "s-backlog");
    assert.equal(labelIdsOf(fake).includes("l-grouping"), false);
    assert.equal(result.grouping, "needs-grouping");
  });
});

describe("route_ticket never closes a feature request (ENG-15932)", () => {
  it("refuses Canceled, Done or Duplicate for a ticket decided a Feature Request, before any write", async () => {
    for (const state of ["Canceled", "Done", "Duplicate"]) {
      const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
      // biome-ignore lint/performance/noAwaitInLoops: each case reads its own fake in turn.
      await assert.rejects(
        routeTicket(
          {
            issue: "ENG-1",
            state,
            ...(state === "Duplicate" ? { duplicateOf: "ENG-20" } : {}),
          },
          { ...FEATURE, client: fake.fetchStub }
        ),
        FEATURE_CLOSE,
        state
      );
      assert.deepEqual(fake.writes(), [], state);
    }
  });

  it("closes an engineer's own Feature ticket: only the recorded decision holds one open (ENG-23988)", async () => {
    for (const state of ["Canceled", "Done"]) {
      const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
      // biome-ignore lint/performance/noAwaitInLoops: each case reads its own fake in turn.
      await routeTicket({ issue: "ENG-1", state }, { client: fake.fetchStub });
      assert.equal(updateOf(fake)?.stateId, `s-${state.toLowerCase()}`, state);
    }
  });
});

describe("a report left open leaves Triage (C6)", () => {
  it("moves a non-feature repeat with no open master to Backlog with Aaron, not the match's owner", async () => {
    for (const ticketLabels of [CLASSIFIED.Bug, CLASSIFIED["User Error"]]) {
      const fake = linear({ ticketLabels });
      // biome-ignore lint/performance/noAwaitInLoops: each case reads its own fake in turn.
      await routeTicket(
        {
          duplicateOf: "ENG-40",
          inheritAssigneeFrom: "ENG-40",
          issue: "ENG-1",
          state: "Duplicate",
        },
        { client: fake.fetchStub }
      );
      assert.equal(updateOf(fake)?.stateId, "s-backlog");
      assert.equal(updateOf(fake)?.assigneeId, "u-aaron");
    }
  });
});

describe("a failed update after the relation keeps the retry able to close (C5)", () => {
  it("tells a repeat that only got a related link to retry with duplicateOf", async () => {
    const fake = linear({
      ticketLabels: CLASSIFIED["User Error"],
      updateFailures: 1,
    });
    const message = await routeTicket(
      {
        duplicateOf: "ENG-40",
        issue: "ENG-1",
        releaseDeveloper: true,
        state: "Duplicate",
      },
      { client: fake.fetchStub }
    ).then(
      () => "",
      (error: Error) => error.message
    );
    assert.match(message, RELATED_LANDED);
    assert.doesNotMatch(message, WITHOUT_DUPLICATE);
  });
});

describe("a feature request's partial write keeps its match field (C1)", () => {
  it("tells a feature request whose update failed after the related link to retry with relatedTo, not duplicateOf", async () => {
    const fake = linear({
      ticketLabels: CLASSIFIED["Feature Request"],
      updateFailures: 1,
    });
    const message = await routeTicket(
      {
        assignee: "James Keeble",
        issue: "ENG-1",
        relatedTo: "ENG-40",
        state: "Backlog",
      },
      { ...FEATURE, client: fake.fetchStub }
    ).then(
      () => "",
      (error: Error) => error.message
    );
    assert.match(message, RELATED_RETRY);
    assert.doesNotMatch(message, DUPLICATE_FIELD);
    const retried = await routeTicket(
      {
        assignee: "James Keeble",
        issue: "ENG-1",
        relatedTo: "ENG-40",
        state: "Backlog",
      },
      { client: fake.fetchStub }
    );
    assert.equal(retried.grouping, "needs-grouping");
  });
});

describe("a closed master hands its reports to its open parent master (C2)", () => {
  it("parents a duplicate of a closed master under that master's open parent and closes it there", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["User Error"] });
    const result = await routeTicket(
      { duplicateOf: "ENG-81", issue: "ENG-1", state: "Duplicate" },
      { client: fake.fetchStub }
    );
    assert.equal(updateOf(fake)?.parentId, "i-ENG-30");
    assert.equal(updateOf(fake)?.stateId, "s-duplicate");
    assert.equal(result.grouping, "joined");
  });
});

describe("Cubic review of #259", () => {
  it("refuses relatedTo with a closing state, before any write (P1)", async () => {
    for (const state of ["Done", "Canceled"]) {
      const fake = linear({ ticketLabels: CLASSIFIED["User Error"] });
      // biome-ignore lint/performance/noAwaitInLoops: each case reads its own fake in turn.
      await assert.rejects(
        routeTicket(
          { issue: "ENG-1", relatedTo: "ENG-40", state },
          { client: fake.fetchStub }
        ),
        RELATED_CLOSE,
        state
      );
      assert.deepEqual(fake.writes(), [], state);
    }
  });

  it("joins the open master above a closed master the matched report sits under", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["User Error"] });
    const result = await routeTicket(
      { duplicateOf: "ENG-82", issue: "ENG-1", state: "Duplicate" },
      { client: fake.fetchStub }
    );
    assert.equal(updateOf(fake)?.parentId, "i-ENG-30");
    assert.equal(result.grouping, "joined");
  });

  it("applies the session cutoff to a parent-only Duplicate retry, before any write", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["User Error"] });
    await assert.rejects(
      routeTicket(
        { issue: "ENG-1", parent: "ENG-30", state: "Duplicate" },
        {
          client: fake.fetchStub,
          mastersCreatedAfter: "2026-10-25T00:00:00.000Z",
        }
      ),
      STALE_PARENT
    );
    assert.deepEqual(fake.writes(), []);
  });
});

describe("CodeRabbit review of #259, routes", () => {
  it("says a closing state became Backlog only when it did", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
    const result = await routeTicket(
      {
        assignee: "James Keeble",
        issue: "ENG-1",
        relatedTo: "ENG-40",
        state: "Backlog",
      },
      { client: fake.fetchStub }
    );
    assert.equal(result.grouping, "needs-grouping");
    assert.doesNotMatch(result.warnings.join(" "), BECAME_BACKLOG);
    const closing = linear({ ticketLabels: CLASSIFIED["User Error"] });
    const deferred = await routeTicket(
      { duplicateOf: "ENG-40", issue: "ENG-1", state: "Duplicate" },
      { client: closing.fetchStub }
    );
    assert.match(deferred.warnings.join(" "), BECAME_BACKLOG);
  });
});

describe("CodeRabbit outside-diff review of #259", () => {
  it("never moves a Feature Request to Duplicate, even under an open master, before any write", async () => {
    const fake = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
    await assert.rejects(
      routeTicket(
        { issue: "ENG-1", parent: "ENG-30", state: "Duplicate" },
        { ...FEATURE, client: fake.fetchStub }
      ),
      NEVER_JOINS
    );
    assert.deepEqual(fake.writes(), []);
  });

  it("does not let removing Feature in the same call bypass the guard, and lets a Bug decision close a Feature-labelled ticket", async () => {
    const refused = linear({ ticketLabels: CLASSIFIED["Feature Request"] });
    await assert.rejects(
      routeTicket(
        {
          issue: "ENG-1",
          removeLabels: ["Feature"],
          state: "Canceled",
        },
        { ...FEATURE, client: refused.fetchStub }
      ),
      FEATURE_CLOSE
    );
    assert.deepEqual(refused.writes(), []);
    const bug = linear({
      ticketLabels: [
        ...CLASSIFIED["Feature Request"],
        { id: "l-bug", name: "Bug" },
      ],
    });
    await routeTicket(
      {
        duplicateOf: "ENG-20",
        issue: "ENG-1",
        removeLabels: ["Feature"],
        state: "Duplicate",
      },
      { client: bug.fetchStub }
    );
    assert.equal(updateOf(bug)?.stateId, "s-duplicate");
  });

  it("moves a report back to its prior state when the read-back does not confirm the master", async () => {
    const fake = linear({ dropParent: true, ticketLabels: CLASSIFIED.Bug });
    await assert.rejects(
      routeTicket(
        { duplicateOf: "ENG-20", issue: "ENG-1", state: "Duplicate" },
        { client: fake.fetchStub }
      ),
      RESTORED
    );
    const restore = fake.updates().at(-1)?.variables.input as Record<
      string,
      unknown
    >;
    assert.deepEqual(restore, { stateId: "s-triage" });
  });
});
