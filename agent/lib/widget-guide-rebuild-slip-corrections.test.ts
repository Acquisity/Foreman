import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  correctionPath,
  failedChecks,
  refuseSummaryLines,
  summaryOutcome,
} from "./widget-guide-corrections.js";

// Wrong lines are main's at b0e952ef (Foreman#518 from Acquisity 2cbd7fee8a01),
// listed in ENG-24348's review comments, and Foreman#573's from Acquisity
// 5463268054d6, listed in ENG-24397. Right lines follow the Help Centre at
// those commits (ENG-24353, ENG-24397).

const BILLING = "workspace-settings/billing";
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const CEA_BILLING = "cold-email-agent/settings/billing";
const MY_DAY = "crm/my-day";
const CONSULTANT = "ai-consultant";
const LEAD_LIMIT =
  "workspace-settings/faq/billing-subscriptions/is-there-a-limit-on-how-many-leads-i-can-upload-or-store";
const HEALTHY = "crm/keeping-your-numbers-healthy";
const TOTALS = "dashboard/faq/why-dont-dashboard-and-per-campaign-totals-match";
const TAKE_OVER = "crm/faq/why-does-the-power-dialer-show-take-over-here";
const AUTOMATIONS = "ai-consultant/acquisity-agent/automations";
const MESSAGING = "workspace-settings/messaging";
const CALLING = "crm/calling-and-texting";
const OWN_NUMBER = "crm/calling-from-your-own-number";
const PAUSING =
  "cold-email-agent/faq/campaigns/pausing-a-campaign-vs-pausing-my-subscription";
const BRAIN = "workspace-settings/acquisity-brain";
const CALENDAR =
  "ai-sdr/faq/scheduling-calendar/why-is-the-ai-sdr-booking-meetings-on-the-wrong-calendaremail";
const SUPPORT = "support";
const WORKSPACE_PLAN =
  "workspace-switcher/faq/why-am-i-being-asked-to-pay-for-workspaces-included-in-my-plan";
const OFFER =
  "offer-creator/faq/how-does-my-offer-connect-to-email-campaigns-and-the-ai";

