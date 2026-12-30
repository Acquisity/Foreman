import assert from "node:assert/strict";
import { test } from "node:test";
import { articleWords, batchWords } from "./widget-guide-allowance.js";
import { checkedGuideCall } from "./widget-guide-cache.js";
import {
  checkSummary,
  droppedSummaryRoles,
  refuseSummaryLines,
  reusableSummary,
  sectionProblems,
  summaryOutcome,
} from "./widget-guide-corrections.js";

const AGENT = "ai-consultant/acquisity-agent";
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const MATCHES = /matches/u;
const ALWAYS_ASKS = /always asks/u;
const NOT_HEADED = /does not start/u;
const WHITESPACE = /\s+/u;
const DROPPED_MEMBER = /dropped role: Member/u;

/**
 * The campaign cases Keep going never acts in, required since ENG-24397: the
 * runs these fixtures copy predate it, so each section gets it.
 */
const NEVER_ACTS_WHILE =
  "- It never acts while it asks before every change on your campaigns, isn't making changes there yet or is switched off.";
/**
 * These fixtures hold "Keep going if I'm busy", which is the page's
 * cold_email_engine part's alone (ENG-25104), so a Permissions section is
 * written as that part: its checks read the page and its parts as one.
 */
const KEEP_GOING_PART = `${PERMISSIONS}@cold_email_engine`;
const section = (slug: string, ...lines: string[]) =>
  [
    `### Title {slug: ${slug === PERMISSIONS ? KEEP_GOING_PART : slug}}`,
    ...lines,
    ...(slug === PERMISSIONS ? [NEVER_ACTS_WHILE] : []),
  ].join("\n");
/** The "What Acquisity cannot do" line the Acquisity Agent's summary keeps (ENG-26189). */
const CREDITS_LINE = "- Each Acquisity Agent reply uses AI credits.";

const summary = (who: string[], cannot: string[]) =>
  ["## Who can do what", ...who, "## What Acquisity cannot do", ...cannot].join(
    "\n"
  );

// Main's line and Foreman#607's rewrite of it at 0244d59a, which dropped
// "or you're a Member" (ENG-24548), in the tab names of the Help Centre at
// Acquisity 808d2324dd73 (ENG-26088), which names all four cases.
const ALL_AGENTS_MAIN = `- The "Everywhere" tab leaves the campaign setting alone when it isn't set up yet, is off or paused, isn't in your plan, or you're a Member, and it always leaves the AI SDR alone. {${PERMISSIONS}}`;
const ALL_AGENTS_607 = `- The "Everywhere" tab leaves the campaign setting alone when it isn't set up yet, is off or paused, or isn't in your plan, and it always leaves the AI SDR alone. {${PERMISSIONS}}`;
const ALL_AGENTS_TAB = `- On the "Everywhere" tab, picking a preset leaves the campaign setting alone if you're a Member. {${PERMISSIONS}}`;

// Wrong sections and lines are Foreman#468's at 6bb4a48 (ENG-22458). Right ones
// follow the Help Centre at Acquisity ee426fb3654c, and who can chat its page at
// 4f4abb3e4f99 (ENG-25228).
const ACCESS = [
  '- Owners, Admins and Members can chat with it in "Chat" and in the "Ask Acquisity" panel.',
  "- Clients always see only their own chats, even when chats are shared with the team.",
  "- It only sees the workspace you're in, and only what your role can see.",
  "- A Member sees only the CRM records, tasks and notes the CRM screens show them.",
  "- Each reply uses AI credits.",
  '- Open it with "Ask Acquisity" in the top bar, or Ctrl+J (Cmd+J on a Mac).',
  '- Clients get the read-only Agent in "Chat" only, with no "Ask Acquisity" panel, and never on a white-label partner workspace.',
];

test("the Acquisity Agent section keeps who can chat and what it sees", () => {
  const thin = section(
    AGENT,
    "- Only on workspaces where it has been turned on.",
    "- One assistant that reads your campaigns, leads, replies and CRM records, makes changes when asked, and shows how to use Acquisity. Replaces AI Consultant modes.",
    "- Acquisity team turns it on. Each reply uses AI credits."
  );
  assert.equal(sectionProblems(AGENT, thin).length, 7);
  assert.deepEqual(sectionProblems(AGENT, section(AGENT, ...ACCESS)), []);
  const terse = section(
    AGENT,
    "- Acquisity team enables it; Owners, Admins, Members chat; Clients see only own chats, even when sharing is on.",
    "- Clients: read-only Chat, not on white-label partner workspaces.",
    "- Sees only your workspace and role. Replies use AI credits.",
    "- Members see only the CRM records the CRM screens show them.",
    '- "Ask Acquisity" (Ctrl+J) opens a panel.'
  );
  assert.deepEqual(sectionProblems(AGENT, terse), []);
});

test("a line saying everyone can chat with the Acquisity Agent is refused (ENG-25228)", () => {
  // Foreman#770's Who Has It and Who can do what lines at bot/widget-guide,
  // written from a correction that predates the page's white-label exception.
  for (const line of [
    '- Everyone in the workspace can chat with the Agent. Owners, Admins and Members chat with it in "Chat" and in the "Ask Acquisity" panel.',
    "- Acquisity team enables it; all members chat.",
    "- Anyone in the workspace can chat with it.",
    "- Everyone in the workspace, including Clients, can chat with it.",
    "- Everybody can chat with it.",
    "- Every member of the workspace can chat with it.",
    "- All workspace members can chat with it.",
    "- The whole team can chat with it.",
  ]) {
    const problems = sectionProblems(AGENT, section(AGENT, ...ACCESS, line));
    assert.equal(problems.length, 1, line);
    assert.match(problems[0], MATCHES, line);
  }
  for (const line of [
    "- Then everyone sees the team's chats.",
    "- All members can see team chats.",
    "- Everyone can view chat history.",
    "- It can publish a resource with a public link that anyone with the link can open, or import a CSV, in the same chat.",
    "- Not everyone can chat with it: Clients on white-label partner workspaces can't.",
  ]) {
    assert.deepEqual(
      sectionProblems(AGENT, section(AGENT, ...ACCESS, line)),
      [],
      line
    );
  }
});

