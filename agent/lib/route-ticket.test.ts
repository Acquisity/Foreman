import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProviderClient } from "./executor/operations.js";
import { type LinearRead, reopenRefusal } from "./route-gates.js";
import { routeTicket } from "./route-ticket.js";
import { type Call, fakeLinear } from "./route-ticket-fixtures.js";

process.env.LINEAR_CONNECTOR ??= "linear/test";

const { default: tool } = await import("../tools/route_ticket.js");
const { criticRounds, triageDecisions } = await import("./triage-log.js");

const UNABLE_TO_FETCH = /Unable to fetch url information/u;
const NO_ISSUE = /No issue ENG-999999/u;
const UNKNOWN_LABEL =
  /Unknown label "Nope"\. Valid labels: Bug, Customer reported/u;

const READ_BACK_FAILED = /could not be read back/u;
const BEFORE_ROUTING = /before routing/u;
const LINEAR_BUSY = /Linear is busy/u;
const NOTHING_WRITTEN = /Nothing was written/u;

describe("routeTicket", () => {
  it("unions labels, resolves names, inherits the assignee, and writes one update", async () => {
    const linear = fakeLinear();
    const result = await routeTicket(
      {
        addLabels: ["customer reported"],
        duplicateOf: "ENG-9",
        inheritAssigneeFrom: "ENG-9",
        issue: "ENG-1",
        links: [
          {
            title: "Intercom conversation",
            url: "https://app.intercom.com/c/1",
          },
        ],
        priority: 3,
        project: "Support",
        state: "Done",
      },
      { client: linear.fetchStub }
    );
    const [update] = linear.updates();
    assert.equal(linear.updates().length, 1);
    assert.deepEqual(update?.variables.input, {
      assigneeId: "u-anuj",
      labelIds: ["l-bug", "l-cr"],
      parentId: "i-9",
      priority: 3,
      projectId: "p-support",
      stateId: "s-done",
    });
    const relation = linear.calls.find(
      (c) => c.query === "linear.RouteRelation"
    );
    assert.deepEqual(relation?.variables.input, {
      issueId: "i-1",
      relatedIssueId: "i-9",
      type: "duplicate",
    });
    const attachment = linear.calls.find(
      (c) => c.query === "linear.RouteAttachment"
    );
    assert.equal(attachment?.variables.url, "https://app.intercom.com/c/1");
    assert.equal(result.projectId, "p-support");
    assert.deepEqual(result.labels, ["Bug", "Customer reported"]);
    assert.equal(result.duplicateOf, "ENG-9");
  });

  it("writes nothing when the relation was not recorded", async () => {
    const linear = fakeLinear({ relationFails: true });
    await assert.rejects(
      routeTicket(
        { duplicateOf: "ENG-9", issue: "ENG-1", state: "Done" },
        { client: linear.fetchStub }
      ),
      NOTHING_WRITTEN
    );
    assert.equal(linear.updates().length, 0);
  });

  it("reports a failed link as a warning on a routed ticket", async () => {
    const linear = fakeLinear();
    const result = await routeTicket(
      {
        addLabels: ["Customer reported"],
        issue: "ENG-1",
        links: [
          { title: "Intercom conversation", url: "https://broken.example/1" },
        ],
      },
      { client: linear.fetchStub }
    );
    assert.equal(linear.updates().length, 1);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0] ?? "", UNABLE_TO_FETCH);
  });

  it("fails a links-only call when the one link it was asked to write is not attached", async () => {
    const linear = fakeLinear();
    await assert.rejects(
      routeTicket(
        {
          issue: "ENG-1",
          links: [{ title: "Broken", url: "https://broken.example/1" }],
        },
        { client: linear.fetchStub }
      ),
      NOTHING_WRITTEN
    );
    assert.equal(linear.updates().length, 0);
  });

  it("stays routed with a warning when a links-only call lands and the read-back fails", async () => {
    const linear = fakeLinear({ readBackFails: true });
    const result = await routeTicket(
      {
        issue: "ENG-1",
        links: [{ title: "Intercom", url: "https://app.intercom.com/c/1" }],
      },
      { client: linear.fetchStub }
    );
    assert.equal(linear.updates().length, 0);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0] ?? "", READ_BACK_FAILED);
  });

  it("stays routed with a warning when the read-back after the update fails", async () => {
    const linear = fakeLinear({ readBackFails: true });
    const result = await routeTicket(
      { issue: "ENG-1", priority: 3 },
      { client: linear.fetchStub }
    );
    assert.equal(linear.updates().length, 1);
    assert.equal(result.identifier, "ENG-1");
    assert.equal(result.url, "https://linear.app/acquisity/issue/ENG-1");
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0] ?? "", READ_BACK_FAILED);
    assert.match(result.warnings[0] ?? "", BEFORE_ROUTING);
  });

  it("rethrows caller cancellation during the read-back instead of reporting routed", async () => {
    const linear = fakeLinear({ readBackFails: true });
    const controller = new AbortController();
    const fetchStub: ProviderClient = (request, init) => {
      const body = {
        query: request.operation,
        variables: "variables" in request.input ? request.input.variables : {},
      } as Call;
      if (body.query === "linear.RouteIssueUpdate") {
        controller.abort();
      }
      return linear.fetchStub(request, init);
    };
    await assert.rejects(
      routeTicket(
        { issue: "ENG-1", priority: 3 },
        { client: fetchStub, signal: controller.signal }
      ),
      LINEAR_BUSY
    );
    assert.equal(linear.updates().length, 1);
  });

  it("inherits an assigned master and falls back to assignee for an unassigned one", async () => {
    const inherited = fakeLinear();
    await routeTicket(
      {
        assignee: "Ebubeker Rexha",
        inheritAssigneeFrom: "ENG-9",
        issue: "ENG-1",
      },
      { client: inherited.fetchStub }
    );
    assert.deepEqual(inherited.updates()[0]?.variables.input, {
      assigneeId: "u-anuj",
    });

    const fallback = fakeLinear();
    await routeTicket(
      {
        assignee: "Ebubeker Rexha",
        inheritAssigneeFrom: "ENG-1",
        issue: "ENG-1",
      },
      { client: fallback.fetchStub }
    );
    const [update] = fallback.updates();
    assert.deepEqual(update?.variables.input, { assigneeId: "u-ebu" });
  });

  it("fails before any write when the duplicate target does not exist", async () => {
    const linear = fakeLinear();
    await assert.rejects(
      routeTicket(
        { duplicateOf: "ENG-999999", issue: "ENG-1", state: "Done" },
        { client: linear.fetchStub }
      ),
      NO_ISSUE
    );
    assert.equal(linear.updates().length, 0);
  });

  it("rejects an unknown label before any write and lists the valid names", async () => {
    const linear = fakeLinear();
    await assert.rejects(
      routeTicket(
        { addLabels: ["Nope"], issue: "ENG-1", state: "Done" },
        { client: linear.fetchStub }
      ),
      UNKNOWN_LABEL
    );
    assert.equal(linear.updates().length, 0);
  });
});

