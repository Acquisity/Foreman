import assert from "node:assert/strict";
import { test } from "node:test";
import { guideFor } from "./widget-chat.js";
import { finishedSummary } from "./widget-guide-cache.js";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  checkSummary,
  featureRuleOnPage,
  pageSections,
  refuseBatch,
  refuseSummaryLines,
  reusableSummary,
  summaryOutcome,
} from "./widget-guide-corrections.js";

// Wrong lines are Foreman#725's at a2cd6795 (ENG-25104). Right lines follow the
// Help Centre at Acquisity 2bd2a3f0521f.
const CALLING = "crm/calling-and-texting";
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const SETTINGS = "cold-email-agent/settings";
const AI_AGENT = "cold-email-agent/campaigns/managing-campaigns/ai-agent";
const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";

const REFUSED = /corrections refused/u;
const SUMMARY_REFUSED = /summary refused/u;

const refused = (...lines: string[]) =>
  refuseSummaryLines({ cannot: lines, who: [] }).refused;

test("the Phone numbers facts aren't put behind Phone Calling, and its link is", () => {
  const numbers = [
    '- Workspace owners and admins add numbers in "Settings", under "CRM", on "Phone & dialling".',
    '- Each number shows a health status ("Healthy", "Watch", "Being fixed" or "Retired") and has a daily limit on new people it calls.',
  ];
  const gated = section(
    CALLING,
    "- **Phone numbers** (only on workspaces where Phone Calling has been turned on)",
    ...numbers
  );
  assert.notDeepEqual(wrongClaims(CALLING, gated), []);
  // The same slip in each other layout the guide writes a gate in.
  for (const layout of [
    '- Only on workspaces where Phone Calling has been turned on: workspace owners and admins add numbers on "Phone & dialling".',
    "**Phone numbers**\n- Only on workspaces where Phone Calling has been turned on.",
    "- **Phone numbers** — only on workspaces where Phone Calling has been turned on",
    "- Phone numbers are only on workspaces where Phone Calling has been turned on.",
  ]) {
    assert.notDeepEqual(
      wrongClaims(CALLING, section(CALLING, layout, ...numbers)),
      [],
      layout
    );
  }
  const right = section(
    CALLING,
    "- **Phone numbers**",
    ...numbers,
    "- Only on workspaces where Phone Calling has been turned on: steps and details are in Phone Numbers and Number Health (crm/phone-numbers).",
    '- Only on workspaces where Phone Calling has been turned on: "Phone Numbers" covers getting numbers, automatic numbers, number health and daily limits.'
  );
  assert.deepEqual(wrongClaims(CALLING, right), []);
});

test("the Power Dialer's Contact hours rule is refused on the calling page and kept in its part", () => {
  const rule =
    "- When Contact hours is on for your workspace, the Power Dialer only calls inside them, in the person's own time zone.";
  const page = section(
    CALLING,
    "- Calls and texts are saved on each person's record."
  );
  const part = section(`${CALLING}@power_dialer`, rule);
  assert.notDeepEqual(
    wrongClaims(CALLING, `${section(CALLING, rule)}\n\n${part}`),
    []
  );
  assert.deepEqual(wrongClaims(CALLING, `${page}\n\n${part}`), []);
});

test("Keep going is refused on the Agent Permissions page and kept in its cold_email_engine part", () => {
  const line = '  - Owners and Admins can change "Keep going if I\'m busy".';
  const page = section(PERMISSIONS, "- Who can do what:", line);
  const part = section(`${PERMISSIONS}@cold_email_engine`, line);
  assert.equal(wrongClaims(PERMISSIONS, page).length, 1);
  assert.deepEqual(
    wrongClaims(
      PERMISSIONS,
      `${section(PERMISSIONS, "- Who can do what:")}\n\n${part}`
    ),
    []
  );
});

