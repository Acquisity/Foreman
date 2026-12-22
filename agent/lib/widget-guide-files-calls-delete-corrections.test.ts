import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  correctionNotes,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const ROLES = "crm/access-and-roles";
const INBOX = "ai-sdr/inbox";
const CANCEL =
  "workspace-settings/faq/billing-subscriptions/how-do-i-cancel-my-acquisity-workspace-and-stop-all-billing";

const OTHERS_FILES = /files someone else uploaded/u;
const OUTCOME_AND_SUMMARY = /outcome and summary/u;
const COVERS_OTHERS = /covers other workspaces/u;

// Wrong lines are Foreman#492's at 3890ba0b (ENG-23024), or the same claim
// reworded. Right lines are #492's and main's other lines for these articles
// and the Help Centre's own at Acquisity 628c8120cdf3.
const WRONG_SUMMARY = [
  `- Access and roles, default: Clients can't change a deal unless they own it or it has no owner, can't change deal owners, can't change tasks unless they created or are assigned them, can't see others' files, and can't merge, text or use "Sequences". {${ROLES}}`,
  `- Clients cannot view files uploaded by someone else. {${ROLES}}`,
  `- AI Inbox: Client members see "Not called" for calls. {${INBOX}}`,
  `- Client members only see "Not called" on AI phone calls. {${INBOX}}`,
  `- Cancel workspace and stop billing: the Owner cancels the plan ("Cancel subscription"), and an Owner deleting the workspace also cancels domains, inboxes, phone numbers and the plan. {${CANCEL}}`,
  `- Deleting the workspace cancels its plan, domains and inboxes. {${CANCEL}}`,
];

// The reach line cites the Roles & Permissions part, where the Help Centre
// has put it since Acquisity#9729 (ENG-21549).
const RIGHT_SUMMARY = [
  `- Access and roles, with Roles & Permissions on: reach is "Own records", "Their team" or "Workspace"; unowned records need "Workspace"; roles add up; Owners and Admins always have full access. {${ROLES}@workspace_rbac}`,
  `- Access and roles: communication sharing is never for Clients. {${ROLES}}`,
  `- Clients can't change others' deals, tasks or files, merge records, text, or use Sequences. {${ROLES}}`,
  `- Clients can't change or remove files someone else uploaded. {${ROLES}}`,
  `- AI Inbox: "Show lead details" stage is locked if AI SDR is off, Do not contact, or "AI SDR paused". {${INBOX}}`,
  `- Client members see each call's outcome and summary, but not the recording or transcript. {${INBOX}}`,
  `- Client members see "Not called", without the reason, when a call wasn't placed for a workspace reason such as credits or phone billing. {${INBOX}}`,
  `- Cancel workspace and stop billing: the Owner cancels the plan ("Cancel subscription"), then domains billed on their own. {${CANCEL}}`,
  `- An Owner deleting the workspace also cancels its domains, inboxes, phone numbers, and its plan unless the plan covers other workspaces. {${CANCEL}}`,
];

test("Foreman#492's wrong lines are dropped and the right ones kept", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: WRONG_SUMMARY, who: RIGHT_SUMMARY }),
    { kept: { cannot: [], who: RIGHT_SUMMARY }, refused: WRONG_SUMMARY }
  );
});

test("a section carrying a wrong claim is refused", () => {
  for (const [slug, line] of [
    [ROLES, "- Clients can't see others' files."],
    [
      INBOX,
      '- Calls: "Number from their reply"; Client members see "Not called".',
    ],
    [
      CANCEL,
      "- Owner deleting the workspace also cancels domains, inboxes, phone numbers, and plan.",
    ],
  ] as const) {
    assert.notDeepEqual(wrongClaims(slug, section(slug, line)), [], line);
  }
});

const RIGHT_SECTIONS: [string, string[]][] = [
  // #492's other lines, main's section, and the article's own words.
  [
    ROLES,
    [
      'Get here: "Settings" > "Roles & Permissions" (only where turned on)',
      "- By default, Owners/Admins do everything; Members see and change every record.",
      "- Clients can't change a deal unless they own it or it has no owner, deal owners, tasks unless they created or are assigned them, others' files; merge; text; use \"Sequences\".",
      "- Recordings and transcripts go together. Communication sharing (never Clients) lets anyone opening a record read emails, texts, recordings.",
      "- By default, Owner and Admin do everything. Members see and change every record. Clients can't change others' deals, tasks or files, merge, text, or use Sequences.",
      "- Change or remove files someone else uploaded.",
      "- A Client can browse the CRM, but some actions are held back.",
      // The facts ENG-24677 requires, in the Help Centre's words.
      "- Owners and Admins always have full access, whatever their roles say. Clients can't change a task unless they created it or it is assigned to them, and can't reassign a task they didn't create.",
      // The recordings facts ENG-24687 requires, in the Help Centre's words.
      "- Owners and Admins see all recordings and transcripts. With Roles & Permissions on, others need a role that allows it. While communication sharing is on, anyone who can see the linked person or deal can play its recordings.",
    ],
  ],
  [
    INBOX,
    [
      'Get here: In the left sidebar, click "AI Inbox".',
      "- Own reply turns AI SDR off, except card buttons. Reply, forward off on Do not contact.",
      '- Calls: "Number from their reply". Client members see each call\'s outcome and summary, not the recording or transcript; "Not called" when it wasn\'t placed for a workspace reason (credits, phone billing).',
      "- Client members see each call's outcome and summary, but not the recording or transcript. When a call wasn't placed for a reason about your workspace, such as credits or phone billing, they see **Not called** without the reason.",
    ],
  ],
  [
    CANCEL,
    [
      'Get here: Click "Settings" > "Billing".',
      '- Cancel plan ("Cancel subscription", Owner), then domains billed on their own in "Email domains and inboxes". Check every workspace.',
      "- Owner deleting the workspace also cancels domains, inboxes, phone numbers, and plan unless it covers other workspaces.",
      "- Check every workspace. Data kept; the plan works to period end; deletion unavailable. n8n bills separately.",
      "Cancelling keeps your workspace and data, and your plan keeps working until the end of the period you've paid for. To remove the workspace too, its Owner can delete it. That cancels its domains, inboxes and phone numbers, and its plan unless the plan also covers other workspaces.",
      "- Delete the workspace only after you cancel the plan.",
    ],
  ],
];

test("the Help Centre's own lines and #492's right lines pass", () => {
  for (const [slug, lines] of RIGHT_SECTIONS) {
    assert.deepEqual(sectionProblems(slug, section(slug, ...lines)), [], slug);
  }
});

test("each corrected article tells the model what it misread", () => {
  const [roles] = correctionNotes(ROLES);
  assert.match(roles ?? "", OTHERS_FILES);
  const [inbox] = correctionNotes(INBOX);
  assert.match(inbox ?? "", OUTCOME_AND_SUMMARY);
  const [cancel] = correctionNotes(CANCEL);
  assert.match(cancel ?? "", COVERS_OTHERS);
});
