import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  failedChecks,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";
import {
  APPOINTMENTS_FIXED,
  CURRENCY_CHOICES,
  CURRENCY_LABEL_ONLY,
  CUSTOM_TEXT_CUT_IN_RUN,
  DEALS_PIPELINE_STAGES,
  MEMBER_NO_DEFAULT_OR_SORT,
  STATUS_NOT_REMOVED,
} from "./widget-guide-records-fields-checks.js";

// The short lines are Foreman#737's guide (from Acquisity c113f3c99e26), listed
// in ENG-25117; the full ones are Foreman main's at a2cb44cf. Both follow the
// Help Centre at c113f3c99e26.

const FIELDS = "workspace-settings/records-and-fields";
const PEOPLE = "crm/people";
const CUT_LINE =
  "- In a Custom Field Changed run, a text value longer than 2,000 characters is cut to 2,000, so an Old value or New value rule on it only checks whether it is empty.";

/** Pages and sections from before the Help Centre named the run's 2,000-character cut. */
const beforeCut = (text: string) =>
  failedChecks(FIELDS, text).filter(
    (check) => check.pattern !== CUSTOM_TEXT_CUT_IN_RUN
  );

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
  '- "Contact Status Changed", "Company Status Changed" triggers: filter "Old Status", "New Status", "New Status name". Not started by new record forms, imports, bulk edits, API batch requests, CRM workflow steps; single-record API updates do.',
  '- "Contact Custom Field Changed", "Company Custom Field Changed" triggers: filter "Field", "Old value", "New value". Not started by API updates, imports, bulk edits, CRM workflow steps, lead forms.',
  '- "Outcomes" > "Add outcome": meeting results; calls too only when workspace has calling.'
);

const FULL = section(
  FIELDS,
  "- Owners, Admins only; computer only.",
  '- "People", "Companies", "Deals", "Appointments": "Fields", "Statuses" tabs; "Statuses" options only People, Companies (Deals: pipeline stages; Appointments fixed).',
  '- "Add field": "Name", "Type", "Group", "Description"; "Save field" edits; "Add group".',
  "- Types: Text, Rich text, Number, Currency (USD, EUR, GBP, CAD, AUD; changing relabels only), Date, Date & time (imports/API need timezone offset), Select, Multi-select, Boolean, Member (no defaults/sorting), URL (http/https only), Status (built in; can't add, delete, archive).",
  '- Meanings: "Do not contact" (blocks Acquisity emails, texts, calls, "Send Email", "Schedule Email"), "Customer", "Disqualified", "Won", "Lost", "Churned".',
  '- "Contact Status Changed" and "Company Status Changed" triggers: filter "Old Status", "New Status", "New Status name". Not started by new record forms, imports, bulk edits, API batch requests, CRM workflow steps; single-record API updates do.',
  '- "Contact Custom Field Changed" and "Company Custom Field Changed" triggers: filter "Field", "Old value", "New value". Not started by API updates, imports, bulk edits, CRM workflow steps, lead forms.',
  CUT_LINE
);

