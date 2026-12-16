import assert from "node:assert/strict";
import { test } from "node:test";
import { joinGuideLimits } from "./widget-guide-cache.js";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import { correctionPath, summaryOutcome } from "./widget-guide-corrections.js";

const PORTAL = "client-portal";
const ADDRESS_PATH = /workspace address followed by \/client-portal/u;
const ROLES = "crm/access-and-roles";
const RECORDINGS = "crm/call-recordings-and-call-log";

/** The summary lines citing `slug` that the corrections keep. */
const keptSummary = (slug: string, ...who: string[]) =>
  summaryOutcome(joinGuideLimits([{ cannot: [], who }]), [slug]).kept.get(slug)
    ?.who ?? [];

// Foreman#645's lines at Acquisity fd07b404b534 (ENG-24687): a bare
// /client-portal, and a role for recordings with no Roles & Permissions.
const PORTAL_645 = [
  '- Owners and Admins open the Client Portal at /client-portal; the left sidebar "Client Portal" link is for Client users.',
];
const ROLES_645 =
  '- Owners and Admins see all recordings and transcripts; others need a role that allows it. The "SDR" and "SDR Manager" templates exclude them.';
const ROLES_SECTION_645 =
  '- Recordings and transcripts go together. Owners and Admins see all; others need a role allowing it. "SDR" and "SDR Manager" templates exclude them.';
// Main's call recordings summary line, written from the same rule.
const RECORDINGS_MAIN =
  '- Owners and admins can always listen to call recordings; other users need a role that allows it (the "SDR" and "SDR Manager" templates exclude it) or communication sharing (never clients).';

test("Foreman#645's lines are refused", () => {
  assert.equal(wrongClaims(PORTAL, section(PORTAL, ...PORTAL_645)).length, 1);
  assert.equal(wrongClaims(ROLES, section(ROLES, ROLES_645)).length, 1);
  assert.equal(wrongClaims(ROLES, section(ROLES, ROLES_SECTION_645)).length, 1);
  assert.equal(
    wrongClaims(RECORDINGS, section(RECORDINGS, RECORDINGS_MAIN)).length,
    1
  );
  assert.deepEqual(keptSummary(PORTAL, `${PORTAL_645[0]} {${PORTAL}}`), []);
  assert.deepEqual(keptSummary(ROLES, `${ROLES_645} {${ROLES}}`), []);
  assert.deepEqual(
    keptSummary(RECORDINGS, `${RECORDINGS_MAIN} {${RECORDINGS}}`),
    []
  );
});

test("the Help Centre's wordings are kept", () => {
  for (const line of [
    '- Owners and Admins open the Client Portal at the workspace address + /client-portal; the sidebar "Client Portal" link is for Client users.',
    "- Owners and admins can preview it at the workspace address followed by /client-portal.",
    "- Owners and Admins preview the portal at your workspace address/client-portal.",
    "- The page lives at /dashboard/[organizationSlug]/client-portal.",
  ]) {
    assert.deepEqual(wrongClaims(PORTAL, section(PORTAL, line)), [], line);
    assert.equal(keptSummary(PORTAL, `${line} {${PORTAL}}`).length, 1, line);
  }
  for (const [slug, line] of [
    [
      ROLES,
      "- Owners and Admins see all recordings and transcripts; with Roles & Permissions on, others need a role that allows it.",
    ],
    [
      ROLES,
      "- Recordings and transcripts go together. Owners and Admins see all. With Roles & Permissions on, others need a role allowing it.",
    ],
    [
      RECORDINGS,
      "- If your workspace uses Roles & Permissions, other people need a role that lets them play that owner's recordings.",
    ],
    [
      ROLES,
      '- With Roles & Permissions on, a member\'s role sets which records they reach; records with no owner need "Workspace" reach.',
    ],
  ] as const) {
    assert.deepEqual(wrongClaims(slug, section(slug, line)), [], line);
    assert.equal(keptSummary(slug, `${line} {${slug}}`).length, 1, line);
  }
});

test("the Client Portal's Get here names the workspace address", () => {
  assert.match(correctionPath(PORTAL) ?? "", ADDRESS_PATH);
});
