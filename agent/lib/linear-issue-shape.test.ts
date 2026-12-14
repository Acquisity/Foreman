import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TICKET_TITLE as EXECUTOR_TOOL_CHECK_TITLE,
  ticketDescription as executorToolCheckDescription,
} from "./executor-tool-check.js";
import { ticketDescription, ticketTitle } from "./generated-pr-ticket.js";
import {
  type MigrationTicketInput,
  migrationTicketDescription,
} from "./migration-ticket.js";
import { QUESTIONS_ONLY_WORKSPACES } from "./slack-intake.js";
import { verifiedWidgetContext } from "./widget.fixture.js";
import type { Evidence, EvidenceSource } from "./widget-bug-evidence.js";
import {
  bugReportTicket,
  fallbackDraft,
  fallbackHandoffDraft,
  handoffTicketBody,
} from "./widget-bug-report.js";
import {
  type CapabilityGap,
  gapDescription,
  gapTitle,
} from "./widget-capability-gaps.js";
import { FEATURE_NEXT } from "./widget-handoff.js";

process.env.ACQUISITY_ORIGIN ??= "https://app.acquisity.ai";

// Every ticket a Foreman code lane writes, checked against the linear-issue
// guide's two templates (section 3): a short plain title, then a Bug-labelled
// ticket's Bug sections, or every other ticket's Feature sections, in order.
const BUG_SECTIONS = [
  "**Background:** ",
  "**What's happening:** ",
  "**What should happen:** ",
  "**Who it hits and how bad:** ",
  "**How to see it:**",
  "**What we know so far:** ",
];
const FEATURE_SECTIONS = [
  "**Background:** ",
  "**What we want:** ",
  "**Why:** ",
  "**How it should work:**\n\n### ",
];
const OLD_SECTIONS = ["**Now:**", "**After:**", "**Done when**", "**Example**"];
const WORDS = /\s+/u;

// About 15 words; a gap title also names its fact and area, which the guide puts before shortness.
const assertShape = (
  lane: string,
  title: string,
  body: string,
  sections: string[],
  words = 15
) => {
  assert.ok(title.split(WORDS).length <= words, `${lane} title: ${title}`);
  assert.ok(!title.startsWith("Capability gap:"), `${lane} title: ${title}`);
  assert.ok(
    body.startsWith(sections[0] ?? ""),
    `${lane} opens with Background`
  );
  let at = -1;
  for (const section of sections) {
    const found = body.indexOf(section, at + 1);
    assert.ok(found > at, `${lane}: ${section}`);
    at = found;
  }
  for (const section of OLD_SECTIONS) {
    assert.ok(!body.includes(section), `${lane} still has ${section}`);
  }
  const open = body.split("\n").filter((line) => line.startsWith("+++")).length;
  assert.equal(open % 2, 0, `${lane}: every collapsible part is closed`);
};

const at = new Date("2026-12-08T10:00:00.000Z");
const turn = {
  messageId: "55555555-5555-4555-8555-555555555555",
  question: "My campaign stays on Scheduling and never sends.",
};
const nothing: Record<EvidenceSource, Evidence> = {
  Axiom: { status: "empty" },
  Browser: { status: "not_sent" },
  Inngest: { status: "empty" },
  Jam: { status: "not_sent" },
  PostHog: { status: "empty" },
  Sentry: { status: "empty" },
};
const drafted = {
  background:
    "A campaign starts sending once it is set live and its schedule begins.",
  impact: null,
  title: "My campaign stays on Scheduling and never sends",
  whatShouldHappen: "The campaign starts sending.",
  whatsHappening: "The campaign stays on Scheduling.",
};
const facts = {
  latest: "Can it text me when a lead replies?",
  why: "The customer asked for something Acquisity does not do yet.",
};
const handoff = {
  open: "Pass the request to the product team.",
  title: "Text me when a lead replies",
  told: "Foreman said it can't do that yet.",
  wants: "The customer wants a text alert when a lead replies.",
};

