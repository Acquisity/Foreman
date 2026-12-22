import assert from "node:assert/strict";
import { test } from "node:test";
import { joinGuideLimits } from "./widget-guide-cache.js";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  failedChecks,
  refuseSummaryLines,
  summaryOutcome,
} from "./widget-guide-corrections.js";
import { CLIENT_TASKS as TASK_CHECKS } from "./widget-guide-roles-portal-checks.js";

const ROLES = "crm/access-and-roles";
const [, REASSIGN_CHECK] = TASK_CHECKS;
const PORTAL = "client-portal";

// Foreman#641's sections at 55d4de73ef41 (ENG-24677): it dropped Owners and
// Admins keeping full access, and the Client Portal chat's shared placeholder
// and help cards. The task line was never in the guide.
const ROLES_641 = [
  'Get here: "Settings" > "Roles & Permissions" (only where turned on)',
  "- Without Roles & Permissions (default): Owners and Admins change everything; Members change every record.",
  `- Clients can't change a deal unless they own it or it has no owner, change deal owners, change or remove others' notes or files, merge, send texts, or use "Sequences".`,
  '- Reach (only with Roles & Permissions on): "Own records", "Their team", "Workspace". No-owner records need "Workspace". Roles add up.',
];
const PORTAL_641 = [
  '- Clients: no workspace settings, "Members", "Billing", credits; blocked pages redirect.',
  '- AI Account Manager chat; unshared campaigns: placeholder "Ask me about your meetings or strategy...", no "Campaign Progress".',
];

// Written to the Help Centre at Acquisity 55d4de73ef41: crm/access-and-roles
// ("What Clients Can't Do", "Owners and Admins always have full access") and
// client-portal ("The AI Account Manager").
const FULL_ACCESS =
  "- Owners and Admins keep full access, whatever their roles say.";
const CLIENT_TASKS = `- Clients can't: change a deal unless they own it or it has no owner; change deal owners; change a task unless they created it or it's assigned to them; reassign a task they didn't create; merge; send texts; use "Sequences".`;
const SHARED_CHAT =
  '- AI Account Manager: placeholder "Ask me about your campaigns, meetings, or strategy…"; help cards "Campaign Progress", "Meetings & Next Steps", "Strategic Consultation".';
// The facts ENG-24687 added, in the Help Centre's words.
const RECORDINGS =
  "- Owners and Admins see all recordings and transcripts. With Roles & Permissions on, others need a role that allows it. While communication sharing is on, anyone who can see the linked person or deal can play its recordings.";
const PREVIEW =
  "- Owners and Admins preview it at the workspace address followed by /client-portal.";
const UNSHARED_CHAT =
  '- Unshared campaigns: "Ask me about your meetings or strategy...", no "Campaign Progress".';

test("Foreman#641's sections lack every fact it dropped", () => {
  assert.equal(
    missingFacts(ROLES, section(ROLES, ...ROLES_641, RECORDINGS)).length,
    3
  );
  assert.equal(
    missingFacts(PORTAL, section(PORTAL, ...PORTAL_641, PREVIEW)).length,
    4
  );
});

test("sections written to the Help Centre keep every fact", () => {
  assert.deepEqual(
    failedChecks(
      ROLES,
      section(ROLES, ...ROLES_641, CLIENT_TASKS, FULL_ACCESS, RECORDINGS)
    ),
    []
  );
  assert.deepEqual(
    failedChecks(PORTAL, section(PORTAL, ...PORTAL_641, SHARED_CHAT, PREVIEW)),
    []
  );
  // The Help Centre's own task line.
  assert.deepEqual(
    missingFacts(
      ROLES,
      section(
        ROLES,
        FULL_ACCESS,
        RECORDINGS,
        "- Clients can't: change a task unless they created it or it is assigned to them, and reassign a task they didn't create."
      )
    ),
    []
  );
});

test("other true wordings of the reassign rule count", () => {
  for (const line of [
    "- Clients can't reassign a task created by someone else.",
    "- Clients can't reassign others' tasks.",
    "- Clients can reassign only tasks they created.",
    "- Clients can't reassign one created by someone else.",
    "- Clients can reassign only ones they created.",
    "- Clients can't reassign one they didn't create.",
    "- Clients may not reassign one they didn't create.",
    "- Clients aren't allowed to reassign one they didn't create.",
    "- Clients can't change a task unless they created it, and they're not able to reassign one they didn't create.",
  ]) {
    assert.deepEqual(
      missingFacts(
        ROLES,
        section(
          ROLES,
          FULL_ACCESS,
          RECORDINGS,
          "- Clients change only tasks they created or that are assigned to them.",
          line
        )
      ),
      [],
      line
    );
  }
});

