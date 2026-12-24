import assert from "node:assert/strict";
import { test } from "node:test";
import { section } from "./widget-guide-corrections.fixture.js";
import {
  failedChecks,
  refuseSummaryLines,
  summaryOutcome,
} from "./widget-guide-corrections.js";
import { HIGH_VOLUME_FIRST_STEP } from "./widget-guide-thin-slips-checks.js";

const claims = (slug: string, text: string) =>
  failedChecks(slug, text).filter((c) => c.kind === "claim");
const missing = (slug: string, text: string) =>
  failedChecks(slug, text).filter((c) => c.kind === "missing");

const summaryGaps = (slug: string, who: string[], cannot: string[]) =>
  summaryOutcome(
    [
      "## Who can do what",
      ...who,
      "## What Acquisity cannot do",
      ...cannot,
    ].join("\n"),
    [slug]
  ).missing;

// Foreman#833's lines at 413df445, from Acquisity c0658e3028c0 (ENG-25705).
const LIVE = "crm/watching-calls-live";

test("Watch Calls Live's summary keeps its gate and who sets up Floor Command", () => {
  const who833 = [
    '- "Calling now" and "Listen" are for owners and admins only; reps do not see these screens and are not told when you listen from "Calling now". Anyone else asks an owner or admin to change their role. {crm/watching-calls-live}',
    '- Owners and admins turn on "Live coaching" in "Settings" > "Phone & dialling", on the "Team calls" tab, under "Call recording". {crm/watching-calls-live}',
  ];
  const cannot833 = [
    '- Conversation and meeting counts on the "Calling now" card come from Floor Command and can be about 10 minutes behind; a dash means Floor Command is not set up for that person. {crm/watching-calls-live}',
  ];
  assert.equal(summaryGaps(LIVE, who833, cannot833).length, 2);
  // Main's guide at 94f9e4fd.
  assert.deepEqual(
    summaryGaps(
      LIVE,
      [
        ...who833,
        "- An owner or admin must set up Floor Command for a person whose numbers show a dash. {crm/watching-calls-live}",
      ],
      [
        ...cannot833,
        "- Watching live calls is only available on workspaces where it has been turned on. {crm/watching-calls-live}",
      ]
    ),
    []
  );
  assert.deepEqual(
    summaryGaps(
      LIVE,
      [
        "- A dash where a person's numbers should be means Floor Command isn't set up for them; ask an owner or admin to set it up. {crm/watching-calls-live}",
      ],
      [
        "- Watch Calls Live is only on workspaces where it has been turned on. {crm/watching-calls-live}",
      ]
    ),
    []
  );
  // Another feature's gate isn't the page's own.
  assert.equal(
    summaryGaps(LIVE, who833, [
      ...cannot833,
      '- Only on workspaces where My Day has been turned on: open "Whole team" for "Calling now". {crm/watching-calls-live}',
      '- Only on workspaces where "My Day" has been turned on, watching live calls is under "Whole team". {crm/watching-calls-live}',
    ]).length,
    2
  );
});

const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const COLD_EMAIL_PART = `${PERMISSIONS}@cold_email_engine`;

