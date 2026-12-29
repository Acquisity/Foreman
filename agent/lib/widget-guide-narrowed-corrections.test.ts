import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  correctionPath,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";
import {
  HIGH_VOLUME_TAB,
  MEETING_LINK_CRM,
  OFFER_READERS_ONLY,
  OWNER_COUNT_NARROWED,
} from "./widget-guide-narrowed-corrections.js";

const ROLE_FAQ =
  "workspace-settings/faq/members-roles/how-do-i-change-my-workspace-role-from-membereditor-to-owner";
const OFFER_FAQ =
  "offer-creator/faq/how-does-my-offer-connect-to-email-campaigns-and-the-ai";
const HIGH_VOLUME = "crm/high-volume-calling";
const MEETING_LINK_FAQ =
  "crm/faq/which-meeting-link-should-i-configure-mine-or-my-clients";
const LOGIN_FAQ =
  "workspace-settings/faq/members-roles/how-do-i-activate-my-main-business-email-for-login-allowed-emails";

/** Foreman#787's lines (Acquisity 127fac735740), word for word (ENG-25334). */
const PR_787_OWNER = `- A workspace always has one Owner. {${ROLE_FAQ}}`;
const PR_787_LOGIN = `- Changing a login email isn't self-service: ask for a person in the support chat with both addresses. {${LOGIN_FAQ}}`;
const PR_787_OFFER = `- Only the Cold Email Agent and the AI SDR read your offer from the Acquisity Brain. {${OFFER_FAQ}}`;
/** The login FAQ section on main and in Foreman#787. */
const MAIN_LOGIN_SECTION =
  '- Existing account: use "Log in". Changed email: ask for a person in the support chat with both addresses.';
/** The role-change FAQ section on main since before Foreman#787. */
const MAIN_ROLE_SECTION =
  '- Always one Owner. Success shows "Member role updated."; else refresh, then ask support.';

