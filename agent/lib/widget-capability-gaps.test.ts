import assert from "node:assert/strict";
import { test } from "node:test";
import { INTERNAL_ORGS } from "./internal-orgs.js";
import {
  type CapabilityGap,
  countedDescription,
  fileCapabilityGap,
  fileRunGaps,
  type GapFiling,
  gapDescription,
  gapsFromResult,
  gapTitle,
  generalFact,
  readRefusal,
  replyGaps,
  withDetails,
} from "./widget-capability-gaps.js";
import { fakeLinear } from "./widget-capability-gaps-fixtures.js";

process.env.ACQUISITY_ORIGIN ??= "https://app.acquisity.ai";
const CHAT = "https://app.acquisity.ai/dashboard/admin/support?conversation=";

const REFUND_ADDED =
  /Couldn't check: whether an invoice was paid; whether a refund went out\.$/u;
const FOUND_BY_EXTRACTION = /Found by: the extraction pass/u;
const FOUND_BY_TRIAGE = /Found by: Foreman's triage/u;
const KEY_LINE = /^- Gap key: orders: why a domain order/mu;
const COUNT_THREE = /^\* Conversations: 3$/mu;
const COUNT_TWO = /^- Conversations: 2$/mu;
const COUNT_ONE = /^- Conversations: 1$/mu;
const KIND_TOOL = /^- Kind: tool$/mu;
const KIND_DOCS = /^- Kind: docs$/mu;

const result = (toolName: string, output: unknown, isError = false) => ({
  isError,
  kind: "tool-result",
  output,
  toolName,
});

test("an endpoint section that failed or timed out is a gap; one whose feature is off is not", () => {
  assert.deepEqual(
    gapsFromResult(
      result("widget_billing", {
        sections: {},
        status: "ok",
        unavailable: [
          { reason: "timeout", section: "stripe" },
          { reason: "feature_off", section: "deliverability" },
          { reason: "error", section: "ledger" },
        ],
      })
    ),
    [
      {
        area: "billing",
        fact: "the stripe section could not be read",
        kind: "tool",
        reason: "timeout",
        source: "code",
      },
      {
        area: "billing",
        fact: "the ledger section could not be read",
        kind: "tool",
        reason: "error",
        source: "code",
      },
    ]
  );
});

test("a whole check that was unavailable or threw is one gap, named for its area", () => {
  assert.deepEqual(
    gapsFromResult(
      result("widget_lead_pipeline", {
        message: "x",
        status: "unavailable",
      })
    ),
    [
      {
        area: "lead-pipeline",
        fact: "the whole check could not be read",
        kind: "tool",
        reason: "unavailable",
        source: "code",
      },
    ]
  );
  assert.equal(
    gapsFromResult(result("widget_ai_sdr", null, true))[0]?.reason,
    "error"
  );
});

test("refusals by design, non-reads and other tools open nothing", () => {
  for (const status of ["denied", "feature_off", "invalid_input", "ok"]) {
    assert.deepEqual(
      gapsFromResult(result("widget_orders", { status, unavailable: [] })),
      [],
      status
    );
  }
  assert.deepEqual(
    gapsFromResult(result("widget_website", { status: "not_linked" })),
    []
  );
  assert.deepEqual(
    gapsFromResult(result("widget_file_ticket", { status: "unavailable" })),
    []
  );
  assert.deepEqual(
    gapsFromResult(result("github__create_issue", { status: "unavailable" })),
    []
  );
  assert.deepEqual(gapsFromResult({ kind: "subagent-result" }), []);
});

test("what report_capability_gap recorded is a gap from the investigator; a refused call is not", () => {
  assert.deepEqual(
    gapsFromResult(
      result("report_capability_gap", {
        gap: {
          area: "orders",
          fact: "why a domain order is waiting for payment",
          kind: "tool",
        },
        recorded: true,
      })
    ),
    [
      {
        area: "orders",
        fact: "why a domain order is waiting for payment",
        kind: "tool",
        source: "investigator",
      },
    ]
  );
  assert.deepEqual(
    gapsFromResult(
      result("report_capability_gap", { error: "x", recorded: false })
    ),
    []
  );
});