test("the Acquisity Agent section names who chats and the Clients' white-label exception (ENG-25228)", () => {
  const without = (from: string, to: string) =>
    section(AGENT, ...ACCESS.map((line) => line.replace(from, to)));
  for (const [from, to, problems] of [
    ["Owners, Admins and Members can", "You can", 1],
    ["Owners, Admins and Members", "Owners and Admins", 1],
    [", and never on a white-label partner workspace", "", 1],
    ["the read-only Agent", "the Agent", 1],
    // Missing the exception and stating the opposite.
    [
      "never on a white-label partner workspace",
      "also on white-label workspaces",
      2,
    ],
  ] as const) {
    assert.equal(
      sectionProblems(AGENT, without(from, to)).length,
      problems,
      from
    );
  }
  // A second line giving Clients the Agent on white-label is refused beside the right one.
  for (const line of [
    "- Clients on white-label partner workspaces get the read-only Agent in Chat too.",
    '- On a white-label partner workspace, Clients can use "Chat".',
  ]) {
    assert.equal(
      sectionProblems(AGENT, section(AGENT, ...ACCESS, line)).length,
      1,
      line
    );
  }
  for (const line of [
    "- On white-label partner workspaces, clients don't get it.",
    "- Client logins get a read-only Agent where their team has it turned on. On white-label partner workspaces, clients don't get it.",
  ]) {
    assert.deepEqual(
      sectionProblems(AGENT, section(AGENT, ...ACCESS, line)),
      [],
      line
    );
  }
});

test("an access line with the right nouns but no restriction is refused", () => {
  const nearMisses: [number, string][] = [
    [1, "- Clients see only their own chats."],
    [1, "- Clients can see their own chats and chats shared with the team."],
    [
      1,
      "- Clients see their own chats and only the chats shared with the team.",
    ],
    [2, "- It only checks your role when opening another workspace."],
    [3, "- Members can only ask about CRM records."],
    [2, "- Workspace Owners can change roles."],
    [3, "- Members can ask about CRM records."],
  ];
  for (const [index, line] of nearMisses) {
    const lines = ACCESS.map((fact, at) => (at === index ? line : fact));
    assert.equal(
      sectionProblems(AGENT, section(AGENT, ...lines)).length,
      1,
      line
    );
  }
});

test("the role summary must carry the access facts under Who can do what", () => {
  const cite = (line: string) => `${line} {${AGENT}}`;
  const thin = summary(
    [],
    [
      cite(
        "- The Acquisity Agent is only available on workspaces where it has been turned on."
      ),
      cite("- Each reply from the Acquisity Agent uses AI credits."),
    ]
  );
  assert.equal(summaryOutcome(thin, [AGENT]).missing.length, 6);
  // A fact only under "What Acquisity cannot do" is not in the role reminder.
  const misplaced = summary(
    [ACCESS[0], ACCESS[1], ACCESS[3], ACCESS[6]].map(cite),
    [cite(ACCESS[2]), cite(CREDITS_LINE)]
  );
  assert.equal(summaryOutcome(misplaced, [AGENT]).missing.length, 1);
  const right = summary(ACCESS.map(cite), [
    cite(CREDITS_LINE),
    "- Deals can be dragged. {crm/deals}",
  ]);
  const outcome = summaryOutcome(right, [AGENT, "crm/deals"]);
  assert.deepEqual(outcome.missing, []);
  assert.deepEqual(outcome.kept.get(AGENT)?.who, ACCESS.map(cite));
  assert.deepEqual(outcome.kept.get("crm/deals")?.cannot, [
    "- Deals can be dragged. {crm/deals}",
  ]);
});

const PERMISSIONS_RIGHT = [
  '- "Ask me first": asks before any change. "Co-pilot" (default): asks before spending credits or deleting for good. "Autopilot": does everything straight away, including spending credits and deleting.',
  "- Always asks first, on every setting: a meeting that invites a guest, an email from your own mailbox, a bug report, and an answer to a lead's question to the AI SDR.",
  '- A new webhook waits for "Create webhook".',
  '- On your campaigns, "Autopilot" spends credits, launches campaigns and clears out old leads without asking.',
  '- "Keep going if I\'m busy" is on the "Everywhere" tab; Owners and Admins change it.',
  "- In chat: goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits. Every other ask still waits for you.",
  "- On your campaigns: goes ahead after a day, but asks to clear out old leads and locked actions still wait.",
  '- Never acts on an ask older than 7 days, or when you\'re set to "Ask every time".',
];

test("Agent Permissions keeps the always-asks list and Keep going exceptions", () => {
  const wrong = section(
    PERMISSIONS,
    "- Only on workspaces where it has been turned on.",
    '- Presets: "Ask me first", "Co-pilot" (default; asks before spending credits or deleting), "Autopilot" (never asks).',
    '- Tabs: "Everywhere", "In chat", "On your campaigns" (Owners, Admins only), "AI SDR".',
    '- "Keep going if I\'m busy": proceeds after a day, never after 7 days.',
    "- Clients can't see it."
  );
  const problems = sectionProblems(PERMISSIONS, wrong);
  assert.match(problems[0], MATCHES);
  assert.equal(problems.length, 9);

  const right = section(PERMISSIONS, ...PERMISSIONS_RIGHT);
  assert.deepEqual(sectionProblems(PERMISSIONS, right), []);
  const parts = [
    ["a meeting that invites a guest, ", ""],
    ["an email from your own mailbox, ", ""],
    ["a bug report, and ", ""],
    [" to the AI SDR", ""],
    ['"Create webhook"', "a click"],
    ["a background job asked to pause a campaign", "asked"],
    ["and locked actions still wait", ""],
    ["older than 7 days, or ", ""],
    ['"Ask every time"', "strict mode"],
    ["; Owners and Admins change it", ""],
  ];
  for (const [from, to] of parts) {
    const text = right.replace(from, to);
    assert.notEqual(text, right, from);
    assert.equal(sectionProblems(PERMISSIONS, text).length, 1, from);
  }
});