const CASES: { right: string[]; slug: string; wrong: string[] }[] = [
  {
    right: ['- "Open" invoices are unpaid: nothing was collected.'],
    slug: BILLING,
    wrong: [
      'What Acquisity cannot do: "Open" does not mean charged; "Open" invoices are unpaid, nothing collected.',
    ],
  },
  {
    right: [
      "- It always asks, on any preset, before a guest meeting or a bug report.",
    ],
    slug: PERMISSIONS,
    wrong: [
      "- What Acquisity cannot do: skip asking, on any preset, before a guest meeting or a bug report.",
      "#### What Acquisity cannot do",
    ],
  },
  {
    right: [
      "- Unused time isn't credited: a domain sends until its renewal date.",
    ],
    slug: CEA_BILLING,
    wrong: [
      "- What Acquisity cannot do: credit unused time (domain sends until renewal date; part-month inbox charged in full), or pause all billing with one toggle.",
    ],
  },
  {
    right: [
      '- Outcome names are shared by the whole workspace. Which ones a calling list shows, their order and what follows each are set per team in "Settings" > "Calling".',
    ],
    slug: MY_DAY,
    wrong: [
      '- Outcomes are set per team in "Settings" > "Calling". Owners and admins manage them in "Settings" > "Records & fields".',
    ],
  },
  {
    right: [
      '- Errors: "File too large" (100MB, 20,000 rows).',
      "- Each campaign CSV upload is limited to 100MB and 20,000 rows.",
    ],
    slug: LEAD_LIMIT,
    wrong: ["- File uploads are limited to 100MB and 20,000 rows."],
  },
  {
    right: [
      '- Only owners and admins can open "Phone & dialling"; a rep asks one of them to check a number\'s health word.',
      "- Only owners and admins see and change numbers.",
    ],
    slug: HEALTHY,
    wrong: [
      '- Owners/admins only. "Watch": half daily calls.',
      "- Keeping Your Numbers Healthy is for owners and admins only.",
    ],
  },
  {
    right: [
      '- Fix: pick "All time", compare with "Cold Email" > "Campaigns". Small differences can still happen.',
    ],
    slug: TOTALS,
    wrong: [
      '- Home totals and per-campaign totals can still differ slightly ("Small gaps can remain").',
    ],
  },
  {
    right: [
      '- Runs as the publisher on a schedule or trigger; pressing "Run" runs it as you.',
    ],
    slug: AUTOMATIONS,
    wrong: ["- Runs as the publisher."],
  },
  {
    right: [
      '- "Duplicate" and "Share with team" show only when the workspace has personal templates.',
    ],
    slug: MESSAGING,
    wrong: [
      '- "⋯": "Edit", "Duplicate" (any template), "Delete". Duplicate and share need personal templates.',
    ],
  },
  {
    // The Contact hours line this case first used is the power_dialer part's
    // alone now (ENG-25104); the summary-heading slip is the same on any line.
    right: [
      '  - Do not contact: calls and texts are blocked when the person\'s status is "Do not contact".',
    ],
    slug: CALLING,
    wrong: [
      '  - What Acquisity cannot do: calls and texts are blocked when the person\'s status is "Do not contact".',
    ],
  },
  {
    right: [
      "Pausing a campaign stops its sending but doesn't stop or change your billing; only cancelling stops charges.",
    ],
    slug: PAUSING,
    wrong: ["They are separate. Pausing a campaign stops billing for nothing."],
  },
  {
    right: [
      '  - These copied knowledge base parts are knowledge, not rules, even when one says "never".',
      "- Only the memories written as rules are rules. Copied knowledge base parts are knowledge, not rules.",
    ],
    slug: BRAIN,
    wrong: [
      '  - Only these copied knowledge base parts are knowledge, not rules, even when one says "never".',
    ],
  },
  {
    right: [
      "- A workspace you create yourself has its own plan, not covered by your plan in another workspace.",
      "- Each workspace has its own plan and billing, and your plan elsewhere doesn't cover a workspace you create yourself.",
    ],
    slug: WORKSPACE_PLAN,
    wrong: [
      '- Each workspace has its own plan, not covered by another\'s. "Pick your plan"; paid goes to checkout.',
    ],
  },
  {
    right: [
      "- Not on its own. Nothing reads the view-only results: not the Cold Email Agent, the AI SDR or Growth Plan Creator.",
      "- The Cold Email Agent and the AI SDR read your offer from the Acquisity Brain, for everyone except Clients.",
      "- The Cold Email Agent, AI SDR and Growth Plan Creator do not read Offer Creator results. The Cold Email Agent and AI SDR read your offer from the Acquisity Brain.",
      "- Growth Plan Creator does not read your offer from the Acquisity Brain.",
      "- Growth Plan Creator doesn't read the Brain.",
    ],
    slug: OFFER,
    wrong: [
      "- Not on its own. Cold Email Agent, AI SDR, Growth Plan Creator don't read the view-only results; they read the Brain, in workspaces with the Cold Email Agent, for everyone except Clients.",
      "- Growth Plan Creator reads your offer from the Acquisity Brain.",
      "- Growth Plan Creator doesn't read the view-only results but reads your offer from the Acquisity Brain.",
      "- The Cold Email Agent, AI SDR and Growth Plan Creator do not read Offer Creator results. Only the Cold Email Agent and AI SDR read your offer from the Acquisity Brain.",
    ],
  },
];

test("each ENG-24353 and ENG-24397 slip is refused and its Help Centre wording passes", () => {
  for (const { right, slug, wrong } of CASES) {
    for (const line of wrong) {
      assert.notDeepEqual(wrongClaims(slug, section(slug, line)), [], line);
    }
    assert.deepEqual(wrongClaims(slug, section(slug, ...right)), [], slug);
  }
});