test("only an endpoint body's sections are gaps; a source nested in any other answered read is not", () => {
  assert.deepEqual(
    gapsFromResult(
      result("widget_account", {
        status: "ok",
        userErrorSignals: {
          reason: "sentry_unreachable",
          status: "unavailable",
        },
      })
    ),
    []
  );
  assert.deepEqual(
    gapsFromResult(
      result("widget_billing", {
        available: true,
        unavailable: ["stripe: timeout"],
      })
    ),
    []
  );
});

test("a call the framework refused or whose input was rejected opens nothing", () => {
  assert.deepEqual(
    gapsFromResult(
      result(
        "widget_billing",
        {
          code: "TOOL_EXECUTION_DENIED",
          message: "Support widget investigations only.",
        },
        true
      )
    ),
    []
  );
  assert.deepEqual(
    gapsFromResult({
      ...result("widget_orders", "Invalid input for tool widget_orders", true),
      errorName: "AI_InvalidToolInputError",
    }),
    []
  );
  assert.equal(
    gapsFromResult({
      ...result("widget_orders", "fetch failed", true),
      errorName: "TypeError",
    }).length,
    1
  );
});

test("a missing fact naming something from a workspace is refused", () => {
  for (const named of [
    "the inbox sam@example.com",
    "whether acme.io resolves",
    "see https://x.test",
    "the run 0b7c4a2e-1111-4222-8333-444455556666",
    "invoice 12345",
    'the campaign "Spring"',
    "why Acme Corp's order waits",
    "whether Sam Lee was invited",
  ]) {
    assert.equal(generalFact(named), null, named);
  }
  assert.equal(
    generalFact("  Why a   domain order is waiting for payment "),
    "why a domain order is waiting for payment"
  );
  // An acronym keeps its case: "dNS status" made a broken gap title.
  assert.equal(
    generalFact("DNS status of a sending domain"),
    "DNS status of a sending domain"
  );
});

test("the count line takes the given count and nothing else changes", () => {
  const investigated: CapabilityGap = {
    area: "orders",
    fact: "why a domain order is waiting for payment",
    kind: "tool",
    source: "investigator",
  };
  const first = gapDescription(investigated);
  assert.match(first, KEY_LINE);
  // Linear stores "- " bullets as "* ".
  const stored = first.replaceAll("\n- ", "\n* ");
  const counted = countedDescription(stored, 3);
  assert.match(counted, COUNT_THREE);
  assert.equal(counted.replace("Conversations: 3", "Conversations: 1"), stored);
});

const NO_PLAN_CARD = /with no plan card, question card or draft/;
const DAILY_TRIAGE =
  /Fixy's daily triage judges .* and adds the `fixy` label only when there is something to build/;
const OWN_TICKET =
  /move money becomes its own ENG ticket without the `fixy` label, linked from this one/;
const WAITS_FOR_APPROVAL = /waits for approval/;

test("the description tells Fixy's reader no plan card waits and an action fix becomes its own ticket", () => {
  const text = gapDescription({
    area: "campaigns",
    fact: "why a campaign stopped sending",
    kind: "tool",
    source: "reply",
  });
  assert.match(text, NO_PLAN_CARD);
  assert.match(text, DAILY_TRIAGE);
  assert.match(text, OWN_TICKET);
  assert.doesNotMatch(text, WAITS_FOR_APPROVAL);
});

const gap: CapabilityGap = {
  area: "billing",
  fact: "the stripe section could not be read",
  kind: "tool",
  reason: "timeout",
  source: "code",
};
const { signal } = new AbortController();
const CUSTOMER_ORG = "11111111-1111-4111-8111-111111111111";
const DUPLICATE_NOT_OPEN = /nin: \["completed", "canceled", "duplicate"\]/u;
const CLOSED_BY_CLOSURE_TIME =
  /or: \[\{ completedAt: \{ gt: \$since \} \}, \{ canceledAt: \{ gt: \$since \} \}\]/u;
const UPDATED_AT = /updatedAt/u;
const fileWith =
  (linear: ReturnType<typeof fakeLinear>, filed: CapabilityGap = gap) =>
  (conversationId: string, runId: string) =>
    fileCapabilityGap(
      filed,
      { conversationId, runId },
      signal,
      linear.request as never
    );

