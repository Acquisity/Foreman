import assert from "node:assert/strict";
import { test } from "node:test";
import { droppedReport, droppedRules } from "./widget-guide-dropped-rules.js";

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