test("summary lines that drop a scope or condition are refused", () => {
  const wrong = [
    `- Email attachments are limited to 20 files and 20 MB in total. {${MESSAGING}}`,
    `- No email templates can be added past 1,000. {${MESSAGING}}`,
    `- File uploads are limited to 100MB and 20,000 rows. {${LEAD_LIMIT}}`,
    `- Only one tab runs your Power Dialer; the other tab stops. {${TAKE_OVER}}`,
    `- Keeping Your Numbers Healthy is for owners and admins only. {${HEALTHY}}`,
    `- Home totals and per-campaign totals can still differ slightly even after you select "All time" ("Small gaps can remain"). {${TOTALS}}`,
    `- The AI Consultant answers from your chat input and Acquisity Brain. {${CONSULTANT}}`,
  ];
  const right = [
    `- Email template attachments are limited to 20 files and 20 MB in total. {${MESSAGING}}`,
    `- An agent can't add an email template once the workspace has 1,000. {${MESSAGING}}`,
    `- No agent-added email templates are added past 1,000 email templates. {${MESSAGING}}`,
    `- Campaign CSV uploads are limited to 100MB and 20,000 rows. {${LEAD_LIMIT}}`,
    `- Opening the Power Dialer in a second tab doesn't stop the first; click "Resume session" in the tab to keep and the other tab stops. {${TAKE_OVER}}`,
    `- With the Cold Email Agent, the AI Consultant reads who you sell to from Acquisity Brain. {${CONSULTANT}}`,
    `- Only on workspaces where it has been turned on: the AI Consultant reads Acquisity Brain. {${CONSULTANT}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    {
      kept: { cannot: right, who: [] },
      refused: wrong,
    }
  );
});

/** A whole section, then each fact ENG-24397 found dropped taken out alone. */
const DROPPED: {
  full: string[];
  omissions: [string, string][];
  slug: string;
}[] = [
  {
    full: [
      "Pausing a campaign stops its sending immediately and keeps its data. It doesn't change your subscription, inbox or domain monthly charges.",
    ],
    omissions: [
      [
        "Pausing a campaign stops its sending immediately and keeps its data. It doesn't change your subscription, inbox or domain monthly charges.",
        "They are separate. Pausing a campaign stops billing for nothing.\n- It doesn't change your subscription, inbox or domain monthly charges.",
      ],
    ],
    slug: PAUSING,
  },
  {
    full: [
      '- Fix: campaign "Settings" > "Booking and replies" > "Who takes the calls". That user opens "Settings" > "Email & Calendar" and confirms the correct Google or Outlook account is connected.',
      '- When the person taking the calls connects a calendar or adds a meeting link, the AI SDR picks paused threads back up on its own if they paused within 30 days, nobody answered since and the lead replied within 7 days; otherwise "Resume AI SDR".',
    ],
    omissions: [
      [" and confirms the correct Google or Outlook account is connected", ""],
      [
        "When the person taking the calls connects a calendar or adds a meeting link, the AI SDR picks",
        "The AI SDR picks",
      ],
    ],
    slug: CALENDAR,
  },
  {
    full: [
      "- Broken screen: hard refresh (Cmd+Shift+R on Mac, Ctrl+Shift+R on Windows), zoom 100%.",
    ],
    omissions: [[" (Cmd+Shift+R on Mac, Ctrl+Shift+R on Windows)", ""]],
    slug: SUPPORT,
  },
  {
    full: [
      '- Never acts on an ask older than 7 days, when you\'re set to "Ask every time", while the Cold Email Agent asks before every change, isn\'t making changes yet or is switched off, or when the campaign\'s agent settings say "Never" for it.',
    ],
    omissions: [
      [
        " while the Cold Email Agent asks before every change, isn't making changes yet or is switched off,",
        "",
      ],
    ],
    slug: "ai-consultant/acquisity-agent/permissions",
  },
];

test("each fact ENG-24397 found dropped is asked for on its own", () => {
  for (const { full, omissions, slug } of DROPPED) {
    const whole = section(slug, ...full);
    const kept = missingFacts(slug, whole);
    for (const [fact, replacement] of omissions) {
      assert.ok(whole.includes(fact), fact);
      const without = missingFacts(slug, whole.replace(fact, replacement));
      assert.ok(
        without.some((p) => !kept.includes(p)),
        `${slug}: nothing asks for ${fact}`
      );
    }
  }
});

test("the own-number section's path sends reps to the phone panel and owners and admins to the Numbers tab", () => {
  assert.equal(
    correctionPath(OWN_NUMBER),
    'Reps see their number by clicking the phone button to open the phone panel. Owners and admins: click your workspace name in the top-left corner, then "Settings", then "Phone & dialling" under "CRM", then the "Numbers" tab.'
  );
});

test("ENG-24397 summary lines that cite the guide or widen a scope are refused", () => {
  const wrong = [
    `- Home, My Day and campaign pages are the only places the guide names for these totals, and it gives no role limit for the Home totals FAQ. {${TOTALS}}`,
    `- Each workspace has its own plan, not covered by another's. {${WORKSPACE_PLAN}}`,
    `- The Cold Email Agent, AI SDR and Growth Plan Creator don't read the view-only Offer Creator results; they read the Acquisity Brain, for everyone except Clients. {${OFFER}}`,
    `- Only these copied knowledge base parts are knowledge, not rules, even when one says "never". {${BRAIN}}`,
    `- Only the Cold Email Agent and the AI SDR read your offer from the Acquisity Brain; nothing reads the Offer Creator results. {${OFFER}}`,
  ];
  const right = [
    `- Home totals can still differ slightly from per-campaign totals even after you select "All time". {${TOTALS}}`,
    `- A workspace you create yourself needs its own plan; the ones your plan includes are added by a person from the support chat. {${WORKSPACE_PLAN}}`,
    `- The Cold Email Agent and the AI SDR read your offer from the Acquisity Brain; nothing reads the Offer Creator results. {${OFFER}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    { kept: { cannot: right, who: [] }, refused: wrong }
  );
});

// Foreman#577's two muddled role lines, from Acquisity e5e3fbf37165
// (ENG-24404), in the words of Acquisity 808d2324dd73, where one agent has a
// chat setting and a campaign setting (ENG-26088).
test("ENG-24404 role lines that muddle who changes an agent setting are refused", () => {
  const wrong = [
    `- Your "In chat" setting and "Agent is on" are shared with your team. {${PERMISSIONS}}`,
    `- The chat setting is shared with your team. {${PERMISSIONS}}`,
    `- The chat preset is shared with your team. {${PERMISSIONS}}`,
    `- Your chat permissions are shared with your team. {${PERMISSIONS}}`,
    `- The Acquisity Agent's setting is shared with your team. {${PERMISSIONS}}`,
    `- The "In chat" tab is seen only by you. {${PERMISSIONS}}`,
    `- With "Backup call host" on, Owners and Admins set it in "Settings" > "AI SDR Agent". {${CALENDAR}}`,
    `- When "Backup call host" is on, Owners and Admins change it in "Settings" > "AI SDR Agent". {${CALENDAR}}`,
  ];
  const right = [
    `- The "In chat" preset is each person's own; the campaign setting is shared with your team, and only Owners and Admins see its tab and change it. {${PERMISSIONS}}`,
    `- Your chat setting is yours alone, while the campaign setting is shared with your team. {${PERMISSIONS}}`,
    `- In chat your preset is your own, but on your campaigns it's one setting shared with your team that only Owners and Admins change. {${PERMISSIONS}}`,
    `- Everyone sees the "In chat" tab, and the "On your campaigns" tab's setting is shared with your team. {${PERMISSIONS}}`,
    `- The Acquisity Agent's campaign setting is shared with your team. {${PERMISSIONS}}`,
    `- "In chat" (only you) and "On your campaigns" (Owners and Admins). {${PERMISSIONS}}`,
    `- Owners and Admins switch "Backup call host" on in "Settings" > "AI SDR Agent". {${CALENDAR}}`,
    `- If "Backup call host" is on, the AI SDR tries the first owner, admin or member with a calendar set up. {${CALENDAR}}`,
    `- With "Backup call host" on, the AI SDR falls back to the first owner, admin or member whose calendar is set to take bookings. {${CALENDAR}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [], who: [...wrong, ...right] }),
    { kept: { cannot: [], who: right }, refused: wrong }
  );
});

test("ENG-24404 who lines must say whose each agent setting is and who switches the backup host on", () => {
  // Required since ENG-24548; these fixtures predate it.
  const everywhere =
    "- The \"Everywhere\" tab leaves the campaign setting alone when it isn't set up yet, is off or paused, isn't in your plan, or you're a Member.";
  const short = (slug: string, who: string[]) =>
    summaryOutcome(
      [
        "## Who can do what",
        ...[...who, ...(slug === PERMISSIONS ? [everywhere] : [])].map(
          (l) => `${l} {${slug}}`
        ),
      ].join("\n"),
      [slug]
    ).missing.filter((gap) => gap.includes('("who")'));
  const clients = '- Client users don\'t see the "Permissions" tab.';
  const campaigns =
    '- The "On your campaigns" setting is one setting shared with your team; only Owners and Admins see its tab and change it.';
  const own = "- Your chat setting is yours alone.";
  for (const preset of [
    "- Your chat setting is yours alone.",
    "- The Acquisity Agent setting is personal to you.",
    "- Each person sets their own chat preset.",
  ]) {
    assert.deepEqual(
      short(PERMISSIONS, [campaigns, preset, clients]),
      [],
      preset
    );
  }
  assert.deepEqual(
    short(PERMISSIONS, [
      '- The "On your campaigns" tab of "Permissions" is seen and changed by Owners and Admins only.',
      "- The campaign setting is shared with your team.",
      own,
      clients,
    ]),
    []
  );
  assert.equal(short(PERMISSIONS, [campaigns, clients]).length, 1);
  for (const partial of [
    '- The "On your campaigns" tab of "Permissions" is seen and changed by Owners and Admins only.',
    '- The "On your campaigns" setting is shared with your team; only Owners and Admins see its tab.',
    '- The "On your campaigns" setting is shared with your team; Owners and Admins see its tab and change it.',
    '- The "On your campaigns" setting is shared with your team. Only Owners and Admins see its tab and Members change it.',
  ]) {
    assert.equal(
      short(PERMISSIONS, [partial, own, clients]).length,
      1,
      partial
    );
  }
  for (const host of [
    '- Owners and Admins switch "Backup call host" on in "Settings" > "AI SDR Agent".',
    '- Owners and Admins switch on "Backup call host" in "Settings" > "AI SDR Agent".',
    '- "Backup call host" is switched on by Owners and Admins in "Settings" > "AI SDR Agent".',
  ]) {
    assert.deepEqual(short(CALENDAR, [host]), [], host);
  }
  for (const partial of [
    [],
    ['- Owners and Admins turn it on in "Settings" > "AI SDR Agent".'],
    ['- Owners and Admins switch "Backup call host" on in "AI SDR Agent".'],
    [
      '- Owners and Admins switch "Backup call host" off in "Settings" > "AI SDR Agent" when it is on.',
    ],
  ]) {
    assert.equal(short(CALENDAR, partial).length, 1, partial.join());
  }
});

// The page's how-to and troubleshooting lines, written to "Keeping Your
// Numbers Healthy" at Acquisity 2dad12711bad (ENG-25058).
const HOW_TO_RIGHT = [
  "- A spam label: we ask the phone company to remove it. If it is still labelled after about 3.5 days, we ask again.",
  '- With High-volume Calling, owners see "Numbers for each rep" on the "Numbers" tab. Each rep shows "Enough numbers" or "Needs N more".',
  '- "Assign Numbers" fills every rep who is short. It first says how many unused numbers it will use and how many it will buy; it never buys more than you confirm.',
  "- A number with fewer than 30 calls in the last 3 days keeps its word.",
  '- "All your calling numbers have reached their daily limit" means every number the rep can call from is a "Watch" number at its limit. Add another number.',
];

// Wrong lines are main's at 697b26a9 and Foreman#706's. Right lines follow
// the Help Centre's warm-up table at Acquisity 22b8ff8b2454 (ENG-25040).
const WARM_UP_RIGHT = [
  "- Daily limit: the smaller of the workspace limit (50 unless changed, max 75) or the warm-up limit.",
  "- Warm-up: 20 new people a day in its first week, 35 in its second and 50 in its third. After 3 weeks only the workspace limit applies.",
  '- "Watch" halves the limit.',
];

// Wrong lines are Foreman#710's. Right lines follow the Help Centre's
// "Keeping Your Numbers Healthy" at Acquisity 9c554550b014 (ENG-25051).
const RETIRED_RIGHT = [
  "- Retired: never used for new calls and does not come back. We buy a new number with the same area code from your phone funds, for the same person; it warms up over 3 weeks.",
  "- A retired number nobody was using is not replaced. New numbers are only bought this way in the United States. If phone funds are too low, or no number with that area code is free, nothing is bought.",
  '- "Watch" gets half its limit, rounded down: a number that could call 50 people calls 25.',
];

test("a bare list of the warm-up limits is refused, with or without other facts (ENG-25040)", () => {
  for (const line of [
    '- Daily limit: the smaller of the workspace limit (50, max 75) or warm-up (20/35/50 weekly). "Watch" halves it.',
    '- Limit: smaller of workspace (50, max 75) or warm-up (20/35/50); "Watch" halves.',
    "- Warm-up: 20, 35, 50 a day, then after 3 weeks the workspace limit.",
    "- Warm-up: 20 → 35 → 50.",
    "- Warm-up: 20-35-50 a day.",
  ]) {
    assert.equal(
      wrongClaims(HEALTHY, section(HEALTHY, ...WARM_UP_RIGHT, line)).length,
      1,
      line
    );
  }
  assert.equal(
    refuseSummaryLines({
      cannot: [
        `- A number's daily limit cannot exceed the smaller of the workspace limit (50, max 75) or the warm-up limit (20/35/50); "Watch" halves it. {${HEALTHY}}`,
      ],
      who: [],
    }).refused.length,
    1
  );
});