const FIXY_LABEL_REFUSED = /Only hand_to_fixy adds the fixy label/u;
const FIXY_OWNED = /carries the fixy label, so Fixy owns its status/u;

describe("routeTicket on a Fixy ticket", () => {
  const fixyLabels = [
    { id: "l-fixy", name: "fixy" },
    { id: "l-bug", name: "Bug" },
  ];

  it("refuses a state or assignee change before any write", async () => {
    for (const change of [
      { state: "Done" },
      { assignee: "Aaron Fraga" },
      { inheritAssigneeFrom: "ENG-9" },
      { releaseDeveloper: true },
    ]) {
      const linear = fakeLinear({ ticketLabels: fixyLabels });
      // biome-ignore lint/performance/noAwaitInLoops: one fake Linear per case, in order so a failure names its case.
      await assert.rejects(
        routeTicket(
          { ...change, addLabels: ["Customer reported"], issue: "ENG-1" },
          { client: linear.fetchStub }
        ),
        FIXY_OWNED
      );
      assert.deepEqual(linear.writes(), []);
    }
  });

  it("refuses adding or removing fixy in any case before any write", async () => {
    for (const field of ["addLabels", "removeLabels"] as const) {
      for (const label of ["fixy", " FIXY "]) {
        const linear = fakeLinear({ ticketLabels: fixyLabels });
        // biome-ignore lint/performance/noAwaitInLoops: each refusal has its own provider fixture.
        await assert.rejects(
          routeTicket(
            { issue: "ENG-1", [field]: [label] },
            { client: linear.fetchStub }
          ),
          FIXY_LABEL_REFUSED
        );
        assert.deepEqual(linear.writes(), []);
      }
    }
    const linear = fakeLinear();
    await assert.rejects(
      routeTicket(
        { addLabels: ["fixy"], issue: "ENG-1" },
        { client: linear.fetchStub }
      ),
      FIXY_LABEL_REFUSED
    );
    assert.deepEqual(linear.writes(), []);
  });

  it("still writes labels, priority and project", async () => {
    const linear = fakeLinear({ ticketLabels: fixyLabels });
    await routeTicket(
      {
        addLabels: ["Customer reported"],
        issue: "ENG-1",
        priority: 2,
        project: "Support",
      },
      { client: linear.fetchStub }
    );
    assert.deepEqual(linear.updates()[0]?.variables.input, {
      labelIds: ["l-fixy", "l-bug", "l-cr"],
      priority: 2,
      projectId: "p-support",
    });
  });
});

