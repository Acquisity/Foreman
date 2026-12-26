import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  correctionNotes,
  correctionPath,
  failedChecks,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const BOOKED =
  "dashboard/faq/why-does-the-dashboard-show-a-booked-call-but-my-inbox-does-not";
const HOME = "dashboard";
const BACK = "crm/faq/how-do-i-go-back-a-lead-in-the-power-dialer";
const PAYMENTS = "crm/payments";
const ROLES = "crm/access-and-roles";
const KB_FAQ =
  "ai-sdr/faq/inbox-replies/where-do-i-find-the-ai-sdr-knowledge-base-in-the-app";
const KB = "ai-sdr/knowledge-base";
const CONSULTANT =
  "ai-consultant/faq/what-can-the-ai-consultant-do-vs-what-should-i-ask-support";
const CANCEL =
  "workspace-settings/faq/billing-subscriptions/how-do-i-cancel-my-acquisity-workspace-and-stop-all-billing";
const TESTS = "cold-email-agent/deliverability/running-tests";
const TASKS = "crm/tasks-and-notes";
const DNS = "cold-email-agent/email-accounts/domain-provisioning";
const POWER_DIALLER = /"Power dialler"/u;
const PEOPLE_OR_DEALS = /"People" or "Deals"/u;
const CALLING_NOW = /Calling now/u;

// Wrong lines are Foreman#492's at f8f1c443 (ENG-22976), main's guide at
// 044f5022 where the same claim is already there, or the same claim reworded.
// Right lines are the Help Centre's own at Acquisity 8f6df8233648, #492's
// other lines for these articles, and main's.
const WRONG_SUMMARY = [
  `- "Calls booked" on Home excludes imported leads and non-campaign leads. {${BOOKED}}`,
  `- Imported leads don't count towards "Calls booked". {${BOOKED}}`,
  `- "Cash collected" on the dashboard shows "Not available" until Whop is connected or a payment is recorded. {${HOME}}`,
  `- Payments: no Stripe; "Reassign" and "Record a refund" don't work on link payments. {${PAYMENTS}}`,
  `- Reassign and refund recording aren't available for link payments. {${PAYMENTS}}`,
  `- Client users don't change deals they don't own, change others' tasks or files, merge, text in "Conversations", or use "Sequences" or "Scheduled". {${ROLES}}`,
  `- Only an owner or admin can edit the AI SDR knowledge base; others should ask an owner or admin to check the role in "Settings" > "Members". {${KB_FAQ}}`,
  `- Editing "Business notes" is owner/admin-only. {${KB_FAQ}}`,
  `- The knowledge base maxes out at about 6,000 characters. {${KB}}`,
  `- Chats aren't shared in the AI Consultant. {${CONSULTANT}}`,
  `- Cancelling the plan does not cancel email domains and inboxes; they must be cancelled separately. {${CANCEL}}`,
  `- Email domains and inboxes are not cancelled with the plan. {${CANCEL}}`,
  `- Test recipients are fixed: Google and Microsoft work addresses. {${TESTS}}`,
  `- You can't choose who receives a deliverability test. {${TESTS}}`,
  `- If enabled: "Schedule send" ("Send later"). {${TASKS}}`,
  `- Re-run the DNS check: "…" on the inbox row > "Check DNS". {${DNS}}`,
];

