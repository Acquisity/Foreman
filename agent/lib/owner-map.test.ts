import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { WIDGET_TICKET_OWNER } from "./executor/dispatch.js";
import type { JevAnswer } from "./jev.js";
import {
  billingQuestions,
  resolveBilling,
  resolveTriage,
  type TriageInput,
  triageQuestions,
} from "./jev-decisions.js";
import {
  AREA_KEYS,
  AREAS,
  type AreaKey,
  areaForPath,
  areaForProject,
  FALLBACK_OWNER,
  isDeveloperOwner,
  mappedOwner,
  mayHoldTicket,
  ownerNames,
  SUPPORT_OWNER,
} from "./owner-map.js";

const yes = (): JevAnswer => ({ probability: 0.9, type: "boolean" });
const no = (): JevAnswer => ({ probability: 0.1, type: "boolean" });
const pick = (choice: string, confidence = 0.9): JevAnswer => ({
  choice,
  probabilities: { [choice]: confidence },
  type: "choice",
});

const input = (over: Partial<TriageInput> = {}): TriageInput => ({
  blastRadius: {
    countedAt: "2026-10-23",
    orgs: 2,
    query: "select 1",
    users: 3,
  },
  claim: "A claim.",
  codePath: { commit: "a".repeat(40), file: "lib/thing.ts", function: "run" },
  duplicateCandidates: [],
  evidence: "Evidence.",
  identifier: "ENG-1",
  projects: [{ name: "CRM" }],
  regression: { kind: "none", line: "none" },
  rootCauseLabels: [],
  ...over,
});

const answers = (over: Record<string, JevAnswer> = {}) => ({
  area: pick("undetermined"),
  classification: pick("bug"),
  customer_saw_failure: no(),
  data_loss_or_security: no(),
  direct_evidence: yes(),
  impact: { probabilities: { "1": 0.9 }, score: 1, type: "score" } as JevAnswer,
  inbox_error: no(),
  incident: pick("standard"),
  incident_impact: pick("MATERIALLY_IMPAIRED"),
  money_blocker: no(),
  path: pick("Engineering Todo"),
  project: pick("undetermined"),
  verdict: pick("supported"),
  ...over,
});

const route = (decision: ReturnType<typeof resolveTriage>) => {
  assert.ok(decision.outcome === "route");
  return decision;
};

describe("the owner map", () => {
  it("names each owner James set on 22 and 23 Oct 2026", () => {
    const expected: Record<AreaKey, string> = {
      acquisity_agent: "James Keeble",
      ai_sdr: "James Keeble",
      billing: "Anthony Adewale",
      cold_email: "Anthony Adewale",
      core_platform: "Anuj Bhatt",
      crm_conversations: "Elis Bushaj",
      crm_phone: "Ebubeker Rexha",
      crm_records: "Ebubeker Rexha",
      crm_work: "Ebubeker Rexha",
      devops: "James Keeble",
      inboxes_domains: "Anthony Adewale",
      other: "James Keeble",
      refunds: "Aaron Fraga",
      widget: "Aaron Fraga",
      workflows: "James Keeble",
    };
    for (const key of AREA_KEYS) {
      assert.equal(AREAS[key].owner, expected[key], key);
    }
    assert.deepEqual(ownerNames(), [
      "Aaron Fraga",
      "Anthony Adewale",
      "Anuj Bhatt",
      "Ebubeker Rexha",
      "Elis Bushaj",
      "James Keeble",
    ]);
  });

  it("has no leaver", () => {
    for (const name of ["Pieter Venter", "Jil Patel", "Mahmut Jomaa"]) {
      assert.equal(mappedOwner(name), null, name);
    }
  });

  it("keeps support owners out of the developer lane", () => {
    assert.equal(isDeveloperOwner(SUPPORT_OWNER), false);
    assert.equal(isDeveloperOwner(FALLBACK_OWNER), true);
    assert.equal(AREAS.widget.owner, WIDGET_TICKET_OWNER.assignee);
    assert.equal(AREAS.refunds.lane, "support");
  });

  it("maps each known Linear project to one area", () => {
    const projects: [string, AreaKey][] = [
      ["AI SDR Core", "ai_sdr"],
      ["AI SDR Inbox & UI", "ai_sdr"],
      ["Cold Email Core", "cold_email"],
      ["Cold Email Leads", "cold_email"],
      ["Cold Email Agent", "cold_email"],
      ["Billing", "billing"],
      ["Domains & Inboxes", "inboxes_domains"],
      ["CRM", "crm_records"],
      ["CRM Phone Calling & Texting", "crm_phone"],
      ["CRM Calendar Scheduling", "crm_work"],
      ["Core Platform", "core_platform"],
      ["Dev Ops", "devops"],
      ["Acquisity Agent", "acquisity_agent"],
      ["Workflows", "workflows"],
      ["Acquisity Chat Widget", "widget"],
      ["Support", "refunds"],
    ];
    for (const [project, key] of projects) {
      assert.equal(areaForProject(project), key, project);
    }
    assert.equal(areaForProject("AI Website Builder"), null);
  });

  it("splits CRM by code path, with conversations and notifications going to Elis", () => {
    const paths: [string, AreaKey][] = [
      ["apps/web/components/notifications/drawer.tsx", "crm_conversations"],
      [
        "apps/web/components/crm-v2/conversations/thread.tsx",
        "crm_conversations",
      ],
      ["apps/web/trpc/routers/conversations.ts", "crm_conversations"],
      ["apps/web/components/crm/power-dialer/queue.tsx", "crm_phone"],
      ["apps/web/trpc/routers/sms.ts", "crm_phone"],
      ["apps/web/lib/dialer/session.ts", "crm_phone"],
      ["apps/web/components/crm-v2/sequences/list.tsx", "crm_work"],
      ["apps/web/components/calendar/grid.tsx", "crm_work"],
      ["apps/web/components/crm/crm-data-table/table.tsx", "crm_records"],
      ["apps/web/lib/crm/schema.ts", "crm_records"],
    ];
    for (const [file, key] of paths) {
      assert.equal(areaForPath(file), key, file);
    }
    assert.equal(areaForPath("apps/web/lib/billing/plan.ts"), null);
  });
});