// Acquisity#13174 (18d40ce147f) added cold_email_engine `not` gates, so the
// feature's gates stay in their page with its condition and there is no
// cold_email_engine part; the lines are runs 51680659931's and 51679555963's
// (ENG-25711).
test("an onlyInPart fact passes on a line whose group names its feature", () => {
  const keepGoing =
    '"Keep going if I\'m busy" sits on the "Everywhere" tab. Owners and Admins can change it.';
  const bounce =
    "Bounce alert: when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign.";
  const right = [
    [
      PERMISSIONS,
      `- Only on workspaces where Cold Email Engine has been turned on: ${keepGoing}`,
    ],
    [
      PERMISSIONS,
      '**"Keep going if I\'m busy" (only on workspaces where Cold Email Engine has been turned on)**',
      `- ${keepGoing}`,
    ],
    [SETTINGS, `- Only on workspaces with Cold Email Engine: ${bounce}`],
  ];
  for (const [slug, ...lines] of right) {
    assert.deepEqual(
      wrongClaims(slug, section(slug, ...lines)),
      [],
      lines.join("\n")
    );
  }
  const wrong = [
    [PERMISSIONS, `- ${keepGoing}`],
    [
      PERMISSIONS,
      `Get here: "Settings" > "Acquisity Agent" > "Permissions". ${keepGoing}`,
    ],
    [
      PERMISSIONS,
      `- Only on workspaces where Cold Email Engine has not been turned on: ${keepGoing}`,
    ],
    [SETTINGS, `- Only on workspaces without Cold Email Engine: ${bounce}`],
    [
      SETTINGS,
      "**Only on workspaces where Cold Email Engine has been turned on**",
      "- Pausing: asks first.",
      "### Other {slug: cold-email-agent/settings}",
      `- ${bounce}`,
    ],
  ];
  for (const [slug, ...lines] of wrong) {
    assert.notDeepEqual(
      wrongClaims(slug, section(slug, ...lines)),
      [],
      lines.join("\n")
    );
  }
  const summary = `- Only on workspaces where Cold Email Engine has been turned on: Owners and Admins can change "Keep going if I'm busy". {${PERMISSIONS}}`;
  assert.deepEqual(
    refused(
      `- Owners and Admins can change "Keep going if I'm busy". {${PERMISSIONS}}`,
      summary
    ),
    [
      `- Owners and Admins can change "Keep going if I'm busy". {${PERMISSIONS}}`,
    ]
  );
});

// In the tab names of Acquisity 808d2324dd73 (ENG-26088).
test("the Permissions tab on the cold email settings carries its Acquisity Agent condition", () => {
  const wrong = [
    '- The "Permissions" tab\'s "Everywhere" tab sets one preset for your campaigns and your chats together, with an "Undo" if you change your mind.',
  ];
  // The page's pinned path replaces the model's own "Get here:" line, so that
  // line is never published and isn't refused (ENG-26201).
  assert.deepEqual(
    wrongClaims(
      SETTINGS,
      section(
        `${SETTINGS}@cold_email_engine`,
        'Get here: "Settings" > "Acquisity Agent" > "Cold email" (the same settings are at "Settings" > "Acquisity Agent" > "Permissions", "On your campaigns" tab)'
      )
    ),
    []
  );
  for (const line of wrong) {
    assert.notDeepEqual(
      wrongClaims(SETTINGS, section(`${SETTINGS}@cold_email_engine`, line)),
      [],
      line
    );
  }
  assert.deepEqual(
    wrongClaims(
      SETTINGS,
      section(
        `${SETTINGS}@cold_email_engine`,
        'Get here: "Settings" > "Acquisity Agent" > "Cold email"',
        '- Only on workspaces where Cold Email Engine and the Acquisity Agent have both been turned on: the same settings are on "Settings" > "Acquisity Agent" > "Permissions", on the "On your campaigns" tab. Its "Everywhere" tab sets one preset for your campaigns and your chats together.'
      )
    ),
    []
  );
});