const RIGHT_SUMMARY = [
  `- "Calls booked" leaves out imported appointments and calls booked outside a cold email campaign. {${BOOKED}}`,
  `- Bookings from leads imported into a campaign count in "Calls booked". {${BOOKED}}`,
  `- Custom periods on the dashboard can't end after today and are limited to two years. {${HOME}}`,
  `- Only "Calls booked" and "Positive reply rate" have a detail view when clicked; the other two cards have none. {${HOME}}`,
  `- With CRM payments, "Cash collected" says "Not available" until Whop is connected or a payment is recorded. {${HOME}}`,
  `- "Cash collected" says "Not available" when your role doesn't include workspace cash. {${HOME}}`,
  `- Payments: Connect Whop is for owners and admins; members need "Record manual payment" to record a payment; owners and admins see fees and net; Clients see nothing. {${PAYMENTS}}`,
  `- Whop: "Disconnect Whop" stops unpaid links and new payments; recorded ones stay. {${PAYMENTS}}`,
  `- No payment link template use when "Show products when creating payment links" is on in "Rules". {${PAYMENTS}}`,
  `- Payments that came through a payment link can't be reassigned. "Record a refund" works on any payment. {${PAYMENTS}}`,
  `- Clients can't change a deal unless they own it or it has no owner, and can't change who owns a deal. {${ROLES}}`,
  `- Client users can't change deals they don't own unless the deal has no owner. {${ROLES}}`,
  `- Communication sharing settings are for Owners and Admins only, never Clients. {${ROLES}}`,
  `- Client login is blocked from the CRM "Sequences", "Scheduled" and Conversations texting. {${ROLES}}`,
  `- If you can't edit "Business notes", an owner or admin can check your role in "Settings" > "Members". {${KB_FAQ}}`,
  `- The Business notes have no revision history. {${KB_FAQ}}`,
  `- The knowledge base's recommended maximum is around 6,000 characters. {${KB}}`,
  `- There is one knowledge base per workspace; per-campaign labels ("## Campaign: [exact name]") are best-effort only. {${KB}}`,
  `- Standard AI Consultant modes only advise. {${CONSULTANT}}`,
  `- Support and the AI Consultant don't see each other's chats; chats aren't shared with support. {${CONSULTANT}}`,
  `- Only the Owner can click "Cancel subscription" at the bottom of "Settings" > "Billing". {${CANCEL}}`,
  `- Domains belong to one workspace each, while one plan can cover several workspaces. {${CANCEL}}`,
  `- Self-signed tools (n8n) bill separately and are not stopped by cancelling the plan. {${CANCEL}}`,
  `- Deleting the workspace does not cancel the plan if the plan is shared. {${CANCEL}}`,
  `- Domains and inboxes billed on their own aren't cancelled with the plan; cancel them in "Email domains and inboxes". {${CANCEL}}`,
  `- Weekly test recipients are fixed Google and Microsoft work addresses. {${TESTS}}`,
  `- Deliverability tests allow a maximum of 30 test emails per inbox daily and 10 one-off tests per 24 hours. {${TESTS}}`,
  `- "Schedule send" is open to everyone; scheduling texts needs phone calling. {${TASKS}}`,
  `- "Reconnect" on an "Error" inbox works for platform-managed inboxes only, and can take up to 48 hours. {${DNS}}`,
  `- "Check DNS" is in the "…" menu at the top of the inbox page, not the row's. {${DNS}}`,
];

test("Foreman#492's wrong lines are dropped and the right ones kept", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: WRONG_SUMMARY, who: RIGHT_SUMMARY }),
    { kept: { cannot: [], who: RIGHT_SUMMARY }, refused: WRONG_SUMMARY }
  );
});

const WRONG_SECTIONS: [string, string][] = [
  [
    BOOKED,
    '- "Calls booked": campaign leads, first booked in chosen period, once per campaign; still scheduled (completed counts); not imported or non-campaign.',
  ],
  [
    PAYMENTS,
    '- "Record payment", "Deal", "Amount", "Currency", "Paid by"; optional "Product", "Note". No money moves. "Record a refund", "Reassign" (not link payments).',
  ],
  [
    ROLES,
    '- Client can\'t: change deals they don\'t own, change others\' tasks or files, merge, text in "Conversations", or use "Sequences" or "Scheduled".',
  ],
  [KB, "- About 1,500-3,500 characters, max about 6,000."],
  [CONSULTANT, "- Chats aren't shared."],
  [
    TASKS,
    '- "Note" on a record; "Notes" page: "New note", "Cards"/"List".\n- If enabled: "Schedule send" ("Send later"); "Scheduled".',
  ],
  [
    DNS,
    '- Check: "…" on row > "Open details" > "Health" tab > "Domain setup" card (Pass, Not passing, Could not check: SPF, DKIM, DMARC, MX). Re-run: "…" > "Check DNS".',
  ],
];

