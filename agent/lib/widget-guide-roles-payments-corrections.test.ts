import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  correctionNotes,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const PAYMENTS = "crm/payments";
const ROLES = "crm/access-and-roles";
const CALENDAR =
  "crm/faq/how-do-i-connect-a-clients-calendar-to-the-cold-email-agent";

const START_FROM = /"Start from"/u;
const RECORD_A_REFUND = /"Record a refund"/u;
const ROLES_AND_PERMISSIONS = /Roles & Permissions/u;
const NO_OWNER = /no owner/u;
const ASSIGNED_CALL_HANDLER = /Assigned Call Handler/u;

// Wrong lines are Foreman#492's at 68b45e74 (ENG-22986), or the same claim
// reworded. Right lines are #492's other lines for these articles and the
// Help Centre's own at Acquisity 4a50b714543e.
const WRONG_SUMMARY = [
  `- Templates show on "New link" only if "Show products when creating payment links" is off in "Rules". {${PAYMENTS}}`,
  `- Payment link templates are available only when "Show products when creating payment links" is turned off. {${PAYMENTS}}`,
  `- Owners and Admins can do everything in roles and permissions, including "Records & fields" and sharing changes. Members can change every record. {${ROLES}}`,
  `- Members can edit all records. {${ROLES}}`,
  `- If there is no bookable calendar or link, no times are offered and "AI SDR bookings paused" shows, when no Assigned Call Handler is set. {${CALENDAR}}`,
  `- "AI SDR bookings paused" shows when there is no Assigned Call Handler. {${CALENDAR}}`,
];

const RIGHT_SUMMARY = [
  `- "Reassign" is blocked for payments that came through a payment link. {${PAYMENTS}}`,
  `- With "Show products when creating payment links" off in "Rules", reps can only pick saved templates. {${PAYMENTS}}`,
  `- Saved templates are offered under "Start from" whether or not "Show products when creating payment links" is on. {${PAYMENTS}}`,
  `- Only templates are offered on "New link" when "Show products when creating payment links" is off. {${PAYMENTS}}`,
  `- Clients can't change a deal unless they own it or it has no owner, and can't change who owns a deal. {${ROLES}}`,
  `- Without Roles & Permissions (the default), Members see and change every record. {${ROLES}}`,
  `- Members change every record by default; with Roles & Permissions on, their role sets which records they reach. {${ROLES}}`,
  `- Unowned records need "Workspace" reach. {${ROLES}}`,
  `- "AI SDR bookings paused" shows when neither the call taker nor the Assigned Call Handler has a calendar that can take bookings or a working booking link. {${CALENDAR}}`,
  `- Bookings pause when no Assigned Call Handler is set, or the handler has no bookable calendar or working link. {${CALENDAR}}`,
];

test("Foreman#492's three wrong lines are dropped and the right ones kept", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: WRONG_SUMMARY, who: RIGHT_SUMMARY }),
    { kept: { cannot: [], who: RIGHT_SUMMARY }, refused: WRONG_SUMMARY }
  );
});

test("a section carrying the wrong claim is refused", () => {
  for (const [slug, line] of [
    [
      ROLES,
      '- Owners and Admins do everything, including "Records & fields" and sharing changes. Members change every record.',
    ],
    [
      PAYMENTS,
      '- Templates only appear on "New link" when "Show products when creating payment links" is off.',
    ],
    [
      ROLES,
      '- Reach: "Own records", "Their team", "Workspace". Unowned records need "Workspace". Members change every record. Clients can\'t change a deal unless they own it.',
    ],
    [
      CALENDAR,
      '- No times offered ("AI SDR bookings paused") when no Assigned Call Handler is set.',
    ],
  ] as const) {
    assert.equal(wrongClaims(slug, section(slug, line)).length, 1, line);
  }
});