// The wrong lines are main's at 11f889d1 and Foreman#807's at 0340685a
// (ENG-25501); the Help Centre puts the Undo text in an acquisity_agent gate
// at Acquisity fe8065e91530, in the names of 808d2324dd73 (ENG-26088).
test("the Permissions tab on the AI Agent tab carries its Acquisity Agent condition", () => {
  const part = `${AI_AGENT}@cold_email_engine`;
  const undo =
    'open "Settings" > "Acquisity Agent" > "Permissions" and click "Undo" next to it in the activity list.';
  for (const line of [
    `- To undo a change the agent made without asking, ${undo}`,
    '- Owners and admins also see an "Undo in Permissions" link on that page.',
  ]) {
    assert.notDeepEqual(wrongClaims(AI_AGENT, section(part, line)), [], line);
  }
  // Main's layout: the condition only on the bullet above the Undo lines.
  assert.notDeepEqual(
    wrongClaims(
      AI_AGENT,
      section(
        part,
        "- When the Acquisity Agent is turned on:",
        `  - To undo a change the agent made without asking, ${undo} Only Owners and Admins can use "Undo".`
      )
    ),
    []
  );
  assert.deepEqual(
    wrongClaims(
      AI_AGENT,
      section(
        part,
        `- Only on workspaces where the Acquisity Agent has been turned on: to undo a change the agent made without asking, ${undo}`,
        '- When the Acquisity Agent is turned on, Owners and admins also see an "Undo in Permissions" link on the "Agent activity" page.'
      )
    ),
    []
  );
  const wrong = [
    `- Only Owners and Admins can use "Undo" for agent actions in "Settings" > "Acquisity Agent" > "Permissions". {${AI_AGENT}}`,
    `- Owners and Admins also see an "Undo in Permissions" link on the "Agent activity" page. {${part}}`,
  ];
  const right = [
    `- Only on workspaces where the Acquisity Agent has been turned on, only Owners and Admins can use "Undo" in "Settings" > "Acquisity Agent" > "Permissions". {${AI_AGENT}}`,
  ];
  assert.deepEqual(refused(...wrong, ...right), wrong);
});

// The right lines are main's at 11f889d1, with the Settings names of
// Acquisity 808d2324dd73 (ENG-26088); each page shows to workspaces without
// the Acquisity Agent (ENG-25501).
test("Agent permissions carries its Acquisity Agent condition on every page shown without it", () => {
  const pages = [
    {
      right:
        '- Where Acquisity Agent has been turned on, the permissions button in the message box sets how much the agent does before it checks with you. Set chat and your campaigns at once in "Settings" > "Acquisity Agent" > "Permissions".',
      slug: "ai-consultant",
      wrong:
        '- Set chat and your campaigns at once in "Settings" > "Acquisity Agent" > "Permissions".',
    },
    {
      right:
        '- "Acquisity Agent guides" (only on workspaces where the Acquisity Agent has been turned on): start with Acquisity Agent, or go to Agent Permissions.',
      slug: "ai-consultant/faq",
      wrong:
        '- "Acquisity Agent guides": start with Acquisity Agent, or go to Agent Permissions.',
    },
    {
      right:
        "- On workspaces where the Acquisity Agent is turned on, it replaces the modes. To choose how often it checks with you first, use Agent Permissions.",
      slug: "ai-consultant/faq/what-are-the-ai-consultant-modes",
      wrong:
        "- To choose how often it checks with you first, use Agent Permissions.",
    },
    {
      right:
        '- "Acquisity Agent": its "Permissions" tab (only where the Acquisity Agent is turned on) sets how much your agent does before it checks with you.',
      slug: "workspace-settings",
      wrong:
        '- "Acquisity Agent": its "Permissions" tab sets how much your agent does before it checks with you.',
    },
  ];
  for (const { right, slug, wrong } of pages) {
    assert.deepEqual(wrongClaims(slug, section(slug, right)), [], slug);
    assert.notDeepEqual(wrongClaims(slug, section(slug, wrong)), [], slug);
    assert.deepEqual(
      refused(`${wrong} {${slug}}`, `${right} {${slug}}`),
      [`${wrong} {${slug}}`],
      slug
    );
  }
});