test("a section carrying the wrong claim is refused", () => {
  for (const [slug, line] of WRONG_SECTIONS) {
    assert.equal(wrongClaims(slug, section(slug, line)).length, 1, line);
  }
});

const RIGHT_SECTIONS: [string, string[]][] = [
  // Main's section, and the article's own words.
  [
    BOOKED,
    [
      "- Home: campaign leads first booked in the chosen period, once per lead per campaign, still scheduled only; imported and non-campaign calls excluded; completed calls count.",
      "- Only bookings that are still scheduled. Cancelled and declined ones drop out, and imported appointments are left out. A call that has already taken place still counts.",
      "- Calls booked outside a cold email campaign, for example a call you added for a contact who never got a campaign email, don't count on the card.",
    ],
  ],
  // #492's section.
  [
    HOME,
    [
      '- Cards, every view: "Cash collected": with CRM payments, Whop or hand-recorded payments minus refunds (USD); else won CRM deal value. "Not available" until Whop connected or payment recorded.',
      '- "Open pipeline": open deals now, ignores period.',
      '- Periods: "7d", "30d" (default), "90d", "All time", "Custom" > "Apply" (end not after today, max two years).',
      '- No email sent: getting started card ("Get inboxes", "Launch a campaign", "Turn on the AI SDR", "Connect your calendar").',
    ],
  ],
  [
    PAYMENTS,
    [
      '- No Stripe. Payments count to deal owner. "Payments" missing: ask support chat.',
      '- "Record payment", "Deal", "Amount", "Currency", "Paid by". No money moves. "Record a refund" on any payment; "Reassign" (not link payments).',
      "- To log a refund you gave outside Acquisity, open the payment's three-dot menu and click Record a refund. It comes off the deal and the owner's cash. To move a manual payment to another deal, click Reassign in the same menu. Payments that came through a payment link can't be reassigned.",
    ],
  ],
  [
    ROLES,
    [
      "- By default, Owner and Admin do everything. Members see and change every record. Clients can't change others' deals, tasks or files, merge, text, or use Sequences.",
      "- Change a deal unless they own it or it has no owner, and change who owns a deal.",
      "- Client can't: change deals they don't own (unowned ones are fine) or a deal's owner.",
      // The facts ENG-24677 requires, in the Help Centre's words.
      "- Owners and Admins always have full access, whatever their roles say. Clients can't change a task unless they created it or it is assigned to them, and can't reassign a task they didn't create.",
      // The recordings facts ENG-24687 requires, in the Help Centre's words.
      "- Owners and Admins see all recordings and transcripts. With Roles & Permissions on, others need a role that allows it. While communication sharing is on, anyone who can see the linked person or deal can play its recordings.",
    ],
  ],
  [
    KB_FAQ,
    [
      '- "What it knows" > "Business notes" row > "Edit". Type in "What it should know about your business", then "Save" or "Cancel".',
      '- Can\'t edit? Ask an owner or admin to check your role in "Settings" > "Members".',
      "- Editing depends on your workspace permissions. If you cannot find the section or cannot save changes, ask an owner/admin to check your role under Settings → Members.",
    ],
  ],
  [
    KB,
    [
      "- About 1,500-3,500 characters; recommended maximum around 6,000.",
      "- If you are past the recommended maximum, trim repeated claims.",
      // Main's prompt line at ddbe1829 with the page's ceiling added (ENG-25421).
      "- It also gives a prompt to paste into Claude or ChatGPT that asks at most two rounds of questions and writes the Knowledge Base under about 3,500 characters, never exceeding about 6,000.",
      "- Replies from a Gmail or Outlook mailbox you connected yourself aren't read for suggestions.",
      '- "Teach it something new" saves one sentence to your Brain; the AI SDR follows it from its next reply.',
      "- If you changed that part in Brain yourself, Brain keeps your version and offers the new text for you to accept.",
    ],
  ],
  [
    CONSULTANT,
    [
      '- "How should I..." goes to the AI Consultant; broken or billing goes to "Feedback".',
      "- The AI Consultant does not see your support conversations, and people in support do not see your AI Consultant conversations.",
      "- Support and the AI Consultant don't share chats.",
    ],
  ],
  // #492's section, main's, and the article's own words.
  [
    CANCEL,
    [
      "Cancel plan and domains separately.",
      '- "Cancel subscription" at page bottom (Owner only).',
      '- "Email domains and inboxes": "Cancel all domains and inboxes", or "⋯" per domain.',
      "- Owner can delete the workspace: cancels domains, inboxes, phone numbers, and plan unless shared.",
      "- Check every workspace. Data kept; the plan works to period end; deletion unavailable. n8n bills separately.",
      "Your plan and your email domains are billed separately, so cancel both in Settings → Billing.",
      "- Email domains and inboxes billed with your plan are cancelled, and billing for them stops.",
    ],
  ],
  [
    TESTS,
    [
      '- "Test settings": "Test name" (80 characters), "Days", "Start time" (07:00 to 16:00), "Time zone", "Test is on", "Who sends it", "Sending pace". Recipients fixed: Google and Microsoft work addresses. "Save changes".',
      "- The weekly test always goes to work email addresses at Google and Microsoft. You can't change who receives it.",
      '- One-off: "Test inboxes" lists work and personal addresses at Google and Microsoft, all ticked.',
    ],
  ],
  [
    TASKS,
    [
      '- "Schedule send" ("Send later" in some boxes) on a record or in "Conversations"; "Scheduled" until sent. Texts too where phone calling is on.',
      "- Scheduled messages show on the person's record marked Scheduled until they go out.",
      "- Texts can be scheduled the same way as emails, if phone calling is on.",
      // The three rewrites the widget-guide runs refused from 18 Dec 2026 (ENG-25085).
      '- Everyone can schedule an email. Write it, for example from the person\'s record, and click "Schedule send" ("Send later" in some text boxes). Pick a date and time, or send at the person\'s local time. Scheduled messages show on the record marked "Scheduled" until sent. Where "Conversations" is turned on, you can also schedule from there.\n- Texts can be scheduled the same way, only on workspaces with phone calling turned on.',
      '- Where "Conversations" is turned on, you can also schedule a message from there.',
      '- Where turned on, your tasks due today show on "My Day", and you can also schedule a message from "Conversations".',
    ],
  ],
  [
    DNS,
    [
      '- Check: "…" on row > "Open details" > "Health" tab > "Domain setup" card. Re-run: "…" at the top of the inbox page > "Check DNS".',
      "- To run the check again, click … at the top of the inbox page and choose Check DNS; it takes a few seconds.",
      '- Inbox page: "…" > "Check DNS".',
    ],
  ],
];