const refused = (...cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

test("Foreman#787's three summary lines are refused", () => {
  assert.deepEqual(refused(PR_787_LOGIN, PR_787_OWNER, PR_787_OFFER), [
    PR_787_LOGIN,
    PR_787_OWNER,
    PR_787_OFFER,
  ]);
});

/** Foreman#787's lines at ca0b83be (Acquisity f368caa915c0), word for word (ENG-25337). */
const PR_787_HIGH_VOLUME_TAB = `- Only owners and admins see the "High-volume calling" tab; for anyone else it does not show. {${HIGH_VOLUME}}`;
const PR_787_MEETING_LINK = `- The "Settings" > "Members" page is where an admin checks access when the CRM is missing; the handler chosen for "Who takes the calls" must be a member, invited via "Settings" > "Members". {${MEETING_LINK_FAQ}}`;

test("Foreman#787's High-volume calling tab and missing-CRM lines are refused", () => {
  assert.deepEqual(refused(PR_787_HIGH_VOLUME_TAB, PR_787_MEETING_LINK), [
    PR_787_HIGH_VOLUME_TAB,
    PR_787_MEETING_LINK,
  ]);
});

test("High-volume calling is a section on the Team calls tab, never a tab of its own", () => {
  for (const line of [
    "- No High-volume calling tab: only owners and admins see it.",
    '- Open the "High-volume calling" tab in "Settings" > "Phone & dialling".',
    "- Only owners and admins see the High-volume Calling tab.",
  ]) {
    assert.ok(
      wrongClaims(HIGH_VOLUME, section(HIGH_VOLUME, line)).some(
        (check) => String(check.pattern) === String(HIGH_VOLUME_TAB)
      ),
      line
    );
  }
  for (const line of [
    'Get here: "Settings" > "Phone & dialling" > "Team calls" tab > "High-volume calling" section at the bottom.',
    "- No High-volume calling section: only owners and admins see it.",
    '- Turn on the "High-volume calling" switch, then refresh the tab.',
    '- Only owners and admins see "High-volume calling" at the bottom of the "Team calls" tab. {crm/high-volume-calling}',
  ]) {
    assert.ok(
      !wrongClaims(HIGH_VOLUME, section(HIGH_VOLUME, line)).some(
        (check) => String(check.pattern) === String(HIGH_VOLUME_TAB)
      ),
      line
    );
  }
});

test("High-volume calling's Get here path always ends at the bottom of Team calls", () => {
  assert.equal(
    correctionPath(HIGH_VOLUME),
    '"Settings" > "Phone & dialling" > "Team calls" tab > "High-volume calling" section at the bottom'
  );
});

test("the meeting-link page adds no CRM check", () => {
  for (const line of [
    '- CRM missing: admin checks "Settings" > "Members".',
    "- If the CRM doesn't show, ask an admin to check your access.",
    '- If the crm is missing, ask an admin to check "Settings" > "Members".',
  ]) {
    assert.notDeepEqual(
      wrongClaims(MEETING_LINK_FAQ, section(MEETING_LINK_FAQ, line)),
      [],
      line
    );
  }
  for (const line of [
    'Get here: In "Settings", click "AI SDR Agent" and pick the "Call host".',
    '- Handler must be a member; invite via "Settings" > "Members".',
    '- Per campaign: open it, "Settings" tab > "Booking and replies" > "Who takes the calls".',
    "- Match handler, calendar and link to the same person.",
  ]) {
    assert.deepEqual(
      wrongClaims(MEETING_LINK_FAQ, section(MEETING_LINK_FAQ, line)),
      [],
      line
    );
  }
  assert.equal(
    refused(
      `- If the crm is missing, an admin checks "Settings" > "Members". {${MEETING_LINK_FAQ}}`
    ).length,
    1
  );
  assert.deepEqual(
    refused(
      `- The handler chosen as "Call host" must be a member; invite via "Settings" > "Members". {${MEETING_LINK_FAQ}}`
    ),
    []
  );
});

test("the login page's support step keeps its condition, and nothing says the email can't be changed", () => {
  for (const line of [
    MAIN_LOGIN_SECTION,
    "- You can't change your login email yourself; contact support.",
    "- A login email cannot be updated in the app.",
  ]) {
    assert.notDeepEqual(
      wrongClaims(LOGIN_FAQ, section(LOGIN_FAQ, line)),
      [],
      line
    );
  }
  for (const line of [
    '- Existing account: use "Log in". Changed your email recently and still can\'t get in: ask for a person in the support chat with both addresses.',
    "- If you changed your email recently, ask for a person in the support chat and include both the old and new email addresses.",
    "- Allowed Emails approval is no longer required. Sign up with your business email, or the exact invited address.",
    "- If you still cannot get in, check you use the email tied to your invite, purchase or workspace.",
  ]) {
    assert.deepEqual(
      wrongClaims(LOGIN_FAQ, section(LOGIN_FAQ, line)),
      [],
      line
    );
  }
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
    "- You must always have one owner. {workspace-settings/members}",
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
    "- Only one Owner can be the billing contact. {workspace-settings/billing}",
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
    "- Only those two read your offer from the Brain.",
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
    "- The Cold Email Agent and AI SDR read your offer only when connected.",
    "- The Cold Email Agent and AI SDR read your offer only in workspaces with the Cold Email Agent.",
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
  assert.ok(
    correctionKeyInputs(HIGH_VOLUME)[0]?.includes(
      JSON.stringify(String(HIGH_VOLUME_TAB))
    )
  );
  assert.ok(
    correctionKeyInputs(MEETING_LINK_FAQ)[0]?.includes(
      JSON.stringify(String(MEETING_LINK_CRM))
    )
  );
});

const SHORT_PROJECT =
  "workspace-settings/faq/billing-subscriptions/can-i-pay-monthly-for-a-short-project";

/** The page's own text at Acquisity dd76a654895f. */
const SHORT_PROJECT_SOURCE =
  "You can pay monthly, but there isn't a true \"one month and out\" option. A subscription stays active until you cancel it, and cancelling stops future charges but doesn't refund the current period.\n\nFor a short project, budget for at least one full billing period even if you finish early.\n\n| **Finish in 5 weeks, cancel in week 5** | Two months of subscription. The second bills as soon as month one ends. |";

test("a short project told to budget one period, not at least one, is refused (ENG-26047)", () => {
  const wrong = [
    // Foreman#888's line.
    '- No "one month and out". Cancelling stops future charges, no refund of the current period; budget a full period.',
    "- For a short project, budget one month.",
    "- Budget for a full billing cycle.",
  ];
  for (const line of wrong) {
    assert.equal(
      wrongClaims(SHORT_PROJECT, section(SHORT_PROJECT, line)).length,
      1,
      line
    );
  }
  const right = [
    SHORT_PROJECT_SOURCE,
    '- No "one month and out". Cancelling stops future charges, no refund of the current period; budget at least one full billing period.',
    "- Budget a minimum of one full period; a 5-week project pays two months.",
    '- There is no "one month and out" option; cancelling gives no refund of the current period.',
  ];
  for (const line of right) {
    assert.deepEqual(
      wrongClaims(SHORT_PROJECT, section(SHORT_PROJECT, line)),
      [],
      line
    );
  }
});

test("the short-project page keeps its minimum, and a summary line dropping it is refused", () => {
  assert.deepEqual(
    missingFacts(SHORT_PROJECT, section(SHORT_PROJECT, SHORT_PROJECT_SOURCE)),
    []
  );
  assert.equal(
    missingFacts(
      SHORT_PROJECT,
      section(
        SHORT_PROJECT,
        "- Cancelling gives no refund of the current period."
      )
    ).length,
    1
  );
  const wrong = `- Budget a full period for a short project. {${SHORT_PROJECT}}`;
  const right = `- Budget at least one full billing period for a short project. {${SHORT_PROJECT}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [wrong, right], who: [] }).refused,
    [wrong]
  );
  const [key] = correctionKeyInputs(SHORT_PROJECT);
  assert.ok(key?.includes("at least one full billing period"));
});