test("a new gap files one ticket with only its type label, then comments for the conversation, and never adds fixy", async () => {
  const linear = fakeLinear();
  assert.deepEqual(await fileWith(linear)("conv-1", "run-1"), {
    identifier: "ENG-1",
    outcome: "filed",
  });
  assert.deepEqual(
    linear.calls.map((call) => call.name),
    [
      "CapabilityGapFind",
      "CapabilityGapCreate",
      "WidgetTicketComment",
      "CapabilityGapLink",
    ]
  );
  const created = linear.calls[1] ?? assert.fail("no create call");
  const { description, ...create } = created.variables.input as Record<
    string,
    unknown
  >;
  assert.deepEqual(create, {
    assigneeId: "user-aaron",
    labelIds: ["label-Improvement"],
    priority: 4,
    projectId: "84ab288a-6a7b-4316-ab6f-f67809a40211",
    stateId: "state-todo",
    teamId: "team-eng",
    title:
      "The support chat couldn't read the stripe section of a customer's billing",
  });
  for (const section of [
    "**Now:**",
    "**After:**",
    "**Done when**",
    "**Example**",
    "## Capability gap",
  ]) {
    assert.ok(String(description).includes(section), section);
  }
  assert.deepEqual(linear.issues[0]?.labels, ["label-Improvement"]);
  assert.match(String(description), KIND_TOOL);
  assert.equal(
    linear.issues[0]?.comments[0]?.body,
    `Seen in [support conversation](${CHAT}conv-1&from=capability-gap). Reason: timeout.`
  );
  // The conversation is a link in the ticket's resources, never a plain
  // support chat link, which Fixy's bots read as the ticket's own chat.
  assert.deepEqual(linear.issues[0]?.links, [
    { title: "Support conversation", url: `${CHAT}conv-1&from=capability-gap` },
  ]);
});

test("a gap ticket filed before ENG-23747 gets the gap project when the next conversation reaches it", async () => {
  const linear = fakeLinear();
  linear.issues.push({
    comments: [],
    description: "## Capability gap\n\n- Conversations: 0",
    id: "old-1",
    identifier: "ENG-1",
    labels: ["label-Capability Gap"],
  });
  await fileWith(linear)("conv-1", "run-1");
  assert.deepEqual(linear.issues[0]?.labels, ["label-Capability Gap"]);
  assert.equal(
    linear.issues[0]?.project,
    "84ab288a-6a7b-4316-ab6f-f67809a40211"
  );
  const writes = linear.calls.length;
  await fileWith(linear)("conv-2", "run-2");
  assert.ok(
    !linear.calls.slice(writes).some(({ name }) => name === "CapabilityGapFill")
  );
});

test("a field Linear drops on a new gap ticket is written again", async () => {
  const linear = fakeLinear();
  const create = linear.request;
  const dropping = ((
    name: string,
    query: string,
    variables: Record<string, unknown> = {}
  ) =>
    create<{ issueCreate: { issue: Record<string, unknown> } }>(
      name,
      query,
      variables
    ).then((answer) =>
      name === "CapabilityGapCreate"
        ? {
            issueCreate: {
              issue: { ...answer.issueCreate.issue, project: null },
            },
          }
        : answer
    )) as typeof create;
  await fileCapabilityGap(
    gap,
    { conversationId: "conv-1", runId: "run-1" },
    signal,
    dropping as never
  );
  const fill = linear.calls.find(({ name }) => name === "CapabilityGapFields");
  assert.deepEqual(fill?.variables.input, {
    projectId: "84ab288a-6a7b-4316-ab6f-f67809a40211",
  });
});

test("a repair Linear refuses reports the filing failed, and the ticket keeps its conversation", async () => {
  const linear = fakeLinear();
  linear.failing.add("CapabilityGapFields:refused");
  const create = linear.request;
  const dropping = ((
    name: string,
    query: string,
    variables: Record<string, unknown> = {}
  ) =>
    create<{ issueCreate: { issue: Record<string, unknown> } }>(
      name,
      query,
      variables
    ).then((answer) =>
      name === "CapabilityGapCreate"
        ? {
            issueCreate: {
              issue: { ...answer.issueCreate.issue, assignee: null },
            },
          }
        : answer
    )) as typeof create;
  const filed = await fileCapabilityGap(
    gap,
    { conversationId: "conv-1", runId: "run-1" },
    signal,
    dropping as never
  );
  assert.deepEqual(filed, {
    outcome: "failed",
    reason: "ENG-1 was saved without its assignee.",
  });
  assert.equal(linear.issues[0]?.comments.length, 1);
});