test("the Help Centre's own lines and the last good sections pass", () => {
  for (const [slug, lines] of RIGHT_SECTIONS) {
    assert.deepEqual(sectionProblems(slug, section(slug, ...lines)), [], slug);
  }
});

test("the Power Dialer article is sent to a saved view, not Calling now", () => {
  const path = correctionPath(BACK) ?? "";
  assert.match(path, POWER_DIALLER);
  assert.match(path, PEOPLE_OR_DEALS);
  assert.doesNotMatch(path, CALLING_NOW);
});

test("each corrected article tells the model what it misread", () => {
  for (const slug of [
    BOOKED,
    HOME,
    PAYMENTS,
    ROLES,
    KB_FAQ,
    KB,
    CONSULTANT,
    CANCEL,
    TESTS,
    TASKS,
    DNS,
  ]) {
    assert.equal(correctionNotes(slug).length, 1, slug);
  }
});

const PAUSING_FAQ =
  "workspace-settings/faq/billing-subscriptions/does-pausing-a-campaign-stop-billing";

// True rewordings the round-1 review found refused, most of them in the
// wording each correction's note asks for (ENG-22976).
const REWORDED: [string, string][] = [
  [DNS, '- Re-run: "…" > "Check DNS" at the top of the inbox page.'],
  [DNS, '- Re-run: "…" > "Check DNS" (top of the inbox page).'],
  [ROLES, "- Clients can't reassign deals they own."],
  [ROLES, "- Clients can't change the owner of deals they own."],
  [ROLES, "- Clients can change deals they own."],
  [
    ROLES,
    "- Clients can change deals they own. They can also change deals with no owner.",
  ],
  [KB, "- There is no hard limit of 6,000 characters."],
  [CONSULTANT, "- Chats aren't shared by default."],
  [TASKS, '- "Schedule send" when you open an email on a record.'],
  [TASKS, '- "Schedule send" where you write an email on a record.'],
  [
    KB_FAQ,
    '- Only an owner or admin can change your role in "Settings" > "Members".',
  ],
  [KB_FAQ, "- Only owners/admins can update roles under Members."],
  [TESTS, "- You can't choose recipients for the test that runs every week."],
  [CANCEL, "- Domains bought on their own aren't cancelled with the plan."],
  [
    BOOKED,
    "- Excludes imported and non-campaign calls; completed calls count.",
  ],
];

