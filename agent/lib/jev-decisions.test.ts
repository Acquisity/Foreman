import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decideFollowUp,
  followUpText,
  resolveFollowUp,
} from "./follow-up-decisions.js";
import { askJev, type JevAnswer } from "./jev.js";
import {
  type BillingInput,
  billingQuestions,
  decideAskKind,
  decidePriorWork,
  resolveBilling,
  resolvePriorWork,
  resolveTriage,
  triageQuestions,
} from "./jev-decisions.js";
import {
  checkGrounding,
  resolveGrounding,
  splitClaims,
} from "./jev-grounding.js";
import {
  band,
  bugAnswers,
  no,
  pick,
  RECORDED_CHANGE,
  triageInput,
  yes,
} from "./triage-fixtures.js";

test("a supported Bug with the full bar routes to the project and asks for review", () => {
  const decision = resolveTriage(triageInput(), bugAnswers());
  assert.equal(decision.outcome, "route");
  assert.ok(decision.outcome === "route");
  assert.equal(decision.classification, "Bug");
  assert.equal(decision.needsCriticReview, true);
  assert.equal(decision.assignee, "James Keeble");
  assert.deepEqual(decision.area, {
    key: "ai_sdr",
    label: "Area: AI SDR",
    matched: true,
  });
  assert.deepEqual(decision.route, {
    addLabels: ["Customer reported", "Bug", "Area: AI SDR"],
    assignee: "James Keeble",
    priority: 3,
    project: "AI SDR Core",
    // A widget case's provisional type comes off once triage proves Bug.
    removeLabels: ["Improvement"],
    state: "Todo",
  });
});

test("an unproven or unsure verdict stops before classification", () => {
  for (const verdict of [pick("unproven"), pick("supported", 0.4)]) {
    const decision = resolveTriage(triageInput(), bugAnswers({ verdict }));
    assert.equal(decision.outcome, "unproven");
  }
});

test("a Bug without a counted blast radius or code path is not a Bug yet", () => {
  const decision = resolveTriage(
    triageInput({ blastRadius: undefined, codePath: undefined }),
    bugAnswers()
  );
  assert.ok(decision.outcome === "unproven");
  assert.equal(decision.missing.length, 2);
});

test("a near-certain same-outcome candidate makes it a duplicate that inherits", () => {
  const input = triageInput({
    duplicateCandidates: [
      { identifier: "ENG-9", priority: 2, summary: "same", title: "t" },
    ],
  });
  const decision = resolveTriage(
    input,
    bugAnswers({ duplicate_0: pick("same_outcome", 0.85) })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.path, "Duplicate");
  assert.equal(decision.needsCriticReview, true);
  assert.equal(decision.review.kind, "duplicate");
  assert.equal(decision.route.state, "Duplicate");
  assert.equal(decision.route.priority, 2);
  assert.equal(decision.route.duplicateOf, "ENG-9");
  assert.equal(decision.route.inheritAssigneeFrom, "ENG-9");
});

test("a weak same-outcome match is not a duplicate", () => {
  const input = triageInput({
    duplicateCandidates: [{ identifier: "ENG-9", summary: "s", title: "t" }],
  });
  const decision = resolveTriage(
    input,
    bugAnswers({ duplicate_0: pick("same_outcome", 0.7) })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.path, "Engineering Todo");
});

test("data loss is Urgent and a money blocker is at least High", () => {
  const urgent = resolveTriage(
    triageInput(),
    bugAnswers({ data_loss_or_security: yes() })
  );
  assert.ok(urgent.outcome === "route");
  assert.equal(urgent.route.priority, 1);

  const money = resolveTriage(
    triageInput({ changeMade: RECORDED_CHANGE }),
    bugAnswers({
      classification: pick("user_error"),
      money_blocker: yes(),
      path: pick("Resolved by triage"),
    })
  );
  assert.ok(money.outcome === "route");
  assert.equal(money.route.priority, 2);
  assert.equal(money.route.state, "Done");
});

test("between adjacent bands the higher one wins and is flagged", () => {
  const decision = resolveTriage(
    triageInput(),
    bugAnswers({ impact: band({ "1": 0.5, "2": 0.45, "3": 0.05 }) })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.route.priority, 2);
  assert.equal(decision.notes.length, 1);
});

test("an unsettled project and area leave the project unset and route to James", () => {
  const decision = resolveTriage(
    triageInput(),
    bugAnswers({ area: pick("undetermined"), project: pick("undetermined") })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.assignee, "James Keeble");
  assert.equal(decision.area?.key, "other");
  assert.equal(decision.area?.matched, false);
  assert.equal(decision.route.project, undefined);
  assert.equal(decision.route.assignee, "James Keeble");
  assert.ok(decision.route.addLabels.includes("Area: Other"));
});