test("a gap whose owner, Todo state or type label Linear can't find files nothing", async () => {
  const linear = fakeLinear([]);
  const filed = await fileWith(linear)("conv-1", "run-1");
  assert.equal(filed.outcome, "failed");
  assert.equal(linear.issues.length, 0);
});

test("a second conversation counts once on the open ticket; the same conversation again changes nothing", async () => {
  const linear = fakeLinear();
  const file = fileWith(linear);
  await file("conv-1", "run-1");
  assert.deepEqual(await file("conv-2", "run-2"), {
    identifier: "ENG-1",
    outcome: "counted",
  });
  const writes = linear.calls.length;
  assert.deepEqual(await file("conv-2", "run-3"), {
    identifier: "ENG-1",
    outcome: "seen",
  });
  // The find, the refused comment and the link Linear keeps once per URL:
  // the count and labels already hold.
  assert.deepEqual(
    linear.calls.slice(writes).map(({ name }) => name),
    ["CapabilityGapFind", "WidgetTicketComment", "CapabilityGapLink"]
  );
  assert.equal(linear.issues.length, 1);
  assert.equal(linear.issues[0]?.comments.length, 2);
  assert.match(linear.issues[0]?.description ?? "", COUNT_TWO);
  assert.deepEqual(
    linear.issues[0]?.links?.map(({ url }) => url),
    [`${CHAT}conv-1&from=capability-gap`, `${CHAT}conv-2&from=capability-gap`]
  );
});

test("a refused link leaves the count written, and the next call adds it", async () => {
  const linear = fakeLinear();
  const file = fileWith(linear);
  await file("conv-1", "run-1");
  linear.failing.add("CapabilityGapLink");
  await assert.rejects(file("conv-2", "run-2"));
  assert.match(linear.issues[0]?.description ?? "", COUNT_TWO);
  assert.equal(linear.issues[0]?.links?.length, 1);
  assert.equal((await file("conv-2", "run-3")).outcome, "seen");
  assert.equal(linear.issues[0]?.links?.length, 2);
});

test("comments written before the link still count and still mark a conversation judged", async () => {
  const linear = fakeLinear();
  const legacy = (conversation: string) => ({
    body: `Seen in support conversation ${conversation} (Foreman run run-0). Reason: timeout.`,
    id: `legacy-${conversation}`,
  });
  linear.issues.push({
    comments: [legacy("conv-1")],
    description: "## Capability gap\n\n- Conversations: 1",
    id: "old-1",
    identifier: "ENG-1",
    labels: [],
    project: "84ab288a-6a7b-4316-ab6f-f67809a40211",
  });
  assert.equal((await fileWith(linear)("conv-2", "run-1")).outcome, "counted");
  assert.match(linear.issues[0]?.description ?? "", COUNT_TWO);
  const [open] = linear.issues;
  if (open) {
    open.closedDaysAgo = 1;
  }
  assert.deepEqual(await fileWith(linear)("conv-1", "run-2"), {
    identifier: "ENG-1",
    outcome: "judged",
  });
});

test("a conversation reaching a how-to ticket of the same title makes it a gap to judge now; a how-to reaching a conversation's ticket only counts", async () => {
  const fact = "how to cancel a plan";
  const howTo: CapabilityGap = {
    area: "billing",
    fact,
    kind: "docs",
    source: "triage",
  };
  const reply: CapabilityGap = { ...howTo, source: "reply" };
  const closed = { runId: "run-0", ticket: "ENG-900" };

  const first = fakeLinear();
  await fileCapabilityGap(howTo, closed, signal, first.request as never);
  assert.match(first.issues[0]?.description ?? "", FOUND_BY_TRIAGE);
  assert.deepEqual(first.issues[0]?.links, []);
  await fileWith(first, reply)("conv-1", "run-1");
  assert.match(first.issues[0]?.description ?? "", FOUND_BY_EXTRACTION);
  assert.match(first.issues[0]?.description ?? "", COUNT_TWO);

  const second = fakeLinear();
  await fileWith(second, reply)("conv-1", "run-1");
  await fileCapabilityGap(howTo, closed, signal, second.request as never);
  assert.match(second.issues[0]?.description ?? "", FOUND_BY_EXTRACTION);
  assert.match(second.issues[0]?.description ?? "", COUNT_TWO);
});