test("a Keep going bullet whose exceptions follow on the next bullet passes, as the Help Centre writes it", () => {
  const right = section(PERMISSIONS, ...PERMISSIONS_RIGHT);
  const twoBullets = [
    "- With \"Keep going if I'm busy\" on, a Cold Email Agent ask you don't answer within a day goes ahead on any preset, launches included.",
    "- Asks to clear out old leads and locked actions still wait for you.",
  ].join("\n");
  assert.deepEqual(sectionProblems(PERMISSIONS, `${right}\n${twoBullets}`), []);
  assert.match(
    sectionProblems(
      PERMISSIONS,
      `${right}\n- "Keep going if I'm busy": proceeds after a day.\n- Clients can't see it.`
    ).join(),
    MATCHES
  );
});

test("Autopilot never asking is refused, and never asking before a scoped step is not", () => {
  const right = section(PERMISSIONS, ...PERMISSIONS_RIGHT);
  for (const line of [
    '- "Autopilot" asks nothing.',
    "- On Autopilot the agent never pauses for approval.",
    '- "Autopilot" (never asks).',
    '- On "Autopilot" it never asks before inviting a guest.',
    '- On "Autopilot" it never asks before inviting a guest to a meeting.',
    '- "Keep going if I\'m busy": proceeds after a day, never after 7 days.',
  ]) {
    assert.match(
      sectionProblems(PERMISSIONS, `${right}\n${line}`).join(),
      MATCHES,
      line
    );
  }
  for (const line of [
    '- On "Autopilot" it never asks before spending credits.',
    "- Autopilot never pauses for approval before spending credits.",
    '- On "Autopilot" it never asks to spend credits.',
  ]) {
    assert.deepEqual(sectionProblems(PERMISSIONS, `${right}\n${line}`), []);
  }
});

test("Keep going summary lines must name their exceptions when they say it goes ahead", () => {
  const cite = (line: string) => `${line} {${PERMISSIONS}}`;
  const inPart = (line: string) => `${line} {${KEEP_GOING_PART}}`;
  const bad = [
    cite(
      '- The "Autopilot" preset never asks, so it never pauses for approval.'
    ),
    inPart(
      '- With "Keep going if I\'m busy", the agent proceeds after a day, but never after 7 days.'
    ),
  ];
  const good = [
    inPart('- Owners and Admins can change "Keep going if I\'m busy".'),
    inPart(
      "- Members can't change \"Keep going if I'm busy\"; only Owners and Admins act on it."
    ),
    inPart(
      '- "Keep going if I\'m busy" never acts on an ask older than 7 days, or when you\'re set to "Ask every time".'
    ),
    inPart(
      "- With \"Keep going if I'm busy\", the Acquisity Agent goes ahead after a day only on a background job's ask to pause a campaign, switch off one email or lower daily sending limits."
    ),
    inPart(
      '- With "Keep going if I\'m busy", the Cold Email Agent goes ahead after a day, but asks to clear out old leads and locked actions still wait.'
    ),
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: [...bad, ...good], who: [] }), {
    kept: { cannot: good, who: [] },
    refused: bad,
  });
  const outcome = summaryOutcome(summary([], [...bad, ...good]), [
    PERMISSIONS,
    KEEP_GOING_PART,
  ]);
  assert.deepEqual(
    outcome.log,
    bad.map((line) => `  summary line refused by a correction: ${line}`)
  );
  // The part's "who" lines also lack who changes Keep going (ENG-25714).
  assert.equal(outcome.missing.length, 10);
  assert.ok(outcome.missing.some((m) => ALWAYS_ASKS.test(m)));
  const empty = summaryOutcome(summary([], []), [PERMISSIONS]);
  assert.equal(empty.missing.length, 9);
  assert.deepEqual([...empty.short], [PERMISSIONS]);
  const kept = summaryOutcome(
    summary(
      [
        cite(
          '- The "On your campaigns" tab of "Permissions" is for Owners and Admins, and Clients don\'t see the page.'
        ),
        cite("- The Acquisity Agent's chat setting is yours alone."),
        ALL_AGENTS_MAIN,
        cite(
          "- The campaign setting is shared with your team; only Owners and Admins change it."
        ),
        good[0],
      ],
      [
        ...good,
        cite(
          "- On every setting the Acquisity Agent always asks first before a meeting that invites a guest, an email from your own mailbox, a bug report and an answer to a lead's question to the AI SDR."
        ),
        cite('- A new webhook waits for "Create webhook".'),
        ALL_AGENTS_MAIN,
      ]
    ),
    [PERMISSIONS, KEEP_GOING_PART]
  );
  assert.deepEqual(kept.missing, []);
  // The same Keep going line cited to the page itself is refused (ENG-25104).
  const onPage = cite(
    '- Owners and Admins can change "Keep going if I\'m busy".'
  );
  assert.deepEqual(refuseSummaryLines({ cannot: [onPage], who: [] }).refused, [
    onPage,
  ]);
});

