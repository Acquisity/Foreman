import assert from "node:assert/strict";
import { test } from "node:test";
import { joinGuideLimits } from "./widget-guide-cache.js";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  checkSummary,
  correctionPath,
  summaryOutcome,
} from "./widget-guide-corrections.js";

const PORTAL = "client-portal";
const ROLES = "crm/access-and-roles";
const RECORDINGS = "crm/call-recordings-and-call-log";
const SUMMARY_REFUSED = /summary refused/u;

const summaryOf = (...who: string[]) => joinGuideLimits([{ cannot: [], who }]);

/** The summary lines citing `slug` that the corrections keep. */
const keptSummary = (slug: string, ...who: string[]) =>
  summaryOutcome(summaryOf(...who), [slug]).kept.get(slug)?.who ?? [];

// Foreman#645's lines at Acquisity fd07b404b534 (ENG-24687): a bare
// /client-portal, and a role for recordings with no Roles & Permissions.
const PORTAL_645 =
  '- Owners and Admins open the Client Portal at /client-portal; the left sidebar "Client Portal" link is for Client users.';
const ROLES_645 =
  '- Owners and Admins see all recordings and transcripts; others need a role that allows it. The "SDR" and "SDR Manager" templates exclude them.';
const ROLES_SECTION_645 =
  '- Recordings and transcripts go together. Owners and Admins see all; others need a role allowing it. "SDR" and "SDR Manager" templates exclude them.';
// Main's call recordings summary line, written from the same rule.
const RECORDINGS_MAIN =
  '- Owners and admins can always listen to call recordings; other users need a role that allows it (the "SDR" and "SDR Manager" templates exclude it) or communication sharing (never clients).';

// Written to the Help Centre at Acquisity fd07b404b534: client-portal ("The
// URL is your workspace address followed by /client-portal"), and
// crm/access-and-roles' Call Recordings and Transcripts.
const PORTAL_PREVIEW =
  "- Owners and Admins preview the Client Portal at the workspace address followed by /client-portal.";
const RECORDINGS_ACCESS =
  "- Owners and Admins see all recordings and transcripts. With Roles & Permissions on, others need a role that allows it. While communication sharing is on, anyone who can see the linked person or deal can play its recordings (never Clients).";

test("Foreman#645's lines are refused", () => {
  assert.equal(wrongClaims(PORTAL, section(PORTAL, PORTAL_645)).length, 1);
  assert.equal(wrongClaims(ROLES, section(ROLES, ROLES_645)).length, 1);
  assert.equal(wrongClaims(ROLES, section(ROLES, ROLES_SECTION_645)).length, 1);
  assert.equal(
    wrongClaims(RECORDINGS, section(RECORDINGS, RECORDINGS_MAIN)).length,
    1
  );
  assert.deepEqual(keptSummary(PORTAL, `${PORTAL_645} {${PORTAL}}`), []);
  assert.deepEqual(keptSummary(ROLES, `${ROLES_645} {${ROLES}}`), []);
  assert.deepEqual(
    keptSummary(RECORDINGS, `${RECORDINGS_MAIN} {${RECORDINGS}}`),
    []
  );
});

test("other bare paths and unconditioned roles are refused", () => {
  for (const line of [
    "- Owners and Admins preview it at the URL /client-portal.",
    "- Owners and Admins can open /client-portal in their workspace to preview it.",
    "- Owners and Admins in your workspace preview it at the URL /client-portal.",
  ]) {
    assert.equal(wrongClaims(PORTAL, section(PORTAL, line)).length, 1, line);
  }
  for (const line of [
    "- Members need a role that allows recordings.",
    "- Other users require a role that allows recordings.",
    "- Without Roles & Permissions, members need a role to play recordings.",
    "- When Roles & Permissions is off, others need a role to see recordings.",
    '- When "Roles & Permissions" is off, members need a role to play recordings.',
  ]) {
    assert.equal(wrongClaims(ROLES, section(ROLES, line)).length, 1, line);
  }
});