test("a first comment that failed is saved by a retry, counted once", async () => {
  const linear = fakeLinear();
  const file = fileWith(linear);
  linear.failing.add("WidgetTicketComment");
  await assert.rejects(file("conv-1", "run-1"));
  assert.deepEqual(linear.issues[0]?.labels, ["label-Improvement"]);
  assert.deepEqual(await file("conv-1", "run-2"), {
    identifier: "ENG-1",
    outcome: "counted",
  });
  assert.equal(linear.issues.length, 1);
  assert.equal(linear.issues[0]?.comments.length, 1);
  assert.deepEqual(linear.issues[0]?.labels, ["label-Improvement"]);
});

test("the find reads closed tickets by closure time and never treats Duplicate as open", async () => {
  const queries: string[] = [];
  const linear = fakeLinear();
  await fileCapabilityGap(
    gap,
    { conversationId: "conv-1", runId: "run-1" },
    signal,
    ((name: string, query: string, variables?: Record<string, unknown>) => {
      queries.push(query);
      return linear.request(name, query, variables);
    }) as never
  );
  const [find] = queries;
  assert.match(find ?? "", DUPLICATE_NOT_OPEN);
  assert.match(find ?? "", CLOSED_BY_CLOSURE_TIME);
  assert.doesNotMatch(find ?? "", UPDATED_AT);
});

test("an open ticket still takes the conversation when Linear returns no labels", async () => {
  const linear = fakeLinear();
  await fileWith(linear)("conv-1", "run-1");
  const without = fakeLinear([]);
  without.issues.push(...linear.issues);
  assert.deepEqual(await fileWith(without)("conv-2", "run-2"), {
    identifier: "ENG-1",
    outcome: "counted",
  });
  assert.equal(linear.issues[0]?.comments.length, 2);
});

test("a ticket closed more than 30 days ago no longer holds its conversations back", async () => {
  const linear = fakeLinear();
  const file = fileWith(linear);
  await file("conv-1", "run-1");
  const [first] = linear.issues;
  if (first) {
    first.closedDaysAgo = 31;
  }
  assert.deepEqual(await file("conv-1", "run-2"), {
    identifier: "ENG-2",
    outcome: "filed",
  });
});

test("a count that failed to update is set from the comments on the next call", async () => {
  const linear = fakeLinear();
  const file = fileWith(linear);
  await file("conv-1", "run-1");
  linear.failing.add("CapabilityGapCount");
  await assert.rejects(file("conv-2", "run-2"));
  assert.match(linear.issues[0]?.description ?? "", COUNT_ONE);
  assert.deepEqual(await file("conv-2", "run-3"), {
    identifier: "ENG-1",
    outcome: "seen",
  });
  assert.match(linear.issues[0]?.description ?? "", COUNT_TWO);
});

test("a conversation a closed ticket already judged writes nothing; a new conversation files a new ticket", async () => {
  const linear = fakeLinear();
  const file = fileWith(linear);
  await file("conv-1", "run-1");
  const [first] = linear.issues;
  if (first) {
    first.closedDaysAgo = 1;
  }
  const calls = linear.calls.length;
  assert.deepEqual(await file("conv-1", "run-2"), {
    identifier: "ENG-1",
    outcome: "judged",
  });
  assert.deepEqual(
    linear.calls.slice(calls).map((call) => call.name),
    ["CapabilityGapFind"]
  );
  assert.deepEqual(linear.calls.at(-1)?.variables, {
    // A ticket filed before ENG-23747 still holds its key under the old title.
    legacy: "Capability gap: billing: the stripe section could not be read",
    owner: "Aaron Fraga",
    seen: `Seen in [support conversation](${CHAT}conv-1&from=capability-gap).`,
    seenLegacy: "Seen in support conversation conv-1 ",
    since: "-P30D",
    team: "ENG",
    title:
      "The support chat couldn't read the stripe section of a customer's billing",
  });
  assert.equal(linear.issues.length, 1);
  assert.deepEqual(await file("conv-2", "run-3"), {
    identifier: "ENG-2",
    outcome: "filed",
  });
  assert.deepEqual(
    linear.issues[1]?.comments.map((comment) => comment.body),
    [
      `Seen in [support conversation](${CHAT}conv-2&from=capability-gap). Reason: timeout.`,
    ]
  );
  // The judged conversation stays off the new ticket too.
  assert.equal((await file("conv-1", "run-4")).outcome, "judged");
  assert.equal(linear.issues[1]?.comments.length, 1);
});