test("a summary missing a required fact is asked again, and the last try is kept", async () => {
  const cite = (line: string) => `${line} {${AGENT}}`;
  const short = summary([...ACCESS.slice(0, 3), ACCESS[6]].map(cite), [
    cite(CREDITS_LINE),
  ]);
  const full = summary(ACCESS.map(cite), [cite(CREDITS_LINE)]);
  const run = (texts: string[]) =>
    checkedGuideCall(
      "summary",
      3,
      async () => ({ fresh: true, text: texts.shift() ?? "" }),
      (text, last) => {
        outcomes.push(checkSummary(text, [AGENT], last));
        return text;
      }
    );
  const outcomes: ReturnType<typeof checkSummary>[] = [];
  assert.equal((await run([short, full])).text, full);
  assert.deepEqual(outcomes.at(-1)?.missing, []);
  outcomes.length = 0;
  assert.equal((await run([short, short, short])).text, short);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].missing.length, 1);
  assert.deepEqual([...outcomes[0].short], [AGENT]);
  await assert.rejects(run(["Who can do what"]), NOT_HEADED);
});

// The three sections the widget-guide run 46981675804 wrote at Acquisity
// ee426fb3654c. Each is right, and refusing all three stopped the run. Their
// "lower hand-set limits" reads "lower daily limits" since any lowering goes
// ahead (Acquisity ENG-22850, ENG-23028).
const RUN_46981675804 = [
  [
    '- On every preset, always asks first: guest-invite meetings, own-mailbox email, bug reports, AI SDR lead-question answers; new webhooks wait for "Create webhook".',
    '- "Keep going if I\'m busy" (Owners, Admins): after a day, Acquisity Agent proceeds only on background-job asks to pause a campaign, switch off an email or lower daily limits, others wait; Cold Email Agent proceeds, except clearing old leads and locked actions; never after 7 days or "Ask every time".',
  ],
  [
    '- Always asks first, on every preset: guest-invite meeting, email from your own mailbox, bug report, answer to a lead\'s AI SDR question; new webhook waits for "Create webhook".',
    '- "Keep going if I\'m busy" (Owners, Admins): after a day Acquisity Agent proceeds only on background asks to pause a campaign, switch off one email or lower daily limits, Cold Email Agent proceeds except clearing old leads and locked actions; never over 7 days old or "Ask every time".',
  ],
  [
    '- Every preset ("Ask me first", "Co-pilot", "Autopilot") still asks first for a guest meeting, an email from your mailbox, a bug report and an answer to a lead\'s AI SDR question; webhooks wait for "Create webhook".',
    '- "Keep going if I\'m busy" (Owners, Admins): after a day, the Acquisity Agent proceeds only on a background job\'s ask to pause a campaign, switch off one email or lower daily limits; the Cold Email Agent proceeds except clearing old leads and locked actions; never after 7 days or on "Ask every time".',
  ],
];

test("compressed but right Agent Permissions sections from a real run pass", () => {
  for (const lines of RUN_46981675804) {
    const text = section(
      PERMISSIONS,
      'Get here: "Settings" > "Acquisity Agent" > "Permissions".',
      ...lines
    );
    assert.deepEqual(sectionProblems(PERMISSIONS, text), [], lines[0]);
  }
});

test("compressed wordings that say the opposite are refused", () => {
  const [list, keepGoing] = RUN_46981675804[0];
  const wrong: [string, string][] = [
    [
      list.replace(
        "On every preset, always asks first",
        "Only Co-pilot asks first"
      ),
      keepGoing,
    ],
    [
      list.replace(
        "On every preset, always asks first",
        "On Co-pilot it asks first"
      ),
      keepGoing,
    ],
    [
      list.replace(
        "On every preset, always asks first",
        "Autopilot doesn't ask first"
      ),
      keepGoing,
    ],
    [list.replace("always asks first", "it doesn't ask first"), keepGoing],
    [list, keepGoing.replace("except clearing", "including clearing")],
    [
      list,
      keepGoing.replace(
        "proceeds only on background-job asks to pause a campaign, switch off an email or lower daily limits, others wait",
        "proceeds on any ask, background campaign pauses, emails and limits included"
      ),
    ],
  ];
  for (const lines of wrong) {
    assert.notDeepEqual(lines, RUN_46981675804[0]);
    assert.equal(
      sectionProblems(PERMISSIONS, section(PERMISSIONS, ...lines)).length,
      1,
      lines.join("\n")
    );
  }
});

// The Help Centre's three Keep going asks at Acquisity 8f6df8233648
// (permissions.mdx:71), and the one-ask wording it replaced (ENG-22976).
test("the Help Centre's own background-asks wording passes, and pausing alone is refused", () => {
  const right = section(PERMISSIONS, ...PERMISSIONS_RIGHT);
  const ours =
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits. Every other ask still waits for you.";
  for (const to of [
    "goes ahead after a day with no reply when a background job asked to pause a campaign, switch off one email in a campaign, or lower a campaign's daily sending limits.\n- Every other ask from a background job still waits for you, such as switching an email back on, editing its words, raising hand-set limits, resuming a campaign, replying to a lead or deleting anything.",
    "goes ahead after a day on a background job's ask to pause a campaign, switch off an email or lower daily limits. Otherwise, wait for approval.",
  ]) {
    const text = right.replace(ours, to);
    assert.notEqual(text, right, to);
    assert.deepEqual(sectionProblems(PERMISSIONS, text), [], to);
  }
  for (const to of [
    "goes ahead after a day only when a background job asked to pause a campaign. Every other ask still waits for you.",
    "only on background campaign pauses, not on resumes.",
  ]) {
    const problems = sectionProblems(PERMISSIONS, right.replace(ours, to));
    assert.match(problems.join(), MATCHES, to);
  }
  const cite = (line: string) => `${line} {slug: ${PERMISSIONS}}`;
  // Foreman#492's line at f8f1c443.
  const old = cite(
    '- With "Keep going if I\'m busy", the Acquisity Agent goes ahead after a day only when a background job asked to pause a campaign.'
  );
  assert.deepEqual(refuseSummaryLines({ cannot: [old], who: [] }).refused, [
    old,
  ]);
});