test("a sandbox ticket always routes to Aaron", () => {
  const decision = resolveTriage(
    triageInput({ identifier: "SAN-4" }),
    bugAnswers()
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.route.assignee, "Aaron Fraga");
  assert.equal(decision.area, null);
  assert.equal(decision.route.project, "AI SDR Core");
  assert.equal(
    decision.route.addLabels.some((label) => label.startsWith("Area:")),
    false
  );
});

test("a platform limitation the customer wants lifted is a Low feature request", () => {
  const decision = resolveTriage(
    triageInput({ rootCauseLabels: ["Provider limit"] }),
    bugAnswers({
      classification: pick("feature_request"),
      path: pick("Platform Limitation"),
      root_cause_label: pick("Provider limit"),
    })
  );
  assert.ok(decision.outcome === "route");
  assert.deepEqual(decision.route.addLabels, [
    "Customer reported",
    "Feature Request",
    "Provider limit",
    "Needs approval",
  ]);
  assert.equal(decision.assignee, "James Keeble");
  assert.equal(decision.approval, "needed");
  assert.equal(decision.route.assignee, "James Keeble");
  assert.equal(decision.route.priority, 4);
  assert.equal(decision.route.state, "Backlog");
  assert.equal(decision.path, "Feature Request");
});

test("triage asks every question, including one per duplicate candidate", () => {
  const questions = triageQuestions(
    triageInput({
      duplicateCandidates: [
        { identifier: "ENG-2", summary: "s", title: "t" },
        { identifier: "ENG-3", summary: "s", title: "t" },
      ],
      rootCauseLabels: ["Provider limit"],
    })
  );
  assert.ok("duplicate_0" in questions && "duplicate_1" in questions);
  assert.ok("root_cause_label" in questions);
  const { project } = questions;
  assert.ok(project.type === "choice");
  assert.ok(Object.hasOwn(project.criteria, "undetermined"));
});

const billingInput = (over: Partial<BillingInput> = {}): BillingInput => ({
  approvalQuote: "Aaron approved a refund of the May charge.",
  bucket: "refund",
  evidence: "Stripe ch_1 $49 on 2026-05-01 after cancel on 2026-04-28.",
  sourceLabels: ["Internal reported"],
  ...over,
});

const billingAnswers = (
  over: Record<string, JevAnswer> = {}
): Record<string, JevAnswer> => {
  const answers: Record<string, JevAnswer> = {
    active_blocker: yes(),
    discretion: pick("justified"),
  };
  for (const key of Object.keys(billingQuestions())) {
    if (key.startsWith("check_")) {
      answers[key] = yes();
    }
  }
  return { ...answers, ...over };
};

test("a fully confirmed, approved refund is justified and routes to Support", () => {
  const decision = resolveBilling(billingInput(), billingAnswers());
  assert.equal(decision.discretion, "justified");
  assert.deepEqual(decision.route, {
    addLabels: ["Refund", "Internal reported"],
    assignee: "Aaron Fraga",
    priority: 2,
    project: "Support",
    state: "Todo",
  });
});

test("a Fixy ticket's billing route hands to Fixy with no state or assignee", () => {
  const decision = resolveBilling(
    billingInput({ fixy: true }),
    billingAnswers()
  );
  assert.equal(decision.discretion, "justified");
  assert.equal(decision.handTo, "fixy");
  assert.equal(decision.lane, "billing");
  assert.equal(decision.card, null);
  assert.deepEqual(decision.route, {
    addLabels: ["Refund", "Internal reported"],
    priority: 2,
    project: "Support",
  });
  const other = resolveBilling(billingInput({ fixy: false }), billingAnswers());
  assert.equal(other.handTo, undefined);
  assert.equal(other.route.state, "Todo");
});

test("billing is needs-human without approval, with a gap, or when unsure", () => {
  assert.equal(
    resolveBilling(billingInput({ approvalQuote: null }), billingAnswers())
      .discretion,
    "needs-human"
  );
  const gap = resolveBilling(
    billingInput(),
    billingAnswers({ check_amount_from_primary_data: no() })
  );
  assert.equal(gap.discretion, "needs-human");
  assert.equal(gap.unconfirmed.length, 1);
  assert.equal(
    resolveBilling(
      billingInput(),
      billingAnswers({ discretion: pick("not_justified", 0.5) })
    ).discretion,
    "needs-human"
  );
});

test("a confident not-justified verdict stands and a non-blocker is Medium", () => {
  const decision = resolveBilling(
    billingInput({ bucket: "stripe_credit" }),
    billingAnswers({
      active_blocker: no(),
      discretion: pick("not_justified"),
    })
  );
  assert.equal(decision.discretion, "not justified");
  assert.equal(decision.route.priority, 3);
  assert.deepEqual(decision.route.addLabels, ["Credits", "Internal reported"]);
});

const reply = (body: unknown, status = 200): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