/** Labels ENG still has after the 9 Dec 2026 clean-up (ENG-23988). */
const FEATURE_LABELS = [
  { id: "l-fr", name: "Feature" },
  { id: "l-imp", name: "Improvement" },
];
const NOT_IN_MAP = /"Pieter Venter" is not in the owner map/u;
const OTHER_NOT_IN_MAP = /"Jil Patel" is not in the owner map/u;
const MASTER_OUTSIDE_MAP =
  /ENG-9 is held by Pieter Venter, who is not in the owner map, so nothing was written/u;
const A_DEVELOPER = /Ebubeker Rexha is a developer/u;
const NOT_INHERITED =
  /not in the owner map, so the assignee was not inherited/u;
const EBU_KEEPS_UNLABELLED =
  /ENG-1 is held by Ebubeker Rexha, a developer, and this change would leave it labelled Customer reported, so nothing was written/u;
const EBU_KEEPS_REQUEST =
  /ENG-1 is held by Ebubeker Rexha, a developer, and this change would leave it labelled Feature, Improvement, so nothing was written\. This session decided it is a customer Feature Request/u;

describe("routeTicket owner map", () => {
  it("refuses an assignee who is not in the owner map before any write", async () => {
    const cases: [string, RegExp][] = [
      ["Pieter Venter", NOT_IN_MAP],
      ["Jil Patel", OTHER_NOT_IN_MAP],
    ];
    await Promise.all(
      cases.map(async ([assignee, message]) => {
        const linear = fakeLinear();
        await assert.rejects(
          routeTicket(
            { assignee, issue: "ENG-1" },
            { client: linear.fetchStub }
          ),
          message
        );
        assert.equal(linear.updates().length, 0);
      })
    );
  });

  it("assigns a mapped developer to a Bug, by name", async () => {
    const linear = fakeLinear();
    await routeTicket(
      { assignee: "ebubeker rexha", issue: "ENG-1" },
      { client: linear.fetchStub }
    );
    const users = linear.calls.find((c) => c.query === "linear.Users");
    assert.equal(users?.variables.name, "Ebubeker Rexha");
    assert.deepEqual(linear.updates()[0]?.variables.input, {
      assigneeId: "u-ebu",
    });
  });

  it("refuses a developer for a ticket that is neither a Bug nor a Feature", async () => {
    const kinds = [
      { labels: [], name: "unlabelled" },
      { labels: [{ id: "l-imp", name: "Improvement" }], name: "improvement" },
    ];
    await Promise.all(
      kinds.map(async (kind) => {
        const linear = fakeLinear({
          teamLabels: FEATURE_LABELS,
          ticketLabels: kind.labels,
        });
        await assert.rejects(
          routeTicket(
            { assignee: "Ebubeker Rexha", issue: "ENG-1" },
            { client: linear.fetchStub }
          ),
          A_DEVELOPER,
          kind.name
        );
        assert.equal(linear.updates().length, 0, kind.name);
      })
    );
  });

  it("gives a developer an engineer's own Feature ticket, counting the labels being added (ENG-23988)", async () => {
    const held = fakeLinear({
      teamLabels: FEATURE_LABELS,
      ticketLabels: [{ id: "l-fr", name: "Feature" }],
    });
    await routeTicket(
      { assignee: "Ebubeker Rexha", issue: "ENG-1" },
      { client: held.fetchStub }
    );
    assert.deepEqual(held.updates()[0]?.variables.input, {
      assigneeId: "u-ebu",
    });
    const added = fakeLinear({ teamLabels: FEATURE_LABELS, ticketLabels: [] });
    await routeTicket(
      { addLabels: ["Feature"], assignee: "Ebubeker Rexha", issue: "ENG-1" },
      { client: added.fetchStub }
    );
    assert.deepEqual(added.updates()[0]?.variables.input, {
      assigneeId: "u-ebu",
      labelIds: ["l-fr"],
    });
  });

  it("lets James, and only James, hold a ticket this session decided is a customer feature request", async () => {
    const labels = [{ id: "l-fr", name: "Feature" }];
    const james = fakeLinear({ ticketLabels: labels });
    await routeTicket(
      { assignee: "James Keeble", issue: "ENG-1" },
      { client: james.fetchStub, featureDecided: true }
    );
    assert.equal(james.updates().length, 1);
    const other = fakeLinear({ ticketLabels: labels });
    await assert.rejects(
      routeTicket(
        { assignee: "Ebubeker Rexha", issue: "ENG-1" },
        { client: other.fetchStub, featureDecided: true }
      ),
      A_DEVELOPER
    );
    assert.equal(other.updates().length, 0);
  });

  it("takes the named labels off while keeping the rest", async () => {
    const linear = fakeLinear({
      teamLabels: FEATURE_LABELS,
      ticketLabels: [
        { id: "l-bug", name: "Bug" },
        { id: "l-imp", name: "Improvement" },
      ],
    });
    await routeTicket(
      {
        addLabels: ["Feature"],
        issue: "ENG-1",
        removeLabels: ["improvement"],
      },
      { client: linear.fetchStub }
    );
    assert.deepEqual(linear.updates()[0]?.variables.input, {
      labelIds: ["l-bug", "l-fr"],
    });
    const removeOnly = fakeLinear({
      ticketLabels: [
        { id: "l-bug", name: "Bug" },
        { id: "l-imp", name: "Improvement" },
      ],
    });
    await routeTicket(
      { issue: "ENG-1", removeLabels: ["Improvement"] },
      { client: removeOnly.fetchStub }
    );
    assert.deepEqual(removeOnly.updates()[0]?.variables.input, {
      labelIds: ["l-bug"],
    });
    assert.equal(
      removeOnly.calls.some((call) => call.query === "linear.TeamLabels"),
      false
    );
  });

  it("ignores a label to remove that the ticket does not carry", async () => {
    const linear = fakeLinear();
    const result = await routeTicket(
      { issue: "ENG-1", removeLabels: ["Improvement"] },
      { client: linear.fetchStub }
    );
    assert.equal(linear.updates().length, 0);
    assert.equal(result.identifier, "ENG-1");
  });

  it("unassigns a developer when the outcome is not a developer one", async () => {
    const held = { id: "u-anuj", name: "Anuj Bhatt" };
    const released = fakeLinear({ ticketAssignee: held });
    await routeTicket(
      { issue: "ENG-1", priority: 3, releaseDeveloper: true },
      { client: released.fetchStub }
    );
    assert.deepEqual(released.updates()[0]?.variables.input, {
      assigneeId: null,
      priority: 3,
    });
    await Promise.all(
      [
        { id: "u-james", name: "James Keeble" },
        { id: "u-aaron", name: "Aaron Fraga" },
        { id: "u-gone", name: "Pieter Venter" },
      ].map(async (keeper) => {
        const kept = fakeLinear({ ticketAssignee: keeper });
        await routeTicket(
          { issue: "ENG-1", priority: 3, releaseDeveloper: true },
          { client: kept.fetchStub }
        );
        assert.deepEqual(kept.updates()[0]?.variables.input, { priority: 3 });
      })
    );
    const replaced = fakeLinear({ ticketAssignee: held });
    await routeTicket(
      { assignee: "Ebubeker Rexha", issue: "ENG-1", releaseDeveloper: true },
      { client: replaced.fetchStub }
    );
    assert.deepEqual(replaced.updates()[0]?.variables.input, {
      assigneeId: "u-ebu",
    });
  });

  it("applies the developer gate to an inherited owner, warning instead of failing", async () => {
    const feature = [{ id: "l-fr", name: "Feature" }];
    const cases = [
      { allowed: false, labels: [] as { id: string; name: string }[] },
      { allowed: true, labels: [{ id: "l-bug", name: "Bug" }] },
      { allowed: true, labels: feature },
      { allowed: false, featureDecided: true, labels: feature },
    ];
    await Promise.all(
      cases.map(async (item) => {
        const linear = fakeLinear({
          teamLabels: FEATURE_LABELS,
          ticketLabels: item.labels,
        });
        const result = await routeTicket(
          {
            inheritAssigneeFrom: "ENG-9",
            issue: "ENG-1",
            relatedTo: "ENG-9",
            // Open, because a feature request may not close.
            state: "Backlog",
          },
          { client: linear.fetchStub, featureDecided: item.featureDecided }
        );
        const input = linear.updates()[0]?.variables.input as Record<
          string,
          unknown
        >;
        assert.equal(input.assigneeId, item.allowed ? "u-anuj" : undefined);
        assert.equal(result.warnings.length > 0, !item.allowed);
      })
    );
  });

  it("lets a support owner be inherited by any ticket", async () => {
    const linear = fakeLinear({
      masterAssignee: { id: "u-aaron", name: "Aaron Fraga" },
      ticketLabels: [],
    });
    await routeTicket(
      { inheritAssigneeFrom: "ENG-9", issue: "ENG-1" },
      { client: linear.fetchStub }
    );
    assert.deepEqual(linear.updates()[0]?.variables.input, {
      assigneeId: "u-aaron",
    });
  });

  it("refuses before any write to parent a report under a master held outside the map", async () => {
    const linear = fakeLinear({
      masterAssignee: { id: "u-gone", name: "Pieter Venter" },
    });
    await assert.rejects(
      routeTicket(
        {
          assignee: "Ebubeker Rexha",
          inheritAssigneeFrom: "ENG-9",
          issue: "ENG-1",
          parent: "ENG-9",
        },
        { client: linear.fetchStub }
      ),
      MASTER_OUTSIDE_MAP
    );
    assert.equal(linear.updates().length, 0);
  });

  it("builds eligibility from the labels the ticket will have, not the ones it is losing", async () => {
    const linear = fakeLinear({
      teamLabels: FEATURE_LABELS,
      ticketLabels: [{ id: "l-fr", name: "Feature" }],
    });
    await assert.rejects(
      routeTicket(
        {
          assignee: "Ebubeker Rexha",
          issue: "ENG-1",
          removeLabels: ["feature"],
        },
        { client: linear.fetchStub }
      ),
      A_DEVELOPER
    );
    assert.equal(linear.updates().length, 0);
  });

  it("applies removals before additions, so a label removed and added again still counts", async () => {
    const linear = fakeLinear({
      teamLabels: FEATURE_LABELS,
      ticketLabels: [{ id: "l-fr", name: "Feature" }],
    });
    await routeTicket(
      {
        addLabels: ["Feature"],
        assignee: "Ebubeker Rexha",
        issue: "ENG-1",
        removeLabels: ["Feature"],
      },
      { client: linear.fetchStub }
    );
    assert.deepEqual(linear.updates()[0]?.variables.input, {
      assigneeId: "u-ebu",
      labelIds: ["l-fr"],
    });
  });

  it("refuses a change that leaves the developer already holding the ticket ineligible", async () => {
    const ebu = { id: "u-ebu", name: "Ebubeker Rexha" };
    const bug = fakeLinear({
      ticketAssignee: ebu,
      ticketLabels: [
        { id: "l-bug", name: "Bug" },
        { id: "l-cr", name: "Customer reported" },
      ],
    });
    await assert.rejects(
      routeTicket(
        { issue: "ENG-1", priority: 2, removeLabels: ["Bug"] },
        { client: bug.fetchStub }
      ),
      EBU_KEEPS_UNLABELLED
    );
    assert.equal(bug.updates().length, 0);
    const request = fakeLinear({
      teamLabels: FEATURE_LABELS,
      ticketAssignee: ebu,
      ticketLabels: [{ id: "l-fr", name: "Feature" }],
    });
    await assert.rejects(
      routeTicket(
        { addLabels: ["Improvement"], issue: "ENG-1" },
        { client: request.fetchStub, featureDecided: true }
      ),
      EBU_KEEPS_REQUEST
    );
    assert.equal(request.updates().length, 0);
    const released = fakeLinear({
      teamLabels: FEATURE_LABELS,
      ticketAssignee: ebu,
      ticketLabels: [{ id: "l-fr", name: "Feature" }],
    });
    await routeTicket(
      { issue: "ENG-1", releaseDeveloper: true, removeLabels: ["Feature"] },
      { client: released.fetchStub }
    );
    assert.deepEqual(released.updates()[0]?.variables.input, {
      assigneeId: null,
      labelIds: [],
    });
  });

  it("lets a support owner take any ticket", async () => {
    const linear = fakeLinear({ ticketLabels: [] });
    await routeTicket(
      { assignee: "Aaron Fraga", issue: "ENG-1" },
      { client: linear.fetchStub }
    );
    assert.equal(linear.updates().length, 1);
  });

  it("does not inherit an assignee outside the map and uses the fallback", async () => {
    const linear = fakeLinear({
      masterAssignee: { id: "u-gone", name: "Pieter Venter" },
    });
    const result = await routeTicket(
      {
        assignee: "Ebubeker Rexha",
        inheritAssigneeFrom: "ENG-9",
        issue: "ENG-1",
      },
      { client: linear.fetchStub }
    );
    assert.deepEqual(linear.updates()[0]?.variables.input, {
      assigneeId: "u-ebu",
    });
    assert.match(result.warnings[0] ?? "", NOT_INHERITED);
  });
});

