import assert from "node:assert/strict";
import { test } from "node:test";
import {
  failedChecks,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const HEALTH = "cold-email-agent/email-accounts/health-and-troubleshooting";

const section = (...lines: string[]) =>
  [`### Health & troubleshooting {slug: ${HEALTH}}`, ...lines].join("\n");
const missing = (...lines: string[]) =>
  failedChecks(HEALTH, section(...lines))
    .filter((c) => c.kind === "missing")
    .map((c) => String(c.pattern));

// The other lines of Foreman#618's section at bot/widget-guide (Acquisity
// 8fcd845d6be2), which already pass the page's burnt-inbox checks.
const KEPT = [
  '- "Enabled / Disabled" off stops campaign and warmup emails. "Save" names (future sends only). Reconnect may take 48 hours; then support chat.',
  '- Burnt, in order: remove from active campaigns; check list, copy, early sending (daily limit starts at 30), SPF, DKIM, DMARC; buy pre-warmed (fastest) or DFY inbox; swap on each campaign\'s "Settings" tab; rest old inbox for weeks, or cancel its domain in "Settings" > "Billing" > "Email domains and inboxes".',
];

// Foreman#618's lines (ENG-24587).
const THIN_STATUSES =
  '- Statuses: "Active"; "Paused" (you stopped it); "Error" ("Reconnect" shows only here; if absent, fix in your email provider or ask support chat); "Warming up" (DFY, 2 weeks, can send campaigns; past 3 weeks, support chat); "Verifying"; "Status unknown" (recheck). Filter "Has errors".';
const THIN_PAUSE =
  "- Agent stops adding leads when a third or more can't send.";

// Written to the paragraph after the status filters in
// health-and-troubleshooting.mdx and its Error row, at Acquisity 8fcd845d6be2.
const STATUSES =
  '- Statuses: "Active"; "Paused" (you stopped it); "Error" ("Reconnect" shows only here; if absent, an inbox you connected from your own email provider is fixed in that provider, otherwise ask for a person in the support chat); "Warming up"; "Verifying"; "Status unknown" (recheck). Filter "Has errors".';
const PAUSE = [
  "- If the cold email agent is on, it checks inboxes daily and sends one alert counting paused or Error inboxes.",
  "- While a third or more can't send, it stops adding leads and building new campaigns. Leads or a new campaign you ask the agent for aren't held back.",
  "- It starts again after a daily check finds fewer than a third not sending, or when you mark the alert as fixed.",
];

test("Foreman#618's section lacks the pause rule's conditions and restart", () => {
  const lacks = missing(THIN_STATUSES, ...KEPT, THIN_PAUSE);
  assert.equal(lacks.length, 6, lacks.join("\n"));
});

test("the Help Centre's pause rule and Error row pass", () => {
  assert.deepEqual(
    failedChecks(HEALTH, section(STATUSES, ...KEPT, ...PAUSE)),
    []
  );
  assert.deepEqual(
    failedChecks(
      HEALTH,
      section(
        STATUSES,
        ...KEPT,
        "- With the agent on: while a third or more inboxes can't send, it adds no leads and builds no new campaigns; leads or campaigns you ask for still go through. It restarts when a daily check finds under a third not sending, or you mark the alert fixed."
      )
    ),
    []
  );
});

test("each pause fact is asked for until a line says it", () => {
  const without = (dropped: string) =>
    missing(
      STATUSES,
      ...KEPT,
      ...PAUSE.map((line) => line.replace(dropped, ""))
    ).length;
  for (const dropped of [
    "If the cold email agent is on, ",
    " and building new campaigns",
    " Leads or a new campaign you ask the agent for aren't held back.",
    "fewer than a third not sending, or when ",
    ", or when you mark the alert as fixed",
  ]) {
    assert.equal(without(dropped), 1, dropped);
  }
});

test("a claim that turns a pause fact around isn't taken for it", () => {
  for (const line of [
    "- With the agent off, it stops adding leads and building new campaigns while a third or more can't send; leads you ask for still go through. It restarts once fewer than a third aren't sending, or you mark the alert as fixed.",
    "- While a third or more can't send, it stops adding leads and building new campaigns. Leads or campaigns you ask for are held back too. It restarts once fewer than a third aren't sending, or you mark the alert as fixed. Only if the cold email agent is on.",
  ]) {
    assert.equal(missing(STATUSES, ...KEPT, line).length, 1, line);
  }
});

const CITE = `{${HEALTH}}`;

test("a summary line on the pause or Error needs the whole rule", () => {
  const wrong = [
    `- The agent stops adding leads when a third or more of the email accounts can't send. ${CITE}`,
    `- With the cold email agent on, it stops adding leads while a third or more can't send, until a daily check finds fewer than a third not sending. ${CITE}`,
    `- When an email account shows "Error" and no "Reconnect" button appears, it can't be fixed from there; fix it in your email provider or ask the support chat. ${CITE}`,
  ];
  const right = [
    `- With the cold email agent on, it stops adding leads and building new campaigns while a third or more email accounts can't send, until a daily check finds fewer than a third not sending or you mark the alert as fixed. ${CITE}`,
    `- With no "Reconnect" on an "Error" email account, fix it in your own email provider if you connected it from there; otherwise ask for a person in the support chat. ${CITE}`,
    `- Bulk "Turn on" works only for paused email accounts. ${CITE}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    {
      kept: { cannot: right, who: [] },
      refused: wrong,
    }
  );
});