// The wrong lines are Foreman#811's at fd63e70 and main's at a1690af2
// (ENG-25515); the Help Centre puts the chat text in an acquisity_agent gate
// inside the cold_email_engine one at Acquisity 6186f4b41617.
test("asking in chat to change a Never action carries its Acquisity Agent condition", () => {
  const part = `${OPTIONS}@cold_email_engine`;
  for (const line of [
    '- In chat, an owner or admin asking to change a "Never" action is offered "Ask me first", changed after confirmation. Others are told to ask an owner or admin.',
    '- Acquisity Agent chat: for an owner or admin asking to change a "Never" action, it offers "Ask me first" and changes it after confirmation.',
    '- In chat, an owner or admin asking to change a "Never" action is offered "Ask me first", changed after confirmation.',
    "- Other members are told to ask an owner or admin.",
  ]) {
    assert.notDeepEqual(wrongClaims(OPTIONS, section(part, line)), [], line);
  }
  assert.deepEqual(
    wrongClaims(
      OPTIONS,
      section(
        part,
        '- Only on workspaces where the Acquisity Agent has been turned on, an owner or admin asking it in chat to change a "Never" action is offered "Ask me first", changed after confirmation. Where the Acquisity Agent is turned on, others are told to ask an owner or admin.'
      )
    ),
    []
  );
  const wrong = [
    `- Only on workspaces where the Cold Email Agent settings are turned on, in the Acquisity Agent chat, an owner or admin who asks to change a "Never" action is offered "Ask me first", and it changes after confirmation; others are told to ask an owner or admin. {${part}}`,
    `- In the Acquisity Agent chat, an owner or admin who asks to change a "Never" action is offered "Ask me first", and it changes after confirmation. {${part}}`,
    `- An owner or admin who asks to change a "Never" action in chat is offered "Ask me first". {${part}}`,
  ];
  const right = [
    `- Only on workspaces where the Acquisity Agent has been turned on, an owner or admin who asks it in chat to change a "Never" action is offered "Ask me first", and it changes after confirmation; others are told to ask an owner or admin. {${part}}`,
    `- Only on workspaces where the Cold Email Agent settings are turned on, only owners and admins see and change the "Acquisity Agent" section on the campaign "Settings" tab; other members see a note saying so. {${part}}`,
  ];
  assert.deepEqual(refused(...wrong, ...right), wrong);
});

// The right lines are the widget-guide runs' on 24 Dec 2026 (51677836427,
// 51679555963), refused on main at 5dfa2405 (ENG-25711): the Help Centre's
// acquisity_agent gate sits inside the cold_email_engine one, so the model
// names both features.
test("a line naming Cold Email Engine and the Acquisity Agent together carries the condition", () => {
  const part = `${OPTIONS}@cold_email_engine`;
  const never =
    'the Acquisity Agent follows these settings too. If a workspace owner or admin asks it in chat to change an action set to "Never", it asks whether to set that action to "Ask me first". Other members are told to ask an owner or admin.';
  const undo =
    'Owners and Admins also see an "Undo in Permissions" link on the "Agent activity" page.';
  const right = [
    `- Only on workspaces where both "Cold Email Engine" and "Acquisity Agent" have been turned on: ${never}`,
    `- Only on workspaces where both Cold Email Engine and Acquisity Agent have been turned on: ${never}`,
    `- Only on workspaces with Cold Email Engine and Acquisity Agent both turned on: ${never}`,
    `- Only where Cold Email Engine and the Acquisity Agent have both been turned on: ${never}`,
    `- Only where Cold Email Engine and the Acquisity Agent are both turned on: ${undo}`,
    `- Only where Cold Email Engine and Acquisity Agent are both on: ${never}`,
    `- Only where Cold Email Engine and the Acquisity Agent have been turned on: ${undo}`,
    `- ${undo} This applies only where Cold Email Engine and Acquisity Agent are both turned on.`,
  ];
  for (const line of right) {
    assert.deepEqual(wrongClaims(OPTIONS, section(part, line)), [], line);
  }
  const wrong = [
    `- Follows each campaign's settings: when a campaign's Cold Email Agent setting for an action is "Never", the agent doesn't make that change. In chat it asks a workspace owner or admin whether to set the action to "Ask me first". Other members are told to ask an owner or admin. {${part}}`,
    `- Only where Cold Email Engine and the Acquisity Agent have not been turned on: ${never} {${part}}`,
    `- Only where Cold Email Engine and the Acquisity Agent are not both turned on: ${never} {${part}}`,
  ];
  assert.deepEqual(
    refused(...wrong, ...right.map((line) => `${line} {${part}}`)),
    wrong
  );
  const lessons =
    "the cold email agent and Acquisity Agent read only all-campaign lessons. {ai-sdr/knowledge-base}";
  assert.deepEqual(
    refused(
      `- Only where Cold Email Engine and the Acquisity Agent have not been turned on: ${lessons}`,
      `- Only on workspaces with Cold Email Engine and Acquisity Agent both turned on: ${lessons}`
    ),
    [
      `- Only where Cold Email Engine and the Acquisity Agent have not been turned on: ${lessons}`,
    ]
  );
});