test("true wordings are kept", () => {
  for (const line of [
    PORTAL_PREVIEW,
    '- Owners and Admins open the Client Portal at the workspace address + /client-portal; the sidebar "Client Portal" link is for Client users.',
    "- Owners and Admins preview the portal at your workspace address/client-portal.",
    "- Owners and Admins preview it by adding /client-portal to the workspace URL.",
    "- Owners and Admins preview it at app.acquisity.ai/dashboard/<your workspace>/client-portal.",
    "- The page lives at /dashboard/[organizationSlug]/client-portal.",
    "- Clients who open a blocked page are redirected to /client-portal.",
  ]) {
    assert.deepEqual(wrongClaims(PORTAL, section(PORTAL, line)), [], line);
    assert.equal(keptSummary(PORTAL, `${line} {${PORTAL}}`).length, 1, line);
  }
  for (const [slug, line] of [
    [ROLES, RECORDINGS_ACCESS],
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

test("each article's section must keep its conditions", () => {
  assert.equal(
    missingFacts(PORTAL, section(PORTAL, "- Clients see the portal.")).filter(
      (pattern) => pattern.includes("client-portal")
    ).length,
    1
  );
  assert.equal(
    missingFacts(
      RECORDINGS,
      section(
        RECORDINGS,
        "- Owners and admins can always listen to recordings; with Roles & Permissions on, others need a role that allows it."
      )
    ).length,
    1
  );
  assert.deepEqual(
    missingFacts(RECORDINGS, section(RECORDINGS, RECORDINGS_ACCESS)),
    []
  );
  for (const line of [
    "- With Roles & Permissions on, others need a role to play recordings on a deal unless communication sharing is on.",
    "- With Roles & Permissions on, others need a role to see and play recordings on a deal unless communication sharing is on.",
    "- Without Roles & Permissions, members need a role to play recordings. While communication sharing is on, anyone who can see the linked person or deal can play its recordings.",
  ]) {
    assert.equal(
      missingFacts(RECORDINGS, section(RECORDINGS, line)).length,
      1,
      line
    );
  }
  assert.equal(
    missingFacts(PORTAL, section(PORTAL, PORTAL_PREVIEW)).filter((pattern) =>
      pattern.includes("client-portal")
    ).length,
    0
  );
});

test("a summary that lost the conditions asks again, and keeps the last try", () => {
  const other = "- Clients can't merge records. {crm/merge}";
  for (const [slug, wrong, right] of [
    [PORTAL, PORTAL_645, PORTAL_PREVIEW],
    [RECORDINGS, RECORDINGS_MAIN, RECORDINGS_ACCESS],
  ] as const) {
    const refused = summaryOf(`${wrong} {${slug}}`, other);
    assert.throws(() => checkSummary(refused, [slug], false), SUMMARY_REFUSED);
    assert.ok(checkSummary(refused, [slug], true).short.has(slug), slug);
    assert.deepEqual(
      checkSummary(summaryOf(`${right} {${slug}}`, other), [slug], false)
        .missing,
      [],
      slug
    );
  }
});

test("the Client Portal's Get here names the workspace address", () => {
  assert.equal(
    correctionPath(PORTAL),
    'In the left sidebar, click "Client Portal" (Owners and Admins: your workspace address followed by /client-portal)'
  );
});

// The Help Centre says others need a role for recordings only inside the
// workspace_rbac gate, and the sharing rule on every workspace (Acquisity
// 0607ac0b4d18, ENG-21549).
test("the recordings role rule goes on the Roles & Permissions part", () => {
  const part = `${RECORDINGS}@workspace_rbac`;
  const shared = `- While communication sharing is on, anyone who can see the linked person or deal can play its recordings, but never Clients. {${RECORDINGS}}`;
  const role = `- With Roles & Permissions on, others need a role that lets them play that owner's recordings. {${part}}`;
  assert.equal(
    summaryOutcome(summaryOf(shared), [RECORDINGS, part]).missing.length,
    1
  );
  assert.deepEqual(
    summaryOutcome(summaryOf(shared, role), [RECORDINGS, part]).missing,
    []
  );
});