test("askJev sends one TypeSafe-only gateway request and returns the answers", async () => {
  let sent: { body: string; url: string } | undefined;
  const answers = await askJev(
    {
      kind: {
        criteria: { money: "m", product: "p" },
        instructions: "?",
        type: "choice",
      },
    },
    { report: "x" },
    {
      fetch: (url, init) => {
        sent = { body: String(init.body), url };
        return reply({
          answers: {
            kind: {
              choice: "money",
              probabilities: { money: 0.9, product: 0.1 },
              type: "choice",
            },
          },
          model: "typesafe-ai/jev",
        });
      },
      token: "t",
    }
  );
  assert.equal(sent?.url, "https://ai-gateway.vercel.sh/v1/evaluate");
  const body = JSON.parse(sent?.body ?? "{}");
  assert.equal(body.model, "typesafe-ai/jev");
  assert.deepEqual(body.providerOptions, {
    gateway: { only: ["typesafe-ai"] },
  });
  assert.equal(answers.kind?.type, "choice");
});

const askKind = (kind: string, confidence: number) =>
  decideAskKind("r", {
    fetch: () =>
      reply({
        answers: {
          bucket: {
            choice: "refund",
            probabilities: { refund: 0.8 },
            type: "choice",
          },
          kind: {
            choice: kind,
            probabilities: { [kind]: confidence },
            type: "choice",
          },
          source_customer: { probability: 0.1, type: "boolean" },
          source_intercom: { probability: 0.1, type: "boolean" },
          source_internal: { probability: 0.1, type: "boolean" },
        },
        model: "typesafe-ai/jev",
      }),
    token: "t",
  });

test("decideAskKind keeps Jev's leaning below the bar, with the bucket for a money leaning", async () => {
  const money = await askKind("money", 0.5);
  assert.equal(money.kind, "unclear");
  assert.equal(money.leaning, "money");
  assert.equal(money.bucket, "refund");
  const product = await askKind("product", 0.5);
  assert.equal(product.kind, "unclear");
  assert.equal(product.leaning, "product");
  assert.equal(product.bucket, null);
  const settled = await askKind("money", 0.9);
  assert.deepEqual(settled, {
    bucket: "refund",
    confidence: 0.9,
    kind: "money",
    leaning: "money",
    sourceLabels: [],
  });
});

test("askJev refuses an answer off the menu, a missing answer, or a bad status", async () => {
  const question = {
    kind: {
      criteria: { money: "m" },
      instructions: "?",
      type: "choice" as const,
    },
  };
  const cases = [
    reply({
      answers: {
        kind: { choice: "other", probabilities: {}, type: "choice" },
      },
      model: "m",
    }),
    reply({ answers: {}, model: "m" }),
    reply({}, 500),
  ];
  await Promise.all(
    cases.map((response) =>
      assert.rejects(
        askJev(question, "s", { fetch: () => response, token: "t" })
      )
    )
  );
});

test("askJev stops before the request when the call is already cancelled", async () => {
  let called = false;
  const cancelled = (token?: string) =>
    askJev({ refund: { instructions: "?", type: "boolean" } }, "s", {
      fetch: () => {
        called = true;
        return reply({ answers: {}, model: "m" });
      },
      signal: AbortSignal.abort(),
      ...(token ? { token } : {}),
    });
  await assert.rejects(cancelled());
  await assert.rejects(cancelled("t"));
  assert.equal(called, false);
});

test("a follow-up stays quiet only on a clear skip", () => {
  assert.equal(resolveFollowUp({ follow_up: pick("skip") }), "skip");
  assert.equal(resolveFollowUp({ follow_up: pick("respond", 0.4) }), "respond");
  assert.equal(
    resolveFollowUp({ follow_up: pick("skip", 0.5) }),
    "respond",
    "an unsure skip answers the requester"
  );
});

test("a clear status-only follow-up is moved without re-checking", () => {
  assert.equal(
    resolveFollowUp({ follow_up: pick("respond"), status_only: yes(0.9) }),
    "status"
  );
  assert.equal(
    resolveFollowUp({ follow_up: pick("respond"), status_only: yes(0.6) }),
    "respond",
    "an unsure status move is handled as a normal follow-up"
  );
  assert.equal(
    resolveFollowUp({ follow_up: pick("skip"), status_only: yes(0.9) }),
    "skip"
  );
});

test("a clear bare bump restates the answer, even over a confident skip", () => {
  assert.equal(
    resolveFollowUp({ bare_bump: yes(0.9), follow_up: pick("respond") }),
    "restate"
  );
  assert.equal(
    resolveFollowUp({ bare_bump: yes(0.6), follow_up: pick("respond") }),
    "respond"
  );
  assert.equal(
    resolveFollowUp({ bare_bump: yes(0.9), follow_up: pick("skip") }),
    "restate",
    "a bump Jev reads as a confident skip is still answered"
  );
  for (const [follow_up, outcome] of [
    [pick("skip"), "skip"],
    [pick("respond"), "respond"],
  ] as const) {
    assert.equal(
      resolveFollowUp(
        { bare_bump: yes(0.9), follow_up },
        { restateEligible: false }
      ),
      outcome,
      "a nudge to a teammate is not a bump for Foreman"
    );
  }
});

