import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionNotes,
  refuseSummaryLines,
  sectionProblems,
  summaryOutcome,
} from "./widget-guide-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const BILLING = "workspace-settings/billing";
const BRIEF = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
const CALLING = "crm/calling-and-texting";
// The calling role fact the summary needs since ENG-22419, so only limits go missing.
const CALLING_WHO = `- Anyone can add a calling list as "Personal"; workspace admins can also choose "Team". {${CALLING}}`;
const CONTACT_HOURS = "crm/contact-hours-and-calling-settings";
const LIST = "crm/calling-a-list";
const SEQUENCES = "crm/sequences";
const SETTINGS = "cold-email-agent/settings";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

/** The Campaign brief tab check alone: ENG-21934's facts have tests of their own. */
const briefTabProblems = (text: string) =>
  sectionProblems(BRIEF, text).filter((p) => p.includes("campaign briefs"));

/** The calling-a-list slips ENG-24900 refuses, in any wording a regeneration gives them. */
const KNOWN_LIST_SLIPS =
  /first tab stops|"Power dialler" button|Owners and Admins set the order of outcomes a calling list shows/u;

const refusedLines = (cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

// Wrong text is Foreman#518's at 705a85b4 (from Acquisity f06427295d01).
// Right text is written to the Help Centre at Acquisity 44ccf3f0ed8.

test("the Campaign brief section says when the tab is missing", () => {
  const kept = [
    "- Only you can answer these: show name, link and host.",
    '- "Is it free to be a guest?" is "Free" by default.',
    '- Report ending on a call: in "Publish Report", set "Booking on the page" to "Show open times".',
  ];
  const wrong = section(
    BRIEF,
    "- Tells the AI SDR how to answer this campaign's replies. Client users don't see it.",
    ...kept
  );
  const right = section(
    BRIEF,
    "- Tells the AI SDR how to answer this campaign's replies. Every workspace has it unless campaign briefs or the AI SDR are turned off. Client users don't see it.",
    ...kept
  );
  assert.equal(briefTabProblems(wrong).length, 1);
  assert.deepEqual(briefTabProblems(right), []);
});

test("the Start calling a list section keeps switching tabs, saving first and the start screen", () => {
  const wrong = section(
    LIST,
    '- Needs phone calling. Click "Power dialler", then "Start calling"; nothing dials before.',
    '- Pick "Answered", "No answer" or "Left voicemail", then "Save outcome".'
  );
  const right = section(
    LIST,
    '- Open a saved view in "People" or "Deals". Save any changes first.',
    '- Click "Power dialler". On the start screen, check the Caller ID and the ring time, then click "Start calling".',
    '- In another browser tab the next call waits, unless you turn on "Keep calling when I switch tabs" (your own setting, off to begin with).',
    '- Who gets skipped: "Already a customer", "Called recently", people you can\'t call right now.',
    '- Owners and admins pick a team in the "Team" menu, or "Whole workspace".'
  );
  assert.equal(sectionProblems(LIST, wrong).length, 8);
  assert.deepEqual(sectionProblems(LIST, right), []);
});

test("the Contact hours section keeps the calling tabs' conditions and settings", () => {
  const wrong = section(
    CONTACT_HOURS,
    '- Owners/admins only. "Only contact people inside set hours": scheduled texts wait; hand calls warn.',
    '- "Calling": "Inbound" ("Ring available teammates"), "Confirmation", "Queues", "Outcomes".'
  );
  const mainWrong = section(
    CONTACT_HOURS,
    '- "Calling" tabs: "Queues", "Outcomes" (Power Dialer only), "Inbound" ("Ring available teammates"), "Confirmation".'
  );
  const right = section(
    CONTACT_HOURS,
    "- Texts sent by a Sequence follow the text hours in Sequences settings.",
    '- "Queues" and "Outcomes" show only when the Power Dialer is on.',
    '- "Ring available teammates" works for teams of up to 11 people.',
    '- "Confirmation": "Text people to confirm their booked call", "Send the text", "Call people who haven\'t replied by", "The text".',
    '- "Team" picker: "Change for this team only"; "Go back to workspace settings".'
  );
  assert.equal(sectionProblems(CONTACT_HOURS, wrong).length, 10);
  assert.equal(
    sectionProblems(CONTACT_HOURS, mainWrong).some((p) => p.includes("Queues")),
    true
  );
  assert.deepEqual(sectionProblems(CONTACT_HOURS, right), []);
});

test("the Billing section says calls and texts wait for phone billing", () => {
  const credits =
    "- Plan credits and one-time packs never expire. A monthly pack's credits end with it.";
  const wrong = section(
    BILLING,
    credits,
    '- Phone costs (Owners, Admins, only where on): add funds on "Phone", click "Finish setup". "Phone billing is being set up." means wait.'
  );
  const right = section(
    BILLING,
    credits,
    '- When calling is first turned on, calls and texts stay off until phone billing is set up: add funds on "Phone", click "Finish setup", and they start on their own a few minutes later.'
  );
  assert.equal(sectionProblems(BILLING, wrong).length, 2);
  assert.deepEqual(sectionProblems(BILLING, right), []);
});

/** The two lines the Sequences correction requires, written right. */
const SEQUENCES_REQUIRED = [
  "- A step that falls outside the sending windows goes when the next window opens. A reminder timed before a meeting keeps its exact time when waiting would make it arrive at or after the meeting.",
  '- "Opt-out line on the first text": only when phone calling is on.',
];

test("the Sequences section quotes the opt-out switch and keeps the reminder exception", () => {
  const wrong = section(
    SEQUENCES,
    "- A step that falls outside the sending windows goes when the next window opens.",
    "- Opt-out line on the first text: only when phone calling is on."
  );
  const right = section(SEQUENCES, ...SEQUENCES_REQUIRED);
  assert.equal(sectionProblems(SEQUENCES, wrong).length, 2);
  assert.deepEqual(sectionProblems(SEQUENCES, right), []);
});

// Wrong line is Foreman#585's (from Acquisity 65d4670ca6bd), where the Help
// Centre's "More than one start, and extra checks" is outside every gate.
test("the Sequences section never says more starts and checks are only on some workspaces", () => {
  const claims = [
    "- This part (more than one start and extra checks) is only on workspaces where it has been turned on.",
    '- "More starts and checks" is only on some workspaces.',
    '- "Or when something else happens" only shows if your workspace has it.',
    '- "And only if" adds extra checks only when this feature is turned on for your workspace.',
    "- More than one start and extra checks need to be turned on for your workspace.",
    "- More starts and checks are available if enabled for your workspace.",
    '- "More starts and checks" is an opt-in feature.',
    "- Several starts are only available once it is enabled.",
    '- "More starts and checks" isn\'t available on every workspace.',
    '- "More starts and checks" is only where it is turned on.',
    "- Multi-start sequences and extra checks may not be available on your plan.",
    "- Multi-start sequences may not be available on every workspace.",
  ];
  const trueLines = [
    '- Click "Change" on the start card (or "More starts and checks" in the team builder) to open "What starts this sequence?":',
    '  - "And only if" adds a check to a start, such as who the host is. The sequence starts only when every check matches.',
    "- When two sequences differ only by tag and a person has both tags, only one starts: the one with more checks, or if they have the same number, the one in the sequence that was switched on first.",
    '- Click "More starts and checks" to add a start. Payment starts appear only on workspaces using Payments.',
    '- In workspaces with phone calling turned on, only owners and admins can use "More starts and checks".',
    '- "Or when something else happens" adds another start, up to 6. Call starts only show on workspaces where phone calling is turned on.',
    '- "More starts and checks" is on every workspace, not only on workspaces where it has been turned on.',
    "- Multiple starts are not limited to some workspaces.",
    "- More than one start and extra checks do not need to be turned on for your workspace.",
    "- More than one start may not be available for personal sequences.",
  ];
  for (const claim of claims) {
    assert.equal(
      sectionProblems(
        SEQUENCES,
        section(SEQUENCES, ...trueLines, claim, ...SEQUENCES_REQUIRED)
      ).length,
      1,
      claim
    );
  }
  assert.deepEqual(
    sectionProblems(
      SEQUENCES,
      section(SEQUENCES, ...trueLines, ...SEQUENCES_REQUIRED)
    ),
    []
  );
  const cited = (lines: string[]) =>
    lines.map((line) => `${line.trim()} {${SEQUENCES}}`);
  assert.deepEqual(
    refusedLines([...cited(claims), ...cited(trueLines)]),
    cited(claims)
  );
});

test("a Sequences summary line about the next window keeps the reminder exception", () => {
  const wrong = [
    `- A sequence step outside the sending windows goes when the next window opens. {${SEQUENCES}}`,
  ];
  const right = [
    `- A step outside the sending windows waits for the next window, except a reminder that would then arrive at or after the meeting, which keeps its exact time. {${SEQUENCES}}`,
    `- Owners and admins set the sending rules in "Settings" > "Sequences" (sending windows, weekends, daily cap). {${SEQUENCES}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

test("the Calling and texting summary keeps the do-not-contact, Contact hours, A2P and STOP limits", () => {
  const summary = (...cannot: string[]) =>
    summaryOutcome(
      [
        "## Who can do what",
        CALLING_WHO,
        "## What Acquisity cannot do",
        ...cannot.map((line) => `${line} {${CALLING}}`),
      ].join("\n"),
      [CALLING]
    ).missing;
  assert.equal(
    summary(
      "- Without A2P registration, texts from your numbers may be blocked."
    ).length,
    3
  );
  assert.deepEqual(
    summary(
      "- Without A2P registration, texts from your numbers may be blocked.",
      "- After a STOP reply, texts to the person are blocked until they reply START.",
      "- Calls and texts are blocked when the person's status is \"Do not contact\" or the number is on the workspace's do-not-contact list.",
      "- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone."
    ),
    []
  );
});

test("a Cold Email Agent summary line about the kind of campaign says Agent mode", () => {
  const wrong = [
    `- "Kind of campaign" keeps at least one kind on. {${SETTINGS}}`,
    `- Agent-built campaigns don't start sending until the AI SDR knows them. {${SETTINGS}}`,
  ];
  const right = [
    `- With "Agent mode", "Kind of campaign" keeps at least one kind on. {${SETTINGS}}`,
    `- On the Agent mode version, a campaign the agent builds starts sending only once the AI SDR knows it. {${SETTINGS}}`,
    `- "Sending schedule" needs at least one sending day and an end time after the start. {${SETTINGS}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

// Each check must hold the condition, not only the words around it.
test("the reminder exception must keep its meeting condition", () => {
  const label = '- "Opt-out line on the first text": only with phone calling.';
  assert.equal(
    sectionProblems(
      SEQUENCES,
      section(
        SEQUENCES,
        label,
        "- A reminder timed before a meeting keeps its exact time."
      )
    ).length,
    1
  );
  const wrong = [
    `- A reminder outside the sending windows keeps its exact time instead of waiting for the next window. {${SEQUENCES}}`,
    `- Reminders and other steps outside the sending windows go at the next window. {${SEQUENCES}}`,
    `- A step outside the sending windows waits until the window opens again. {${SEQUENCES}}`,
  ];
  const right = [
    `- A step outside the sending windows waits for the next window, except a reminder that would then arrive at or after its meeting, which keeps its exact time. {${SEQUENCES}}`,
    `- A step outside the sending windows waits for the next window, except a reminder before a meeting that would then arrive at or after it. {${SEQUENCES}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

test("the Power Dialer summary line must say it calls only inside contact hours", () => {
  const dnc =
    '- Calls and texts are blocked when the person\'s status is "Do not contact" or the number is on the do-not-contact list.';
  const lines = (...cannot: string[]) =>
    summaryOutcome(
      [
        "## Who can do what",
        CALLING_WHO,
        "## What Acquisity cannot do",
        ...[
          dnc,
          "- Without A2P registration, texts from your numbers may be blocked.",
          "- After a STOP reply, texts to the person are blocked until they reply START.",
          ...cannot,
        ].map((line) => `${line} {${CALLING}}`),
      ].join("\n"),
      [CALLING]
    ).missing;
  assert.equal(
    lines(
      "- Power Dialer with Contact hours on: a person whose time zone can't be found is held back until a time zone is added."
    ).length,
    1
  );
  assert.deepEqual(
    lines(
      "- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone."
    ),
    []
  );
});

test("the Calling and texting summary keeps the A2P and STOP until START limits", () => {
  const { missing } = summaryOutcome(
    [
      "## Who can do what",
      CALLING_WHO,
      "## What Acquisity cannot do",
      `- Calls and texts are blocked by "Do not contact" or the do-not-contact list. {${CALLING}}`,
      `- When Contact hours is on, the Power Dialer only calls inside them. {${CALLING}}`,
    ].join("\n"),
    [CALLING]
  );
  assert.equal(missing.length, 2);
});

test("the calling sections keep the can't-call-now skip, every Confirmation setting and the Team picker", () => {
  const list = section(
    LIST,
    '- Save any changes first. Check the Caller ID and ring time. In another tab the next call waits unless "Keep calling when I switch tabs" is on.',
    '- Who gets skipped: "Already a customer", "Called recently".',
    '- Owners and admins pick a team in the "Team" menu, or "Whole workspace".'
  );
  assert.equal(sectionProblems(LIST, list).length, 1);
  assert.deepEqual(
    sectionProblems(
      LIST,
      `${list}\n- People you can't call right now are skipped.`
    ),
    []
  );
  const hours = section(
    CONTACT_HOURS,
    '- "Queues" and "Outcomes" only with the Power Dialer. Team ringing: up to 11 people. Sequence texts follow Sequences\' text hours.',
    '- "Confirmation": "Text people to confirm their booked call", "Call people who haven\'t replied by".',
    '- "Change for this team only"; "Go back to workspace settings".'
  );
  assert.equal(sectionProblems(CONTACT_HOURS, hours).length, 3);
});

test("the Campaign brief check needs the tab's own condition", () => {
  assert.equal(
    briefTabProblems(
      section(
        BRIEF,
        "- If the AI SDR is turned off for the campaign, nobody answers."
      )
    ).length,
    1
  );
});

// The summary call sees only the notes, so a summary fact a check requires is
// asked for in the note: Foreman#518 at da093090 left it out on every try.
test("the Calling and texting note asks for the Power Dialer's Contact hours line", () => {
  const [note] = correctionNotes(CALLING);
  assert.ok(note.includes('"What Acquisity cannot do" line'), note);
  assert.ok(note.includes("the Power Dialer only calls inside them"), note);
});

// Wrong lines are Foreman#667's (Acquisity 6ae493e0812b), on main until the
// next regeneration. calling-a-list.mdx says the first tab stops only after
// "Resume session" is clicked in the new one, and gives saving a view as the
// fix for a missing "Power dialler" button, not its only cause (ENG-24900).
test("Power Dialer summary lines keep the first tab running and don't give one cause for a missing button", () => {
  const TAKEOVER = "crm/faq/why-does-the-power-dialer-show-take-over-here";
  const cite = (slug: string) => (line: string) => `- ${line} {${slug}}`;
  const firstTabStops = [
    'Only one Power Dialer runs at a time; a second tab or computer shows "Resume session", and the first tab stops.',
    "Opening the Power Dialer in another tab stops the first one.",
    'Only one Power Dialer runs at a time. A second tab or computer shows "Resume session", and the first tab stops.',
    "Only one tab runs your Power Dialer; the other tab stops.",
    "Only one tab runs your Power Dialer and the other tab stops.",
    'Open the Power Dialer in a second tab and the other tab stops. Click "Not in this tab" to leave it alone.',
  ];
  const keptTakeover = [
    'When you select "Resume session" in the new tab, the first tab stops.',
    'Click "Resume session" only if you want to carry on in this tab. The first tab then stops and says "This tab lost control of the Power Dialer".',
    'A second tab doesn\'t stop the first; clicking "Resume session" there moves the session.',
    "Closing the first tab ends your session.",
    "When the list runs out, the session ends and the other tab shows nothing.",
  ];
  for (const slug of [LIST, TAKEOVER]) {
    const lines = firstTabStops.map(cite(slug));
    assert.deepEqual(
      refusedLines([...lines, ...keptTakeover.map(cite(slug))]),
      lines
    );
  }
  const oneCause = [
    'If the "Power dialler" button is missing, it is because you haven\'t opened a saved view of "People" or "Deals" and saved changes first.',
    'No "Power dialler" button means you haven\'t saved a view of "People" or "Deals".',
    "If the Power dialer button is missing, it is because you have not saved a view.",
    'The "Power dialler" button is missing unless you open a saved view of "People" or "Deals" and save changes first.',
  ].map(cite(LIST));
  const keptButton = [
    'If the "Power dialler" button is missing, open a saved view of "People" or "Deals" and save any changes first.',
    'If your workspace hasn\'t turned on the Power Dialer, the "Power dialler" button is missing because the feature is disabled.',
    'No "Power dialler" button usually means calling is not set up yet.',
    "If the Power dialer button is missing in People, it is because calling is disabled.",
    "If the Power dialer button is missing in a saved view, it is because calling is disabled.",
    'No "Power dialler" button unless phone calling is set up. If it is missing, open a saved view of "People" or "Deals" and save changes first.',
    'The "Power dialler" button doesn\'t show unless phone calling is set up; where it is missing, open a saved view and save any changes first.',
  ].map(cite(LIST));
  assert.deepEqual(refusedLines([...oneCause, ...keptButton]), oneCause);
  const orderOnly = cite(LIST)(
    'Owners and Admins set the order of outcomes a calling list shows, and what happens after each, per team in "Settings" > "Calling". On that page they pick the team in the "Team" menu at the top, or choose "Whole workspace". Reps never need to change these.'
  );
  const which = cite(LIST)(
    'Owners and Admins set which outcomes a calling list shows, their order and what happens after each, per team in "Settings" > "Calling".'
  );
  const keptOrder = [
    'Owners and Admins choose which outcomes appear and set the order of outcomes, per team in "Settings" > "Calling".',
    "Owners and Admins choose the outcomes a calling list shows, set the order of outcomes, and decide what happens after each.",
    "Reps can't change the order of outcomes a calling list shows.",
  ].map(cite(LIST));
  assert.deepEqual(refusedLines([orderOnly, which, ...keptOrder]), [orderOnly]);
  assert.deepEqual(
    refusedLines([
      cite(LIST)(
        'Owners and Admins set the order of outcomes, which applies per team, in "Settings" > "Calling".'
      ),
    ]).length,
    1
  );
  const missingChoice = (...who: string[]) =>
    summaryOutcome(
      ["## Who can do what", ...who, "## What Acquisity cannot do"].join("\n"),
      [LIST]
    ).missing.filter((m) => m.includes("outcomes"));
  assert.equal(
    missingChoice(
      orderOnly,
      cite(LIST)("Reps can't choose which outcomes a calling list shows.")
    ).length,
    1
  );
  assert.deepEqual(missingChoice(orderOnly, which), []);
  assert.deepEqual(
    missingChoice(
      cite(LIST)(
        "Owners and Admins set which outcomes a calling list shows, and Reps cannot change them."
      )
    ),
    []
  );
  // Every committed line refused is one of these slips, never a right line,
  // whichever wording the last regeneration gave them.
  const committed = PRODUCT_GUIDE.split("\n").filter((line) =>
    line.endsWith(`{${LIST}}`)
  );
  assert.deepEqual(
    refusedLines(committed).filter((line) => !KNOWN_LIST_SLIPS.test(line)),
    []
  );
});

const HEALTHY = "crm/keeping-your-numbers-healthy";

// Wrong lines are main's at 697b26a9 and Foreman#706's. Right lines are
// written to the Help Centre's warm-up table at Acquisity 22b8ff8b2454.
test("the warm-up limits keep the week each applies to (ENG-25040)", () => {
  const wrong = [
    '- Daily limit: the smaller of the workspace limit (50, max 75) or warm-up (20/35/50 weekly). "Watch" halves it.',
    '- Limit: smaller of workspace (50, max 75) or warm-up (20/35/50); "Watch" halves.',
    '- Limit: smaller of workspace (50, max 75) or warm-up (20, 35, 50); "Watch" halves.',
  ];
  for (const line of wrong) {
    assert.notDeepEqual(sectionProblems(HEALTHY, section(HEALTHY, line)), []);
  }
  assert.deepEqual(
    refusedLines([
      `- A number's daily limit cannot exceed the smaller of the workspace limit (50, max 75) or the warm-up limit (20/35/50); "Watch" halves it. {${HEALTHY}}`,
    ]).length,
    1
  );
  const right = [
    [
      '- Daily limit: the smaller of the workspace limit (50, max 75) or the warm-up limit: 20 new people a day in the first week, 35 in the second week, 50 in the third week. After 3 weeks only the workspace limit applies. "Watch" halves it.',
    ],
    [
      "- Warm-up limit: first week 20 a day, second week 35, third week 50; after 3 weeks, only the workspace limit (50 unless changed, max 75).",
    ],
  ];
  for (const lines of right) {
    assert.deepEqual(sectionProblems(HEALTHY, section(HEALTHY, ...lines)), []);
  }
  assert.ok(correctionNotes(HEALTHY).join("").includes("in its third week"));
});