test("every code lane's ticket has the guide's title and sections", () => {
  for (const draft of [drafted, fallbackDraft(turn)]) {
    const { body, title } = bugReportTicket({
      draft,
      evidence: nothing,
      reportedAt: at,
      scope: verifiedWidgetContext,
      turn,
    });
    assertShape(
      `bug${"fallback" in draft ? " fallback" : ""}`,
      title,
      body,
      BUG_SECTIONS
    );
  }
  for (const draft of [handoff, fallbackHandoffDraft(facts)]) {
    const lane = `handoff${"fallback" in draft ? " fallback" : ""}`;
    assertShape(
      lane,
      draft.title,
      handoffTicketBody(draft, facts, verifiedWidgetContext, at),
      FEATURE_SECTIONS
    );
    assertShape(
      `feature ${lane}`,
      draft.title,
      handoffTicketBody(draft, facts, verifiedWidgetContext, at, FEATURE_NEXT),
      FEATURE_SECTIONS
    );
  }
  const gaps: CapabilityGap[] = [
    {
      area: "billing",
      fact: "the stripe section could not be read",
      kind: "tool",
      source: "code",
    },
    {
      area: "inboxes",
      fact: "whether a domain is still active at the registrar",
      kind: "tool",
      source: "investigator",
    },
    {
      area: "inboxes",
      fact: "something a reply said could not be checked",
      kind: "tool",
      source: "reply",
    },
    {
      area: "ai-sdr",
      fact: "a product question a reply said the Help Centre does not answer",
      kind: "docs",
      source: "reply",
    },
  ];
  for (const gap of gaps) {
    assertShape(
      `gap ${gap.area}`,
      gapTitle(gap),
      gapDescription(gap),
      FEATURE_SECTIONS,
      20
    );
    assert.ok(
      gapDescription(gap).includes("\n\n## Capability gap\n\n- Gap key: ")
    );
  }
  const scope = {
    channelId: "C0BQM9V6P47",
    threadTs: "1789231558.984729",
    userId: "U0REP",
    workspace: QUESTIONS_ONLY_WORKSPACES.C0BQM9V6P47,
  };
  const report = {
    affectedUser: "reporter",
    checked: "Read the Conversations code.",
    expected: "The text sends to the lead.",
    happened: "The composer shows 'message failed'.",
    impact: "The rep cannot text any lead.",
    searchPhrases: ["text failed", "composer send"],
    title: "Texts from Conversations fail with 'message failed'",
    tried: "Sent a text to a lead.",
    visual: false,
    when: "28 Oct 2026",
    where: "Conversations, Needs reply tab",
    workaroundGiven: "Send the text from the person's record page.",
  } satisfies MigrationTicketInput;
  const people = {
    affectedEmail: "rep@example.com",
    record: null,
    reporterEmail: "rep@example.com",
  };
  for (const classification of ["bug", "workaround"] as const) {
    const body = migrationTicketDescription(
      { ...report, classification },
      scope,
      people
    );
    assertShape(
      `migration ${classification}`,
      report.title,
      body,
      BUG_SECTIONS
    );
    assert.ok(body.includes("Workaround given: Send the text"));
  }
  const improvement = migrationTicketDescription(
    { ...report, classification: "worth_improving" },
    scope,
    people
  );
  assertShape(
    "migration improvement",
    report.title,
    improvement,
    FEATURE_SECTIONS
  );
  assert.ok(improvement.includes("- Workaround given: Send the text"));
  const pr = "https://github.com/Acquisity/Foreman/pull/518";
  for (const kind of ["guide", "skill", "tools"] as const) {
    assertShape(
      `generated ${kind}`,
      ticketTitle(kind, pr),
      ticketDescription(kind, pr),
      FEATURE_SECTIONS
    );
  }
});

test("one fact in two areas gives two titles, so each area keeps its own ticket", () => {
  for (const kind of ["docs", "tool"] as const) {
    const fact = "why a domain was suspended";
    assert.notEqual(
      gapTitle({ area: "orders", fact, kind }),
      gapTitle({ area: "inboxes", fact, kind })
    );
  }
});

test("a gap's title is plain and fixed by its key, so the open ticket is found again", () => {
  assert.equal(
    gapTitle({
      area: "campaigns",
      fact: "the whole check could not be read",
      kind: "tool",
    }),
    "The support chat couldn't read a customer's campaigns"
  );
  assert.equal(
    gapTitle({
      area: "inboxes",
      fact: "whether a domain is still active at the registrar",
      kind: "tool",
    }),
    "The support chat can't tell customers whether a domain is still active at the registrar, for their inboxes and domains"
  );
  assert.equal(
    gapTitle({
      area: "lead-pipeline",
      fact: "a product question a reply said the Help Centre does not answer",
      kind: "docs",
    }),
    "The Help Centre doesn't answer customers' questions about lead lists"
  );
  assert.equal(
    gapTitle({
      area: "email-accounts",
      fact: "something a reply said could not be checked",
      kind: "tool",
    }),
    "The support chat tells customers it can't check their email accounts"
  );
});

test("the daily Executor tool check files a Bug in the guide's shape", () => {
  assertShape(
    "executor tool check",
    EXECUTOR_TOOL_CHECK_TITLE,
    executorToolCheckDescription(
      [
        { code: "lane_unreadable", kind: "lane", lane: "foreman-support" },
        {
          app: "sentry-foreman",
          code: "OAuthReconnectRequired",
          kind: "app",
          lane: "foreman",
          paths: [],
        },
      ],
      at
    ),
    BUG_SECTIONS
  );
});

test("a title written from the customer's words when the draft fails stays within 15 words", () => {
  const { title } = bugReportTicket({
    draft: fallbackDraft({
      ...turn,
      question:
        "I can see all of my leads but I can't add any of them to a list",
    }),
    evidence: nothing,
    reportedAt: at,
    scope: verifiedWidgetContext,
    turn,
  });
  assert.equal(
    title,
    "I can see all of my leads but I can't add any of them to…"
  );
});