// The three Access and Roles sections widget-guide run 49815296502 refused,
// each saying a Client can't "reassign one they didn't create" (ENG-24688).
const REFUSED_49815296502 = [
  [
    "- Without Roles & Permissions (default): Owners and Admins change everything; Members change every record.",
    `- Clients can't change a deal unless they own it or it has no owner, or change deal owners. They can't change a task unless they created it or it's assigned to them, or reassign one they didn't create. They can't change or remove others' notes or files, see or record payments, merge, send texts, or use "Sequences".`,
    '- Reach, only with Roles & Permissions on: "Own records", "Their team", "Workspace". No-owner records need "Workspace". Roles add up. Owners and Admins always keep full access.',
    '- "Link" follows linking reach; a disallowed link blocks saving.',
    "- Recordings and transcripts go together.",
    '- Communication sharing (never Clients): "Settings" > "Messaging" > "Sharing" tab, Owners and Admins.',
  ],
  [
    "- Who can do what: Owners and Admins always have full access, whatever their roles say. By default, Members change every record.",
    `- Clients can't: change a deal unless they own it or it has no owner, or change its owner; change a task unless they created it or it's assigned to them, or reassign one they didn't create; change or remove others' notes or files; see payments; merge; text; use "Sequences".`,
    '- Reach (only with Roles & Permissions): "Own records", "Their team", "Workspace". No-owner records need "Workspace". Roles add up.',
    '- Sharing (never Clients; Owners and Admins): "Settings" > "Messaging" > "Sharing".',
  ],
  [
    "- By default, Members change every record; Owners and Admins always keep full access, whatever their roles say.",
    `- Clients can't change a deal unless they own it or it has no owner, or change owners; can't change a task unless they created it or it's assigned to them, or reassign one they didn't create; can't change or remove others' notes or files; can't see payments, merge, text, or use "Sequences".`,
    '- Reach (only with Roles & Permissions): "Own records", "Their team", "Workspace". No-owner records need "Workspace".',
    '- "Link" follows linking reach; blocked links stop saving.',
    "- Recordings and transcripts go together.",
    '- Sharing (never Clients): "Settings" > "Messaging" > "Sharing", Owners, Admins.',
  ],
];

test("the sections run 49815296502 refused pass", () => {
  for (const lines of REFUSED_49815296502) {
    assert.deepEqual(
      failedChecks(ROLES, section(ROLES, ROLES_641[0], RECORDINGS, ...lines)),
      [],
      lines[1]
    );
  }
});

test("a line saying less, or the opposite, doesn't count as the fact", () => {
  for (const line of [
    "- Without Roles & Permissions (default), Owners and Admins have full access.",
    "- By default, Owners and Admins have full access.",
    "- Owners and Admins lose full access when Roles & Permissions is on.",
    "- Owners and Admins have full access only when Roles & Permissions is off.",
    "- Owners and Admins have full access (no Roles & Permissions).",
    "- Owners and Admins have full access while Roles & Permissions isn't on.",
  ]) {
    assert.equal(
      missingFacts(ROLES, section(ROLES, CLIENT_TASKS, RECORDINGS, line))
        .length,
      1,
      line
    );
  }
  for (const line of [
    "- Clients can change and reassign tasks they created or are assigned.",
    "- Clients can reassign any task. Tasks created by the AI SDR are assigned to the deal owner.",
    "- Clients can only change and reassign tasks they created or are assigned.",
    "- Clients can reassign a task they didn't create.",
    "- Clients can reassign one they didn't create.",
    "- Clients can't change a task unless they created it or it's assigned to them, but may reassign one they didn't create.",
    "- Clients can't change a task unless they created it or it's assigned to them, but are allowed to reassign one they didn't create.",
    "- Clients can't change a task unless they created it, yet they're able to reassign one they didn't create.",
    "- Clients can't change a task unless they created it or it's assigned to them, yet they're permitted to reassign one they didn't create.",
    // "Only one" reads as a count, not as which tasks.
    "- Clients can only reassign one they created.",
    "- Clients can't change a task unless they created it. They can reassign one they didn't create.",
    "- Clients can't change a task unless they created it or it is assigned to them. They can reassign a task they didn't create.",
  ]) {
    assert.ok(
      missingFacts(
        ROLES,
        section(ROLES, FULL_ACCESS, RECORDINGS, line)
      ).includes(String(REASSIGN_CHECK)),
      line
    );
  }
  // The shared list without "Campaign Progress", which only the unshared line names.
  assert.equal(
    missingFacts(
      PORTAL,
      section(
        PORTAL,
        '- Placeholder "Ask me about your campaigns, meetings, or strategy..."; help cards "Meetings & Next Steps", "Strategic Consultation".',
        UNSHARED_CHAT,
        PREVIEW
      )
    ).length,
    1
  );
});

