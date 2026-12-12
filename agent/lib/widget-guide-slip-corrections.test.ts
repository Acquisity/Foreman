import assert from "node:assert/strict";
import { test } from "node:test";
import {
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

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
// line is Foreman#382's at 008684b409b6 (ENG-21400).
test("the High-volume Calling section says who sees and adds it, and every blocker", () => {
  const main = section(
    HIGH_VOLUME,
    'Get here: "Settings" > "Phone & dialling" > "Numbers" > "High-volume calling" (owners/admins only).',
    'Turn on: fix "Before you can add it" items ("Signed calls"), click "Add High-volume calling"; "On" after minutes. Flat fee. Only Acquisity grants "On, at no cost".'
  );
  const full = section(
    HIGH_VOLUME,
    'Get here: "Settings" > "Phone & dialling" > "Team calls" > "High-volume calling" (owners/admins only).',
    "- Only owners and admins see it and can add it; reps' new calls spread across their numbers.",
    '- "Before you can add it" lists what is missing: "Not available to buy yet", "The CRM is off", "Billed through a partner", "Shared billing account", "Numbers not on your own phone account", "Signed calls not approved".'
  );
  const otherAdd = section(
    HIGH_VOLUME,
    '- Owners and admins give numbers via "Add extra number".',
    '- "Before you can add it": "Not available to buy yet", "The CRM is off", "Billed through a partner", "Shared billing account", "Numbers not on your own phone account", "Signed calls not approved".'
  );
  const buttons = [
    '- Owners and admins use "Add numbers" to buy up to 50 numbers.',
    "- Only owners and admins can use the switch to add High-volume calling; reps' new calls use it.",
    "- Only owners and admins can use this switch to add High-volume calling; reps' new calls use it.",
    '- Only owners and admins can use "High-volume calling" switch to add it.',
    "- Owners and admins use High-volume calling; reps use it too.",
  ];
  assert.equal(sectionProblems(HIGH_VOLUME, main).length, 7);
  assert.equal(sectionProblems(HIGH_VOLUME, otherAdd).length, 2);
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
