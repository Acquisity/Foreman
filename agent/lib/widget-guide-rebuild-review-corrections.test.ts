import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  failedChecks,
  pageSections,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";
import { RECORDS_FIELDS_FACTS } from "./widget-guide-records-fields-checks.js";

// Wrong lines are Foreman main's guide at dc23365a (Foreman#725, from Acquisity
// 737fe3d3263f), listed in ENG-25114. Right lines follow the Help Centre at
// that commit.

const CAMPAIGNS = "dashboard/faq/where-are-my-campaigns";
const OWN_NUMBER = "crm/calling-from-your-own-number";
const FIELDS = "workspace-settings/records-and-fields";
const INBOX = "ai-sdr/inbox";
const PEOPLE = "crm/people";

/** The page's checks other than its field-type facts, which these lines don't cover (ENG-25117). */
const triggerChecks = (slug: string, text: string) =>
  failedChecks(slug, text).filter(
    (check) => !RECORDS_FIELDS_FACTS.includes(check.pattern)
  );

const refused = (lines: string[]) =>
  refuseSummaryLines({ cannot: lines, who: [] }).refused;

test("the campaigns FAQ must keep the ads-only tip", () => {
  const main = section(
    CAMPAIGNS,
    '- Not on Home; list shows all workspace campaigns (tabs "Analytics", "AI Agent", "Leads", "Sequence", "Settings").',
    "- Missing: workspace or role lacks Cold Email Agent; ask an admin."
  );
  const full = section(
    CAMPAIGNS,
    "- Missing: workspace or role lacks Cold Email Agent; ask an admin. If the workspace uses an ads-only configuration, ask for a person in the support chat to switch it to the B2B services toolset."
  );
  assert.equal(missingFacts(CAMPAIGNS, main).length, 1);
  assert.deepEqual(failedChecks(CAMPAIGNS, full), []);
});

test("a gated part's summary line repeating the Numbers tab steps is refused", () => {
  const wrong = [
    `- Owners and admins give reps numbers on the "Numbers" tab ("Assign member", "Reassign member", or "Hand over" when the member has left). {${OWN_NUMBER}@power_dialer}`,
    `- Owners and admins give reps numbers on the "Numbers" tab ("Assign member", "Reassign member", or "Hand over" when the member has left). {${OWN_NUMBER}@texting}`,
    // Foreman#737's rewording, which the first anchor on "Owners and admins" missed.
    `- Giving reps numbers on the "Numbers" tab: owners and admins both do it, with "Assign member", "Reassign member", or "Hand over" when the member has left. {${OWN_NUMBER}@power_dialer}`,
  ];
  const right = [
    `- Owners and admins both give reps numbers on the "Numbers" tab: "Assign member", "Reassign member" when the number already has a member, or "Hand over" when that member has left. {${OWN_NUMBER}}`,
    `- With no number and no verified phone, the Power Dialer cannot start. {${OWN_NUMBER}@power_dialer}`,
    `- A rep with no number can't start the Power Dialer until an owner or admin uses "Assign member" on the Numbers tab. {${OWN_NUMBER}@power_dialer}`,
  ];
  assert.deepEqual(refused([...wrong, ...right]), wrong);
});

test("the Changed triggers are never called filters", () => {
  const wrong = section(
    FIELDS,
    '- The "Contact Status Changed", "Company Status Changed", "Contact Custom Field Changed" and "Company Custom Field Changed" filters aren\'t started by imports or bulk edits.'
  );
  const filterFields = section(
    FIELDS,
    '- "Contact Status Changed"/"Company Status Changed" filter: "Old Status", "New Status", "New Status name". "Contact Custom Field Changed"/"Company Custom Field Changed" filter: "Field", "Old value", "New value". A single-record API update, a CRM workflow step or a lead form starts them.'
  );
  assert.equal(wrongClaims(FIELDS, wrong).length, 1);
  assert.deepEqual(triggerChecks(FIELDS, filterFields), []);
});

