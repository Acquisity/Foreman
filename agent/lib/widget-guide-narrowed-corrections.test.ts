import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";
import {
  OFFER_READERS_ONLY,
  OWNER_COUNT_NARROWED,
} from "./widget-guide-narrowed-corrections.js";

const ROLE_FAQ =
  "workspace-settings/faq/members-roles/how-do-i-change-my-workspace-role-from-membereditor-to-owner";
const OFFER_FAQ =
  "offer-creator/faq/how-does-my-offer-connect-to-email-campaigns-and-the-ai";

/** Foreman#787's lines (Acquisity 127fac735740), word for word (ENG-25334). */
const PR_787_OWNER = `- A workspace always has one Owner. {${ROLE_FAQ}}`;
const PR_787_OFFER = `- Only the Cold Email Agent and the AI SDR read your offer from the Acquisity Brain. {${OFFER_FAQ}}`;
/** The role-change FAQ section on main since before Foreman#787. */
const MAIN_ROLE_SECTION =
  '- Always one Owner. Success shows "Member role updated."; else refresh, then ask support.';

const refused = (...cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

test("Foreman#787's one-Owner and only-two-agents summary lines are refused", () => {
  assert.deepEqual(refused(PR_787_OWNER, PR_787_OFFER), [
    PR_787_OWNER,
    PR_787_OFFER,
  ]);
});

test("a narrowed Owner count is refused on any page, section or summary", () => {
  assert.notDeepEqual(
    wrongClaims(ROLE_FAQ, section(ROLE_FAQ, MAIN_ROLE_SECTION)),
    []
  );
  const elsewhere = [
    "- A workspace has only one Owner. {workspace-settings/members}",
    "- Each workspace has exactly one owner. {account-settings}",
    "- A workspace can have just one Owner. {workspace-settings/members}",
  ];
  assert.deepEqual(refused(...elsewhere), elsewhere);
});

test("lines that keep the page's Owner rule pass", () => {
  const right = [
    "- A workspace must always have at least one Owner. {workspace-settings/members}",
    "- A sole Owner can't change their own role until someone else is made Owner. {workspace-settings/members}",
    "- Can't change your own role from Owner: you are the only Owner. Make another trusted person Owner first.",
    "- Every workspace where you're the only owner is deleted when you delete your account. {account-settings}",
    "- Only Owners grant Owner; Admins can't change Owners.",
    '- At least one Owner always. Success shows "Member role updated.".',
  ];
  for (const line of right) {
    assert.deepEqual(wrongClaims(ROLE_FAQ, section(ROLE_FAQ, line)), [], line);
  }
  assert.deepEqual(refused(...right), []);
});

test("the offer page's agents are never said to be the only ones reading the Brain", () => {
  for (const line of [
    "- Only the Cold Email Agent and AI SDR read the Acquisity Brain.",
    "- Your offer is read only by the Cold Email Agent and the AI SDR.",
    "- The Cold Email Agent and AI SDR are the only agents that read your offer.",
  ]) {
    assert.notDeepEqual(
      wrongClaims(OFFER_FAQ, section(OFFER_FAQ, line)),
      [],
      line
    );
  }
  for (const line of [
    '- Cold Email Agent and AI SDR read "What you sell" and "Who you sell to"; AI SDR also its knowledge base.',
    "- Not on its own: Cold Email Agent, AI SDR and Growth Plan Creator don't read the view-only results. The agents read the Brain, in workspaces with the Cold Email Agent, for everyone except Clients.",
    "- The Cold Email Agent, AI SDR and Growth Plan Creator don't read the view-only Offer Creator results.",
    "- Only plan text in the Brain is read; the AI SDR also reads its knowledge base.",
  ]) {
    assert.deepEqual(
      wrongClaims(OFFER_FAQ, section(OFFER_FAQ, line)),
      [],
      line
    );
  }
});

test("both articles' cache keys carry the new checks, so the next run redoes them", () => {
  assert.ok(
    correctionKeyInputs(ROLE_FAQ)[0]?.includes(
      JSON.stringify(String(OWNER_COUNT_NARROWED))
    )
  );
  assert.ok(
    correctionKeyInputs(OFFER_FAQ)[0]?.includes(
      JSON.stringify(String(OFFER_READERS_ONLY))
    )
  );
});
