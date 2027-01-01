import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import {
  correctionKeyInputs,
  failedChecks,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const CHATS = "ai-consultant/acquisity-agent/chats";
const IMPORTING = "crm/importing";
const MY_DAY = "crm/my-day";
const NUMBERS = "crm/phone-numbers";
const OWN_NUMBER = "crm/calling-from-your-own-number";
const SEVERAL = "crm/calling-several-people-at-once";
const HIGH_VOLUME = "crm/high-volume-calling";
const REUPLOAD =
  "cold-email-agent/faq/lead-search/why-cant-i-re-upload-leads-that-were-in-a-deleted-campaign";
const BOOKED =
  "ai-sdr/faq/inbox-replies/how-do-i-manually-mark-a-call-as-booked";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

const refusedLines = (cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

// Wrong lines are main's guide at Acquisity 99d1a7abf50a (ENG-23032).
test("a summary line saying automatic numbers are US only is refused", () => {
  const wrong = [
    `- Automatic numbers and the area code search for requesting a number are US only. {${NUMBERS}}`,
    `- Automatic numbers are only available in the United States. {${NUMBERS}}`,
    `- Automatic numbers work only in the US. {${NUMBERS}}`,
    `- Automatic numbers are limited to the US. {${NUMBERS}}`,
  ];
  const right = [
    `- New numbers can only be bought in the United States; elsewhere a spare number is reused. {${NUMBERS}}`,
    `- "Automatic numbers" card: spare number (unused 30 days) first, else buys (US only). {${NUMBERS}}`,
    `- Automatic numbers reuse a spare number first, and buying a new one is US only. {${NUMBERS}}`,
    `- Automatic numbers reuse spare numbers outside the US, but new purchases are US only. {${NUMBERS}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

test("a line saying only admins give out numbers is refused", () => {
  const wrong = [
    `- Admins assign numbers through the "Numbers" tab > "Assign member". {${OWN_NUMBER}}`,
    `- Admins: "Numbers" tab > "Assign member". {${OWN_NUMBER}}`,
  ];
  const right = [
    `- Owners and admins assign numbers: "Assign member", "Reassign member" or "Hand over". {${OWN_NUMBER}}`,
    `- Owners/admins give a rep a number on the "Numbers" tab. {${OWN_NUMBER}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
  for (const line of wrong) {
    assert.notDeepEqual(
      sectionProblems(OWN_NUMBER, section(OWN_NUMBER, line)),
      []
    );
  }
});

test("the chats section must say Owners and Admins can't open a personal chat", () => {
  const thin = section(
    CHATS,
    '- Default "Personal"; Owner/Admin: "Settings" > "General" > "Chat sharing" > "Shared with your team".'
  );
  const full = section(
    CHATS,
    '- Chats are "Personal" by default: only the starter can open one, and Owners and Admins can\'t open it either.'
  );
  const otherSubject = section(
    CHATS,
    '- Default "Personal"; Owner/Admin: "Settings" > "General" > "Chat sharing" > "Shared with your team"; Members can\'t change it.',
    '- Owners and Admins can switch "Chat sharing"; Members cannot.'
  );
  assert.equal(sectionProblems(CHATS, thin).length, 1);
  assert.equal(sectionProblems(CHATS, otherSubject).length, 1);
  assert.deepEqual(sectionProblems(CHATS, full), []);
});

test("the facts the guide never kept are required", () => {
  assert.equal(
    sectionProblems(
      MY_DAY,
      section(MY_DAY, '- "Add task"; "Today" follows your time zone.')
    ).length,
    1
  );
  assert.deepEqual(
    sectionProblems(
      MY_DAY,
      section(
        MY_DAY,
        '- "Add task"; "Today" follows your time zone; "Action queue": priority follow-ups.'
      )
    ),
    []
  );
  assert.equal(
    sectionProblems(
      IMPORTING,
      section(IMPORTING, '- Deals: "Pipeline" and "Stage" columns.')
    ).length,
    1
  );
  assert.deepEqual(
    sectionProblems(
      IMPORTING,
      section(
        IMPORTING,
        '- Deals: one pipeline, or "Pipeline" and "Stage" columns. Missing pipelines and stages are added, so check the spelling: "Proposall" adds a second stage.'
      )
    ),
    []
  );
  assert.equal(
    sectionProblems(
      OWN_NUMBER,
      section(
        OWN_NUMBER,
        '- Owners and admins assign numbers: "Assign member".'
      )
    ).length,
    2
  );
});

test("the leaked review-note line about the second-person message is refused", () => {
  const leaked = `- Owners and admins can change "Message when a second person answers" under "Settings" > "Phone" > "Calling"; the guide's review note says to tell others to ask an owner or an admin, because only they can see and change it. {${SEVERAL}}`;
  const plain = `- Owners and admins see "Message when a second person answers"; nobody can change it. {${SEVERAL}}`;
  assert.deepEqual(refusedLines([leaked, plain]), [leaked]);
});

// Main's section and summary line are at Acquisity 99d1a7abf50a; the "can use"
// line is Foreman#382's at 008684b409b6 (ENG-21400). The Help Centre dropped
// the not-for-sale row by Acquisity 15bb766cdc34 (ENG-25111).
test("the High-volume Calling section says who sees and adds it, and every blocker", () => {
  const main = section(
    HIGH_VOLUME,
    'Get here: "Settings" > "Phone & dialling" > "Numbers" > "High-volume calling" (owners/admins only).',
    'Turn on: fix "Before you can add it" items ("Signed calls"), click "Add High-volume calling"; "On" after minutes. Flat fee. Only Acquisity grants "On, at no cost".'
  );
  const full = section(
    HIGH_VOLUME,
    'Get here: "Settings" > "Phone & dialling" > "Team calls" > "High-volume calling" (owners/admins only).',
    '1. Click your workspace name, then "Settings". Click "Phone & dialling", open the "Team calls" tab, then scroll to "High-volume calling".',
    "- Only owners and admins see it and can add it; reps' new calls spread across their numbers.",
    '- "Before you can add it" lists what is missing: "The CRM is off", "Billed through a partner", "Shared billing account", "Numbers not on your own phone account", "Signed calls not approved".'
  );
  const otherAdd = section(
    HIGH_VOLUME,
    '- Owners and admins give numbers via "Add extra number".',
    '- "Before you can add it": "The CRM is off", "Billed through a partner", "Shared billing account", "Numbers not on your own phone account", "Signed calls not approved".'
  );
  const buttons = [
    '- Owners and admins use "Add numbers" to buy up to 50 numbers.',
    "- Only owners and admins can use the switch to add High-volume calling; reps' new calls use it.",
    "- Only owners and admins can use this switch to add High-volume calling; reps' new calls use it.",
    '- Only owners and admins can use "High-volume calling" switch to add it.',
    "- Owners and admins use High-volume calling; reps use it too.",
  ];
  assert.equal(sectionProblems(HIGH_VOLUME, main).length, 7);
  assert.equal(sectionProblems(HIGH_VOLUME, otherAdd).length, 3);
  assert.deepEqual(sectionProblems(HIGH_VOLUME, full), []);
  assert.deepEqual(
    sectionProblems(HIGH_VOLUME, [full, ...buttons].join("\n")),
    []
  );

  const wrong = [
    `- Only owners and admins can use High-volume calling. {${HIGH_VOLUME}}`,
    `- Only Owners/Admins can use "High-volume calling". {${HIGH_VOLUME}}`,
    `- Owners and admins only can use it. {${HIGH_VOLUME}}`,
  ];
  const right = [
    `- Only Owners and Admins see "High-volume calling" under "Settings" > "Phone & dialling" > "Numbers". {${HIGH_VOLUME}}`,
    `- Only owners and admins can add High-volume calling; reps' calls use it. {${HIGH_VOLUME}}`,
    ...buttons.map((line) => `${line} {${HIGH_VOLUME}}`),
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
  for (const line of wrong) {
    assert.notDeepEqual(sectionProblems(HIGH_VOLUME, `${full}\n${line}`), []);
  }
});

// The wrong line is Foreman#518's at 69d317b3 (guide line 1437); the rest
// reword it. Right lines follow the article at Acquisity a31316a51702, whose
// two rules are separate sections (ENG-24343).
test("a summary line tying the re-upload box to leads in another campaign is refused", () => {
  const wrong = [
    `- Leads can't be re-uploaded if they are in any other existing campaign or already emailed, unless "Include leads already emailed in previous campaigns" is ticked; that option is not shown for AI Agent approval uploads. {${REUPLOAD}}`,
    `- Leads in another campaign or already emailed are skipped unless you tick "Include leads already emailed in previous campaigns". {${REUPLOAD}}`,
    `- To re-upload leads still in another campaign, tick "Include leads already emailed in previous campaigns". {${REUPLOAD}}`,
    `- Leads in other campaigns are not re-uploaded unless "Include leads already emailed in previous campaigns" is ticked. {${REUPLOAD}}`,
    `- Leads in another campaign are skipped unless you delete them from it or tick "Include leads already emailed in previous campaigns". {${REUPLOAD}}`,
    `- Leads in another campaign can only be re-uploaded if you tick "Include leads already emailed in previous campaigns". {${REUPLOAD}}`,
  ];
  const right = [
    `- Leads in any other existing campaign are skipped until you delete them from that campaign; "Include leads already emailed in previous campaigns" brings back only leads already emailed. {${REUPLOAD}}`,
    `- Leads in another campaign must be deleted from it before a re-upload, even with "Include leads already emailed in previous campaigns" ticked. {${REUPLOAD}}`,
    `- Already-emailed leads are skipped unless "Include leads already emailed in previous campaigns" is ticked; the option is not shown for AI Agent approval uploads. {${REUPLOAD}}`,
    `- "Include leads already emailed in previous campaigns" does not bring back leads still in another campaign. {${REUPLOAD}}`,
    `- Leads in another active campaign are skipped when reusing an exported list. {${REUPLOAD}}`,
    `- Leads in another existing campaign are always skipped, and "Include leads already emailed in previous campaigns" only restores already-emailed leads. {${REUPLOAD}}`,
    `- Leads still in another campaign are skipped, and "Include leads already emailed in previous campaigns" brings back only already-emailed ones. {${REUPLOAD}}`,
    `- Leads in other campaigns must be deleted from them first, and "Include leads already emailed in previous campaigns" is for leads already emailed. {${REUPLOAD}}`,
    `- Leads still in another campaign are skipped, and "Include leads already emailed in previous campaigns" brings back only leads already emailed. {${REUPLOAD}}`,
    `- "Include leads already emailed in previous campaigns" does not let you re-upload leads still in another campaign. {${REUPLOAD}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

// Foreman#518's re-upload section lines and the article's own sentences at
// Acquisity a31316a51702, each cited as a summary line: none is refused.
test("the re-upload article's own lines pass as summary lines", () => {
  const lines = [
    "Leads are skipped if in any other existing campaign (paused, draft, completed too) or already emailed. The message says which.",
    'Other campaign: open its "Leads" tab, select leads, "Delete Selected", re-upload. Don\'t delete the campaign. If it already emailed them, they\'re skipped as already emailed.',
    'Already emailed: on "Confirm import" tick "Include leads already emailed in previous campaigns", then "Start import". Unticked each time; not shown for AI Agent approval uploads.',
    "A lead is flagged as a duplicate if it's in any other campaign that still exists in your workspace, whatever that campaign's status.",
    "To re-upload them, open the other campaign, go to its Leads tab, select the leads, and click Delete Selected. Then re-upload.",
    "To add them anyway, upload your CSV as usual. On the Confirm import step, tick Include leads already emailed in previous campaigns, then click Start import.",
  ].map((line) => `- ${line} {${REUPLOAD}}`);
  assert.deepEqual(refusedLines(lines), []);
});

// ENG-23811 let people set the stage while the AI SDR is off, and the article
// at Acquisity a31316a51702 dropped the "Turn off AI SDR" again step; this
// correction had kept requiring it (Foreman#518's guide line 4561). It now
// says so in its note only: a reject also refused right lines such as "without
// clicking Turn off AI SDR again", which would stop a regeneration.
test("the call-booked section no longer needs Turn off AI SDR again", () => {
  const today = section(
    BOOKED,
    "- Works on a thread you took over too, while the AI SDR is off for it. You don't need to turn the AI SDR back on first.",
    '- Lead is on your "Do not contact" list: leave the contact on the list unless you added them by mistake (it\'s a real opt-out).'
  );
  assert.deepEqual(sectionProblems(BOOKED, today), []);
  for (const line of [
    '- You do not need to click "Turn off AI SDR" again after setting "Meeting booked".',
    '- Set "Meeting booked" without clicking "Turn off AI SDR" again.',
  ]) {
    assert.deepEqual(sectionProblems(BOOKED, `${today}\n${line}`), []);
  }
});

const SUPPORT = "support";
const NO_BUBBLE = "support/faq/i-cant-see-the-support-chat-widget";

// Wrong lines are main's guide at Acquisity 2cbd7fee8a01 and Foreman#573's at
// Acquisity 14e7e23fe84e (ENG-22187).
test("a support summary line saying only the bubble sends bug reports needs the support chat", () => {
  const wrong = [
    `- Only the "I found a bug" flow in the chat bubble files a bug report; describing a bug any other way does not file one. {${SUPPORT}}`,
    `- Only the "I found a bug" flow in the chat bubble files a bug report. {${SUPPORT}}`,
  ];
  const right = [
    `- In the support chat, only "I found a bug" sends a bug report; a bug typed into the chat gets an answer but no report. {${SUPPORT}}`,
    `- Only "I found a bug" files a bug report from the support chat. {${SUPPORT}}`,
    `- Owners and admins who tap "I'd like a refund" send date, amount and purpose in one message; other roles are asked which charge. {${SUPPORT}}`,
    `- Only owners and admins can ask for a refund; anyone can send a bug report with "I found a bug". {${SUPPORT}}`,
    `- You can type a message instead; the chat answers it as usual, but in the support chat only "I found a bug" sends it to the team as a bug report. {${SUPPORT}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

test("the support section can't put Feedback in the sidebar or say the AI answers, so ask for a person", () => {
  for (const line of [
    `- Clients don't see "Feedback" in the sidebar. {${SUPPORT}}`,
    "- Chat: describe the problem. The AI answers, so ask for a person.",
  ]) {
    assert.notDeepEqual(
      sectionProblems(SUPPORT, section(SUPPORT, line)),
      [],
      line
    );
  }
  for (const line of [
    "- The support chat answers; you don't need to ask for a person.",
    "- You don't have to ask for a person, but you can.",
    "- No need to ask for a person; the support chat answers.",
    "- To reach a person, you need to ask for a person in the chat.",
    "- The support chat answers. To reach a person, ask for one.",
    "- You need to ask for a person to reach a human.",
    "- If you want a human reply, you need to ask for a person.",
  ]) {
    assert.deepEqual(
      failedChecks(SUPPORT, section(SUPPORT, line)).filter(
        (check) => check.kind === "claim"
      ),
      [],
      line
    );
  }
  assert.deepEqual(
    refusedLines([
      `- Clients don't see "Feedback" in the account menu. {${SUPPORT}}`,
    ]),
    []
  );
});

test("the support section keeps the back arrow, its slow-page verbs and the bug report's scope", () => {
  const thin = section(
    SUPPORT,
    'Get here: Click your name at sidebar bottom, then "Feedback", or chat bubble. Clients don\'t see "Feedback".',
    '- Bug: bubble, "I found a bug", "Record my screen", paste screenshot, or "I can\'t record right now". Only this files a bug report.',
    "- Slow: refresh, check internet, close tabs/extensions, other browser."
  );
  assert.equal(sectionProblems(SUPPORT, thin).length, 5);
  const full = section(
    SUPPORT,
    'Get here: Click your name at the bottom of the sidebar, then "Feedback", or the chat bubble (lower right). Clients don\'t see "Feedback".',
    "- Chat: describe the problem. The support chat answers; to reach a person, ask for one.",
    '- Bug: bubble, "I found a bug" (back arrow first if a chat is open), then "Record my screen", paste a screenshot, or "I can\'t record right now". In the support chat only this sends a bug report.',
    "- Slow: refresh, check internet, close tabs, disable extensions, try another browser.",
    "- Broken screen: hard refresh (Cmd+Shift+R / Ctrl+Shift+R), zoom 100%."
  );
  assert.deepEqual(sectionProblems(SUPPORT, full), []);
  assert.deepEqual(
    sectionProblems(
      SUPPORT,
      full.replace(
        "close tabs, disable",
        "close extra browser tabs, turn off browser"
      )
    ),
    []
  );
});

test("Clients don't get the support chat at all, never only maybe", () => {
  const wrong = `- Clients may not see the support chat bubble; if it doesn't show, ask your owner or admin. {${NO_BUBBLE}}`;
  const right = [
    `- Clients don't get the support chat: neither the bubble nor "Feedback" shows. {${NO_BUBBLE}}`,
    `- The support bubble is hidden on purpose on some builder, import and record detail pages. {${NO_BUBBLE}}`,
  ];
  assert.deepEqual(refusedLines([wrong, ...right]), [wrong]);
  assert.deepEqual(
    sectionProblems(
      NO_BUBBLE,
      section(
        NO_BUBBLE,
        "- If neither shows, chat isn't available for your workspace or role (Clients); ask your owner or admin."
      )
    ),
    []
  );
});

test("main's support sections and the Help Centre's wording pass every hard check", () => {
  const sections = splitGuideSections(PRODUCT_GUIDE);
  for (const slug of [SUPPORT, NO_BUBBLE]) {
    const committed = sections.get(slug);
    assert.ok(committed, slug);
    assert.deepEqual(
      failedChecks(slug, committed).filter((check) => check.kind === "claim"),
      [],
      slug
    );
  }
  const article = section(
    SUPPORT,
    "The fastest way to reach the team is the in-app support chat. In the app, click **Feedback** in your account menu (click your name at the bottom of the sidebar). Clients don't see **Feedback**.",
    "4. The support chat answers. To reach a person, ask for one in the chat."
  );
  assert.deepEqual(
    failedChecks(SUPPORT, article).filter((check) => check.kind === "claim"),
    []
  );
  assert.deepEqual(
    failedChecks(
      NO_BUBBLE,
      section(
        NO_BUBBLE,
        "If neither the bubble nor **Feedback** appears, the support chat is not available for your workspace or your role (clients don't see it). Ask your workspace owner or admin for help."
      )
    ),
    []
  );
});

const CONNECT = "ai-consultant/acquisity-agent/connect-claude-or-chatgpt";

// The first wrong summary line and the section are Foreman#619's at afc2e43
// (Acquisity 228c4faf293a); the second summary line is a rewording. Right
// lines are the Help Centre page at that commit (ENG-24590).
test("ChatGPT's admins and owners are never written as a bare Business role", () => {
  const wrong = [
    `- Connecting ChatGPT is for Business admins/owners only. {${CONNECT}}`,
    `- Only Business owners or admins can connect ChatGPT. {${CONNECT}}`,
  ];
  const right = [
    `- On ChatGPT Business, only the ChatGPT workspace's admins and owners can add Acquisity; on Enterprise or Edu, a ChatGPT admin can give you permission. {${CONNECT}}`,
    `- Adding Acquisity in ChatGPT Business is for ChatGPT Business admins and owners. {${CONNECT}}`,
    `- ChatGPT's Business admins and owners add it. {${CONNECT}}`,
    `- Connecting ChatGPT suits small business owners on a Business plan. {${CONNECT}}`,
    `- Using Acquisity from Claude or ChatGPT is for Owner, Admin or Member only; Client users can't. {${CONNECT}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
  const slipped = section(
    CONNECT,
    '- ChatGPT (web; Business, Enterprise, Edu; Business admins/owners only): "Plugins" > "Add custom MCP server"; "OAuth".',
    '- Sign-in: one workspace or "All my workspaces"; "Read-only" or "Full access"; "Allow".',
    '- Disconnect: "Connected apps" > "Disconnect".'
  );
  assert.deepEqual(
    failedChecks(CONNECT, slipped).map((c) => c.kind),
    ["claim", "missing", "missing", "missing"]
  );
});

test("the connect page's own wording and the last good section pass its hard checks", () => {
  const article = section(
    CONNECT,
    "This needs a ChatGPT Business, Enterprise or Edu plan, on ChatGPT in your web browser. On Business, only admins and owners can add it. On Enterprise or Edu, an admin can give you permission.",
    "2. Choose one workspace, or **All my workspaces**.",
    "Long jobs your assistant started keep running while it stays connected, even past an hour. Changes to comments and to email or text templates are the exception: they're refused once the hourly access your assistant queued them with runs out, though your assistant can renew that access without you signing in again. Disconnecting stops most of them before their next step. Deleting all of a campaign's leads from your sending platform is the exception: once it has started, it finishes."
  );
  assert.deepEqual(failedChecks(CONNECT, article), []);
  const reworded = section(
    CONNECT,
    "- An admin can give you permission on Enterprise or Edu.",
    '- Sign-in: "All my workspaces".',
    "- Most jobs stop before their next step when you disconnect; once it has started, a delete of all of a campaign's leads finishes."
  );
  assert.deepEqual(failedChecks(CONNECT, reworded), []);
  // Main's section at 15b42cac, before Foreman#619.
  const lastGood = section(
    CONNECT,
    'Get here: "Settings" > "API Keys"',
    "- Only on workspaces where it has been turned on.",
    '- No API key needed. Owner, Admin or Member only; Client users can\'t. Owners/Admins copy "MCP server address" under "Connect an AI assistant (MCP)"; Members ask them.',
    '- Claude: "Customize" > "Connectors" > "+ Add" > "Add custom connector"; "Sign in now"; "Register automatically". Free plan: one custom connector.',
    '- ChatGPT (Business, Enterprise, Edu; web): "Plugins" > "Add custom MCP server"; "OAuth".',
    '- Sign-in: choose one workspace or "All my workspaces", "Read-only" or "Full access", "Allow".',
    '- "Full access" never includes payments; ignores "Agent Permissions". Neither level reads texts; needs API key with "Text conversations".',
    '- Disconnect: "Connected apps" > "Disconnect".'
  );
  assert.deepEqual(
    failedChecks(CONNECT, lastGood).filter((c) => c.kind === "claim"),
    []
  );
});

const AI_SDR_SETTINGS = "ai-sdr/settings";

// Foreman#640's guest-fee bullet sits under the advanced settings heading but
// no longer says so itself, so an answer quoting it doesn't say where the
// switch is (ENG-24674).
test("the AI SDR settings section says Guests never pay is under Show advanced settings", () => {
  const missing = (...lines: string[]) =>
    failedChecks(AI_SDR_SETTINGS, section(AI_SDR_SETTINGS, ...lines)).map(
      (check) => check.kind
    );
  assert.deepEqual(
    missing(
      'Everything else is under "Show advanced settings" at the bottom. Advanced settings start hidden each time you open the page.',
      '**Advanced settings ("Show advanced settings")**',
      "*Guest fee*",
      '- Prospects you invite onto a podcast or interview often ask whether being a guest costs anything. Turn on "Guests never pay" and the AI SDR tells them it\'s free, instead of handing the question to you. It saves straight away.'
    ),
    ["missing"]
  );
  const under =
    "Prospects you invite onto a podcast or interview often ask whether being a guest costs anything. Under **Show advanced settings**, turn on **Guests never pay** and the AI SDR tells them it's free, instead of handing the question to you.";
  assert.deepEqual(missing(under), ["missing"]);
  assert.deepEqual(
    missing(
      "Everything else is under **Show advanced settings** at the bottom.",
      under
    ),
    []
  );
  // Main's section is #640's until the next regeneration: it may lack the
  // fact, which only asks again, but never carries a claim that stops a run.
  const committed = splitGuideSections(PRODUCT_GUIDE).get(AI_SDR_SETTINGS);
  assert.ok(committed);
  assert.deepEqual(
    failedChecks(AI_SDR_SETTINGS, committed).filter(
      (check) => check.kind === "claim"
    ),
    []
  );
});

const LIFECYCLE = "cold-email-agent/concepts/lead-lifecycle";

// The wrong line is Foreman#694's guide at Acquisity 506266a9b09e (ENG-25019).
test("a line letting a new reply change any hand-set interest is refused", () => {
  const wrong = [
    "- Status follows each reply: Interested, Not interested, Out of office, or none. Interested counts as positive reply. A new reply can change Interested or Not interested, even set by hand. Booked or completed meeting, Won, Wrong person, Bounced, Unsubscribed stay; only a newly booked meeting replaces them.",
    "- A new reply can change Interested or Not interested, even one you set manually.",
    "- Even a status set by hand can be changed by a new reply.",
    "- A new reply can change a status set by hand, even if it never sent an email.",
    "- A new reply can change Interested or Not-interested, even set by hand.",
    "- A new reply changes Interested or Not interested, even one set manually.",
    "- A new reply can change Interested or Not interested, even set by hand, but Booked or completed meeting, Won, Wrong person, Bounced, Unsubscribed stay.",
    "- A new reply can change Interested or Not interested, even set by hand (Booked meeting and Won stay).",
    "- A new reply can change Interested or Not interested, even set by hand, unless a meeting is booked.",
    "- A new reply can change Interested or Not interested, even set by hand in Acquisity or other tools.",
  ];
  const right = [
    "- A new reply can change Interested or Not interested, even one set by hand outside Acquisity. Booked or completed meeting, Won, Wrong person, Bounced, Unsubscribed stay.",
    '- Once you or a Workflow set "Stage" or interest, AI SDR stops changing status except meeting booked; a handed-over reply changes nothing unless marked Not interested.',
    "- A new label never replaces yours or a Workflow's.",
    "- A new reply never changes an interest you set by hand in the AI SDR inbox, except to mark a meeting booked.",
    "- A reply doesn't change a status set manually in Acquisity.",
    "- Set Stage or interest by hand in the AI SDR inbox and the AI SDR leaves the status alone, except a booked meeting from a new reply.",
    "- Interest you set by hand in the AI SDR inbox stays put when the lead replies, except a booked meeting.",
    "- A new reply cannot change an interest set by hand in the AI SDR inbox.",
    "- Interest set by hand in the AI SDR inbox stays, though a reply that books a meeting can change it.",
    "- Interest set manually in the AI SDR inbox can be replaced only by a meeting booked from a new reply.",
    "- A new reply can change Interested or Not interested, even one set by hand in another tool.",
    "- Once you set interest by hand in the AI SDR inbox, only a new reply that books a meeting can change it.",
  ];
  for (const line of wrong) {
    assert.ok(
      failedChecks(LIFECYCLE, section(LIFECYCLE, line, right[0])).some(
        (c) => c.kind === "claim"
      ),
      line
    );
  }
  assert.deepEqual(
    sectionProblems(LIFECYCLE, section(LIFECYCLE, ...right)),
    []
  );
  assert.deepEqual(
    refusedLines([...wrong, ...right].map((line) => `${line} {${LIFECYCLE}}`)),
    wrong.map((line) => `${line} {${LIFECYCLE}}`)
  );
});

test("the lead lifecycle section must keep both limits on hand-set statuses", () => {
  const outside =
    "- A new reply can change Interested or Not interested, even one set by hand outside Acquisity.";
  const inbox =
    '- Once you or a Workflow set "Stage" or interest, AI SDR stops changing status except meeting booked.';
  const missing = (...lines: string[]) =>
    failedChecks(LIFECYCLE, section(LIFECYCLE, ...lines)).map((c) =>
      String(c.pattern)
    );
  assert.equal(missing(inbox).length, 1);
  assert.ok(missing(inbox)[0].includes("outside"));
  assert.equal(missing(outside).length, 1);
  assert.ok(missing(outside)[0].includes("AI SDR"));
  assert.deepEqual(missing(outside, inbox), []);
});

test("main's guide lines citing the lead lifecycle article pass its checks", () => {
  const lines = PRODUCT_GUIDE.split("\n").filter(
    (line) => line.startsWith("- ") && line.includes(`{${LIFECYCLE}}`)
  );
  assert.ok(lines.length > 0);
  assert.deepEqual(refusedLines(lines), []);
});

test("the CRM export answer keeps that only very large lists are emailed", () => {
  // Foreman#713 dropped "Very" (ENG-25073); the right line is the guide before it.
  const EXPORT = "crm/faq/how-do-i-export-my-crm-people-list-to-a-spreadsheet";
  const wrong = section(
    EXPORT,
    '- Click the download icon ("Export CSV") by the search box (computer only). Active filters/search limit the export. Large lists are emailed as a link.'
  );
  assert.deepEqual(
    failedChecks(EXPORT, wrong).map((check) => check.kind),
    ["claim", "missing"]
  );
  const right = section(
    EXPORT,
    '- Active filters and search limit the export. Click the download icon ("Export CSV") by the search box (computer only). Very large lists are emailed as a link.'
  );
  assert.deepEqual(failedChecks(EXPORT, right), []);
});

// Foreman#798's Skills section at Acquisity b409d57d7818 (ENG-25434).
test("the Skills section says the shortcut is typed in the chat box", () => {
  const skills = "ai-consultant/acquisity-agent/skills";
  const wrong = section(
    skills,
    "- Teaches the agent a task your way; run via shortcut like /today.",
    "- Starter skills, such as Today, Meeting prep and Deal summary."
  );
  const right = section(
    skills,
    "- Teaches the agent a task your way; type its shortcut, such as /today, in the chat box.",
    "- Starter skills, such as Today, Meeting prep and Deal summary."
  );
  assert.equal(failedChecks(skills, wrong).length, 1);
  assert.deepEqual(failedChecks(skills, right), []);
});

// Foreman#833's AI SDR summary line at Acquisity b007a6c3cab5 (ENG-25694).
const SENDING_ACCOUNT = /sending account/u;
test("an AI SDR plan line keeps the plan on the workspace's own sending account", () => {
  const wrong = [
    "- Free plans have no API access, and reply syncing needs a higher plan. {ai-sdr}",
    "- Reply syncing needs a higher plan. {ai-sdr}",
    "- Connect your sending account. Free plans have no API access. {ai-sdr}",
  ];
  const right = [
    "- If your workspace connects its own sending account, a free plan on that sending account has no API access, and reply syncing needs one of its higher plans. {ai-sdr}",
    "- The AI SDR does not appear in the menu unless you have a Pro or legacy plan. {ai-sdr}",
    "- AI SDR needs a Pro plan, and reply syncing can take a few minutes. {ai-sdr}",
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
  assert.match(correctionKeyInputs("ai-sdr").join("\n"), SENDING_ACCOUNT);
});