const RIGHT_SECTIONS: [string, string[]][] = [
  // #492's section, and the article's own words.
  [
    PAYMENTS,
    [
      '- "New link" (not Clients): "Start from" template or product; "Pay in full", "Payment plan" or "Recurring"; "Existing deal" or "Create a new deal"; "Create link". Also "Save draft", "Link expires after". Templates only if "Show products when creating payment links" is off in "Rules". Calls (where on): "Payment link", "Text it to"; you press Send.',
      '- Outside payment: "Record payment", "Deal", "Amount", "Currency", date, "Paid by"; optional "Product", "Note". No money moves. "Record a refund" works on every payment, link payments included. "Reassign" is blocked for link payments.',
      "- Under Start from, pick a saved template, or pick a product and set the price yourself.",
      "- If your admin has turned off Show products when creating payment links (in Settings › Payments › Rules), reps can only pick from saved templates.",
    ],
  ],
  // Main's section, #492's other lines, and the article's own words.
  [
    ROLES,
    [
      "- By default, Owner and Admin do everything. Members see and change every record. Clients can't change others' deals, tasks or files, merge, text, or use Sequences.",
      "- Clients can't change a deal unless they own it or it has no owner, nor who owns it. They can't change a task unless they created it or are assigned it, or change others' files. They can't merge, text, or use \"Sequences\" or \"Scheduled\".",
      '- Reach: "Own records", "Their team", "Workspace". Unowned records need "Workspace". Roles add up. Owners and Admins always have full access.',
      "- Without Roles & Permissions, a Member sees and changes every record in the workspace, including teammates' records.",
      // The facts ENG-24677 requires, in the Help Centre's words.
      "- Owners and Admins always have full access, whatever their roles say. Clients can't change a task unless they created it or it is assigned to them, and can't reassign a task they didn't create.",
      // The recordings facts ENG-24687 requires, in the Help Centre's words.
      "- Owners and Admins see all recordings and transcripts. With Roles & Permissions on, others need a role that allows it. While communication sharing is on, anyone who can see the linked person or deal can play its recordings.",
    ],
  ],
  [
    CALENDAR,
    [
      '- Also set "Settings" > "Conferencing" (static link, dynamic Zoom, or static Meet link).',
      '- No bookable calendar or link: Assigned Call Handler; if none, no times offered ("AI SDR bookings paused"). "Resume AI SDR" restarts a thread.',
      "- If neither has one, the AI SDR stops offering times in its replies, and you get an AI SDR bookings paused notification.",
    ],
  ],
];

test("the Help Centre's own lines and #492's right lines pass", () => {
  for (const [slug, lines] of RIGHT_SECTIONS) {
    assert.deepEqual(sectionProblems(slug, section(slug, ...lines)), [], slug);
  }
});

// True lines the round-1 review found refused (ENG-22986).
const REWORDED: [string, string][] = [
  [
    PAYMENTS,
    '- Templates are the only options shown when "Show products when creating payment links" is off.',
  ],
  [
    PAYMENTS,
    '- When "Show products when creating payment links" is off, reps can pick only from saved templates shown under "Start from".',
  ],
  [
    PAYMENTS,
    '- If "Show products when creating payment links" is off, reps can only pick from the templates listed under "Start from".',
  ],
  [
    ROLES,
    "- Members can change every record only when Roles & Permissions is off.",
  ],
  [ROLES, "- With Roles & Permissions on, Members cannot change every record."],
  [
    ROLES,
    "- With Roles & Permissions off, Members see and change every record.",
  ],
  [
    ROLES,
    "- Members can change all records in the workspace when Roles & Permissions is off.",
  ],
  [ROLES, "- Members: change any record (no Roles & Permissions)."],
  [
    ROLES,
    "- Members can change every record. With Roles & Permissions on, a role limits this.",
  ],
  [
    CALENDAR,
    '- "AI SDR bookings paused" also shows when the Assigned Call Handler has no calendar or link, not only when no Call Handler is set.',
  ],
];

test("true rewordings of the corrected facts pass", () => {
  for (const [slug, line] of REWORDED) {
    assert.deepEqual(wrongClaims(slug, section(slug, line)), [], line);
    assert.deepEqual(
      refuseSummaryLines({ cannot: [`${line} {${slug}}`], who: [] }).refused,
      [],
      line
    );
  }
});

test("a section that scopes Members on another line passes", () => {
  assert.deepEqual(
    wrongClaims(
      ROLES,
      section(
        ROLES,
        "- Without Roles & Permissions (the default):",
        "- Members see and change every record."
      )
    ),
    []
  );
});

test("each corrected article tells the model what it misread", () => {
  assert.match(correctionNotes(PAYMENTS)[0] ?? "", START_FROM);
  assert.match(correctionNotes(PAYMENTS)[0] ?? "", RECORD_A_REFUND);
  assert.match(correctionNotes(ROLES)[0] ?? "", ROLES_AND_PERMISSIONS);
  assert.match(correctionNotes(ROLES)[0] ?? "", NO_OWNER);
  assert.match(correctionNotes(CALENDAR)[0] ?? "", ASSIGNED_CALL_HANDLER);
});