// Since Acquisity#12838 (Acquisity 90de16b3bc0c) CRM workflow steps, lead
// forms and single-record API updates start both pairs, so they share one set
// of start rules. The wrong lines are main's guide at 286048a6 and Foreman#746's
// lines 2211-2212; the right ones are Foreman#746's (ENG-25144).
test("the Changed triggers are never said to skip workflow steps, lead forms or API updates", () => {
  const wrong = [
    '- The "Contact Status Changed" and "Company Status Changed" triggers are not started by saving a new record\'s form, imports, bulk edits, API batch requests or CRM workflow steps; a single-record API update does start them.',
    '- The "Contact Custom Field Changed" and "Company Custom Field Changed" triggers are not started by API updates, imports, bulk edits, CRM workflow steps or lead forms.',
    '- "Contact Status Changed" and "Contact Custom Field Changed" triggers aren\'t started by imports, bulk edits or API updates.',
    '- "Contact Custom Field Changed", "Company Custom Field Changed" triggers; filter "Field", "Old value", "New value". Not started by API updates, imports, bulk edits, CRM workflow steps, lead forms.',
    "- Lead forms don't start the Custom Field Changed triggers.",
    '- "Contact Status Changed" can\'t be started by a CRM workflow step.',
  ];
  for (const line of wrong) {
    assert.equal(wrongClaims(FIELDS, section(FIELDS, line)).length, 1, line);
  }
  const startRules =
    '- "Contact Status Changed", "Company Status Changed" triggers; filter "Old Status", "New Status", "New Status name". Not started by creating records, imports, bulk edits, API batch requests. Single-record API updates, CRM workflow steps, lead forms start them.';
  const right = [
    '- "Contact Custom Field Changed", "Company Custom Field Changed", "Deal Custom Field Changed" triggers; filter "Field", "Old value", "New value". Same start rules as the status triggers.',
    '- The "Deal Custom Field Changed" trigger has the same start rules as the status triggers, so it is not started by creating records, imports, bulk edits or API batch requests.',
    '- "Status Changed" and "Custom Field Changed" start from a change in the record, a single-record API update, a CRM workflow step or a lead form, but not from creating a record, imports, bulk edits or API batch requests.',
    "- A workflow's own steps never start that same workflow's Status Changed trigger, but can start your other workflows.",
    // Review lines on this PR: true, and refused by its first reject (ENG-25144).
    "- Workflow steps never start that same workflow's Status Changed trigger, but can start your other workflows.",
    "- A workflow does not start itself: its own steps, including HTTP Request API updates, never start that same workflow's Custom Field Changed trigger.",
    "- Status Changed triggers start on a change; it's not limited to manual edits, so API updates, workflow steps and lead forms count.",
    "- Status Changed and Custom Field Changed start from a change. They do not start from imports, bulk edits or API batch requests, but workflow steps and lead forms start them.",
  ];
  for (const line of right) {
    assert.deepEqual(
      triggerChecks(FIELDS, section(FIELDS, startRules, line)),
      [],
      line
    );
  }
  const noStarts = section(
    FIELDS,
    '- "Status Changed" and "Custom Field Changed" aren\'t started by imports, bulk edits or API batch requests; a single-record API update starts them.'
  );
  assert.equal(
    triggerChecks(FIELDS, noStarts).filter((c) => c.kind === "missing").length,
    1
  );
});