test("a docs gap files with no kind label, its Kind line marking it docs", async () => {
  const linear = fakeLinear();
  const filed = await fileWith(linear, { ...gap, kind: "docs" })(
    "conv-1",
    "run-1"
  );
  assert.equal(filed.outcome, "filed");
  assert.deepEqual(linear.issues[0]?.labels, ["label-Improvement"]);
  assert.match(linear.issues[0]?.description ?? "", KIND_DOCS);
});

test("a run files each gap key once, and a failure never throws", async () => {
  const seen: string[] = [];
  const reasons: (string | undefined)[] = [];
  await fileRunGaps(
    [gap, { ...gap, reason: "error" }, { ...gap, fact: "another fact" }],
    { conversationId: "conv-1", organizationId: CUSTOMER_ORG, runId: "run-1" },
    signal,
    (filed): Promise<GapFiling> => {
      seen.push(filed.fact);
      reasons.push(filed.reason);
      return filed.fact === "another fact"
        ? Promise.reject(new Error("Linear down"))
        : Promise.resolve({ identifier: "ENG-1", outcome: "filed" });
    }
  );
  assert.deepEqual(reasons, ["timeout", "timeout"]);
  assert.deepEqual(seen, [
    "the stripe section could not be read",
    "another fact",
  ]);
});

test("a tool and a docs gap for one fact are both filed", async () => {
  const kinds: string[] = [];
  const fact = { area: "orders", fact: "why a domain is suspended" } as const;
  await fileRunGaps(
    replyGaps([
      { ...fact, kind: "tool" },
      { ...fact, kind: "docs" },
    ]),
    { conversationId: "conv-1", organizationId: CUSTOMER_ORG, runId: "run-1" },
    signal,
    (filed): Promise<GapFiling> => {
      kinds.push(filed.kind);
      return Promise.resolve({ identifier: "ENG-1", outcome: "filed" });
    }
  );
  assert.deepEqual(kinds, ["tool", "docs"]);
});

test("a run in an internal workspace files nothing and logs each gap skipped_internal", async () => {
  const lines: string[] = [];
  const { info } = console;
  console.info = (line: string) => {
    lines.push(line);
  };
  let filed = 0;
  try {
    for (const organizationId of INTERNAL_ORGS) {
      // biome-ignore lint/performance/noAwaitInLoops: one run per workspace, in order.
      await fileRunGaps(
        [gap, { ...gap, area: "orders" }],
        {
          conversationId: "conv-1",
          organizationId: organizationId.toUpperCase(),
          runId: "run-1",
        },
        signal,
        () => {
          filed += 1;
          return Promise.resolve({ identifier: "ENG-1", outcome: "filed" });
        }
      );
    }
  } finally {
    console.info = info;
  }
  assert.equal(filed, 0);
  assert.deepEqual(
    lines.map((line) => JSON.parse(line)),
    [...INTERNAL_ORGS].flatMap(() =>
      ["billing", "orders"].map((tool) => ({
        conversationId: "conv-1",
        event: "widget.capability_gap",
        outcome: "skipped_internal",
        runId: "run-1",
        tool,
      }))
    )
  );
});

