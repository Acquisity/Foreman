import assert from "node:assert/strict";
import { test } from "node:test";
import {
  droppedReport,
  droppedRules,
  droppedRulesLog,
  forcedLine,
  forcedRules,
} from "./widget-guide-dropped-rules.js";

const FIELDS = "workspace-settings/records-and-fields";
const BRAIN = "workspace-settings/acquisity-brain";

// Acquisity 5d8f3ef580f2 and 3a127620b88c, records-and-fields.mdx, the
// trigger paragraphs' start rules (ENG-25146).
const FIELDS_BEFORE = `For now, only a Status changed on its own, in the record's header Status, its fields list or a table cell, or by a single-record update through the public API, starts these triggers. Saving a new record's form, imports, bulk edits, API batch requests and CRM workflow steps don't.

Status fields don't start this trigger: use Status Changed. For now, only a field changed in the record's fields list or a table cell starts it. API updates, imports, bulk edits, CRM workflow steps and lead forms don't. Each run carries the old and new value.`;
const FIELDS_AFTER = `A Status changed in the record's header Status, its fields list or a table cell, by a single-record update through the public API, or by a CRM workflow step or lead form starts these triggers. Creating a record, imports, bulk edits and API batch requests don't.

Status fields don't start this trigger: use Status Changed. A field changed in the record's fields list or a table cell, by a single-record update through the public API, or by a CRM workflow step or lead form starts it. Creating a record, imports, bulk edits and API batch requests don't. Each run carries the old and new value.`;

// Acquisity 99d1a7abf50a and 3a127620b88c, acquisity-brain.mdx.
const BRAIN_BEFORE =
  "Every workspace with the Cold Email Agent has Acquisity Brain. There is nothing to turn on. If you don't see it in **Settings**, it isn't turned on for your account yet. Owners, Admins and Members can open it and save changes. Client users don't see it.";
const BRAIN_AFTER =
  "Every workspace with the Cold Email Agent has Acquisity Brain. There is nothing to turn on. Owners, Admins and Members can open it. Client users don't see it.";

test("a summary line repeating a sentence its page dropped is reported", () => {
  // Foreman#746 at 9b19be8a.
  const stale = [
    `- The "Contact Status Changed" and "Company Status Changed" triggers are not started by saving a new record's form, imports, bulk edits, API batch requests or CRM workflow steps. A single-record API update does start them. {${FIELDS}}`,
    `- The "Contact Custom Field Changed" and "Company Custom Field Changed" triggers are not started by API updates, imports, bulk edits, CRM workflow steps or lead forms. {${FIELDS}}`,
  ];
  const current = [
    `- The "Deal Custom Field Changed" trigger has the same start rules as the status triggers, so it is not started by creating records, imports, bulk edits or API batch requests. {${FIELDS}}`,
    `- Status fields don't start "Custom Field Changed": use "Status Changed". {${FIELDS}}`,
  ];
  assert.deepEqual(
    droppedRules([...stale, ...current], FIELDS_BEFORE, FIELDS_AFTER),
    [
      {
        line: stale[0],
        sentence:
          "Saving a new record's form, imports, bulk edits, API batch requests and CRM workflow steps don't.",
      },
      {
        line: stale[1],
        sentence:
          "API updates, imports, bulk edits, CRM workflow steps and lead forms don't.",
      },
    ]
  );
});

test("a line using words the page no longer has is reported, and a reworded one isn't", () => {
  const stale = `- If you don't see Acquisity Brain in "Settings", it isn't turned on for your account yet. {${BRAIN}}`;
  const reworded = `- Owners, Admins and Members can all open Acquisity Brain. Client users don't see it. {${BRAIN}}`;
  assert.deepEqual(droppedRules([stale, reworded], BRAIN_BEFORE, BRAIN_AFTER), [
    {
      line: stale,
      sentence:
        "If you don't see it in Settings, it isn't turned on for your account yet.",
    },
  ]);
});

test("an unchanged page reports nothing", () => {
  const line = `- If you don't see Acquisity Brain in "Settings", it isn't turned on for your account yet. {${BRAIN}}`;
  assert.deepEqual(droppedRules([line], BRAIN_BEFORE, BRAIN_BEFORE), []);
});

test("the report covers every changed page's summary, its gated parts included", () => {
  const stale = `- If you don't see Acquisity Brain in "Settings", it isn't turned on for your account yet. {${BRAIN}}`;
  const report = droppedReport(
    new Map([
      [BRAIN, { cannot: [stale], who: [] }],
      [`${BRAIN}@acquisity_agent`, { cannot: [], who: [stale] }],
      [FIELDS, { cannot: [stale], who: [] }],
    ]),
    [
      { slug: BRAIN, text: BRAIN_AFTER },
      { slug: FIELDS, text: FIELDS_AFTER },
    ],
    new Map([
      [BRAIN, BRAIN_BEFORE],
      [FIELDS, FIELDS_AFTER],
    ])
  );
  const entry = `dropped: ${stale} (page dropped: "If you don't see it in Settings, it isn't turned on for your account yet.")`;
  assert.deepEqual(report, [entry, entry]);
});