test("only a newest reply naming a teammate without Foreman is a teammate nudge", async () => {
  const bump = (text: string) =>
    decideFollowUp(
      {
        lastReply: "It was a typo.",
        replies: [`**Gary** replied in Slack:\n\n${text}`],
      },
      {
        fetch: () =>
          reply({
            answers: {
              bare_bump: { probability: 0.9, type: "boolean" },
              follow_up: {
                choice: "skip",
                probabilities: { respond: 0.1, skip: 0.9 },
                type: "choice",
              },
              status_only: { probability: 0.1, type: "boolean" },
            },
            model: "m",
          }),
        token: "t",
      }
    );
  assert.equal(await bump("<@U06M69EP1UG> any update?"), "skip");
  assert.equal(
    await bump("<@U06M69EP1UG> <@U0BQ5QMHM7D> any update?"),
    "restate"
  );
  assert.equal(await bump("any update?"), "restate");
});

test("restates only a single fresh reply, excluding handled replies and bare mentions", async () => {
  const judge = (replies: string[], earlier?: string[]) =>
    decideFollowUp(
      { earlier, lastReply: "This is fixed.", replies },
      {
        fetch: () =>
          reply({
            answers: {
              bare_bump: { probability: 0.95, type: "boolean" },
              follow_up: {
                choice: "respond",
                probabilities: { respond: 0.99, skip: 0.01 },
                type: "choice",
              },
              status_only: { probability: 0.01, type: "boolean" },
            },
            model: "m",
          }),
        token: "t",
      }
    );
  assert.deepEqual(
    await Promise.all(
      [
        "It still fails on the same page; here is the recording.",
        "How do I enable it for my team?",
      ].map((outstanding) => judge([outstanding, "any update?"]))
    ),
    ["respond", "respond"]
  );
  assert.equal(
    await judge(["any update?"], ["It still fails on the same page."]),
    "restate"
  );
  assert.equal(await judge(["<@U0BQ5QMHM7D>", "any update?"]), "restate");
});

test("a follow-up that is only mentions is skipped without asking Jev", async () => {
  const outcome = await decideFollowUp(
    {
      lastReply: "Which amount?",
      replies: [
        "https://linear.app/acquisity/profiles/acquisityforeman1 **Gary** replied in Slack:\n\n<@U0950315SDC>",
        " <@U1|bot> ",
      ],
    },
    {
      fetch: () => {
        throw new Error("Jev should not be asked.");
      },
      token: "t",
    }
  );
  assert.equal(outcome, "skip");
});

test("a relayed reply reaches Jev as the speaker and their words, mentions as Foreman or teammates", () => {
  assert.equal(
    followUpText(
      "https://linear.app/acquisity/profiles/acquisityforeman1 **Aaron Fraga** replied in Slack:\n\nHey <@U06M69EP1UG>! what was agreed?"
    ),
    "Aaron Fraga: Hey @teammate! what was agreed?"
  );
  assert.equal(
    followUpText(
      "**Aaron Fraga** replied in Slack:\n\n<@U0BQ5QMHM7D> can u move this to done please"
    ),
    "Aaron Fraga: @Foreman can u move this to done please"
  );
  assert.equal(followUpText("just text"), "Someone: just text");
  assert.equal(
    followUpText(
      "**Dana** added a note in the support inbox:\n\nIs their domain verified?"
    ),
    "Dana: Is their domain verified?"
  );
});

test("a reviewed Bug carries its hotlane route; a duplicate or non-Bug carries none", () => {
  const standard = resolveTriage(triageInput(), bugAnswers());
  assert.ok(standard.outcome === "route");
  assert.deepEqual(standard.hotlane, {
    impact: "MATERIALLY_IMPAIRED",
    notes: [],
    proposedLabel: "none",
    route: "STANDARD_ENGINEERING",
  });

  const hot = resolveTriage(
    triageInput(),
    bugAnswers({ incident: pick("hotlane"), incident_impact: pick("BLOCKED") })
  );
  assert.ok(hot.outcome === "route");
  assert.equal(hot.hotlane?.route, "HOTLANE");
  assert.equal(hot.hotlane?.proposedLabel, "fast-lane");

  const userError = resolveTriage(
    triageInput(),
    bugAnswers({ classification: pick("user_error"), path: pick("User Error") })
  );
  assert.ok(userError.outcome === "route");
  assert.equal(userError.hotlane, undefined);
});

test("an unconfirmed or unsure hotlane goes to a person, never routine work", () => {
  for (const incident of [
    pick("needs_human_urgent", 0.4),
    pick("hotlane", 0.5),
  ]) {
    const decision = resolveTriage(triageInput(), bugAnswers({ incident }));
    assert.ok(decision.outcome === "route");
    assert.equal(decision.hotlane?.route, "NEEDS_HUMAN_URGENT");
    assert.equal(decision.hotlane?.impact, "UNCONFIRMED");
    assert.equal(decision.hotlane?.proposedLabel, "none");
  }
});