// Since Acquisity ENG-22850 any lowering of a campaign's daily sending limits
// goes ahead, and only raising hand-set ones waits (permissions.mdx:71-72 at
// c060eea05059). Foreman#492's two lines at 41abf79e kept the old rule
// (ENG-23028).
test("lowering only hand-set limits is refused, and raising them waiting is not", () => {
  const right = section(PERMISSIONS, ...PERMISSIONS_RIGHT);
  const ours =
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits. Every other ask still waits for you.";
  for (const to of [
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits. Every other ask still waits, such as raising hand-set limits.",
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits, automatic or set by hand. Every other ask still waits for you.",
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits (even hand-set ones). Every other ask still waits for you.",
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits whether set by hand or not. Every other ask still waits for you.",
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits. Every other ask still waits for you. Lowered limits stay until you change them by hand.",
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits. Every other ask still waits for you. Lowered limits stay until you set them by hand.",
  ]) {
    const text = right.replace(ours, to);
    assert.notEqual(text, right, to);
    assert.deepEqual(sectionProblems(PERMISSIONS, text), [], to);
  }
  for (const to of [
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower hand-set daily limits. Every other ask still waits for you.",
    "goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower the daily sending limits of a campaign whose limits were set by hand. Every other ask still waits for you.",
  ]) {
    const problems = sectionProblems(PERMISSIONS, right.replace(ours, to));
    assert.match(problems.join(), MATCHES, to);
  }
  const wrong = section(
    PERMISSIONS,
    '- "Keep going if I\'m busy" (Owners, Admins): after a day, Acquisity Agent goes ahead only if a background job asked to pause a campaign, switch off one email in it, or lower hand-set daily sending limits; other asks wait. Cold Email Agent too, except clearing old leads, locked actions. Never acts past 7 days or on "Ask every time".'
  );
  assert.match(sectionProblems(PERMISSIONS, wrong).join(), MATCHES);
  const cite = (line: string) => `${line} {slug: ${PERMISSIONS}}`;
  const old = cite(
    '- With "Keep going if I\'m busy", after a day the Acquisity Agent goes ahead only when a background job asked to pause a campaign, switch off one email in a campaign, or lower the daily sending limits of a campaign whose limits were set by hand; every other ask still waits.'
  );
  assert.deepEqual(refuseSummaryLines({ cannot: [old], who: [] }).refused, [
    old,
  ]);
});

// Runs 46987590156 and 46989237174 asked for 62 Agent Permissions words, its
// 31 bold labels' floor (main's section was 46, 54 for the page's growth), and
// each try that fit dropped main's tabs and presets or a fact ENG-22458
// requires (ENG-22623). These lines are run 46987590156's tries and run
// 46981675804's Keep going line, put together.
test("Agent Permissions is asked for room for main's facts and the correction's", () => {
  const both = [
    '- "Ask me first": asks before changes. "Co-pilot" (default): asks before credits, deletes. "Autopilot": acts freely.',
    '- Any preset always asks: guest meetings, own-mailbox email, bug reports, AI SDR lead answers; new webhook waits for "Create webhook".',
    '- "Everywhere", "In chat" (only you), "On your campaigns" (Owners, Admins), "AI SDR".',
    "- Hidden from Clients.",
    RUN_46981675804[0][1],
  ];
  assert.deepEqual(
    sectionProblems(PERMISSIONS, section(PERMISSIONS, ...both)),
    []
  );
  const words = both.join(" ").split(WHITESPACE).length;
  const page = {
    slug: PERMISSIONS,
    text: Array.from({ length: 31 }, (_, i) => `**Label ${i}**`).join(" "),
  };
  assert.equal(articleWords(page), 158);
  assert.equal(articleWords(page, 54), 158);
  assert.equal(articleWords(page, 80), 176);
  assert.ok(articleWords(page) >= words, `${words} words`);
  const other = { ...page, slug: "crm/deals" };
  assert.equal(articleWords(other), 62);
  assert.equal(batchWords([page, other]), 220);
  assert.equal(batchWords([{ slug: "crm/deals", text: "x" }]), 60);
});

// Run 46989237174's second try, word for word but for "lower daily limits"
// (ENG-23028): right but for the Keep going line naming no role (ENG-22623).
const RUN_46989237174 = [
  '- Cannot skip asking, any preset: guest meetings, own-mailbox emails, bug reports, AI SDR lead answers; new webhook needs "Create webhook".',
  '- "Keep going if I\'m busy": after a day, Acquisity Agent continues only background asks to pause a campaign, switch off one email or lower daily limits; Cold Email Agent continues except old-lead clearing, locked actions; never past 7 days or "Ask every time".',
];

test('"cannot skip asking" and "old-lead clearing" pass, and their opposites are refused', () => {
  const [list, keepGoing] = RUN_46989237174;
  const withRole = keepGoing.replace('busy"', 'busy" (Owners, Admins)');
  const right = section(PERMISSIONS, list, withRole);
  assert.deepEqual(sectionProblems(PERMISSIONS, right), []);
  assert.deepEqual(
    sectionProblems(
      PERMISSIONS,
      section(
        PERMISSIONS,
        '- It always asks, on any preset, before guest meetings, own-mailbox email, bug reports, answers to AI SDR lead questions; new webhook waits for "Create webhook".',
        withRole
      )
    ),
    []
  );
  assert.equal(
    sectionProblems(PERMISSIONS, section(PERMISSIONS, ...RUN_46989237174))
      .length,
    1
  );
  for (const [from, to] of [
    ["Cannot skip asking", "Can skip asking"],
    ["except old-lead clearing", "and old-lead clearing"],
    [
      "continues except old-lead clearing, locked actions",
      "continues old-lead clearing after a day, except for locked actions",
    ],
    [
      "bug reports, AI SDR lead answers;",
      "bug reports. AI SDR lead answers go ahead without approval;",
    ],
    [
      "bug reports, AI SDR lead answers;",
      "bug reports; AI SDR lead answers go ahead without approval;",
    ],
    [
      "continues except old-lead clearing, locked actions",
      "continues locked actions after a day, except old-lead clearing",
    ],
    [
      "bug reports, AI SDR lead answers;",
      "bug reports, but can skip asking for AI SDR lead answers;",
    ],
  ]) {
    const text = right.replace(from, to);
    assert.notEqual(text, right, from);
    assert.equal(sectionProblems(PERMISSIONS, text).length, 1, from);
  }
});