const COULD_NOT_READ = /Could not read ENG-1/u;
const RECEIVER_ASK = {
  title: "Ask from Jo Rep",
  url: "https://acquisityworkspace.slack.com/archives/C0BBPVC3N2X/p1793556157524579",
};
const MIGRATION_ASK = {
  title: "Ask from Jo Rep",
  url: "https://acquisityworkspace.slack.com/archives/C0OTHER123/p1793556157524579",
};

/** A Linear read of the issue's state type, attachments and the target state's type. */
const reopenRead =
  (
    current: string,
    target: string[],
    attachments: { title: string; url: string }[],
    hasNextPage = false
  ): LinearRead =>
  <T>() =>
    Promise.resolve({
      issue: {
        attachments: { nodes: attachments, pageInfo: { hasNextPage } },
        state: { type: current },
        team: { states: { nodes: target.map((type) => ({ type })) } },
      },
    } as T);

describe("reopenRefusal", () => {
  it("refuses moving a closed receiver ask back to an open state", async () => {
    for (const current of ["completed", "canceled"]) {
      // biome-ignore lint/performance/noAwaitInLoops: cases run in order so a failure names its case.
      const refused = await reopenRefusal(
        "ENG-1",
        "Todo",
        reopenRead(current, ["unstarted"], [RECEIVER_ASK])
      );
      assert.equal(refused?.code, "closed_reopen");
    }
  });

  it("allows closed to closed, open tickets, other channels and unknown states", async () => {
    for (const [current, target, attachments] of [
      ["completed", ["canceled"], [RECEIVER_ASK]],
      ["canceled", ["completed"], [RECEIVER_ASK]],
      ["unstarted", ["completed"], [RECEIVER_ASK]],
      ["completed", ["unstarted"], [MIGRATION_ASK]],
      ["completed", ["unstarted"], []],
      ["completed", [], [RECEIVER_ASK]],
    ] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: cases run in order so a failure names its case.
      const refused = await reopenRefusal(
        "ENG-1",
        "Done",
        reopenRead(current, [...target], [...attachments])
      );
      assert.equal(refused, null, `${current} to ${target.join()}`);
    }
  });

  it("fails closed when a later attachment page may carry the receiver link", async () => {
    const refused = await reopenRefusal(
      "ENG-1",
      "Todo",
      reopenRead("completed", ["unstarted"], [MIGRATION_ASK], true)
    );
    assert.equal(refused?.code, "reopen_unchecked");
    const closedToClosed = await reopenRefusal(
      "ENG-1",
      "Canceled",
      reopenRead("completed", ["canceled"], [MIGRATION_ASK], true)
    );
    assert.equal(closedToClosed, null);
  });

  it("refuses when the read fails or finds no issue", async () => {
    const failed = await reopenRefusal("ENG-1", "Todo", () =>
      Promise.reject(new Error("Linear is busy"))
    );
    assert.equal(failed?.code, "reopen_unchecked");
    const missing = await reopenRefusal("ENG-1", "Todo", <T>() =>
      Promise.resolve({ issue: null } as T)
    );
    assert.equal(missing?.code, "reopen_unchecked");
  });
});