const candidate = (identifier: string) => ({
  identifier,
  summary: "s",
  title: "t",
});

test("an attached master makes a known issue whatever Jev thinks of the match", () => {
  const input = { candidates: [], parent: candidate("ENG-5"), report: "r" };
  const matched = resolvePriorWork(input, { parent_match: yes() });
  assert.equal(matched.outcome, "known_issue");
  assert.equal(matched.knownIssue, "ENG-5");
  assert.deepEqual(matched.notes, []);
  const doubted = resolvePriorWork(input, { parent_match: no() });
  assert.equal(doubted.outcome, "known_issue");
  assert.equal(doubted.notes.length, 1);
});

test("with no master, a bug is fresh without asking Jev", async () => {
  const decision = await decidePriorWork(
    { candidates: [], report: "r" },
    {
      fetch: () => {
        throw new Error("Jev must not be called.");
      },
      token: "t",
    }
  );
  assert.equal(decision.outcome, "fresh");
});

test("a live existing investigation is a continuation, a stale one is not", () => {
  const input = {
    candidates: [],
    existingInvestigation: "Found the webhook drop.",
    report: "r",
  };
  assert.equal(
    resolvePriorWork(input, { continuation: yes() }).outcome,
    "continuation"
  );
  assert.equal(
    resolvePriorWork(input, { continuation: no() }).outcome,
    "fresh"
  );
});

test("a same-outcome candidate is a known issue; a weak one is only related", () => {
  const input = {
    candidates: [candidate("ENG-7"), candidate("ENG-8")],
    report: "r",
  };
  const known = resolvePriorWork(input, {
    candidate_0: pick("partial_or_adjacent"),
    candidate_1: pick("same_outcome", 0.7),
  });
  assert.equal(known.outcome, "known_issue");
  assert.equal(known.knownIssue, "ENG-8");
  assert.deepEqual(known.candidates, [
    { identifier: "ENG-7", match: "partial_or_adjacent" },
    { identifier: "ENG-8", match: "same_outcome" },
  ]);

  const weak = resolvePriorWork(input, {
    candidate_0: pick("not_relevant"),
    candidate_1: pick("same_outcome", 0.4),
  });
  assert.equal(weak.outcome, "fresh");
  assert.equal(weak.candidates[1]?.match, "partial_or_adjacent");
});

const DRAFT =
  "I found the failed run in Inngest. The fix is deployed.\nCan you retry?";

test("a draft splits into one claim per sentence or line", () => {
  assert.deepEqual(splitClaims(DRAFT), [
    "I found the failed run in Inngest.",
    "The fix is deployed.",
    "Can you retry?",
  ]);
});

test("a grounding flag marks the claim unconfirmed and still returns a reply to send", () => {
  const claims = splitClaims(DRAFT);
  const result = resolveGrounding(DRAFT, claims, {
    done_0: no(),
    done_1: yes(),
    done_2: no(),
    shown_0: yes(),
    shown_1: yes(0.6),
    shown_2: yes(),
  });
  assert.deepEqual(result.flagged, [
    { claim: "The fix is deployed.", reason: "done_unconfirmed" },
  ]);
  assert.equal(
    result.reply,
    "I found the failed run in Inngest. The fix is deployed (unconfirmed).\nCan you retry?"
  );

  const notShown = resolveGrounding(DRAFT, claims, {
    done_0: no(),
    done_1: no(),
    done_2: no(),
    shown_0: no(),
    shown_1: yes(),
    shown_2: yes(),
  });
  assert.equal(notShown.flagged[0]?.reason, "not_shown");
  assert.ok(
    notShown.reply.startsWith(
      "I found the failed run in Inngest (unconfirmed)."
    )
  );
});

test("a flagged reply comes back from Jev adjusted and ready to send", async () => {
  const result = await checkGrounding(
    { draft: "The fix is deployed.", evidence: "No deploy was checked." },
    {
      fetch: () =>
        reply({
          answers: {
            done_0: { probability: 0.95, type: "boolean" },
            shown_0: { probability: 0.1, type: "boolean" },
          },
          model: "typesafe-ai/jev",
        }),
      token: "t",
    }
  );
  assert.equal(result.checked, true);
  assert.equal(result.reply, "The fix is deployed (unconfirmed).");
});

test("a Jev failure or timeout sends the draft unchanged", async () => {
  const results = await Promise.all(
    [
      () => reply({}, 503),
      () => Promise.reject(new Error("The operation timed out.")),
    ].map((fetch) =>
      checkGrounding({ draft: DRAFT, evidence: "e" }, { fetch, token: "t" })
    )
  );
  for (const result of results) {
    assert.deepEqual(result, {
      checked: false,
      flagged: [],
      reason: "jev_failed",
      reply: DRAFT,
    });
  }
});