describe("routing a sample of each area", () => {
  const samples: [string, AreaKey, string][] = [
    ["AI SDR Core", "ai_sdr", "James Keeble"],
    ["Cold Email Leads", "cold_email", "Anthony Adewale"],
    ["Billing", "billing", "Anthony Adewale"],
    ["Domains & Inboxes", "inboxes_domains", "Anthony Adewale"],
    ["CRM", "crm_records", "Ebubeker Rexha"],
    ["CRM Phone Calling & Texting", "crm_phone", "Ebubeker Rexha"],
    ["Core Platform", "core_platform", "Anuj Bhatt"],
    ["Dev Ops", "devops", "James Keeble"],
    ["Acquisity Agent", "acquisity_agent", "James Keeble"],
    ["Workflows", "workflows", "James Keeble"],
    ["AI Website Builder", "other", "James Keeble"],
  ];

  for (const [project, key, owner] of samples) {
    it(`sends a Bug in ${project} to ${owner}`, () => {
      const decision = route(
        resolveTriage(
          input({ projects: [{ name: project }] }),
          answers({ project: pick(project) })
        )
      );
      assert.equal(decision.assignee, owner);
      assert.equal(decision.route.assignee, owner);
      assert.equal(decision.area?.key, key);
      assert.deepEqual(decision.route.addLabels, ["Bug"]);
    });
  }

  it("lets the model's area answer place a Bug that has no project", () => {
    const decision = route(
      resolveTriage(input(), answers({ area: pick("core_platform") }))
    );
    assert.equal(decision.assignee, "Anuj Bhatt");
    assert.equal(decision.route.project, undefined);
  });

  it("splits a CRM Bug by the file it runs through", () => {
    const conversations = route(
      resolveTriage(
        input({
          codePath: {
            commit: "a".repeat(40),
            file: "apps/web/components/notifications/card.tsx",
            function: "Card",
          },
        }),
        answers({ project: pick("CRM") })
      )
    );
    assert.equal(conversations.assignee, "Elis Bushaj");
    assert.equal(conversations.area?.key, "crm_conversations");
    const phone = route(
      resolveTriage(
        input({
          codePath: {
            commit: "a".repeat(40),
            file: "apps/web/lib/dialer/session.ts",
            function: "start",
          },
        }),
        answers({ project: pick("CRM") })
      )
    );
    assert.equal(phone.assignee, "Ebubeker Rexha");
  });

  it("routes a Bug that matches no area to James", () => {
    const decision = route(resolveTriage(input(), answers()));
    assert.equal(decision.assignee, "James Keeble");
    assert.equal(decision.area?.matched, false);
  });
});