test("the Owner and Admin line is wanted in the role summary", () => {
  const summary = (...who: string[]) =>
    summaryOutcome(
      joinGuideLimits([
        { cannot: [], who: [...who, `${RECORDINGS} {${ROLES}}`] },
      ]),
      [ROLES]
    ).missing;
  // #641's two Roles & Permissions lines.
  assert.equal(
    summary(
      `- Reach ("Own records", "Their team", "Workspace") exists only when Roles & Permissions is turned on. {${ROLES}}`,
      `- With Roles & Permissions on, a member's role sets which records they reach; records with no owner need "Workspace" reach, and roles add up. {${ROLES}}`
    ).length,
    1
  );
});

// The Help Centre's role table says on every workspace that Owner sees and
// changes every record and Admin is the same, and that communication sharing
// lets anyone who can see the person or deal play its recordings. Only "always
// have full access, whatever their roles say" and others needing a role for
// recordings are inside the workspace_rbac gate (Acquisity 0607ac0b4d18,
// ENG-21549).
const RBAC = `${ROLES}@workspace_rbac`;
const SHARED_RECORDINGS = `- Owners and Admins see all recordings and transcripts. While communication sharing is on, anyone who can see the linked person or deal can play its recordings. {${ROLES}}`;
const RBAC_RECORDINGS_LINE = `- With Roles & Permissions on, others need a role that allows viewing recordings for that call's owner. {${RBAC}}`;
const rolesSummary = (...who: string[]) =>
  summaryOutcome(joinGuideLimits([{ cannot: [], who }]), [ROLES, RBAC]).missing;

test("Owner and Admin lines cited only to the Roles & Permissions part are refused", () => {
  // Foreman#804's two lines: workspaces without Roles & Permissions lose
  // them, and neither names Owners and Admins keeping full access together.
  assert.equal(
    rolesSummary(
      `- Owner can see and change every record and every CRM setting, and always keeps full access whatever their roles say. {${RBAC}}`,
      `- Admin has the same access as Owner in the CRM, and always keeps full access whatever their roles say. {${RBAC}}`,
      SHARED_RECORDINGS,
      RBAC_RECORDINGS_LINE
    ).length,
    2
  );
});

test("the full access line is wanted on the Roles & Permissions part, never joined to the page's", () => {
  // Main's joined line is refused, so the page lacks its every-record line.
  assert.equal(
    rolesSummary(
      `- Owner and Admin can see and change every record and every CRM setting, and always keep full access whatever their roles say. {${ROLES}}`,
      SHARED_RECORDINGS,
      RBAC_RECORDINGS_LINE
    ).length,
    2
  );
});

test("an every-workspace Owner and Admin line and a gated full access line pass", () => {
  assert.deepEqual(
    rolesSummary(
      `- Owner and Admin can see and change every record and every CRM setting. {${ROLES}}`,
      `- Owners and Admins always have full access, whatever their roles say. {${RBAC}}`,
      SHARED_RECORDINGS,
      RBAC_RECORDINGS_LINE
    ),
    []
  );
});

// Main's two Access and Roles sections at Acquisity 0607ac0b4d18, shortened
// to the lines about Owners, Admins and recordings.
const SECTIONS = new Map([
  [
    ROLES,
    [
      `### Access and Roles {slug: ${ROLES}}`,
      "- Owner: sees and changes every record and can change every CRM setting.",
      "- Admin: same as Owner in the CRM.",
      "- Recordings and transcripts always go together. Owners and Admins see them all. While communication sharing is on, anyone who can see the linked person or deal can also play its recordings, whatever their role says.",
    ].join("\n"),
  ],
  [
    RBAC,
    [
      `### Access and Roles {slug: ${RBAC}}`,
      "- Owners and Admins build roles here and assign them to members.",
      "- Who can do what: Owners and Admins always have full access, whatever their roles say.",
      "- With Roles & Permissions on, others need a role that allows viewing recordings for that call's owner. The same reach applies to recordings and transcripts.",
    ].join("\n"),
  ],
]);