test("a cancelled turn is not mistaken for a Jev failure", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    checkGrounding(
      { draft: DRAFT, evidence: "e" },
      { signal: controller.signal, token: "t" }
    )
  );
});

test("grounding adjusts only the flagged occurrence and preserves literal reply text", () => {
  for (const draft of [
    "  Fixed. Fixed.\n",
    "  Not yet Fixed. Fixed.\n",
    "  Evidence mentions $& and $`. Fixed.\n",
  ]) {
    const claims = splitClaims(draft);
    const result = resolveGrounding(draft, claims, {
      done_0: no(),
      done_1: yes(),
      shown_0: yes(),
      shown_1: no(),
    });
    assert.equal(result.reply, `${draft.slice(0, -7)}Fixed (unconfirmed).\n`);
    assert.deepEqual(result.flagged, [
      { claim: "Fixed.", reason: "not_shown" },
    ]);
  }
  const draft = "Sent $& and $` and $' and $1.";
  assert.equal(
    resolveGrounding(draft, splitClaims(draft), { shown_0: no() }).reply,
    "Sent $& and $` and $' and $1 (unconfirmed)."
  );
});

test("a reply beyond the claim limit is sent unchanged without a partial success", async () => {
  const draft = `${"Confirmed.\n".repeat(40)}Everything is deployed.`;
  let asked = false;
  const result = await checkGrounding(
    { draft, evidence: "No deployment was checked." },
    {
      fetch: () => {
        asked = true;
        throw new Error("An oversized draft must not be partially checked.");
      },
      token: "t",
    }
  );
  assert.equal(asked, false);
  assert.deepEqual(result, {
    checked: false,
    flagged: [],
    reason: "oversized",
    reply: draft,
  });
});

test("a reply at the claim limit is still checked in full", async () => {
  const draft = `${"Confirmed.\n".repeat(39)}Everything is deployed.`;
  let asked = false;
  const result = await checkGrounding(
    { draft, evidence: "No deployment was checked." },
    {
      fetch: (_url, init) => {
        asked = true;
        const { questions } = JSON.parse(init.body as string);
        assert.equal(Object.keys(questions).length, 80);
        return reply({
          answers: Object.fromEntries(
            Object.keys(questions).map((key) => [
              key,
              key === "shown_39" ? no() : yes(),
            ])
          ),
          model: "typesafe-ai/jev",
        });
      },
      token: "t",
    }
  );
  assert.equal(asked, true);
  assert.equal(result.checked, true);
  assert.equal(
    result.reply,
    `${"Confirmed.\n".repeat(39)}Everything is deployed (unconfirmed).`
  );
});

test("a low-impact ticket closes Canceled with nobody left on it (ENG-23889)", () => {
  for (const classification of ["bug", "user_error", "platform_limitation"]) {
    const decision = resolveTriage(
      triageInput(),
      bugAnswers({
        area: pick("ai_sdr"),
        classification: pick(classification),
        path: pick("Backlog/low-impact"),
      })
    );
    assert.ok(decision.outcome === "route", classification);
    assert.equal(decision.path, "Backlog/low-impact", classification);
    assert.equal(decision.route.state, "Canceled", classification);
    assert.equal(decision.route.assignee, undefined, classification);
  }
});

test("a confirmed Bug that needs no developer still carries its Area label", () => {
  for (const path of ["Backlog/low-impact", "Resolved by triage"]) {
    const decision = resolveTriage(
      triageInput({ changeMade: RECORDED_CHANGE }),
      bugAnswers({ area: pick("ai_sdr"), path: pick(path) })
    );
    assert.ok(decision.outcome === "route");
    assert.equal(decision.classification, "Bug", path);
    assert.equal(decision.area?.key, "ai_sdr", path);
    assert.ok(decision.route.addLabels.includes("Area: AI SDR"), path);
    assert.equal(decision.assignee, null, path);
    assert.equal(decision.route.assignee, undefined, path);
  }
});

test("a shared CRM file does not override a CRM sub-area the model settled", () => {
  const shared = {
    commit: "a".repeat(40),
    file: "apps/web/components/crm-v2/shared.tsx",
    function: "Shell",
  };
  const settled = resolveTriage(
    triageInput({ codePath: shared }),
    bugAnswers({ area: pick("crm_conversations"), project: pick("CRM") })
  );
  assert.ok(settled.outcome === "route");
  assert.equal(settled.area?.key, "crm_conversations");
  assert.equal(settled.assignee, "Elis Bushaj");
  const specific = resolveTriage(
    triageInput({
      codePath: { ...shared, file: "apps/web/lib/dialer/session.ts" },
    }),
    bugAnswers({ area: pick("crm_conversations"), project: pick("CRM") })
  );
  assert.ok(specific.outcome === "route");
  assert.equal(specific.area?.key, "crm_phone");
  assert.equal(specific.assignee, "Ebubeker Rexha");
});