test("summary lines that drop their gate's condition are refused", () => {
  const wrong = [
    '- "Write it for me" is limited to 20 drafts an hour. {crm/sequences}',
    '- With the "Zoom" meeting link type, Acquisity creates each meeting with automatic recording off, so your own Zoom "Automatic recording" setting does not apply, unless a Zoom admin has locked it on. Recording to Zoom\'s cloud needs a paid Zoom plan. {account-settings}',
    '- A conflicting saved "Teach it something new" item changes nothing until you choose to replace or keep both. {ai-sdr/knowledge-base}',
    "- If every campaign chosen for a lesson is deleted, it applies nowhere. {ai-sdr/knowledge-base}",
    "- The cold email agent and Acquisity Agent read only all-campaign lessons. {ai-sdr/knowledge-base}",
    `- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone. {${CALLING}}`,
    // The opposite condition, or "Acquisity Agent on" with no gate.
    "- Only on workspaces where the Acquisity Agent has not been turned on: lessons apply only to the AI SDR. {ai-sdr/knowledge-base}",
    '- "Permissions" sets the Acquisity Agent on Autopilot from its "Everywhere" tab. {cold-email-agent/settings}',
  ];
  const right = [
    '- On workspaces without Phone Calling, "Write it for me" is limited to 20 drafts an hour. {crm/sequences}',
    '- On workspaces without Zoom Cloud Recordings, with the "Zoom" meeting link type Acquisity creates each meeting with automatic recording off. {account-settings}',
    '- "Teach it something new" is for owners and admins, only on workspaces where Acquisity Agent is turned on, and the box shows only when the workspace uses Acquisity Brain. {ai-sdr/knowledge-base}',
    "- Only on workspaces where the Acquisity Agent has been turned on: the cold email agent and Acquisity Agent read only all-campaign lessons. {ai-sdr/knowledge-base}",
    "- On workspaces that don't have Zoom Cloud Recordings, Acquisity creates each meeting with automatic recording off. {account-settings}",
    `- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone. {${CALLING}@power_dialer}`,
  ];
  assert.deepEqual(refused(...wrong, ...right), wrong);
});

// The part facts the page's own lines aren't asked for are asked of their
// parts' lines.
test("each gated part's summary keeps its own limits", () => {
  const summary = (lines: string[]) =>
    summaryOutcome(
      ["## Who can do what", "## What Acquisity cannot do", ...lines].join(
        "\n"
      ),
      [CALLING, `${CALLING}@texting`, `${CALLING}@power_dialer`]
    );
  // The page's own requirements are tested in the ticket corrections.
  const inPart = (line: string) => line.includes(`${CALLING}@`);
  const page =
    '- Calls and texts are blocked when the person\'s status is "Do not contact" or the number is on the do-not-contact list. {crm/calling-and-texting}';
  const empty = summary([page]);
  assert.deepEqual([...empty.short].filter(inPart), [
    `${CALLING}@texting`,
    `${CALLING}@power_dialer`,
  ]);
  assert.equal(empty.missing.filter(inPart).length, 3);
  const full = summary([
    page,
    `- Until A2P registration is complete, texts from your numbers may be blocked. {${CALLING}@texting}`,
    `- Texts to a person who replied STOP are blocked until they reply START. {${CALLING}@texting}`,
    `- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone. {${CALLING}@power_dialer}`,
  ]);
  assert.deepEqual(full.missing.filter(inPart), []);
});