describe("who may be assigned to a developer", () => {
  const featureRequest = (over: Record<string, JevAnswer> = {}) =>
    answers({
      classification: pick("feature_request"),
      path: pick("Platform Limitation"),
      ...over,
    });

  it("gives a confirmed Bug an owner", () => {
    const decision = route(
      resolveTriage(input(), answers({ project: pick("CRM") }))
    );
    assert.equal(decision.assignee, "Ebubeker Rexha");
  });

  it("parks a feature request in Backlog with James while #feature-requests decides it", () => {
    const decision = route(
      resolveTriage(input(), featureRequest({ area: pick("ai_sdr") }))
    );
    assert.equal(decision.assignee, "James Keeble");
    assert.equal(decision.area, null);
    assert.equal(decision.route.assignee, "James Keeble");
    assert.equal(decision.route.state, "Backlog");
    assert.deepEqual(decision.route.addLabels, ["Feature"]);
    assert.ok(
      decision.notes.some((note) => note.includes("#feature-requests"))
    );
  });

  it("gives a user error no developer", () => {
    const decision = route(
      resolveTriage(
        input(),
        answers({
          area: pick("ai_sdr"),
          classification: pick("user_error"),
          path: pick("User Error"),
        })
      )
    );
    assert.equal(decision.assignee, null);
    assert.equal(decision.route.assignee, undefined);
  });

  it("gives a platform limitation nobody wants lifted no developer", () => {
    const decision = route(
      resolveTriage(
        input(),
        answers({
          area: pick("ai_sdr"),
          classification: pick("platform_limitation"),
          path: pick("Platform Limitation"),
        })
      )
    );
    assert.equal(decision.assignee, null);
  });

  it("gives a low-impact backlog Bug no developer", () => {
    const decision = route(
      resolveTriage(
        input(),
        answers({ area: pick("ai_sdr"), path: pick("Backlog/low-impact") })
      )
    );
    assert.equal(decision.assignee, null);
  });

  it("keeps a Support follow-up with the support owner, not a developer", () => {
    const decision = route(
      resolveTriage(
        input(),
        answers({
          area: pick("ai_sdr"),
          classification: pick("user_error"),
          path: pick("Support/Product follow-up"),
        })
      )
    );
    assert.equal(decision.assignee, SUPPORT_OWNER);
    assert.equal(isDeveloperOwner(SUPPORT_OWNER), false);
  });

  it("sends billing and refund items to the support owner, never a developer", () => {
    const decision = resolveBilling(
      {
        approvalQuote: "quote",
        bucket: "refund",
        evidence: "e",
      },
      Object.fromEntries(
        Object.entries(billingQuestions()).map(([key, question]) => [
          key,
          question.type === "boolean" ? yes() : pick("justified"),
        ])
      )
    );
    assert.equal(decision.route.assignee, SUPPORT_OWNER);
    assert.equal(isDeveloperOwner(decision.route.assignee), false);
  });

  it("gives a duplicate of a Bug the area owner as its fallback", () => {
    const decision = route(
      resolveTriage(
        input({
          duplicateCandidates: [
            { identifier: "ENG-9", priority: 2, summary: "s", title: "t" },
          ],
        }),
        answers({
          area: pick("billing"),
          duplicate_0: pick("same_outcome", 0.9),
        })
      )
    );
    assert.equal(decision.path, "Duplicate");
    assert.equal(decision.route.assignee, "Anthony Adewale");
    assert.equal(decision.route.inheritAssigneeFrom, "ENG-9");
  });

  it("asks the model for an area on every triage", () => {
    const questions = triageQuestions(input());
    assert.ok(questions.area);
    assert.ok(questions.area.type === "choice");
  });

  it("lets a developer hold a Bug or an engineer's Feature ticket, and only James a customer feature request (ENG-23988)", () => {
    const anuj = { lane: "developer" as const, name: "Anuj Bhatt" };
    const james = { lane: "developer" as const, name: "James Keeble" };
    assert.equal(mayHoldTicket(anuj, ["Bug"], false), true);
    assert.equal(mayHoldTicket(anuj, ["feature"], false), true);
    assert.equal(mayHoldTicket(anuj, ["Improvement"], false), false);
    assert.equal(mayHoldTicket(anuj, [], false), false);
    assert.equal(mayHoldTicket(anuj, ["Feature"], true), false);
    assert.equal(mayHoldTicket(james, ["Feature"], true), true);
    assert.equal(
      mayHoldTicket({ lane: "support", name: SUPPORT_OWNER }, [], true),
      true
    );
  });
});

describe("module size", () => {
  it("keeps the decision module under the 1000 line limit by routing ownership elsewhere", () => {
    const lines = readFileSync(
      new URL("./jev-decisions.ts", import.meta.url),
      "utf8"
    ).split("\n").length;
    assert.ok(lines < 1000, `jev-decisions.ts is ${lines} lines`);
  });
});