test("the split lines pass the gated-part checks on the real sections, and the joined line doesn't", () => {
  const previous = { limits: new Map(), sections: SECTIONS };
  const outcome = (...who: string[]) =>
    summaryOutcome(
      joinGuideLimits([{ cannot: [], who }]),
      [ROLES, RBAC],
      previous
    ).missing;
  const split = [
    `- Owner sees and changes every record and every CRM setting; Admin has the same access as Owner. {${ROLES}}`,
    `- Owners and Admins always have full access, whatever their roles say. {${RBAC}}`,
    SHARED_RECORDINGS,
    RBAC_RECORDINGS_LINE,
  ];
  assert.deepEqual(outcome(...split), []);
  assert.notDeepEqual(
    outcome(
      `- Owner and Admin can see and change every record and every CRM setting, and always keep full access whatever their roles say. {${ROLES}}`,
      ...split.slice(1)
    ),
    []
  );
});

test("the full access line citing the page beside the part is refused", () => {
  const line = `- Owners and Admins always have full access, whatever their roles say. {${ROLES}} {${RBAC}}`;
  assert.deepEqual(refuseSummaryLines({ cannot: [], who: [line] }).refused, [
    line,
  ]);
});

test("an Owner and Admin line that only says they change every record doesn't count", () => {
  assert.equal(
    rolesSummary(
      `- Owner and Admin can change every record. {${ROLES}}`,
      `- Owners and Admins always have full access, whatever their roles say. {${RBAC}}`,
      SHARED_RECORDINGS,
      RBAC_RECORDINGS_LINE
    ).length,
    1
  );
});

test("the recordings role rule is wanted on the Roles & Permissions part, not the page", () => {
  const owners = [
    `- Owner and Admin can see and change every record and every CRM setting. {${ROLES}}`,
    `- Owners and Admins always have full access, whatever their roles say. {${RBAC}}`,
  ];
  // Main's recordings line, which a past correction asked for on the page.
  assert.equal(rolesSummary(...owners, `${RECORDINGS} {${ROLES}}`).length, 1);
  assert.deepEqual(
    rolesSummary(...owners, SHARED_RECORDINGS, RBAC_RECORDINGS_LINE),
    []
  );
});

// Foreman#725's Client Portal summary line, and the section and task
// wordings of the same slip: the Help Centre (client-portal line 8 and
// crm/access-and-roles "What Clients Can't Do", Acquisity 4c3fe5996c04) says
// Clients browse the CRM and can only change those deals and tasks (ENG-25096).
test("Clients said to see only their deals or tasks are refused", () => {
  const wrong = [
    "- In the CRM, Clients can see only own or unowned deals, and tasks they created or that are assigned to them.",
    "- Clients see only deals they own or that have no owner.",
    "- Clients can view only tasks they created or that are assigned to them.",
    "- In the CRM, Clients only see tasks they created or were assigned.",
    "- Clients can only see their own deals.",
  ];
  for (const line of wrong) {
    assert.equal(wrongClaims(PORTAL, section(PORTAL, line)).length, 1, line);
    assert.deepEqual(
      refuseSummaryLines({ cannot: [`${line} {${PORTAL}}`], who: [] }).refused,
      [`${line} {${PORTAL}}`],
      line
    );
  }
  const right = [
    // The Help Centre's own sentence.
    "- In the CRM they work on records as their role allows, with a few limits: they can change only deals they own or that have no owner, and only tasks they created or that are assigned to them.",
    // Main's summary line and #725's section line.
    "- In the CRM, Clients can change only own or unowned deals, and only tasks they created or that are assigned to them.",
    '- Clients can\'t change workspace settings, "Members", "Billing", credits, campaigns; CRM: only own or unowned deals, tasks they created or assigned. Blocked pages redirect.',
    "- Clients see only their own AI Account Manager chats.",
    "- Clients can browse every deal and task, but change only deals they own or that have no owner.",
    // True "see only" lines that mention a deal or task without limiting them.
    "- Clients see only their own AI Account Manager chats, but can browse every task.",
    "- Clients can view only their own AI Account Manager chats and can change tasks they created or that are assigned to them.",
    '- Clients only see "Cash Collected" if they can see every deal.',
    "- In the AI Account Manager, Clients see only campaign counts and their meetings, not deal or pipeline figures.",
    '- Clients see only "Client Portal", "Dashboard", CRM deals and tasks (unless the CRM is off) and personal settings.',
  ];
  for (const line of right) {
    assert.deepEqual(wrongClaims(PORTAL, section(PORTAL, line)), [], line);
    assert.deepEqual(
      refuseSummaryLines({ cannot: [`${line} {${PORTAL}}`], who: [] }).refused,
      [],
      line
    );
  }
});