const AGENT = "ai-consultant/acquisity-agent";

// Acquisity a387ff4e983e and 4f4abb3e4f99, acquisity-agent.mdx, which
// Foreman#770 rebuilt from: the page gave Clients the Agent in Chat only and
// never on white-label partner workspaces (ENG-25228).
const AGENT_BEFORE = `The Acquisity team turns the Acquisity Agent on for your workspace. Everyone in the workspace can chat with it. Clients always see only their own chats, even when chats are shared with the team.

Client logins get a read-only Agent where their team has it turned on. It answers questions about their campaigns and the results on their Home page, and it can't change anything or look at the CRM.`;
const AGENT_AFTER = `The Acquisity team turns the Acquisity Agent on for your workspace. Owners, Admins and Members can chat with it in **Chat** and in the **Ask Acquisity** panel. Clients get the read-only Agent in **Chat** only, with no **Ask Acquisity** panel, and never on a white-label partner workspace. They always see only their own chats, even when chats are shared with the team.

Client logins get a read-only Agent where their team has it turned on, except on white-label partner workspaces, where clients don't get it. It answers questions about their campaigns and the results on their Home page, and it can't change anything or look at the CRM.`;

// Foreman#770's summary and section lines for the page.
const EVERYONE = `- Everyone in the workspace can chat with the Acquisity Agent. {${AGENT}}`;
const OWN_CHATS =
  "- Clients always see only their own chats, even when chats are shared with the team.";
const READ_ONLY = `- Client logins get a read-only Acquisity Agent where their team has it turned on. It answers questions about their campaigns and the results on their Home page. {${AGENT}}`;
const AGENT_SECTION = `### Acquisity Agent {${AGENT}}
Get here: In the left sidebar, click "Chat".
${OWN_CHATS}
- Each reply uses AI credits.`;

test("a dropped line a correction's required fact keeps is a forced rule, and other dropped lines aren't", () => {
  const summaries = new Map([
    [
      AGENT,
      { cannot: [], who: [EVERYONE, `${OWN_CHATS} {${AGENT}}`, READ_ONLY] },
    ],
  ]);
  const pages = [{ slug: AGENT, text: AGENT_AFTER }];
  const onMain = new Map([[AGENT, AGENT_BEFORE]]);
  assert.equal(droppedReport(summaries, pages, onMain).length, 3);
  const forced = forcedRules(
    summaries,
    new Map([[AGENT, AGENT_SECTION]]),
    pages,
    onMain
  );
  assert.deepEqual(
    forced.map(({ check, line }) => [check.split(" ")[0], line]),
    [
      ["requireSummary.who", `${OWN_CHATS} {${AGENT}}`],
      ["requireSummary.who", READ_ONLY],
      ["require", OWN_CHATS],
    ]
  );
  assert.ok(
    forcedLine(forced[1]).startsWith(
      `forced: ${AGENT}'s correction (\`requireSummary.who /`
    )
  );
  assert.ok(
    forcedLine(forced[1]).endsWith(
      'though the page dropped "Client logins get a read-only Agent where their team has it turned on."'
    )
  );
});

test("a forced rule needs its page changed since main's guide", () => {
  const summaries = new Map([[AGENT, { cannot: [], who: [READ_ONLY] }]]);
  const sections = new Map([[AGENT, AGENT_SECTION]]);
  const pages = [{ slug: AGENT, text: AGENT_BEFORE }];
  assert.deepEqual(
    forcedRules(summaries, sections, pages, new Map([[AGENT, AGENT_BEFORE]])),
    []
  );
  assert.deepEqual(forcedRules(summaries, sections, pages, new Map()), []);
});

const forcedChecks = (
  summaries: Map<string, { cannot: string[]; who: string[] }>,
  sections: Map<string, string>,
  page: string,
  before: string,
  after: string
) =>
  forcedRules(
    summaries,
    sections,
    [{ slug: page, text: after }],
    new Map([[page, before]])
  ).map(({ check, line }) => [check.split(" ")[0], line]);

test("a gated part's line its requireSummaryInPart fact keeps is forced", () => {
  const page = "crm/calling-and-texting";
  // Foreman#916's power_dialer part line.
  const line = `- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone. {${page}@power_dialer}`;
  assert.deepEqual(
    forcedChecks(
      new Map([[`${page}@power_dialer`, { cannot: [line], who: [] }]]),
      new Map(),
      page,
      "When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone.",
      "The Power Dialer calls at any hour, and Contact hours apply to sequences."
    ),
    [["requireSummaryInPart.power_dialer.cannot", line]]
  );
});