test("an approved feature request that matches another stays open on the engineering path, related to the match instead of closing", () => {
  const decision = resolveTriage(
    triageInput({
      duplicateCandidates: [
        { identifier: "ENG-9", priority: 3, summary: "same", title: "t" },
      ],
      ticketLabels: ["Approved", "Feature Request"],
    }),
    bugAnswers({
      area: pick("ai_sdr"),
      classification: pick("feature_request"),
      duplicate_0: pick("same_outcome", 0.9),
      path: pick("Platform Limitation"),
    })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.path, "Engineering Todo");
  assert.equal(decision.route.state, "Todo");
  assert.equal(decision.route.duplicateOf, undefined);
  assert.equal(decision.route.relatedTo, "ENG-9");
  assert.equal(decision.route.assignee, "James Keeble");
});

test("an approved feature request takes the engineering path so the hand-off can build it", () => {
  const decision = resolveTriage(
    triageInput({ ticketLabels: ["Approved", "Feature Request"] }),
    bugAnswers({
      area: pick("ai_sdr"),
      classification: pick("feature_request"),
      path: pick("Platform Limitation"),
    })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.classification, "Feature Request");
  assert.equal(decision.path, "Engineering Todo");
  assert.equal(decision.route.state, "Todo");
  assert.equal(decision.route.assignee, "James Keeble");
  assert.ok(decision.route.addLabels.includes("Area: AI SDR"));
});

test("an approved feature request on a path that closes or delegates it keeps that path", () => {
  for (const path of ["Resolved by triage", "Support/Product follow-up"]) {
    const decision = resolveTriage(
      triageInput({
        changeMade: RECORDED_CHANGE,
        ticketLabels: ["Approved", "Feature Request"],
      }),
      bugAnswers({
        area: pick("ai_sdr"),
        classification: pick("feature_request"),
        path: pick(path),
      })
    );
    assert.ok(decision.outcome === "route");
    assert.equal(decision.path, path);
    assert.equal(
      decision.route.state,
      path === "Resolved by triage" ? "Done" : "Todo"
    );
    assert.equal(
      decision.route.assignee,
      path === "Resolved by triage" ? undefined : "Aaron Fraga",
      path
    );
  }
});

test("an approved feature request drops the label that held it for approval", () => {
  const approved = resolveTriage(
    triageInput({
      ticketLabels: ["Approved", "Feature Request", "Needs approval"],
    }),
    bugAnswers({
      area: pick("ai_sdr"),
      classification: pick("feature_request"),
      path: pick("Platform Limitation"),
    })
  );
  assert.ok(approved.outcome === "route");
  assert.deepEqual(approved.route.removeLabels, [
    "Needs approval",
    "Improvement",
  ]);
  assert.equal(approved.route.addLabels.includes("Needs approval"), false);
  const bug = resolveTriage(triageInput(), bugAnswers());
  assert.ok(bug.outcome === "route");
  assert.equal(bug.route.removeLabels?.includes("Needs approval"), false);
});

test("an outcome that is not for a developer releases the one holding the ticket", () => {
  const userError = resolveTriage(
    triageInput(),
    bugAnswers({
      classification: pick("user_error"),
      path: pick("User Error"),
    })
  );
  assert.ok(userError.outcome === "route");
  assert.equal(userError.route.releaseDeveloper, true);
  assert.equal(userError.route.assignee, undefined);
  const unapproved = resolveTriage(
    triageInput(),
    bugAnswers({
      classification: pick("feature_request"),
      path: pick("Platform Limitation"),
    })
  );
  assert.ok(unapproved.outcome === "route");
  assert.equal(unapproved.route.releaseDeveloper, undefined);
  assert.equal(unapproved.route.assignee, "James Keeble");
  for (const kept of [
    bugAnswers(),
    bugAnswers({ path: pick("Backlog/low-impact") }),
  ]) {
    const bug = resolveTriage(triageInput(), kept);
    assert.ok(bug.outcome === "route");
    assert.equal(bug.route.releaseDeveloper, undefined);
  }
});

test("an approved feature request that Jev already put on the engineering path gets its owner and Area label", () => {
  const decision = resolveTriage(
    triageInput({ ticketLabels: ["Approved", "Feature Request"] }),
    bugAnswers({
      area: pick("ai_sdr"),
      classification: pick("feature_request"),
      path: pick("Engineering Todo"),
    })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.path, "Engineering Todo");
  assert.equal(decision.route.state, "Todo");
  assert.equal(decision.assignee, "James Keeble");
  assert.equal(decision.route.assignee, "James Keeble");
  assert.ok(decision.route.addLabels.includes("Area: AI SDR"));
});