// The generator's own batch check, on a page with its parts out of order.
test("a distilled batch is grouped by page, and an onlyInPart fact is refused only outside its part", () => {
  const rule =
    "- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone.";
  const other = section(
    PERMISSIONS,
    "- Agent permissions set how much your agents do."
  );
  const text = (pageLine: string) =>
    [
      section(`${CALLING}@power_dialer`, rule),
      other,
      section(CALLING, pageLine),
      section(`${CALLING}@texting`, "- Texts need A2P registration."),
    ].join("\n\n");
  const right = text("- Calls and texts are saved on each person's record.");
  const pages = pageSections(right);
  assert.deepEqual([...pages.keys()], [CALLING, PERMISSIONS]);
  assert.ok(pages.get(CALLING)?.startsWith(`### Title {slug: ${CALLING}}`));
  const batch = [{ slug: CALLING, text: "" }];
  assert.doesNotThrow(() => refuseBatch(batch, right, true));
  assert.throws(() => refuseBatch(batch, text(rule), true), REFUSED);
});

// Foreman#793's two Agent mode lines, and the right lines from the Help Centre
// at Acquisity 03cc0dd92d6a (ENG-25412): a line citing only a gated part is
// hidden from the workspaces without its feature, so a rule for them is lost.
test("a rule for workspaces without a gated part's feature is asked again off its gate", () => {
  const part = `${SETTINGS}@cold_email_engine`;
  const previous = {
    limits: new Map(),
    sections: new Map([
      [SETTINGS, `### Overview {slug: ${SETTINGS}}\n- The page sets defaults.`],
      [part, `### Agent mode {slug: ${part}}\n- Bounce alert.`],
    ]),
  };
  const wrong = [
    `- Without Agent mode, the agent does not pause a campaign by itself: "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action. In Agent mode, when 8% or more of a campaign's new leads bounce on their first email, the agent pauses it, or asks first if that's how pausing is set; set to Never, it only shows the alert. {${part}}`,
    `- With Agent mode, when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign, or asks first if pausing is set that way; set to Never, it only shows the alert. Without Agent mode, the agent does not pause a campaign by itself. {${part}}`,
  ];
  const right = [
    `- Without Agent mode, the agent does not pause a campaign by itself: "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action. {${SETTINGS}}`,
    `- With Agent mode, when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign, or asks first if pausing is set that way; set to Never, it only shows the alert. {${part}}`,
    `- With Agent mode: leads removed by "Clear out old leads" can't be brought back, even without waiting for a replacement. {${part}}`,
  ];
  const summary = (lines: string[]) =>
    ["## Who can do what", "## What Acquisity cannot do", ...lines].join("\n");
  const outcome = summaryOutcome(
    summary([...wrong, ...right]),
    [SETTINGS, part],
    previous
  );
  const hidden = outcome.missing.filter((m) => m.includes("behind its gate"));
  assert.equal(hidden.length, 2);
  assert.ok(hidden.every((m) => m.startsWith(part)));
  assert.deepEqual(
    [...outcome.short].filter((s) => s === part),
    [part]
  );
  assert.throws(
    () => checkSummary(summary(wrong), [SETTINGS, part], false, previous),
    SUMMARY_REFUSED
  );
  assert.deepEqual(
    summaryOutcome(summary(right), [SETTINGS, part], previous).missing.filter(
      (m) => m.includes("behind its gate")
    ),
    []
  );
  assert.equal(
    reusableSummary(part, { cannot: wrong.slice(1), who: [] }, previous),
    false
  );
  assert.equal(
    reusableSummary(part, { cannot: right.slice(1), who: [] }, previous),
    true
  );
});