test("Records & fields keeps every field limit and caution the Help Centre states", () => {
  assert.equal(missingFacts(FIELDS, SHORT).length, 11);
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
    "For now, only a Status changed on its own, or by a single-record update through the public API, starts these triggers."
  );
  assert.deepEqual(beforeCut(page), []);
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

test("the Changed triggers are never said to skip workflow steps, lead forms or API updates", () => {
  // Foreman#746 at 9b19be8a, from Acquisity 3a127620b88c (ENG-25146).
  const wrong = [
    `- The "Contact Status Changed" and "Company Status Changed" triggers are not started by saving a new record's form, imports, bulk edits, API batch requests or CRM workflow steps; a single-record API update does start them. {${FIELDS}}`,
    `- The "Contact Custom Field Changed" and "Company Custom Field Changed" triggers are not started by API updates, imports, bulk edits, CRM workflow steps or lead forms. {${FIELDS}}`,
  ];
  const right = [
    `- The "Contact Status Changed", "Company Status Changed", "Contact Custom Field Changed", "Company Custom Field Changed" and "Deal Custom Field Changed" triggers aren't started by creating a record, imports, bulk edits or API batch requests; a single-record API update, a CRM workflow step or a lead form starts them. {${FIELDS}}`,
    `- A workflow's own steps never start that same workflow's Status Changed or Custom Field Changed trigger. {${FIELDS}}`,
  ];
  assert.deepEqual(refused([...wrong, ...right]), wrong);
});

test("Foreman#746's Records & fields section and the Help Centre's trigger text pass", () => {
  const article = section(
    FIELDS,
    "- Owners and Admins only; computer only.",
    '- "People", "Companies", "Deals", "Appointments" each have "Fields" and "Statuses" tabs. "Statuses" is for People and Companies only. Deals use pipeline stages; Appointments have a fixed list.',
    '- "Add field": "Name", "Type", "Group", "Description", "Icon". "Add group" makes a group. "Save field" saves edits.',
    "- Types: Text, Rich text, Number, Currency (USD, EUR, GBP, CAD, AUD; changing it relabels only), Date, Date & time (imports and API need a timezone offset), Select, Multi-select, Boolean, Member (no default value or sorting), URL (http/https only), Status (People and Companies; can't add, delete or archive).",
    '- Status meanings: "Do not contact" blocks emails, texts, calls, "Send Email" and "Schedule Email" steps; "Customer", "Disqualified", "Won", "Lost", "Churned".',
    '- "Contact Status Changed", "Company Status Changed" triggers; filter "Old Status", "New Status", "New Status name". Not started by creating records, imports, bulk edits, API batch requests. Single-record API updates, CRM workflow steps, lead forms start them.',
    '- "Contact Custom Field Changed", "Company Custom Field Changed", "Deal Custom Field Changed" triggers; filter "Field", "Old value", "New value". Same start rules as the status triggers.'
  );
  // Acquisity 3a127620b88c, records-and-fields.mdx, bold marks removed.
  const page = section(
    FIELDS,
    "A Status changed in the record's header Status, its fields list or a table cell, by a single-record update through the public API, or by a CRM workflow step or lead form starts these triggers. Creating a record, imports, bulk edits and API batch requests don't. A Status changed by a workflow's own Update or Upsert step never starts that same workflow, but can start your other workflows.",
    "To start a workflow when a custom field changes, pick Contact Custom Field Changed, Company Custom Field Changed or Deal Custom Field Changed.",
    "A field changed in the record's fields list or a table cell, by a single-record update through the public API, or by a CRM workflow step or lead form starts it. Creating a record, imports, bulk edits and API batch requests don't. A workflow's own steps, and its HTTP Request step's public API updates while it runs, never start that same workflow; they can still start your other workflows."
  );
  assert.deepEqual(beforeCut(article), []);
  assert.deepEqual(wrongClaims(FIELDS, page), []);
});

test("the Changed triggers check reads only the clause's own claim", () => {
  const wrong = [
    `- CRM workflow steps and lead forms don't start the "Custom Field Changed" trigger. {${FIELDS}}`,
    `- "Status Changed": API updates don't start it. {${FIELDS}}`,
  ];
  const right = [
    `- The "Contact Status Changed" triggers aren't started by creating a record, imports, bulk edits or API batch requests, but a single-record API update, a CRM workflow step or a lead form starts them. {${FIELDS}}`,
    `- The "Status Changed" trigger isn't started when a lead form creates a record. {${FIELDS}}`,
    `- "Custom Field Changed" is never started by the same workflow's HTTP Request step API updates while it runs. {${FIELDS}}`,
    `- Lead forms and CRM workflow steps start "Custom Field Changed", but imports don't. {${FIELDS}}`,
    `- The same workflow's CRM workflow steps don't start its own "Custom Field Changed" trigger. {${FIELDS}}`,
    `- A workflow's own CRM workflow steps never start that workflow's "Status Changed" trigger. {${FIELDS}}`,
  ];
  assert.deepEqual(refused([...wrong, ...right]), wrong);
});

test("the 2,000-character cut is said only of the value a run carries", () => {
  // Foreman#758 from Acquisity 9e6b5b97613e (ENG-25182), then review probes.
  const wrong = [
    `- Custom field text over 2,000 characters is cut, so Old value and New value rules only check empty. {${FIELDS}}`,
    `- Custom text fields are limited to 2,000 characters. {${FIELDS}}`,
    `- Each run carries the old and new value, and custom field text over 2,000 characters is cut. {${FIELDS}}`,
    `- Custom text fields are limited to 2,000 characters, even in workflow runs. {${FIELDS}}`,
    `- Custom text fields hold up to 2,000 characters in workflows. {${FIELDS}}`,
  ];
  const right = [
    `- A Custom Field Changed run cuts a text value over 2,000 characters to 2,000, so Old value and New value rules on it only check empty. {${FIELDS}}`,
    `${CUT_LINE} {${FIELDS}}`,
    `- Custom text fields are not limited to 2,000 characters. {${FIELDS}}`,
    `- There is no 2,000-character limit on the field. {${FIELDS}}`,
    `- Custom text fields aren't capped at 2,000 characters; only a run's value is. {${FIELDS}}`,
  ];
  assert.deepEqual(refused([...wrong, ...right]), wrong);
});

test("a cut clause after the run's lead-in still can't name the field", () => {
  for (const line of [
    "- Each run carries the old and new value. Custom text fields are limited to 2,000 characters.",
    "- Each run carries the old and new value. Custom field text over 2,000 characters is cut, so Old/New value rules only check empty.",
    "- Old Status isn't kept in the run. Retry or replay works only while the same Status Changed trigger remains. Custom field text over 2,000 characters is cut, so Old/New value rules only check empty.",
  ]) {
    assert.ok(wrongClaims(FIELDS, section(FIELDS, line)).length > 0, line);
  }
});

test("the section keeps the cut scoped to the run, as the Help Centre words it", () => {
  assert.ok(
    missingFacts(FIELDS, section(FIELDS, "- Owners and Admins only.")).includes(
      String(CUSTOM_TEXT_CUT_IN_RUN)
    )
  );
  for (const line of [
    CUT_LINE,
    "- Old Status isn't kept in the run. Each run carries the old and new value; text over 2,000 characters is cut to 2,000 in the run, so Old/New value rules only check empty.",
    // Acquisity 9e6b5b97613e, records-and-fields.mdx.
    "A workflow's own steps, and its HTTP Request step's public API updates while it runs, never start that same workflow; they can still start your other workflows. Each run carries the old and new value. A text value longer than 2,000 characters is cut to 2,000, and then an Old value or New value rule on it only checks whether it is empty.",
  ]) {
    const text = section(FIELDS, line);
    assert.deepEqual(wrongClaims(FIELDS, text), [], line);
    assert.ok(
      !missingFacts(FIELDS, text).includes(String(CUSTOM_TEXT_CUT_IN_RUN)),
      line
    );
  }
});