test("an open follow-up a person owes goes to Aaron instead of being left with no owner", () => {
  const cases: [string, Record<string, JevAnswer>][] = [
    [
      "Support/Product follow-up",
      {
        classification: pick("user_error"),
        path: pick("Support/Product follow-up"),
      },
    ],
    [
      "Support/Financial",
      { classification: pick("user_error"), path: pick("Support/Financial") },
    ],
    [
      "unapproved request on the engineering path",
      {
        classification: pick("feature_request"),
        path: pick("Engineering Todo"),
      },
    ],
  ];
  for (const [name, over] of cases) {
    const decision = resolveTriage(triageInput(), bugAnswers(over));
    assert.ok(decision.outcome === "route", name);
    assert.equal(
      decision.route.assignee,
      name.startsWith("unapproved") ? "James Keeble" : "Aaron Fraga",
      name
    );
    assert.equal(decision.route.releaseDeveloper, undefined, name);
  }
  const closed = resolveTriage(
    triageInput(),
    bugAnswers({
      classification: pick("user_error"),
      path: pick("User Error"),
    })
  );
  assert.ok(closed.outcome === "route");
  assert.equal(closed.route.assignee, undefined);
  assert.equal(closed.route.releaseDeveloper, true);
});

test("a Bug on a Support path is an open follow-up and goes to Aaron, keeping its Area label", () => {
  for (const path of ["Support/Product follow-up", "Support/Financial"]) {
    const decision = resolveTriage(
      triageInput(),
      bugAnswers({ area: pick("ai_sdr"), path: pick(path) })
    );
    assert.ok(decision.outcome === "route", path);
    assert.equal(decision.classification, "Bug", path);
    assert.equal(decision.route.state, "Todo", path);
    assert.equal(decision.route.assignee, "Aaron Fraga", path);
    assert.equal(decision.route.releaseDeveloper, undefined, path);
    assert.ok(decision.route.addLabels.includes("Area: AI SDR"), path);
  }
});

test("an unapproved feature request never keeps an engineering path", () => {
  for (const path of [
    "Engineering Todo",
    "Platform Limitation",
    "Backlog/low-impact",
  ]) {
    const decision = resolveTriage(
      triageInput(),
      bugAnswers({
        area: pick("ai_sdr"),
        classification: pick("feature_request"),
        path: pick(path),
      })
    );
    assert.ok(decision.outcome === "route", path);
    assert.equal(decision.approval, "needed", path);
    assert.equal(decision.path, "Feature Request", path);
    assert.equal(decision.route.state, "Backlog", path);
    assert.equal(decision.route.assignee, "James Keeble", path);
    assert.ok(decision.route.addLabels.includes("Needs approval"), path);
    assert.equal(
      decision.route.addLabels.some((label) => label.startsWith("Area:")),
      false,
      path
    );
  }
});

test("a request parked in Backlog gets the Backlog priority, not the engineering one", () => {
  const decision = resolveTriage(
    triageInput(),
    bugAnswers({
      area: pick("ai_sdr"),
      classification: pick("feature_request"),
      impact: band({ "0": 0.02, "1": 0.02, "2": 0.9, "3": 0.06 }),
      path: pick("Engineering Todo"),
    })
  );
  assert.ok(decision.outcome === "route");
  assert.equal(decision.path, "Feature Request");
  assert.equal(decision.route.priority, 4);
  const withMoney = resolveTriage(
    triageInput(),
    bugAnswers({
      classification: pick("feature_request"),
      impact: band({ "0": 0.02, "1": 0.02, "2": 0.9, "3": 0.06 }),
      money_blocker: yes(),
      path: pick("Engineering Todo"),
    })
  );
  assert.ok(withMoney.outcome === "route");
  assert.equal(withMoney.route.priority, 2);
  const engineering = resolveTriage(
    triageInput(),
    bugAnswers({ impact: band({ "0": 0.02, "1": 0.02, "2": 0.9, "3": 0.06 }) })
  );
  assert.ok(engineering.outcome === "route");
  assert.equal(engineering.route.priority, 2);
});

test("James owns an unapproved feature request waiting in Backlog, even on a support path", () => {
  const request = resolveTriage(
    triageInput(),
    bugAnswers({
      classification: pick("feature_request"),
      path: pick("Engineering Todo"),
    })
  );
  assert.ok(request.outcome === "route");
  assert.equal(request.assignee, "James Keeble");
  assert.equal(request.route.assignee, "James Keeble");
  assert.equal(request.route.state, "Backlog");
  assert.ok(request.route.addLabels.includes("Needs approval"));
  for (const path of ["Support/Product follow-up", "Support/Financial"]) {
    const followUp = resolveTriage(
      triageInput(),
      bugAnswers({
        classification: pick("feature_request"),
        path: pick(path),
      })
    );
    assert.ok(followUp.outcome === "route", path);
    assert.equal(followUp.route.assignee, "James Keeble", path);
    assert.equal(followUp.route.state, "Backlog", path);
  }
});
