import assert from "node:assert/strict";
import { test } from "node:test";
import { joinGuideLimits } from "./widget-guide-cache.js";
import { missingFacts, section } from "./widget-guide-corrections.fixture.js";
import { failedChecks, summaryOutcome } from "./widget-guide-corrections.js";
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

test("the full access line is wanted in the role summary", () => {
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
  // Main's line before #641.
  assert.deepEqual(
    summary(
      `- "Reach" ("Own records", "Their team", "Workspace") exists only when Roles & Permissions is turned on; with it on, a member's role sets which records they reach, records with no owner need "Workspace" reach, roles add up, and Owners and Admins keep full access. {${ROLES}}`
    ),
    []
  );
});
