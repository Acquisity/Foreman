import assert from "node:assert/strict";
import { test } from "node:test";
import { missingFacts, section } from "./widget-guide-corrections.fixture.js";
import {
  failedChecks,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";
import {
  APPOINTMENTS_FIXED,
  CURRENCY_CHOICES,
  CURRENCY_LABEL_ONLY,
  DEALS_PIPELINE_STAGES,
  MEMBER_NO_DEFAULT_OR_SORT,
  STATUS_NOT_REMOVED,
} from "./widget-guide-records-fields-checks.js";

// The short lines are Foreman#737's guide (from Acquisity c113f3c99e26), listed
// in ENG-25117; the full ones are Foreman main's at a2cb44cf. Both follow the
// Help Centre at c113f3c99e26, with their trigger lines as Foreman#746 gives
// the page at 90de16b3bc0c (ENG-25144).

const FIELDS = "workspace-settings/records-and-fields";
const PEOPLE = "crm/people";

const refused = (lines: string[]) =>
  refuseSummaryLines({ cannot: lines, who: [] }).refused;

const SHORT = section(
  FIELDS,
  "- Owners, Admins; computer only.",
  '- "People", "Companies", "Deals", "Appointments": "Fields", "Statuses"; "Statuses" only People, Companies.',
  '- "Add field": "Name", "Type", "Group", "Description"; "Add group".',
  "- Text, Rich text, Number, Currency, Date, Date & time, Select, Multi-select, Boolean, Member, URL, Status (can't add).",
  '- "Do not contact" (blocks emails, texts, calls), "Customer", "Disqualified", "Won", "Lost", "Churned".',
  '- "Delete" status: records move to a status you pick; trigger filters block it.',
  '- "Contact Status Changed", "Company Status Changed" triggers: filter "Old Status", "New Status", "New Status name". Not started by creating records, imports, bulk edits, API batch requests. Single-record API updates, CRM workflow steps, lead forms start them.',
  '- "Contact Custom Field Changed", "Company Custom Field Changed", "Deal Custom Field Changed" triggers: filter "Field", "Old value", "New value". Same start rules.',
  '- "Outcomes" > "Add outcome": meeting results; calls too only when workspace has calling.'
);

const FULL = section(
  FIELDS,
  "- Owners, Admins only; computer only.",
  '- "People", "Companies", "Deals", "Appointments": "Fields", "Statuses" tabs; "Statuses" options only People, Companies (Deals: pipeline stages; Appointments fixed).',
  '- "Add field": "Name", "Type", "Group", "Description"; "Save field" edits; "Add group".',
  "- Types: Text, Rich text, Number, Currency (USD, EUR, GBP, CAD, AUD; changing relabels only), Date, Date & time (imports/API need timezone offset), Select, Multi-select, Boolean, Member (no defaults/sorting), URL (http/https only), Status (built in; can't add, delete, archive).",
  '- Meanings: "Do not contact" (blocks Acquisity emails, texts, calls, "Send Email", "Schedule Email"), "Customer", "Disqualified", "Won", "Lost", "Churned".',
  '- "Contact Status Changed" and "Company Status Changed" triggers: filter "Old Status", "New Status", "New Status name". Not started by creating records, imports, bulk edits, API batch requests. Single-record API updates, CRM workflow steps, lead forms start them.',
  '- "Contact Custom Field Changed", "Company Custom Field Changed" and "Deal Custom Field Changed" triggers: filter "Field", "Old value", "New value". Same start rules.'
);

test("Records & fields keeps every field limit and caution the Help Centre states", () => {
  assert.equal(missingFacts(FIELDS, SHORT).length, 10);
  assert.deepEqual(failedChecks(FIELDS, FULL), []);
});

test("Records & fields facts pass in the Help Centre's own wording", () => {
  // Acquisity c113f3c99e26, records-and-fields.mdx, bold marks removed.
  const page = section(
    FIELDS,
    "The Statuses tab holds the status options for People and Companies. Deals use pipeline stages instead, and Appointments have a fixed set (scheduled, took place, no show, cancelled).",
    'To change a field, open it and click "Save field" when you\'re done.',
    "Choose Currency and select USD, EUR, GBP, CAD, or AUD for the field.",
    "Changing the currency in field settings changes the label only. For example, $123.45 becomes €123.45 without converting the saved amount.",
    "Date & time: CSV imports and workflow or public API writes must include a timezone offset, such as 2026-09-21T09:00:00+05:30, or use Z for UTC.",
    "Member fields do not support default values or sorting.",
    "URL fields: only http:// and https:// addresses are accepted; anything else is rejected with an error when saving.",
    "The Status field: you cannot delete it, archive it, or create another field named Status.",
    "Do not contact: the block applies to sending from Acquisity, including the Send Email and Schedule Email steps in workflows.",
    "A Status changed in the record's header Status, its fields list or a table cell, by a single-record update through the public API, or by a CRM workflow step or lead form starts these triggers."
  );
  assert.deepEqual(failedChecks(FIELDS, page), []);
});

const lacks = (line: string) =>
  failedChecks(FIELDS, section(FIELDS, line))
    .filter((check) => check.kind === "missing")
    .map((check) => check.pattern);

test("a Status line that lets it be deleted or archived doesn't count", () => {
  for (const line of [
    "- Status (built in): relabel it, then delete or archive it like any field.",
    "- Status can't be deleted, but can be archived.",
  ]) {
    assert.ok(lacks(line).includes(STATUS_NOT_REMOVED), line);
  }
  assert.ok(
    !lacks("- Status: you can't delete or archive it.").includes(
      STATUS_NOT_REMOVED
    )
  );
});

test("contractions and split lines still state the facts", () => {
  const passes = [
    [CURRENCY_LABEL_ONLY, "- Changing the currency doesn't convert amounts."],
    [
      CURRENCY_LABEL_ONLY,
      "- Currency: changing it won't convert the saved amount.",
    ],
    [
      MEMBER_NO_DEFAULT_OR_SORT,
      "- Member fields don't support default values or sorting.",
    ],
    [MEMBER_NO_DEFAULT_OR_SORT, "- Member: can't have a default or be sorted."],
    [
      DEALS_PIPELINE_STAGES,
      "- Deals use pipeline stages.\n- Appointments have a fixed status list.",
    ],
    [
      APPOINTMENTS_FIXED,
      "- Deals use pipeline stages.\n- Appointments have a fixed status list.",
    ],
  ] as const;
  for (const [pattern, line] of passes) {
    assert.ok(!lacks(line).includes(pattern), line);
  }
});

test("a Currency line without its five currencies doesn't count", () => {
  assert.ok(lacks("- Currency relabels only.").includes(CURRENCY_CHOICES));
  assert.ok(
    lacks(
      "- Currency relabels only.\n- Other supported codes: USD, EUR, GBP, CAD, AUD."
    ).includes(CURRENCY_CHOICES)
  );
  assert.ok(
    !lacks(
      "- Currency (USD, EUR, GBP, CAD, AUD; changing relabels only)."
    ).includes(CURRENCY_CHOICES)
  );
});

test("one bulk send per person at a time keeps its personal access token scope", () => {
  const wrong = [
    `- Bulk email and text: only one bulk send per person runs at a time. {${PEOPLE}}`,
    `- Only one bulk send per person can run at a time. {${PEOPLE}}`,
  ];
  const right = [
    `- An AI agent or script sending a bulk email or text with a personal access token: only one bulk send per person runs at a time. {${PEOPLE}}`,
    `- Bulk sends through the API run one per person at a time. {${PEOPLE}}`,
    `- "Select all" for everyone matching works only with "Start a sequence", "Send email" and "Send text", up to 5,000 people. {${PEOPLE}}`,
  ];
  assert.deepEqual(refused([...wrong, ...right]), wrong);
});