test("a rule for workspaces without a part stays on its page through the finished guide", () => {
  const part = `${SETTINGS}@cold_email_engine`;
  const sections = new Map([
    [
      SETTINGS,
      `### Overview {slug: ${SETTINGS}}\n- This page sets the defaults new campaigns start from.`,
    ],
    [
      part,
      `### Agent mode {slug: ${part}}\n- Bounce alert: when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign. (Without Agent mode, the agent does not pause a campaign by itself.)`,
    ],
  ]);
  // Scores 0.857 on the page's words and 1.0 on the part's, so citeParts
  // moved it behind the gate.
  const rule = `- Without Agent mode, the agent does not pause a campaign by itself. {${SETTINGS}}`;
  const bounce = `- When 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign. {${SETTINGS}}`;
  const summary = finishedSummary(
    [SETTINGS, part],
    new Map([[SETTINGS, { cannot: [rule, bounce], who: [] }]]),
    sections
  );
  assert.ok(summary.includes(rule), summary);
  assert.ok(
    summary.includes(
      `bounce on their first email, the agent pauses that campaign. {${part}}`
    )
  );
  const guide = `${summary}\n## Articles\n${[...sections.values()].join("\n\n")}\n`;
  const without = guideFor(
    { hidden: new Set(), off: new Set(["cold_email_engine"]) },
    guide
  );
  assert.ok(without.includes("Without Agent mode, the agent does not pause"));
  assert.ok(!without.includes("the agent pauses that campaign. {"));
});

// Foreman#828's guide heads the cold_email_engine part "Overview", the page's
// title, since the part is three blocks with no title of its own, so the
// heading never named Agent mode and the rule moved behind the gate
// (ENG-25667). The part's names come from the headings in its blocks.
test("a rule for workspaces without a part whose heading is the page's title stays on the page", () => {
  const part = `${SETTINGS}@cold_email_engine`;
  const sections = new Map([
    [
      SETTINGS,
      `### Overview {slug: ${SETTINGS}}\n- This page sets the defaults new campaigns start from.`,
    ],
    [
      part,
      `### Overview {slug: ${part}}\n- Bounce alert: when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign. (Without Agent mode, the agent does not pause a campaign by itself.)`,
    ],
  ]);
  const names = new Map([[part, ["Agent mode", "Cold Email Engine"]]]);
  const rule = `- Without Agent mode, the agent does not pause a campaign by itself. {${SETTINGS}}`;
  const summary = finishedSummary(
    [SETTINGS, part],
    new Map([[SETTINGS, { cannot: [rule], who: [] }]]),
    sections,
    names
  );
  assert.ok(summary.includes(rule), summary);
  assert.equal(featureRuleOnPage(rule, sections, names), undefined);
  const previous = { limits: new Map(), names, sections };
  const lines = (...cannot: string[]) =>
    ["## Who can do what", "## What Acquisity cannot do", ...cannot].join("\n");
  const gated = `- Without Agent mode, the agent does not pause a campaign by itself. {${part}}`;
  assert.deepEqual(
    summaryOutcome(lines(rule), [SETTINGS, part], previous).missing.filter(
      (m) => m.includes("behind its gate") || m.includes("every workspace")
    ),
    []
  );
  assert.ok(
    summaryOutcome(lines(gated), [SETTINGS, part], previous).missing.some(
      (m) => m.startsWith(part) && m.includes("behind its gate")
    )
  );
});