test("a version feature's fact kept on its page's own lines is forced, as ENG-23028's Keep going rule was", () => {
  const page = "ai-consultant/acquisity-agent/permissions";
  // Foreman#916's line; cold_email_engine is a version feature, so it has no part section.
  const line = `- Only on workspaces where "Cold Email Engine" has been turned on, Owners and Admins can change "Keep going if I'm busy". {${page}}`;
  assert.deepEqual(
    forcedChecks(
      new Map([[page, { cannot: [], who: [line] }]]),
      new Map([[page, `### Agent permissions {${page}}`]]),
      page,
      "Owners and Admins can change Keep going if I'm busy.",
      "The Acquisity team sets Keep going if I'm busy for you."
    ),
    [["requireSummaryInPart.cold_email_engine.who", line]]
  );
});

test("a check that a fact is said at most once forces no line", () => {
  const page = "cold-email-agent/email-accounts/health-and-troubleshooting";
  const line = "- You can export the inbox report from the Inboxes page.";
  assert.deepEqual(
    forcedChecks(
      new Map(),
      new Map([
        [
          page,
          `### Health and troubleshooting {${page}}\n- Replace an inbox if it drops below 80%.\n${line}`,
        ],
      ]),
      page,
      "You can export the inbox report from the Inboxes page.",
      "Reports live on the Home page now."
    ),
    []
  );
});

test("a section fact read over two lines forces the line holding it", () => {
  const page =
    "cold-email-agent/faq/campaigns/pausing-a-campaign-vs-pausing-my-subscription";
  const line = "- Pausing a campaign does not change your bill.";
  assert.deepEqual(
    forcedChecks(
      new Map(),
      new Map([[page, `### Pausing a campaign {${page}}\n${line}`]]),
      page,
      "Pausing a campaign does not change your bill.",
      "Pausing every campaign pauses your subscription too."
    ),
    [["require", line]]
  );
});

test("on Foreman#917, the options correction ENG-26245 fixed no longer forces its old defaults line", () => {
  const page = "cold-email-agent/campaigns/managing-campaigns/options";
  // Foreman#917's line, and options.mdx at Acquisity 521500be7d66 and bd054bdf6f0a.
  // Before ENG-26245 the correction required this line (forcedRules reported
  // it); it now requires the page's new rule instead.
  const line = `- Changes to the "Settings" > "Acquisity Agent" > "Cold email" defaults affect only campaigns created afterward. Existing campaigns keep their setup until you open the campaign's "Settings" tab and save campaign-specific settings. {${page}}`;
  assert.deepEqual(
    forcedChecks(
      new Map([[page, { cannot: [line], who: [] }]]),
      new Map(),
      page,
      "Use **Settings > Acquisity Agent > Cold email** to set workspace defaults for future campaigns.\n\nThis only affects campaigns created after you change the default. Existing campaigns keep their current setup until you open the campaign, go to its **Settings** tab, and save a new campaign-specific setup.",
      "Use **Settings > Acquisity Agent > Cold email** to set workspace defaults for future campaigns.\n\nA campaign follows these defaults until it has settings of its own. It can get its own settings in several ways, such as when you save them or when Acquisity syncs the campaign, and those settings may not match the defaults. For example, a synced campaign can have AI campaign management off even when the default is on.\n\nOnce a campaign has its own settings, changing a default doesn't change its AI campaign management switch, actions or speed. Its **Run automatically** and **Ask first** choices still follow the workspace defaults until you save that campaign's own settings.\n\nTo check or set one campaign's setup, open the campaign, go to its **Settings** tab, and click **Save settings**."
    ),
    []
  );
});

test("the log has the dropped and forced lines, and a forced= record the failure ticket reads back", () => {
  const summaries = new Map([
    [AGENT, { cannot: [], who: [EVERYONE, READ_ONLY] }],
  ]);
  const pages = [{ slug: AGENT, text: AGENT_AFTER }];
  const onMain = new Map([[AGENT, AGENT_BEFORE]]);
  const log = droppedRulesLog(summaries, new Map(), pages, onMain);
  const forced = forcedRules(summaries, new Map(), pages, onMain);
  assert.equal(forced.length, 1);
  assert.deepEqual(log, [
    ...droppedReport(summaries, pages, onMain),
    forcedLine(forced[0]),
    `forced=${JSON.stringify(forced)}`,
  ]);
  assert.equal(log.length, 4);
  assert.deepEqual(droppedRulesLog(summaries, new Map(), pages, new Map()), []);
});