// Both agents drop an unanswered ask after 7 days: Acquisity's engineMayAct
// refuses one with ENGINE_UNANSWERED_ASK_EXPIRED_REASON, as Acquisity#13174's
// page says. Only "Ask every time" is the Acquisity Agent's own (ENG-25710).
// Wrong lines are Foreman#838's guide at f10529cb, or the ENG-25705 note's.
test("both agents drop an ask older than 7 days, and only the Acquisity Agent has Ask every time", () => {
  const wrong = [
    `- Cold Email Agent: when on, an ask you don't answer within a day goes ahead on any preset, launches included. Asks to clear out old leads and locked actions still wait for you. It never acts on an ask older than 7 days, when you're set to "Ask every time", while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when the campaign's agent settings say "Never" for that change.`,
    `- The Cold Email Agent never acts on an ask older than 7 days, or when you're set to "Ask every time".`,
    `- Neither agent goes ahead with an ask older than 7 days, while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when you're set to "Ask every time".`,
    "- The Acquisity Agent, never the Cold Email Agent, never acts on an ask older than 7 days.",
    "- Only the Acquisity Agent drops an ask older than 7 days.",
    `- The Acquisity Agent never acts on an ask older than 7 days, when you're set to "Ask every time", while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when the campaign's agent settings say "Never" for that change.`,
    `- With "Keep going if I'm busy", the Acquisity Agent never acts on an ask older than 7 days, when you're set to "Ask every time", while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when the campaign's agent settings say "Never" for that change.`,
    `- The Acquisity Agent uses its own settings. The Cold Email Agent waits when you're set to "Ask every time".`,
    `- The Acquisity Agent is separate from the Cold Email Agent. Both agents wait when you're set to "Ask every time".`,
    `- Neither the Acquisity Agent nor the Cold Email Agent goes ahead with an ask older than 7 days, or when you're set to "Ask every time".`,
  ];
  const right = [
    "- The Cold Email Agent never acts on an ask older than 7 days.",
    "- The Cold Email Agent never acts on asks older than 7 days.",
    "- Keep going covers the Acquisity Agent and the Cold Email Agent; the Cold Email Agent never acts on an ask older than 7 days.",
    `- Neither agent goes ahead with an ask older than 7 days, while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when the campaign's agent settings say "Never" for that change. The Acquisity Agent also waits when you're set to "Ask every time".`,
    `- With "Keep going if I'm busy", neither agent goes ahead with an ask older than 7 days, while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when the campaign's agent settings say "Never" for that change. The Acquisity Agent also waits when you're set to "Ask every time".`,
    `- Acquisity Agent: when on, it goes ahead after a day with no reply only when a background job asked to pause a campaign, switch off one email in a campaign, or lower a campaign's daily sending limits. Any lowering goes ahead, not only hand-set limits. The same exceptions apply: it never acts on an ask older than 7 days, when you're set to "Ask every time", while the Cold Email Agent asks before every change, isn't making changes yet or is switched off, or when the campaign's agent settings say "Never" for that change.`,
    "- Cold Email Agent: an ask you don't answer within a day goes ahead on any preset, launches included. Asks to clear out old leads and locked actions still wait for you.",
    `- Neither agent goes ahead with an ask older than 7 days. Only the Acquisity Agent waits when you're set to "Ask every time".`,
    `- Neither agent goes ahead with an ask older than 7 days, and only the Acquisity Agent waits when you're set to "Ask every time".`,
    "- Neither the Acquisity Agent nor the Cold Email Agent goes ahead with an ask older than 7 days.",
    `- The Acquisity Agent, not the Cold Email Agent, waits when you're set to "Ask every time".`,
  ];
  const page = (line: string) =>
    `${section(PERMISSIONS, "- Presets.")}\n\n${section(COLD_EMAIL_PART, line)}`;
  for (const line of wrong) {
    assert.notDeepEqual(claims(PERMISSIONS, page(line)), [], line);
  }
  for (const line of right) {
    assert.deepEqual(claims(PERMISSIONS, page(line)), [], line);
  }
});

const HIGH_VOLUME = "crm/high-volume-calling";

test("High-volume calling's first step gives the whole click path", () => {
  const get =
    'Get here: "Settings" > "Phone & dialling" > "Team calls" tab > "High-volume calling" section at the bottom';
  const pathCheck = (step: string) =>
    missing(HIGH_VOLUME, section(HIGH_VOLUME, get, step)).filter(
      (c) => c.pattern === HIGH_VOLUME_FIRST_STEP
    );
  const wrong = [
    "1. Open the section as above.",
    '1. Open "Phone & dialling", then "Team calls".',
    '- It is a section at the bottom of the "Team calls" tab in "Settings" > "Phone & dialling", not a tab of its own.',
  ];
  for (const step of wrong) {
    assert.notDeepEqual(pathCheck(step), [], step);
  }
  assert.deepEqual(
    pathCheck(
      '1. Open the section: click the workspace name in the top-left corner, then "Settings". Click "Phone & dialling" under "CRM", open the "Team calls" tab, then scroll to "High-volume calling" at the bottom.'
    ),
    []
  );
});

const DASHBOARD = "dashboard";