test("true rewordings of the corrected facts pass", () => {
  for (const [slug, line] of REWORDED) {
    assert.deepEqual(wrongClaims(slug, section(slug, line)), [], line);
    const cited = `${line} {${slug}}`;
    assert.deepEqual(
      refuseSummaryLines({ cannot: [cited], who: [] }).refused,
      [],
      line
    );
  }
});

// Foreman#597's two lines at 1b8192ee (ENG-24525), then rewordings: the page
// never names "Chat sharing", which shows only with the Acquisity Agent.
const CHAT_SHARING_LINES = [
  '- Chats can be shared with your team: an Owner or Admin switches "Chat sharing" to "Shared with your team".',
  '- Support and the AI Consultant can\'t see each other\'s chats; paste text into support chat. Chats can be shared with your team: an Owner or Admin switches "Chat sharing" to "Shared with your team".',
  '- Chats are personal until an Owner or Admin turns on "Shared with your team".',
  "- An Owner or Admin can share chats with the team.",
  "- Chats are not shared with the team unless an Owner or Admin turns on sharing.",
  "- An Owner or Admin can turn on chat sharing in Settings.",
  "- To let your team see your chats, turn on sharing.",
  "- An Owner or Admin can share chats with teammates.",
  "- Chats can be shared with the whole workspace.",
  "- Support can't see your chats, but an Owner can share chats with teammates.",
  "- An Owner can share chats with teammates",
  "- No chat sharing by default.",
];

const SUPPORT_TEAM_LINES = [
  "- Support and the AI Consultant don't share chats, so paste the text for the support team.",
  "- AI Consultant chats aren't shared with the support team; paste text into support chat.",
  "- To share an AI Consultant chat with the support team, paste it into the support chat.",
  "- The AI Consultant doesn't share your chats with the support team.",
];

test("a line about the support team not seeing chats passes", () => {
  for (const line of SUPPORT_TEAM_LINES) {
    assert.deepEqual(
      failedChecks(CONSULTANT, section(CONSULTANT, line)),
      [],
      line
    );
    const cited = `${line} {${CONSULTANT}}`;
    assert.deepEqual(
      refuseSummaryLines({ cannot: [cited], who: [] }).refused,
      [],
      line
    );
  }
});