test("what a reply couldn't check is one ticket per fact, named for it; a fact naming workspace data goes on its area's general ticket", () => {
  const gaps = replyGaps([
    { area: "orders", fact: "why a domain was suspended", kind: "tool" },
    { area: "orders", fact: "Why a domain was suspended", kind: "tool" },
    {
      area: "account",
      fact: "the rule behind the inactive badge",
      kind: "docs",
    },
    { area: "inboxes", fact: "why lee@acme.com bounced", kind: "tool" },
    { area: "inboxes", fact: "why sam@acme.com bounced", kind: "tool" },
  ]);
  assert.deepEqual(
    gaps.map((each) => [gapTitle(each), each.details]),
    [
      [
        "The support chat can't tell customers why a domain was suspended, for their orders",
        [],
      ],
      [
        "The Help Centre doesn't explain the rule behind the inactive badge, for account",
        [],
      ],
      [
        "The support chat tells customers it can't check their inboxes and domains",
        ["one item that named workspace data, left out"],
      ],
    ]
  );
  const docs = gapDescription(gaps[1]);
  assert.match(docs, FOUND_BY_EXTRACTION);
  assert.ok(
    docs.startsWith(
      "A customer asked the support chat about the rule behind the inactive badge, and it told them the Help Centre doesn't explain it"
    )
  );
  assert.ok(
    docs.includes(
      '**Example** (paraphrased): "I asked the support chat about the rule behind the inactive badge and it said the Help Centre doesn\'t cover it."'
    )
  );
  assert.ok(
    gapDescription(gaps[0]).startsWith(
      "The support chat told a customer it couldn't check why a domain was suspended"
    )
  );
  // The general ticket's comments carry what each reply couldn't check.
  assert.ok(
    gapDescription(gaps[2]).includes(
      "links one support conversation that hit this, with what its reply couldn't check."
    )
  );
});

test("a failed read carries the reply's tool facts, a refused read files only its docs facts", () => {
  const failed = gapsFromResult({
    kind: "tool-result",
    output: {
      sections: {},
      status: "ok",
      unavailable: [{ reason: "timeout", section: "invoices" }],
    },
    toolName: "widget_billing",
  });
  const website = (output: unknown, extra: object = {}) =>
    readRefusal({
      kind: "tool-result",
      output,
      toolName: "widget_website",
      ...extra,
    })?.refused;
  // A whole check refused by design, the same refusals gapsFromResult knows.
  assert.deepEqual(
    [
      website({ status: "denied" }),
      website({ status: "invalid_input" }),
      website({ status: "feature_off" }),
      website({ status: "not_linked" }),
      website({ code: "TOOL_EXECUTION_DENIED" }, { isError: true }),
      website(null, { errorName: "AI_InvalidToolInputError", isError: true }),
    ],
    [true, true, true, true, true, true]
  );
  // One refused section inside an answered read is not the area's refusal.
  assert.deepEqual(
    [
      website({
        sections: {},
        status: "ok",
        unavailable: [{ reason: "feature_off", section: "render" }],
      }),
    ],
    [false]
  );
  assert.deepEqual(
    readRefusal({
      kind: "tool-result",
      output: { status: "ok" },
      toolName: "widget_inboxes",
    }),
    { area: "inboxes", refused: false }
  );
  const gaps = replyGaps(
    [
      { area: "billing", fact: "whether an invoice was paid", kind: "tool" },
      { area: "billing", fact: "how credits roll over", kind: "docs" },
      { area: "website", fact: "whether the site is live", kind: "tool" },
      { area: "website", fact: "what a not linked site means", kind: "docs" },
    ],
    failed,
    ["website"]
  );
  assert.deepEqual(
    gaps.map(({ area, details, fact, source }) => ({
      area,
      details,
      fact,
      source,
    })),
    [
      {
        area: "billing",
        details: ["whether an invoice was paid"],
        fact: "the invoices section could not be read",
        source: "code",
      },
      {
        area: "billing",
        details: [],
        fact: "how credits roll over",
        source: "reply",
      },
      {
        area: "website",
        details: [],
        fact: "what a not linked site means",
        source: "reply",
      },
    ]
  );
});

const invoicesFailed = () =>
  gapsFromResult({
    kind: "tool-result",
    output: {
      sections: {},
      status: "ok",
      unavailable: [{ reason: "timeout", section: "invoices" }],
    },
    toolName: "widget_billing",
  });