test("the warm-up limits pass with their weeks however they're worded (ENG-25040)", () => {
  for (const warmUp of [
    WARM_UP_RIGHT[1],
    "- Warm-up: 20, 35 and 50 a day in the first, second and third weeks; after 3 weeks, the workspace limit only.",
    "- Warm-up: first week 20 a day, second week 35, third week 50; after three weeks only the workspace limit.",
    "- Warm-up: 20 a day in week 1, 35 in week 2, 50 in week 3; after 3 weeks the workspace limit applies.",
  ]) {
    const text = section(
      HEALTHY,
      WARM_UP_RIGHT[0],
      warmUp,
      WARM_UP_RIGHT[2],
      ...RETIRED_RIGHT,
      ...HOW_TO_RIGHT
    );
    assert.deepEqual(failedChecks(HEALTHY, text), [], warmUp);
  }
});

test("the warm-up section is asked again for each fact it drops (ENG-25040)", () => {
  const dropped: [string[], string][] = [
    [[WARM_UP_RIGHT[0], WARM_UP_RIGHT[2]], "first"],
    [
      [
        WARM_UP_RIGHT[0],
        "- Warm-up: 20 a day in its first week, 35 in its second and 50 in its third.",
        WARM_UP_RIGHT[2],
      ],
      "after",
    ],
    [
      [
        "- Daily limit: the smaller of the workspace limit or the warm-up limit.",
        ...WARM_UP_RIGHT.slice(1),
      ],
      "75",
    ],
    [WARM_UP_RIGHT.slice(0, 2), "Watch"],
  ];
  for (const [lines, fact] of dropped) {
    const missing = missingFacts(HEALTHY, section(HEALTHY, ...lines));
    assert.ok(
      missing.some((pattern) => pattern.includes(fact)),
      missing.join(" | ")
    );
  }
});