test("the role summary must keep the campaigns tab's roles and Clients not seeing the page", () => {
  const cite = (line: string) => `${line} {${PERMISSIONS}}`;
  const own = [
    "- The Acquisity Agent's chat setting is yours alone.",
    "- The campaign setting is shared with your team; only Owners and Admins change it.",
    "- The \"Everywhere\" tab leaves the campaign setting alone when it isn't set up yet, is off or paused, isn't in your plan, or you're a Member.",
  ];
  const missingWho = (who: string[]) =>
    summaryOutcome(summary([...who, ...own].map(cite), []), [
      PERMISSIONS,
    ]).missing.filter((m) => m.includes('("who")'));
  // Main's lines at agent/lib/widget-product-guide.ts on 0922001c, in the tab
  // names of Acquisity 808d2324dd73 (ENG-26088).
  assert.deepEqual(
    missingWho([
      '- Campaign permissions on the "Permissions" tab are hidden from Clients; the "On your campaigns" tab there is for Owners and Admins.',
    ]),
    []
  );
  for (const wrong of [
    [
      '- The "On your campaigns" tab is for Admins only.',
      '- Clients can see the "Permissions" tab.',
    ],
    [
      '- The "On your campaigns" tab is for Owners only, while Admins can use other tabs.',
      '- Clients can see the "Permissions" tab but can\'t change settings.',
    ],
  ]) {
    assert.equal(missingWho(wrong).length, 2, wrong[0]);
  }
  assert.deepEqual(
    missingWho([
      '- The "On your campaigns" tab is for Owners, Admins; Clients don\'t see the "Permissions" tab.',
    ]),
    []
  );
  // Foreman#605's line names the roles before the tab, and the check flagged it
  // on #508, #582, #597 and #605 (ENG-24544).
  for (const tab of [
    '- The campaign setting is one setting shared with your team; only Owners and Admins can see and change it, and only they see the "On your campaigns" tab.',
    '- Only Owners and Admins see the "On your campaigns" tab.',
    '- The "On your campaigns" tab is for Admins and Owners.',
  ]) {
    assert.deepEqual(
      missingWho([tab, "- Client users don't see it."]),
      [],
      tab
    );
  }
  for (const notTab of [
    '- Only Owners see the "On your campaigns" tab, and Admins change other tabs.',
    "- Only Owners and Admins can change the shared campaign setting.",
    "- The shared campaign setting can be changed only by Admins and Owners.",
  ]) {
    assert.equal(
      missingWho([notTab, "- Client users don't see it."]).length,
      1,
      notTab
    );
  }
});

// Foreman#483, #487 and #506 wrote the four always-asks cases one per line, and
// the check flagged every one of those runs as short (ENG-22702).
const ASKS_EACH = [
  "- Always asks first, on every preset, before a meeting that invites a guest.",
  "- Always asks first, on every preset, before an email from your own mailbox.",
  "- Always asks first, on every preset, before a bug report.",
  "- Always asks first, on every preset, before answering a lead's question to the AI SDR.",
];
const [[, KEEP_GOING]] = RUN_46981675804;
const WEBHOOK = '- A new webhook waits for "Create webhook".';

test("the four always-asks cases pass on separate lines and fail when one is missing", () => {
  const split = (asks: string[]) =>
    section(
      PERMISSIONS,
      'Get here: "Settings" > "Acquisity Agent" > "Permissions".',
      ...asks,
      WEBHOOK,
      KEEP_GOING
    );
  assert.deepEqual(sectionProblems(PERMISSIONS, split(ASKS_EACH)), []);
  const nested = [
    "- On every preset, it always asks first before:",
    ...ASKS_EACH.map((line) => `  - ${line.slice(line.indexOf("before") + 7)}`),
  ];
  assert.deepEqual(sectionProblems(PERMISSIONS, split(nested)), []);
  for (const dropped of ASKS_EACH) {
    const problems = sectionProblems(
      PERMISSIONS,
      split(ASKS_EACH.filter((line) => line !== dropped))
    );
    assert.notDeepEqual(problems, [], dropped);
  }
});

