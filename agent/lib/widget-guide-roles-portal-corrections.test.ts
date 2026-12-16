import assert from "node:assert/strict";
import { test } from "node:test";
import { joinGuideLimits } from "./widget-guide-cache.js";
import { failedChecks, summaryOutcome } from "./widget-guide-corrections.js";

const ROLES = "crm/access-and-roles";
const PORTAL = "client-portal";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

const missing = (slug: string, text: string) =>
  failedChecks(slug, text)
    .filter((c) => c.kind === "missing")
    .map((c) => String(c.pattern));

// Foreman#641's sections at 55d4de73ef41 (ENG-24677): it dropped Owners and
// Admins keeping full access, and the Client Portal chat's shared placeholder
// and help cards. The task line was never in the guide.
const ROLES_641 = section(
  ROLES,
  'Get here: "Settings" > "Roles & Permissions" (only where turned on)',
  "- Without Roles & Permissions (default): Owners and Admins change everything; Members change every record.",
  `- Clients can't change a deal unless they own it or it has no owner, change deal owners, change or remove others' notes or files, merge, send texts, or use "Sequences".`,
  '- Reach (only with Roles & Permissions on): "Own records", "Their team", "Workspace". No-owner records need "Workspace". Roles add up.'
);
const PORTAL_641 = section(
  PORTAL,
  '- Clients: no workspace settings, "Members", "Billing", credits; blocked pages redirect.',
  '- AI Account Manager chat; unshared campaigns: placeholder "Ask me about your meetings or strategy...", no "Campaign Progress".'
);

// Written to the Help Centre at Acquisity 55d4de73ef41: crm/access-and-roles
// ("What Clients Can't Do", "Owners and Admins always have full access") and
// client-portal ("The AI Account Manager").
const ROLES_RIGHT = section(
  ROLES,
  "- Without Roles & Permissions (default), Members change every record; Owners and Admins change everything.",
  `- Clients can't: change a deal unless they own it or it has no owner; change deal owners; change a task unless they created it or it's assigned to them; reassign a task they didn't create; merge; send texts; use "Sequences".`,
  '- Reach exists only with Roles & Permissions on: "Own records", "Their team", "Workspace". Roles add up. Owners and Admins keep full access, whatever their roles say.'
);
const PORTAL_RIGHT = section(
  PORTAL,
  '- Clients: no workspace settings, "Members", "Billing", credits; blocked pages redirect.',
  '- AI Account Manager: placeholder "Ask me about your campaigns, meetings, or strategy…"; help cards "Campaign Progress", "Meetings & Next Steps", "Strategic Consultation". Unshared campaigns: "Ask me about your meetings or strategy...", no "Campaign Progress".'
);

test("Foreman#641's sections lack the facts it dropped", () => {
  assert.equal(missing(ROLES, ROLES_641).length, 3);
  // "Campaign Progress" stays, named only as hidden when campaigns aren't shared.
  assert.equal(missing(PORTAL, PORTAL_641).length, 3);
});

test("sections written to the Help Centre keep every fact", () => {
  assert.deepEqual(failedChecks(ROLES, ROLES_RIGHT), []);
  assert.deepEqual(failedChecks(PORTAL, PORTAL_RIGHT), []);
});

test("the full access line is wanted in the role summary", () => {
  const summary = (...who: string[]) =>
    summaryOutcome(joinGuideLimits([{ cannot: [], who }]), [ROLES]).missing;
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