test("Home keeps the Custom limits, the getting started buttons and Open pipeline's period", () => {
  const pr833 = section(
    DASHBOARD,
    '- "Open pipeline": open deals now. With My Day, your own (Owners/Admins seeing all get workspace\'s); without My Day, deals your role sees.',
    '- Periods: "7d", "30d" (default), "90d", "All time", "Custom" > "Apply".',
    "- Getting started card until first email."
  );
  assert.equal(missing(DASHBOARD, pr833).length, 6);
  const main = section(
    DASHBOARD,
    '- "Open pipeline": open deals now, ignores period.',
    '- Periods: "7d", "30d" (default), "90d", "All time", "Custom" > "Apply" (end not after today, max two years); first three match "Analytics".',
    '- No email sent: getting started card ("Get inboxes", "Launch a campaign", "Turn on the AI SDR", "Connect your calendar"), gone after first email.'
  );
  assert.deepEqual(missing(DASHBOARD, main), []);
  assert.deepEqual(
    missing(
      DASHBOARD,
      section(
        DASHBOARD,
        'The selected period does not affect "Open pipeline".',
        '- Periods: "Custom" > "Apply" (end not after today, max 2 years).',
        '- Getting started card: "Get inboxes", "Launch a campaign", "Turn on the AI SDR", "Connect your calendar".'
      )
    ),
    []
  );
  assert.deepEqual(
    missing(
      DASHBOARD,
      section(
        DASHBOARD,
        '- "Open pipeline": open deals right now, whatever period you pick.',
        '- "Custom": the end can\'t be after today, and the period can be two years at most.',
        '- Getting started card: "Get inboxes", "Launch a campaign", "Turn on the AI SDR", "Connect your calendar".'
      )
    ),
    []
  );
});

const refusedSummary = (cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

test("onboarding's no-calendar summary line says on your calendar", () => {
  const wrong = [
    '- Without both a calendar and a meeting link or Zoom set, meetings can\'t be booked after "Skip for now". {onboarding}',
    "- Your AI SDR can't book meetings without a connected calendar and a meeting link. {onboarding}",
    '- Without both a calendar and a meeting link, meetings cannot be scheduled after "Skip for now". {onboarding}',
  ];
  const right = [
    '- To book meetings on your calendar, your AI SDR needs both a connected calendar and a meeting link; "Skip for now" leaves them for later. {onboarding}',
    "- Without both a calendar and a meeting link, the AI SDR can't book meetings into your calendar. {onboarding}",
    '- If you use Calendly, your AI SDR can book without a connected calendar or meeting link only on campaigns with someone picked under "Who takes the calls". A campaign with no one picked still needs a teammate with a connected calendar. {onboarding@calendly_integration}',
  ];
  assert.deepEqual(refusedSummary([...wrong, ...right]), wrong);
});

test("the Knowledge Base's booking summary line keeps the one-link line", () => {
  const wrong = [
    '- Whether the AI books the call itself or sends a link can\'t be changed from the Knowledge Base. It is set per meeting type in "Settings" > "AI SDR Agent" > "Booking calls". {ai-sdr/knowledge-base}',
    "- Whether the AI sends a link or books the call itself cannot be changed from the Knowledge Base. {ai-sdr/knowledge-base}",
  ];
  const right = [
    '- Whether the AI books the call itself or sends a link can\'t be changed from the Knowledge Base, except that a line such as "Never offer times, send this link instead" with exactly one link is followed. {ai-sdr/knowledge-base}',
    "- Most hand-offs are decided by steps that don't read the Knowledge Base, unless you write a clear hand-off instruction. {ai-sdr/knowledge-base}",
  ];
  assert.deepEqual(refusedSummary([...wrong, ...right]), wrong);
});

// A refused line is dropped, so the summary is asked again for the fact.
test("onboarding and the Knowledge Base ask again for the fact a refused line drops", () => {
  const gaps = (slug: string, line: string) =>
    summaryGaps(slug, [], [line]).filter((gap) => gap.includes('"cannot"'));
  assert.equal(
    gaps(
      "onboarding",
      '- Without both a calendar and a meeting link or Zoom set, meetings can\'t be booked after "Skip for now". {onboarding}'
    ).length,
    1
  );
  assert.deepEqual(
    gaps(
      "onboarding",
      "- Without both a calendar and a meeting link, the AI SDR can't book meetings into your calendar. {onboarding}"
    ),
    []
  );
  assert.equal(
    gaps(
      "ai-sdr/knowledge-base",
      "- Whether the AI books the call itself or sends a link can't be changed from the Knowledge Base. {ai-sdr/knowledge-base}"
    ).length,
    1
  );
  assert.deepEqual(
    gaps(
      "ai-sdr/knowledge-base",
      '- Whether the AI books or sends a link is set per meeting type, but a line such as "Never offer times, send this link instead" with exactly one link is followed. {ai-sdr/knowledge-base}'
    ),
    []
  );
});