test("a summary line that drops a role main's line names is asked for again", () => {
  const previous = {
    limits: new Map([
      [PERMISSIONS, { cannot: [ALL_AGENTS_MAIN], who: [ALL_AGENTS_TAB] }],
    ]),
    sections: new Map([
      [PERMISSIONS, section(PERMISSIONS, "- Members can't change it.")],
    ]),
  };
  const now = (cannot: string[]) =>
    summaryOutcome(summary([ALL_AGENTS_TAB], cannot), [PERMISSIONS], previous);
  // Another of main's lines naming Members doesn't stand in for the rewrite.
  const dropped = now([ALL_AGENTS_607]);
  assert.ok(
    dropped.missing.includes(
      `${PERMISSIONS} summary line dropped role: Member (main: ${ALL_AGENTS_MAIN})`
    )
  );
  assert.deepEqual([...dropped.short], [PERMISSIONS]);
  assert.throws(
    () =>
      checkSummary(
        summary([ALL_AGENTS_TAB], [ALL_AGENTS_607]),
        [PERMISSIONS],
        false,
        previous
      ),
    DROPPED_MEMBER
  );
  const roleMessages = (cannot: string[]) =>
    now(cannot).missing.filter((m) => m.includes("dropped role"));
  assert.deepEqual(roleMessages([ALL_AGENTS_MAIN]), []);
  // A line rewritten past recognition, or removed, isn't judged by this check.
  assert.deepEqual(roleMessages([]), []);
  // The role must still be in the section the summary was written from.
  const withoutRole = {
    ...previous,
    sections: new Map([[PERMISSIONS, section(PERMISSIONS, "- No roles.")]]),
  };
  assert.deepEqual(
    summaryOutcome(
      summary([], [ALL_AGENTS_607]),
      [PERMISSIONS],
      withoutRole
    ).missing.filter((m) => m.includes("dropped role")),
    []
  );
});

test("both Everywhere lines must keep every case, Members included", () => {
  const missing = (who: string[], cannot: string[]) =>
    summaryOutcome(summary(who, cannot), [PERMISSIONS]).missing.filter((m) =>
      m.includes("Everywhere")
    ).length;
  const lower = ALL_AGENTS_MAIN.replace("Member", "member");
  assert.equal(missing([ALL_AGENTS_MAIN], [ALL_AGENTS_MAIN]), 0);
  assert.equal(missing([lower], [lower]), 0);
  assert.equal(missing([ALL_AGENTS_MAIN], [ALL_AGENTS_607]), 1);
  // Main's Member-only line isn't the list non-owners are told.
  assert.equal(missing([ALL_AGENTS_TAB], [ALL_AGENTS_MAIN]), 1);
  for (const dropped of [
    "isn't set up yet, ",
    "is off or paused, ",
    "off or ",
    "isn't in your plan, ",
  ]) {
    const line = ALL_AGENTS_MAIN.replace(dropped, "");
    assert.equal(missing([line], [ALL_AGENTS_MAIN]), 1, dropped);
    assert.equal(missing([ALL_AGENTS_MAIN], [line]), 1, dropped);
  }
});

// Lines from regeneration 3da90035 and its parent, whose roles were kept
// (lowercased, or a line split in two), and main's Reset onboarding line.
const RECORDING = "crm/call-recordings-and-call-log";
const MEMBERS = "workspace-settings/members";
const GENERAL = "workspace-settings/general";
const BILLING = "workspace-settings/billing";
const RESET_ONBOARDING = `- Owners and Admins can use "Reset onboarding". {${GENERAL}}`;

test("a rewrite keeping a role in lowercase, a split line, and a short line are judged right", () => {
  const previous = {
    limits: new Map([
      [
        RECORDING,
        {
          cannot: [],
          who: [
            `- Owners and admins set "Record outgoing calls by default" and "Call transcripts" in "Settings" > "Phone" > "Calling". {${RECORDING}}`,
          ],
        },
      ],
      [
        MEMBERS,
        {
          cannot: [],
          who: [
            `- Admins can't change Owners' roles; a sole Owner can't change their own role. {${MEMBERS}}`,
          ],
        },
      ],
      [GENERAL, { cannot: [], who: [RESET_ONBOARDING] }],
    ]),
    sections: new Map(
      [RECORDING, MEMBERS, GENERAL].map((slug) => [
        slug,
        section(slug, "- Owners and Admins only."),
      ])
    ),
  };
  const roles = (slug: string, who: string[]) =>
    droppedSummaryRoles(slug, { cannot: [], who }, previous);
  assert.deepEqual(
    roles(RECORDING, [
      `- Only owners and admins can change the "Record outgoing calls by default" and "Call transcripts" settings under "Settings" > "Phone" > "Calling". {${RECORDING}}`,
    ]),
    []
  );
  assert.deepEqual(
    roles(MEMBERS, [
      `- Admins can't change Owners or make Owners. {${MEMBERS}}`,
      `- A sole Owner can't change their own role until another Owner exists. {${MEMBERS}}`,
    ]),
    []
  );
  // A citation's lowercase slug names no role.
  const settings = `- Members view settings only. {${MEMBERS}}`;
  assert.deepEqual(
    droppedSummaryRoles(
      MEMBERS,
      { cannot: [], who: [settings.replace("Members", "Clients")] },
      {
        ...previous,
        limits: new Map([[MEMBERS, { cannot: [], who: [settings] }]]),
        sections: new Map([[MEMBERS, section(MEMBERS, "- Members view.")]]),
      }
    ),
    [`${MEMBERS} summary line dropped role: Member (main: ${settings})`]
  );
  // Main's own line may write the role in lowercase (crm/people on main).
  const assign = `- Auto-assign for new leads ("Settings" > "Lead assignment") is set by owners and admins; members can view only. {crm/people}`;
  assert.deepEqual(
    droppedSummaryRoles(
      "crm/people",
      { cannot: [], who: [assign.replace("members", "clients")] },
      {
        limits: new Map([["crm/people", { cannot: [], who: [assign] }]]),
        sections: new Map([
          ["crm/people", section("crm/people", "- Members can view only.")],
        ]),
      }
    ),
    [`crm/people summary line dropped role: Member (main: ${assign})`]
  );
  // Regeneration e0ae0cf6 split main's Billing line in three.
  const billing = {
    limits: new Map([
      [
        BILLING,
        {
          cannot: [],
          who: [
            `- Owners see all of "Billing"; Admins see only email domains and phone funds, plus a note that the owner sees plan, credits and invoices; Members and Clients have no "Billing" page. {${BILLING}}`,
          ],
        },
      ],
    ]),
    sections: new Map([
      [BILLING, section(BILLING, "- Owners, Admins, Members and Clients.")],
    ]),
  };
  assert.deepEqual(
    droppedSummaryRoles(
      BILLING,
      {
        cannot: [],
        who: [
          `- Owners see all of "Billing", even before a subscription exists. {${BILLING}}`,
          `- Admins see only email domains and phone funds in "Billing", plus a note that the workspace owner sees plan, credits and invoices. {${BILLING}}`,
          `- Members and Clients have no "Billing" in the left menu. {${BILLING}}`,
        ],
      },
      billing
    ),
    []
  );
  assert.deepEqual(
    roles(GENERAL, [`- Owners can use "Reset onboarding". {${GENERAL}}`]),
    [`${GENERAL} summary line dropped role: Admin (main: ${RESET_ONBOARDING})`]
  );
  // The stored summary is refused for the same drop, and reused without it.
  assert.equal(
    reusableSummary(
      GENERAL,
      {
        cannot: [],
        who: [`- Owners can use "Reset onboarding". {${GENERAL}}`],
      },
      previous
    ),
    false
  );
  assert.equal(
    reusableSummary(GENERAL, { cannot: [], who: [RESET_ONBOARDING] }, previous),
    true
  );
});