describe("route_ticket tool", () => {
  it("reads the state only when a state is given, and a failed read writes nothing", async (t) => {
    t.mock.method(triageDecisions, "get", () => ({}));
    t.mock.method(criticRounds, "get", () => ({}));
    const run = async (input: { issue: string; state?: string }) => {
      let tokens = 0;
      const ctx = {
        abortSignal: new AbortController().signal,
        getToken: () => {
          tokens += 1;
          return Promise.reject(new Error("no token"));
        },
        session: { auth: { current: undefined }, id: "s-1" },
      } as unknown as Parameters<NonNullable<typeof tool.execute>>[1];
      assert.ok(tool.execute);
      const result = await tool.execute(input, ctx);
      return { result: result as { error?: string; routed: boolean }, tokens };
    };
    const stated = await run({ issue: "ENG-1", state: "Todo" });
    assert.equal(stated.tokens, 1);
    assert.equal(stated.result.routed, false);
    assert.match(stated.result.error ?? "", COULD_NOT_READ);
    const stateless = await run({ issue: "ENG-1" });
    assert.equal(stateless.tokens, 0);
  });

  it("never requires an approval card, and denies questions-only sessions", async () => {
    const { approval } = tool;
    const approve = approval as (ctx: unknown) => unknown;
    const auth = (attributes: Record<string, string>) => ({
      attributes,
      authenticator: "slack",
      principalId: "user:1",
      principalType: "user",
    });
    const ordinary = auth({});
    assert.equal(
      await approve({
        session: { auth: { current: ordinary, initiator: ordinary } },
      }),
      "not-applicable"
    );
    const questions = auth({ questionsOnly: "true" });
    assert.equal(
      (
        (await approve({
          session: { auth: { current: questions, initiator: questions } },
        })) as { type: string }
      ).type,
      "denied"
    );
  });
});