test("a summary line saying every retired number is replaced is refused (ENG-25051)", () => {
  for (const line of [
    `- A number marked "Retired" is never used again; it is replaced (same area code, US only). {${HEALTHY}}`,
    `- A "Retired" number is replaced for you. {${HEALTHY}}`,
    `- When a number is retired, a new one with the same area code is bought from phone funds. {${HEALTHY}}`,
  ]) {
    assert.equal(
      refuseSummaryLines({ cannot: [line], who: [] }).refused.length,
      1,
      line
    );
  }
  for (const line of [
    `- A "Retired" number never returns. {${HEALTHY}}`,
    `- A retired number nobody was using is not replaced, and new numbers are bought only in the US. {${HEALTHY}}`,
    `- A "Retired" number is replaced only if someone was using it, in the US, with enough phone funds. {${HEALTHY}}`,
  ]) {
    assert.deepEqual(
      refuseSummaryLines({ cannot: [line], who: [] }).refused,
      [],
      line
    );
  }
});

test("the retired number's exceptions and the Watch rounding are asked for again when dropped (ENG-25051)", () => {
  const pr710 = section(
    HEALTHY,
    ...WARM_UP_RIGHT,
    '- "Watch": half daily limit. "Being fixed": spam label rests it; refused calls only if resting on. "Retired": never used, replaced (same area code, US only).'
  );
  const missing = missingFacts(HEALTHY, pr710);
  for (const fact of ["nobody", "funds", "rounded"]) {
    assert.ok(
      missing.some((pattern) => pattern.includes(fact)),
      `${fact}: ${missing.join(" | ")}`
    );
  }
});

