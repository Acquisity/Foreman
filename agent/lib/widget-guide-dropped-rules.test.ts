import assert from "node:assert/strict";
import { test } from "node:test";
import {
  droppedReport,
  droppedRules,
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