test('Client members are never said to see "Not called" only for a workspace reason', () => {
  const page = section(INBOX, "- Threads show where the AI SDR stands.");
  const part = (line: string) =>
    `${page}\n\n${section(`${INBOX}@ai_sdr_voice_calls`, line)}`;
  const wrongSection = part(
    '- Client members see outcome and summary, not recording or transcript. They see "Not called" only when the reason is about the workspace (credits, phone billing).'
  );
  const hiddenReason = part(
    '- On every call that wasn\'t placed they see "Not called"; when the reason is about your workspace (credits, phone billing) the reason is hidden.'
  );
  const reasonFirst = part(
    '- When the reason is about your workspace, the reason is hidden and Client members see "Not called".'
  );
  for (const text of [hiddenReason, reasonFirst]) {
    assert.deepEqual(
      failedChecks(INBOX, pageSections(text).get(INBOX) ?? ""),
      []
    );
  }
  const rightSection = part(
    '- Client members see outcome and summary, not recording or transcript. When a call wasn\'t placed for a reason about the workspace, such as credits or phone billing, they see "Not called" without the reason.'
  );
  assert.equal(
    wrongClaims(INBOX, pageSections(wrongSection).get(INBOX) ?? "").length,
    1
  );
  assert.deepEqual(
    failedChecks(INBOX, pageSections(rightSection).get(INBOX) ?? ""),
    []
  );
  const wrongLine = `- Client members only see "Not called" when a call wasn't placed for a reason about the workspace. {${INBOX}@ai_sdr_voice_calls}`;
  const rightLines = [
    `- When a call wasn't placed for a reason about the workspace, Client members see "Not called" without the reason. {${INBOX}@ai_sdr_voice_calls}`,
    `- Client members see "Not called" without the reason only when the reason is about the workspace. {${INBOX}@ai_sdr_voice_calls}`,
  ];
  assert.deepEqual(refused([wrongLine, ...rightLines]), [wrongLine]);
});

test('the People "Select all" rule is never put as what "is not the issue"', () => {
  const wrong = `- On a phone, bulk "Select all" is not the issue; the limit is that "Select all" for everyone matching works only with "Start a sequence", "Send email" and "Send text", up to 5,000 people. {${PEOPLE}}`;
  const right = `- "Select all" for everyone matching works only with "Start a sequence", "Send email" and "Send text", up to 5,000 people. {${PEOPLE}}`;
  assert.deepEqual(refused([wrong, right]), [wrong]);
});

test("the Help Centre's own wording passes each new check", () => {
  // Acquisity 737fe3d3263f, apps/web/content/docs, bold marks removed; the
  // Records & fields page at 90de16b3bc0c (ENG-25144).
  const pages: [string, string][] = [
    [
      CAMPAIGNS,
      "- Your workspace or role doesn't include the Cold Email Agent. Ask a workspace admin to check your enabled features and member permissions. If the workspace uses an ads-only configuration, ask for a person in the support chat to switch it to the B2B services toolset.",
    ],
    [
      FIELDS,
      "To start a workflow when a Status changes, pick Contact Status Changed or Company Status Changed as the trigger's only event, in the workflow's only event trigger. In its filter, Old Status and New Status pick from your Status options. A Status changed in the record's header Status, its fields list or a table cell, by a single-record update through the public API, or by a CRM workflow step or lead form starts these triggers. Creating a record, imports, bulk edits and API batch requests don't. A Status changed by a workflow's own Update or Upsert step never starts that same workflow, but can start your other workflows.\n\nTo start a workflow when a custom field changes, pick Contact Custom Field Changed, Company Custom Field Changed or Deal Custom Field Changed. In its filter, choose the field with Field. Status fields don't start this trigger: use Status Changed. A field changed in the record's fields list or a table cell, by a single-record update through the public API, or by a CRM workflow step or lead form starts it. Creating a record, imports, bulk edits and API batch requests don't. A workflow's own steps, and its HTTP Request step's public API updates while it runs, never start that same workflow; they can still start your other workflows.",
    ],
    [
      INBOX,
      "Client members see each call's outcome and summary, but not the recording or transcript. When a call wasn't placed for a reason about your workspace, such as credits or phone billing, they see Not called without the reason.",
    ],
    [
      PEOPLE,
      "When the list runs to more than one page, ticking the box at the top of the list can show a banner with Select all, to pick everyone who matches, not just this page. Only Start a sequence, Send email and Send text work on that wider selection, up to 5,000 people.",
    ],
  ];
  for (const [slug, text] of pages) {
    assert.deepEqual(triggerChecks(slug, section(slug, text)), [], slug);
  }
});