test("the page's own wording and a right section keep every number fact (ENG-25051)", () => {
  const page = [
    "**Watch** | An early warning. The number makes half its usual calls a day until it recovers",
    "A **Watch** number gets half its limit, rounded down. A number that could call 50 people calls 25.",
    "Check your phone funds. If funds are too low, or no number with that area code is free, nothing is bought. Owners and admins get an alert asking them to buy a number. A retired number nobody was using is not replaced. New numbers are only bought this way in the United States.",
  ];
  for (const lines of [page, RETIRED_RIGHT]) {
    const text = section(HEALTHY, ...WARM_UP_RIGHT, ...lines, ...HOW_TO_RIGHT);
    assert.deepEqual(failedChecks(HEALTHY, text), [], lines.join("\n"));
  }
});

test("the retired number checks read meaning, not stray words (ENG-25051 review)", () => {
  for (const line of [
    `- A retired number is replaced for someone else in the same area code. {${HEALTHY}}`,
    `- Retired numbers are replaced; anyone can check health words. {${HEALTHY}}`,
    `- A retired number is purchased again automatically. {${HEALTHY}}`,
    `- A retired number is replaced; someone was using another line. {${HEALTHY}}`,
    `- A retired number is replaced; nobody was using another line. {${HEALTHY}}`,
  ]) {
    assert.equal(
      refuseSummaryLines({ cannot: [line], who: [] }).refused.length,
      1,
      line
    );
  }
  const withFacts = (...lines: string[]) =>
    missingFacts(
      HEALTHY,
      section(HEALTHY, ...WARM_UP_RIGHT, ...lines, ...HOW_TO_RIGHT)
    );
  const [, , rounding] = RETIRED_RIGHT;
  for (const [line, fact] of [
    [
      "- A retired number no one used gets replaced, only in the US, if phone funds are too low nothing is bought.",
      "nobody",
    ],
    [
      "- A retired number that wasn't used is replaced too. Only in the US; if phone funds are too low nothing is bought.",
      "nobody",
    ],
    [
      "- A retired number nobody was using is not replaced. New numbers are bought outside the United States. If phone funds are too low, nothing is bought.",
      "United States",
    ],
    [
      "- A retired number nobody was using is not replaced. New numbers are bought outside the US only. If phone funds are too low, nothing is bought.",
      "United States",
    ],
    [
      "- A retired number nobody was using is not replaced. Only in the US. If phone funds are not too low, nothing is bought.",
      "funds",
    ],
  ]) {
    assert.ok(
      withFacts(line, rounding).some((pattern) => pattern.includes(fact)),
      line
    );
  }
  for (const line of [
    "- A retired number is replaced only if someone was using it, only in the US, and only with enough phone funds.",
    "- Not replaced if nobody was using it. Bought only in the United States. No replacement when phone funds are too low.",
  ]) {
    assert.deepEqual(withFacts(line, rounding), [], line);
  }
});