test("a later run adds its facts to the conversation's one comment", async () => {
  const linear = fakeLinear();
  const paid = {
    area: "billing",
    fact: "whether an invoice was paid",
    kind: "tool",
  } as const;
  const [first] = replyGaps([paid], invoicesFailed());
  const [second] = replyGaps(
    [paid, { ...paid, fact: "whether a refund went out" }],
    invoicesFailed()
  );
  await fileWith(linear, first)("conv-1", "run-1");
  assert.equal(
    (await fileWith(linear, second)("conv-1", "run-2")).outcome,
    "seen"
  );
  assert.equal(
    withDetails(linear.issues[0].comments[0].body, second.details),
    null
  );
  assert.match(linear.issues[0].comments[0].body, REFUND_ADDED);
  // Nothing new: no write.
  const calls = linear.calls.length;
  await fileWith(linear, second)("conv-1", "run-3");
  assert.equal(
    linear.calls
      .slice(calls)
      .some(({ name }) => name === "CapabilityGapDetails"),
    false
  );
});

test("a conversation's comment links it, with what its reply couldn't check on a failed read", async () => {
  const [named] = replyGaps([
    { area: "orders", fact: "why a domain was suspended", kind: "tool" },
  ]);
  const [failed] = replyGaps(
    [{ area: "billing", fact: "whether an invoice was paid", kind: "tool" }],
    invoicesFailed()
  );
  const bodies = async (filed: CapabilityGap) => {
    const linear = fakeLinear();
    await fileWith(linear, filed)("conv-1", "run-1");
    return linear.issues[0]?.comments.map(({ body }) => body);
  };
  assert.deepEqual(
    [await bodies(named), await bodies(failed)],
    [
      [`Seen in [support conversation](${CHAT}conv-1&from=capability-gap).`],
      [
        `Seen in [support conversation](${CHAT}conv-1&from=capability-gap). Reason: timeout. Couldn't check: whether an invoice was paid.`,
      ],
    ]
  );
});

test("a fact with the comment's separator in it stays one fact, and jobs is an area", () => {
  const [jobsGap] = replyGaps([
    {
      area: "jobs",
      fact: "why a scrape failed; and when it retries",
      kind: "tool",
    },
  ]);
  assert.equal(
    gapTitle(jobsGap),
    "The support chat can't tell customers why a scrape failed, and when it retries, for their background jobs"
  );
  const details = ["why a scrape failed, and when it retries"];
  const body = "Seen in support conversation c (Foreman run r).";
  const once = withDetails(body, details) ?? "";
  assert.equal(withDetails(once, details), null);
});

test("an area a feature that is off closes files no reply gap of either kind (ENG-20478)", () => {
  assert.deepEqual(
    replyGaps(
      [
        {
          area: "website",
          fact: "site status and publish state",
          kind: "tool",
        },
        { area: "website", fact: "how publishing works", kind: "docs" },
        { area: "inboxes", fact: "dns and live sending health", kind: "tool" },
      ],
      [],
      [],
      ["website"]
    ).map((each) => `${each.area}/${each.kind}`),
    ["inboxes/tool"]
  );
});

// ENG-20543: the old billing tool's BILLING_REFUSALS ("workspace could not be
// verified", "productDb: organization not found") kept a membership refusal from
// filing a gap. The billing endpoint answers that refusal as { status: "denied" }
// (Acquisity's foremanEndpointHandler, HTTP 401/403), which must do the same.
test("the billing endpoint's refusal files no gap and silences the reply's billing tool facts", () => {
  const denied = result("widget_billing", { status: "denied" });
  assert.deepEqual(gapsFromResult(denied), []);
  assert.deepEqual(readRefusal(denied), { area: "billing", refused: true });
  const gaps = replyGaps(
    [
      { area: "billing", fact: "whether an invoice was paid", kind: "tool" },
      { area: "billing", fact: "how credits roll over", kind: "docs" },
    ],
    [],
    ["billing"]
  );
  assert.deepEqual(
    gaps.map(({ area, source }) => ({ area, source })),
    [{ area: "billing", source: "reply" }]
  );
  assert.equal(gaps[0]?.kind, "docs");
  // A section the endpoint could not read still files, keyed as the old tool's.
  assert.deepEqual(
    gapsFromResult(
      result("widget_billing", {
        sections: {},
        status: "ok",
        unavailable: [{ reason: "timeout", section: "stripe" }],
      })
    ).map(({ area, fact }) => [area, fact]),
    [["billing", "the stripe section could not be read"]]
  );
});