test("a line needing both the Cold Email Agent and the AI SDR for clients to view campaigns is refused (ENG-25228)", () => {
  // Foreman#770's Team Members & Roles lines at bot/widget-guide. The page at
  // Acquisity 4f4abb3e4f99 says either one is enough.
  const both = [
    `- Clients can't view campaigns unless the partner enables the Cold Email Agent and AI SDR on a white-label portal. {${MEMBERS}}`,
    `- On white-label portals the partner can enable the Cold Email Agent and AI SDR for clients, who can then view campaigns. {${MEMBERS}}`,
    `- Clients can view campaigns when both agents are enabled. {${MEMBERS}}`,
    `- Clients can view campaigns when both the Cold Email Agent and the AI SDR are enabled. {${MEMBERS}}`,
    `- Clients can view campaigns when the Cold Email Agent plus AI SDR are on. {${MEMBERS}}`,
  ];
  const either = [
    `- Clients can't view campaigns unless the partner enables the Cold Email Agent or the AI SDR on a white-label portal. {${MEMBERS}}`,
    `- On white-label portals the partner can turn on the Cold Email Agent and AI SDR for clients. Clients can view campaigns when either one is on. {${MEMBERS}}`,
    `- On white-label portals the partner can turn on the Cold Email Agent, the AI SDR or both for clients, who can then view campaigns. {${MEMBERS}}`,
    `- Clients can't create or view campaigns unless the partner enables the Cold Email Agent or the AI SDR. {${MEMBERS}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [], who: [...both, ...either] }).refused,
    both
  );
  const page = (...lines: string[]) =>
    sectionProblems(
      MEMBERS,
      [`### Team Members & Roles {slug: ${MEMBERS}}`, ...lines].join("\n")
    );
  assert.equal(page(both[1].replace(` {${MEMBERS}}`, "")).length, 1);
  assert.deepEqual(page(either[1].replace(` {${MEMBERS}}`, "")), []);
});

test("a summary line making the AI Account Manager a Client's only AI tool must also name Chat (ENG-22637)", () => {
  // Foreman#857's guide (Acquisity 46edf67c151d), "Who can do what". The page
  // gives Clients read-only Chat on an Acquisity workspace with the Agent.
  const alone = [
    `- Clients get no AI tools beyond the Client Portal's AI Account Manager (limited). On white-label portals the partner can also enable Cold Email Agent or AI SDR for clients. {${MEMBERS}}`,
    `- Client: the only AI tool is the Client Portal's AI Account Manager. {${MEMBERS}}`,
    `- Clients have no other AI tools than the AI Account Manager. {${MEMBERS}}`,
  ];
  const withChat = [
    `- Clients get no AI tools beyond the Client Portal's AI Account Manager, and, on an Acquisity workspace with the Acquisity Agent, its read-only "Chat", never on a white-label partner portal. On a white-label portal the partner can turn on the Cold Email Agent or the AI SDR for clients. {${MEMBERS}}`,
    `- On an Acquisity workspace with the Acquisity Agent turned on, Clients can also ask it about their campaigns and results in "Chat", read only. Clients on a white-label partner portal don't get it. {${MEMBERS}}`,
    "- Clients do not see workspace settings at all. They have limited AI tools, cannot create campaigns, and can manage the CRM when CRM is enabled for the workspace. {workspace-settings}",
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [], who: [...alone, ...withChat] }).refused,
    alone
  );
});

// Run 52679411290's second try at Acquisity 51879fd78c18, both right: the
// "never asks" it denies, and the mailbox item before "always asks first"
// on its own My Day line (ENG-26195).
test("a denied never asks and an item before always asks first pass", () => {
  const [presets, , ...rest] = PERMISSIONS_RIGHT;
  const text = section(
    PERMISSIONS,
    presets,
    '- No preset skips everything. On "Ask me first", "Co-pilot" and "Autopilot" alike, the agent always asks first before: a meeting that invites a guest, a bug report to the Acquisity team, an answer to a question a lead asked the AI SDR. "Autopilot" does not mean it never asks.',
    '- Only on workspaces where "My Day" has been turned on: an email from your own mailbox also always asks first, on every preset.',
    ...rest
  );
  assert.deepEqual(sectionProblems(PERMISSIONS, text), []);
  for (const wrong of [
    text.replace("does not mean it never asks", "means it never asks"),
    text.replace(
      "an email from your own mailbox also always asks first",
      "an email from your own mailbox goes ahead, though the rest always asks first"
    ),
  ]) {
    assert.notDeepEqual(sectionProblems(PERMISSIONS, wrong), [], wrong);
  }
});