test("a line sending the customer to Chat sharing is refused in the section and the summary", () => {
  for (const line of CHAT_SHARING_LINES) {
    assert.notEqual(
      wrongClaims(CONSULTANT, section(CONSULTANT, line)).length,
      0,
      line
    );
    const cited = `${line} {${CONSULTANT}}`;
    assert.deepEqual(
      refuseSummaryLines({ cannot: [], who: [cited] }).refused,
      [cited],
      line
    );
  }
});

test("the Agent's Chats section keeps its scoped Chat sharing line", () => {
  const CHATS = "ai-consultant/acquisity-agent/chats";
  const line =
    '- An Owner or Admin can switch "Chat sharing" to "Shared with your team" in "Settings" > "General", under "Workspace". Then everyone sees the team\'s chats.';
  assert.deepEqual(wrongClaims(CHATS, section(CHATS, line)), []);
});

test("rewordings of the wrong claims are still refused", () => {
  for (const [slug, line] of [
    [ROLES, "- Clients can only change deals they own."],
    [ROLES, "- Clients can change only deals they own."],
    [KB, "- The knowledge base is limited to 6,000 characters."],
    [CONSULTANT, "- No chat sharing."],
    [TASKS, '- "Schedule send" only where it is turned on.'],
    [
      TASKS,
      '- "Schedule send" only where enabled, on a record or in "Conversations".',
    ],
    [
      TASKS,
      "- Schedule send is only available where enabled, and also in Conversations.",
    ],
    [
      TASKS,
      "- Email scheduling is only available if enabled, also from Conversations.",
    ],
    [TASKS, '- Schedule send only works where "Conversations" is turned on.'],
    [
      TASKS,
      '- "Schedule send" only where enabled. Where "Conversations" is turned on, you can also schedule from there.',
    ],
    [KB_FAQ, "- Only admins can edit the knowledge base."],
    [BOOKED, "- Excludes imported leads and non-campaign calls."],
    [
      CANCEL,
      "- Cancelling the plan doesn't cancel domains, which are billed separately.",
    ],
    [DNS, '- Re-run: "…" on the row > "Check DNS".'],
  ] as const) {
    assert.notEqual(wrongClaims(slug, section(slug, line)).length, 0, line);
  }
});

test("the older domain-cancel correction takes the shared billed-on-their-own wording", () => {
  assert.deepEqual(
    sectionProblems(
      PAUSING_FAQ,
      section(
        PAUSING_FAQ,
        '- Cancelling your plan cancels domains billed with your plan; domains bought on their own are cancelled in "Email domains and inboxes".'
      )
    ),
    []
  );
  assert.equal(
    sectionProblems(
      PAUSING_FAQ,
      section(
        PAUSING_FAQ,
        '- Cancelling your plan cancels domains billed with your plan; domains bought on their own are cancelled in "Email domains and inboxes".',
        "- Cancelling the plan doesn't cancel your domains."
      )
    ).length,
    1
  );
});

// The run at Acquisity 8c8999febd6f refused the first line, true facts and all.
test("a chat's rename and delete needing no confirmation passes, tying them to confirming doesn't", () => {
  const CHATS = "ai-consultant/acquisity-agent/chats";
  const { refused } = refuseSummaryLines({
    cannot: [
      `- A chat's rename and delete need no confirmation, and only the starter can do them; chats are "Personal" by default, so Owners and Admins can't open another person's chat. {${CHATS}}`,
      `- Only the person who started a chat can rename or delete it. {${CHATS}}`,
      `- Renaming or deleting a chat does not need confirmation. {${CHATS}}`,
      `- Only the chat's starter can rename or delete it, and only the requester can confirm. {${CHATS}}`,
      `- Deleting a chat requires confirmation from its starter. {${CHATS}}`,
    ],
    who: [],
  });
  assert.deepEqual(refused, [
    `- Only the chat's starter can rename or delete it, and only the requester can confirm. {${CHATS}}`,
    `- Deleting a chat requires confirmation from its starter. {${CHATS}}`,
  ]);
});