// Wrong lines are Foreman#713's at 219c6859, from Acquisity 2dad12711bad.
// Right lines follow the Help Centre's "Views and Filters" there (ENG-25060).
const FILTERS = "crm/views-and-filters";

test('"All time" becoming "This month" is refused without the teammate (ENG-25060)', () => {
  const summary = `- A counts filter on "All time" becomes "This month". {${FILTERS}}`;
  assert.equal(
    refuseSummaryLines({ cannot: [summary], who: [] }).refused.length,
    1
  );
  const pr713 = section(
    FILTERS,
    '- Counts ("Call count", "Email count", "SMS count", "Total communications"): "By anyone" or "By me". On People you can also pick a teammate, covering up to 31 days. Pick a period such as "This week". A filter on "All time" becomes "This month".'
  );
  assert.equal(wrongClaims(FILTERS, pr713).length, 1);
  assert.ok(missingFacts(FILTERS, pr713).length > 0);
});

test('"All time" becoming "This month" passes when it names the teammate (ENG-25060)', () => {
  for (const line of [
    `- Counts filters (call, email, SMS, total communications) can be set to a teammate only on People, and only up to 31 days; "All time" becomes "This month". {${FILTERS}}`,
    `- When you pick a teammate on a counts filter set to "All time", it changes to "This month". {${FILTERS}}`,
    `- Groups in filters go two levels deep. {${FILTERS}}`,
  ]) {
    assert.deepEqual(
      refuseSummaryLines({ cannot: [line], who: [] }).refused,
      [],
      line
    );
  }
  for (const counts of [
    '- Counts ("Call count", "Email count", "SMS count", "Total communications"): "By anyone" or "By me". On People also a teammate (up to 31 days; "All time" becomes "This month").',
    '- Counts: "By anyone" or "By me". On People you can also pick a teammate, covering up to 31 days. When you pick a teammate on a filter set to "All time", it changes to "This month".',
    "A count for a named teammate covers up to 31 days, so pick a period such as **This week** or **Last month**. When you pick a teammate on a filter set to **All time**, it changes to **This month**.",
  ]) {
    assert.deepEqual(
      failedChecks(FILTERS, section(FILTERS, counts)),
      [],
      counts
    );
  }
});

test("the teammate check reads whole sentences, in either order (ENG-25060 review)", () => {
  for (const counts of [
    '- Counts: "By anyone" or "By me". On People also a teammate (up to 31 days, e.g. "This week"; "All time" becomes "This month").',
    '- Counts: "By anyone" or "By me". "All time" becomes "This month" when you pick a teammate.',
  ]) {
    assert.deepEqual(
      failedChecks(FILTERS, section(FILTERS, counts)),
      [],
      counts
    );
  }
  const wrong = section(
    FILTERS,
    '- On People you can pick a teammate, e.g. Sam. Pick a period, e.g. "This week". A filter on "All time" becomes "This month".'
  );
  assert.equal(wrongClaims(FILTERS, wrong).length, 1);
});