// Foreman#798's settings line (ENG-25434): the without-Agent-mode rule stays
// on the page, but the 8% bounce rule, which the Help Centre gives only
// inside the cold_email_engine gate, came with it onto a line every
// workspace sees. Section lines are main's guide at Acquisity b409d57d7818,
// under a made-up page slug: the real page's correction refuses this line
// outright (ENG-25686), and this test is for the check every page gets.
test("a rule only a gated part states is asked again off a line every workspace sees", () => {
  const page = "help/agent-settings";
  const part = `${page}@cold_email_engine`;
  const previous = {
    limits: new Map(),
    sections: new Map([
      [
        page,
        `### Overview {slug: ${page}}\n- This page sets the defaults new campaigns start from.\n- Without Agent mode, the agent does not pause a campaign by itself: "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action.`,
      ],
      [
        part,
        `### Agent mode {slug: ${part}}\n- Bounce alert: when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign without waiting for a replacement, or asks you first if that's how pausing is set, and shows an alert. Set to Never, it only shows the alert.`,
      ],
    ]),
  };
  const without = `Without Agent mode, the agent does not pause a campaign by itself: "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action.`;
  const bounce = `In Agent mode, when 8% or more of a campaign's new leads bounce on their first email, the agent pauses it, or asks first if that's how pausing is set; set to Never, it only shows the alert.`;
  const wrong = [
    `- ${without} ${bounce} {${page}}`,
    `- ${without} ${bounce} {${page}} {${part}}`,
  ];
  const right = [
    `- ${without} {${page}}`,
    `- With Agent mode, when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign, or asks first if pausing is set that way; set to Never, it only shows the alert. {${part}}`,
  ];
  assert.deepEqual(
    wrong.map((line) => featureRuleOnPage(line, previous.sections)),
    [part, part]
  );
  assert.deepEqual(
    right.map((line) => featureRuleOnPage(line, previous.sections)),
    [undefined, undefined]
  );
  const summary = (lines: string[]) =>
    ["## Who can do what", "## What Acquisity cannot do", ...lines].join("\n");
  const outcome = summaryOutcome(
    summary([wrong[0], ...right]),
    [page, part],
    previous
  );
  const shown = outcome.missing.filter((m) => m.includes("every workspace"));
  assert.equal(shown.length, 1);
  assert.ok(shown[0].endsWith(wrong[0]));
  assert.ok(outcome.short.has(page));
  assert.deepEqual(
    summaryOutcome(summary(right), [page, part], previous).missing.filter((m) =>
      m.includes("every workspace")
    ),
    []
  );
  assert.equal(
    reusableSummary(page, { cannot: [wrong[0]], who: [] }, previous),
    false
  );
  assert.equal(
    reusableSummary(page, { cannot: [right[0]], who: [] }, previous),
    true
  );
});

// Main's crm/access-and-roles line at Acquisity b409d57d7818 carries the
// Roles & Permissions recording rule to every workspace too (ENG-25434).
test("a Roles & Permissions rule on the access page's every-workspace line is asked again", () => {
  const page = "crm/access-and-roles";
  const part = `${page}@workspace_rbac`;
  const sections = new Map([
    [
      page,
      `### Access and Roles {slug: ${page}}\n**Call recordings and transcripts**\n- While communication sharing is on, anyone who can see the linked person or deal can play its recordings, whatever their role says, but never Clients.`,
    ],
    [
      part,
      `### Access and Roles {slug: ${part}}\n**Recordings and transcripts**\n- Owners and Admins see them all. With Roles & Permissions on, others need a role that allows viewing recordings for that call's owner. The same reach applies to recordings and transcripts.`,
    ],
  ]);
  assert.equal(
    featureRuleOnPage(
      `- Call recordings and transcripts always go together: a person sees both for a call or neither. Owners and Admins see them all; others need a role that allows it only with Roles & Permissions on. While communication sharing is on, anyone who can see the linked person or deal can play its recordings, whatever their role says, but never Clients. {${page}}`,
      sections
    ),
    part
  );
  assert.equal(
    featureRuleOnPage(
      `- While communication sharing is on, anyone who can see the linked person or deal can play its recordings, whatever their role says, but never Clients. {${page}}`,
      sections
    ),
    undefined
  );
});