// Main's Client Portal section, the last good one, and one written from the
// Help Centre's stats and AI Account Manager paragraphs (ENG-25096).
test("whole Client Portal sections that tell the truth are kept", () => {
  const main = [
    "- Owners/admins preview at the workspace address followed by /client-portal.",
    `- Clients can't change workspace settings, "Members", "Billing", credits, campaigns; CRM: only own or unowned deals, tasks they created or assigned. Blocked pages redirect.`,
    '- 30-day stats vs last month; "Cash Collected" only if all deals visible.',
    '- AI Account Manager: placeholder "Ask me about your campaigns, meetings, or strategy..."; cards "Campaign Progress", "Meetings & Next Steps", "Strategic Consultation". Unshared campaigns: "Ask me about your meetings or strategy...", no "Campaign Progress".',
    '- Opens "Dashboard", "CRM" unless off, partner-enabled campaigns (not setup, new campaign, email accounts), personal settings (Profile, Appearance, Security, Availability, Email & Calendar, Conferencing).',
    '- Invite (Owners/Admins): "Settings" > "Members" > "Invite members", Access "Client".',
  ];
  const helpCentre = [
    ...main.slice(0, 1),
    "- In the CRM, Clients can change only deals they own or that have no owner, and only tasks they created or that are assigned to them.",
    '- "Cash Collected" only shows for people who can see every deal in the workspace; otherwise Clients see the other seven cards.',
    "- The AI Account Manager answers Clients only from campaign counts and the meetings they can see; pipeline, deal, contact and project figures aren't shared.",
  ];
  assert.deepEqual(failedChecks(PORTAL, section(PORTAL, ...main)), []);
  assert.deepEqual(wrongClaims(PORTAL, section(PORTAL, ...helpCentre)), []);
});

// Run 50421989864's Access and Roles part (ENG-25107): the part shows only
// with Roles & Permissions, and the model is told not to repeat that, so its
// recordings line needs no "with Roles & Permissions on".
const RBAC_PART = "crm/access-and-roles@workspace_rbac";
const RBAC_RECORDINGS =
  '- Call recordings and transcripts follow the same reach: others need a role that allows viewing recordings for that call\'s owner. The "SDR" and "SDR Manager" templates leave recordings out on purpose.';
const withPart = (slug: string, ...lines: string[]) =>
  [
    section(ROLES, ...ROLES_641, CLIENT_TASKS, FULL_ACCESS, RECORDINGS),
    section(slug, 'Get here: "Settings" > "Roles & Permissions"', ...lines),
  ].join("\n\n");

test("the Roles & Permissions part may say others need a role for recordings", () => {
  assert.deepEqual(
    failedChecks(ROLES, withPart(RBAC_PART, RBAC_RECORDINGS)),
    []
  );
});

test("the unconditioned recordings line is still refused outside that part", () => {
  assert.notDeepEqual(
    wrongClaims(ROLES, withPart(`${ROLES}@crm_payments`, RBAC_RECORDINGS)),
    []
  );
  assert.notDeepEqual(
    wrongClaims(
      ROLES,
      section(
        ROLES,
        ...ROLES_641,
        CLIENT_TASKS,
        FULL_ACCESS,
        RECORDINGS,
        RBAC_RECORDINGS
      )
    ),
    []
  );
});

test("the Roles & Permissions part still gets the page's other refusals", () => {
  assert.notDeepEqual(
    wrongClaims(
      ROLES,
      withPart(RBAC_PART, "- Clients can't see files someone else uploaded.")
    ),
    []
  );
});

test("the recordings fact written only in the Roles & Permissions part is kept", () => {
  const onlyInPart = [
    section(
      ROLES,
      ...ROLES_641,
      CLIENT_TASKS,
      FULL_ACCESS,
      "- While communication sharing is on, anyone who can see the linked person or deal can play its recordings."
    ),
    section(
      RBAC_PART,
      'Get here: "Settings" > "Roles & Permissions"',
      RBAC_RECORDINGS
    ),
  ].join("\n\n");
  assert.deepEqual(missingFacts(ROLES, onlyInPart), []);
});

test("a part on another feature after the Roles & Permissions part keeps its checks", () => {
  const text = [
    withPart(RBAC_PART, RBAC_RECORDINGS),
    section(`${ROLES}@crm_payments`, RBAC_RECORDINGS),
  ].join("\n\n");
  assert.notDeepEqual(wrongClaims(ROLES, text), []);
});

test("the part conditions are in the article's cache key", () => {
  assert.ok(
    correctionKeyInputs(ROLES).join().includes("With Roles & Permissions on")
  );
});
