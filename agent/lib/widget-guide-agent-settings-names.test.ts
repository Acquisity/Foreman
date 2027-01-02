import assert from "node:assert/strict";
import { test } from "node:test";
import { guideArticleKey, storedSection } from "./widget-guide-cache.js";
import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  refuseSummaryLines,
  reusableSection,
} from "./widget-guide-corrections.js";
import {
  staleSettingsPaths,
  uncheckedColdEmailTabPages,
} from "./widget-guide-page-checks.js";
import {
  AGENT_SETTINGS_NOTE,
  COLD_EMAIL_TABS_UNSCOPED,
  RENAMED_AGENT_SETTINGS,
} from "./widget-guide-part-gate-checks.js";

// Acquisity#13345 (808d2324dd73, 29 Dec 2026) folded "Agent permissions" and
// the Cold Email Agent settings into "Settings" > "Acquisity Agent" (ENG-26088).
const DEALS = "crm/deals";
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const SETTINGS = "cold-email-agent/settings";
const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";
const CONNECT = "ai-consultant/acquisity-agent/connect-claude-or-chatgpt";

// Foreman#900's lines at 1be3563, which the guide review refused.
const OLD = [
  'Get here: "Settings" > "Cold Email Agent"',
  '- Defaults for future campaigns: "Settings" > "Cold Email Agent".',
  '- Only where the Acquisity Agent is turned on: "Settings" > "Agent permissions" sets all your agents at once.',
  '- Only on workspaces where the Acquisity Agent has been turned on, everyone sees the "Acquisity Agent" tab; its row on "All agents" says "Only you".',
  '- Only Owners and Admins see the "Cold Email Agent" tab.',
  '- Only where the Acquisity Agent is turned on, Owners and Admins also see an "Undo in Agent permissions" link on the "Agent activity" page.',
  '- Only owners and admins see the campaign\'s "Cold Email Agent" section.',
  "- Settings → Cold Email Agent → Usage shows your credits.",
  // Foreman#900 at 1be3563, lines 6493 and 1118, and main's 6069 and 7565.
  '- Scroll to "Cold Email Agent" ("Acquisity Agent" when that agent runs the campaign) and turn on "AI campaign management".',
  '- Owners, Admins and Members can open "Agent permissions".',
  '- One existing campaign: its "Cold Email Agent" and "Approvals" sections.',
  '- One campaign: its "Settings" tab > "Cold Email Agent".',
  '- In "Settings", click "Cold Email Agent".',
  // Main's Get here line at 5493.
  'Get here: Click "Settings", then "Agent permissions" under "Agents".',
  // Foreman#900's ai-agent lines at 1be3563.
  '- Only where Cold Email Engine and the Acquisity Agent are both turned on, only Owners and Admins can use "Undo" in "Agent permissions".',
];

// The same facts in the Help Centre's words at 808d2324dd73.
const NEW = [
  'Get here: "Settings" > "Acquisity Agent" > "Cold email"',
  '- Defaults for future campaigns: "Settings" > "Acquisity Agent" > "Cold email".',
  '- Only where the Acquisity Agent is turned on: "Settings" > "Acquisity Agent" > "Permissions" sets chat and your campaigns at once.',
  '- Only on workspaces where the Acquisity Agent has been turned on, everyone sees the "In chat" tab; its row on "Everywhere" says "Only you".',
  '- Only Owners and Admins see the "On your campaigns" tab.',
  '- Only where the Acquisity Agent is turned on, Owners and Admins also see an "Undo in Permissions" link on the "Agent activity" page.',
  '- Only owners and admins see the campaign\'s "Acquisity Agent" section.',
  '- The blocklist is the "Blocklist" tab of "Settings" > "Acquisity Agent".',
];

test("the agent settings' old menus, tabs and sections are refused on any page, and the new names pass", () => {
  for (const line of OLD) {
    assert.notDeepEqual(wrongClaims(DEALS, section(DEALS, line)), [], line);
    const cited = `${line.replace("Get here: ", "- ")} {${DEALS}}`;
    assert.deepEqual(
      refuseSummaryLines({ cannot: [cited], who: [] }).refused,
      [cited],
      line
    );
  }
  for (const line of NEW) {
    assert.deepEqual(wrongClaims(DEALS, section(DEALS, line)), [], line);
  }
});

test("Agent Permissions as the setting's name still passes, as the Help Centre writes it", () => {
  for (const [slug, line] of [
    // connect-claude-or-chatgpt.mdx:120 and the last good section's line.
    [
      CONNECT,
      '- "Full access" never includes payments; ignores "Agent Permissions". Neither level reads texts; needs API key with "Text conversations".',
    ],
    [
      CONNECT,
      "- Your assistant doesn't follow your Agent Permissions setting.",
    ],
    [PERMISSIONS, "- Agent permissions set how much the Acquisity Agent does."],
    // The product's name, as the Help Centre still uses it.
    [
      DEALS,
      "- MCP connects Claude, Codex and Cursor to Cold Email Agent tools and supported CRM records.",
    ],
    [
      DEALS,
      '- Public REST APIs and MCP cover CRM records and the "Cold Email Agent".',
    ],
    // The workspace's own roles page is not the agent's Permissions tab.
    [
      DEALS,
      '- Owners set who sees deals in "Settings" > "Roles & Permissions".',
    ],
  ]) {
    assert.deepEqual(wrongClaims(slug, section(slug, line)), [], line);
  }
});

test("the cold email settings and campaign settings pass in the Help Centre's words", () => {
  assert.deepEqual(
    wrongClaims(
      SETTINGS,
      section(
        `${SETTINGS}@cold_email_engine`,
        'Get here: "Settings" > "Acquisity Agent" > "Cold email"',
        '- Only on workspaces where Cold Email Engine and the Acquisity Agent have both been turned on, the same settings are on "Settings" > "Acquisity Agent" > "Permissions", on the "On your campaigns" tab. Its "Everywhere" tab sets one preset for your campaigns and your chats together, with an "Undo".'
      )
    ),
    []
  );
  assert.notDeepEqual(
    wrongClaims(
      SETTINGS,
      section(
        `${SETTINGS}@cold_email_engine`,
        '- The same settings are on the "On your campaigns" tab. Its "Everywhere" tab sets one preset for your campaigns and your chats together.'
      )
    ),
    []
  );
  assert.deepEqual(
    wrongClaims(
      OPTIONS,
      section(
        OPTIONS,
        'Get here: In the left sidebar, click "Campaigns", open the campaign, click the "Settings" tab, scroll to the "Acquisity Agent" section.'
      )
    ),
    []
  );
});

test("no correction's note or path asks for a renamed agent settings name", () => {
  for (const c of GUIDE_CORRECTIONS) {
    const asks = [
      c.note?.replace(AGENT_SETTINGS_NOTE, ""),
      c.path,
      ...Object.values(c.partPaths ?? {}),
    ];
    for (const text of asks) {
      for (const pattern of RENAMED_AGENT_SETTINGS) {
        assert.doesNotMatch(text ?? "", pattern, c.slugs[0]);
      }
    }
  }
});

const MENU =
  '"Workspace": "General", "Members"; "CRM": "Phone & dialling"; "Agents": "Acquisity Agent", "AI SDR Agent" [feature: ai_sdr]';
const PAGES = [
  {
    slug: SETTINGS,
    text: "The **Settings → Acquisity Agent → Cold email** page",
  },
  { slug: DEALS, text: "Open the **Team calls** tab." },
];

test("a pinned Settings path the app or its page no longer has stops the run, naming its correction", () => {
  assert.deepEqual(staleSettingsPaths(MENU, PAGES), []);
  assert.deepEqual(
    staleSettingsPaths(MENU, PAGES, [
      { path: '"Settings" > "Cold Email Agent"', slugs: [SETTINGS] },
      {
        partPaths: { cold_email_engine: '"Settings" > "Agent permissions"' },
        slugs: [PERMISSIONS, OPTIONS],
      },
      // A tab the page no longer names, and one it does.
      {
        path: '"Settings" > "Acquisity Agent" > "Cold mail"',
        slugs: [SETTINGS],
      },
      {
        path: '"Settings" > "Phone & dialling" > "Team calls" tab',
        slugs: [DEALS],
      },
      // Paths that don't open at a Settings page aren't judged here.
      { path: '"Chat" in the "Home" / "Chat" toggle', slugs: [CONNECT] },
    ]),
    [
      `the correction for ${SETTINGS} pins "Settings" > "Cold Email Agent", but the settings menu has no "Cold Email Agent"`,
      `the correction for ${PERMISSIONS}, ${OPTIONS} pins "Settings" > "Agent permissions", but the settings menu has no "Agent permissions"`,
      `the correction for ${SETTINGS} pins "Settings" > "Acquisity Agent" > "Cold mail", but its Help Centre page never names "Cold mail"`,
    ]
  );
});

// Foreman#900's credits Get here line at d0cc0855 skipped the "Cold email"
// tab, which has the "Usage" section (credits.mdx:75, 82, 89; ENG-26103).
const CREDITS = "cold-email-agent/concepts/credits";
const SKIPPED_TAB =
  'Get here: "Settings" > "Billing" > "Credits", or "Settings" > "Acquisity Agent" > "Usage" (in your agent\'s settings).';

test("a path into the agent settings must name one of its four tabs", () => {
  for (const line of [
    SKIPPED_TAB,
    "- Top up in Settings → Acquisity Agent → Usage.",
    '- Credits show in "Settings" > "Acquisity Agent" > "Credits".',
    'Get here: Click your workspace name in the top-left corner > "Settings" > "Acquisity Agent" > "Usage"',
    '- Click "Settings", then "Acquisity Agent" > "Usage".',
    '- In "Settings" > "Acquisity Agent", open the "Usage" tab.',
    '- Open "Settings" > "Acquisity Agent", then click "Usage".',
    '- Defaults for future campaigns: "Settings" > "Acquisity Agent" > "Usage".',
    '- "Campaign leads" ("Settings" > "Acquisity Agent" > "Usage" > "Campaign leads"): how many people your plan lets you keep in campaigns at once.',
  ]) {
    assert.notDeepEqual(wrongClaims(CREDITS, section(CREDITS, line)), [], line);
  }
  // Foreman#900's lines at f9b6a7c6, and a campaign's own Acquisity Agent section.
  for (const line of [
    'Get here: "Settings" > "Billing" > "Credits", or "Settings" > "Acquisity Agent" > "Cold email" > "Usage" (in your agent\'s settings).',
    "- Top up in Settings → Acquisity Agent → Cold email → Usage.",
    'Get here: Click your workspace name in the top-left corner > "Settings" > "Acquisity Agent" > "Cold email"',
    '- "Settings" > "Acquisity Agent" > "Permissions", on its "On your campaigns" tab.',
    '- "Settings" > "Acquisity Agent" > "Skills" tab',
    '- Add an address in "Settings" > "Acquisity Agent" > "Blocklist".',
    '- Until you save campaign-specific settings, the page may show workspace defaults from "Settings" > "Acquisity Agent" > "Cold email". Once you save this tab, the campaign\'s own settings win.',
    'Get here: In the chat, click the permissions button in the message box, next to the attach button. Or click "Settings", then "Acquisity Agent"; the "Permissions" tab opens first.',
    '- "Campaign" > "Settings" > "Acquisity Agent" > "Agent mode".',
    // skills.mdx:21's wording, and Foreman#900's ", then click" steps.
    'Get here: "Settings" > "Acquisity Agent", then open the "Skills" tab.',
    '- Click "Settings", then "Acquisity Agent", then click "Cold email".',
    '- Click "Settings", then "Acquisity Agent", then the "Cold email" tab.',
    '- Open "Settings" > "Acquisity Agent", then click "Blocklist".',
    '- The campaign\'s "Settings" > "Acquisity Agent" > "Agent mode".',
    '- One existing campaign: open it, go to "Settings" > "Acquisity Agent" > "AI campaign management".',
  ]) {
    assert.deepEqual(wrongClaims(CREDITS, section(CREDITS, line)), [], line);
  }
});

test("a stored credits section that skips the Cold email tab is distilled again", () => {
  const call = {
    article: { slug: CREDITS, text: "credits", title: "Credits" },
    corrections: [],
    model: "m",
    prompt: "p",
  };
  const stored = (distilled: string) => ({
    [guideArticleKey(call)]: storedSection(distilled, ""),
  });
  const right = SKIPPED_TAB.replace('"Usage"', '"Cold email" > "Usage"');
  assert.equal(reusableSection(stored(right), call, "", false), right);
  assert.equal(
    reusableSection(stored(SKIPPED_TAB), call, "", false),
    undefined
  );
});

// apps/web/lib/agent-settings/tabs.ts at Acquisity 808d2324dd73: each tab and
// the feature that shows it, in the guide's name for that feature. A hand
// copy: it catches a wrong note, not a later change to tabs.ts.
const TABS_TS = [
  ["Permissions", "Acquisity Agent"],
  ["Skills", "Acquisity Agent"],
  ["Cold email", "Cold Email Agent"],
  ["Blocklist", "Cold Email Agent"],
];

test("the agent settings note gives each tab the feature the app shows it with (ENG-26198)", () => {
  for (const [tab, feature] of TABS_TS) {
    assert.match(
      AGENT_SETTINGS_NOTE,
      new RegExp(
        `"${tab}"[^:,]* are only on workspaces where the ${feature} has been turned on`,
        "u"
      ),
      tab
    );
  }
});

test("a line naming the Cold email or Blocklist tab says the Cold Email Agent condition, other than the four-tab list (ENG-26198)", () => {
  for (const line of [
    '- Members can still open the "Blocklist" tab.',
    '- "Settings" > "Acquisity Agent" > "Cold email": sending schedule and credits.',
    '- Only where the Acquisity Agent has been turned on, the same switch shows on the "Cold email" tab.',
    '- "Cold email" and "Blocklist" are only on workspaces without the Cold Email Agent turned on.',
  ]) {
    assert.match(line, COLD_EMAIL_TABS_UNSCOPED, line);
  }
  for (const line of [
    '- Only on workspaces where the Cold Email Agent has been turned on, Members can still open the "Blocklist" tab.',
    '- Only on workspaces with the Cold Email Agent: "Settings" > "Acquisity Agent" > "Cold email".',
    '- Only where Cold Email Engine and the Cold Email Agent are both turned on, the same switch shows on the "Cold email" tab.',
    '- The "Acquisity Agent" settings page has "Permissions", "Skills", "Cold email" and "Blocklist" tabs.',
    '- Open "Cold Email" > "Campaigns".',
  ]) {
    assert.doesNotMatch(line, COLD_EMAIL_TABS_UNSCOPED, line);
  }
});

// The three Help Centre pages outside cold-email-agent/ that send a customer to
// either tab, at Acquisity 6ad65dcbdd6 (ai-sdr/index.mdx:114,
// what-is-add-to-dnc-in-the-ai-sdr-inbox.mdx:37,
// how-do-i-disconnect-my-own-sending-account-from-acquisity.mdx:12; ENG-26201).
const OUTSIDE_COLD_EMAIL = [
  [
    "ai-sdr",
    '- Reply syncing on your own sending account: an owner or admin finds its card under "Settings" > "Acquisity Agent" > "Cold email", in the "Email sending" section.',
  ],
  [
    "crm/faq/what-is-add-to-dnc-in-the-ai-sdr-inbox",
    '- Confirmation required. Unblock in "Settings" > "Acquisity Agent" > "Blocklist".',
  ],
  [
    "workspace-settings/faq/billing-subscriptions/how-do-i-disconnect-my-own-sending-account-from-acquisity",
    '- For most workspaces, "Settings" > "Acquisity Agent" > "Cold email" controls the sending schedule and credits.',
  ],
];

test("the pages outside the Cold Email section refuse a Cold email or Blocklist tab line without its Cold Email Agent condition (ENG-26201)", () => {
  for (const [slug, line] of OUTSIDE_COLD_EMAIL) {
    assert.notDeepEqual(wrongClaims(slug, section(slug, line)), [], slug);
    const scoped = line.replace(
      "- ",
      "- Only on workspaces with the Cold Email Agent: "
    );
    assert.deepEqual(wrongClaims(slug, section(slug, scoped)), [], slug);
  }
});

const [, , [DISCONNECT]] = OUTSIDE_COLD_EMAIL;

test("the disconnect FAQ's own plain Get here line is read as its pinned path, which says the condition (ENG-26201)", () => {
  const distilled = section(
    DISCONNECT,
    'Get here: "Settings" > "Acquisity Agent" > "Cold email"',
    "- Ask support. Don't disconnect or replace it yourself."
  );
  assert.deepEqual(wrongClaims(DISCONNECT, distilled), []);
  assert.notDeepEqual(
    wrongClaims(
      DISCONNECT,
      `${distilled}\n- Default sending schedule: "Settings" > "Acquisity Agent" > "Cold email".`
    ),
    []
  );
});

test("a page outside the Cold Email section naming either tab with no Cold Email Agent check stops the run (ENG-26201)", () => {
  const pages = [
    ...OUTSIDE_COLD_EMAIL.map(([slug]) => ({
      slug,
      text: "open **Settings → Acquisity Agent → Cold email**",
    })),
    // Inside the sidebar's gated Cold Email section, its index included.
    {
      slug: SETTINGS,
      text: "Reach it from **Settings → Acquisity Agent → Blocklist**.",
    },
    { slug: "cold-email-agent", text: "Open the **Blocklist** tab." },
    // Home's "Cold email" view and the workspace blocklist aren't the tabs.
    {
      slug: "dashboard",
      text: "1. **Views**: **Cold email**, **Sales** and **Owner**.",
    },
    { slug: "crm/people", text: "added to the workspace blocklist" },
    // A spelled-out gate already holds its lines to the condition.
    {
      slug: "crm/gated",
      text: "Intro.\nNote: Only on workspaces with Cold Email Agent.\nOpen **Settings → Acquisity Agent → Blocklist**.\n(End of the part that is only on workspaces with Cold Email Agent.)\nOutro.",
    },
    {
      slug: "crm/new-page",
      text: "Go to **Settings > Acquisity Agent > Blocklist**.",
    },
    { slug: "crm/bare-tab", text: "Members can open the **Blocklist** tab." },
    {
      slug: "crm/without-gate",
      text: "Note: Only on workspaces without Cold Email Agent.\nOpen the **Cold email** tab.\n(End of the part that is only on workspaces without Cold Email Agent.)",
    },
  ];
  assert.deepEqual(uncheckedColdEmailTabPages(pages), [
    "crm/new-page",
    "crm/bare-tab",
    "crm/without-gate",
  ]);
  assert.deepEqual(uncheckedColdEmailTabPages(pages, []), [
    ...OUTSIDE_COLD_EMAIL.map(([slug]) => slug),
    "crm/new-page",
    "crm/bare-tab",
    "crm/without-gate",
  ]);
});

// Run 52692124484, the first after Foreman#908, refused the list of the four
// tabs on workspace-settings and on every try of the campaign AI Agent page,
// and on that page wrote the list followed by the wrong feature (ENG-26198).
const AI_AGENT = "cold-email-agent/campaigns/managing-campaigns/ai-agent";
const WORKSPACE_SETTINGS = "workspace-settings";
const FOUR_TAB_LISTS = [
  '- "Acquisity Agent" is one page with the tabs "Permissions", "Skills", "Cold email" and "Blocklist".',
  '- The agent\'s settings are one page, "Settings" > "Acquisity Agent", with "Permissions", "Skills", "Cold email" and "Blocklist" tabs.',
  '- "Settings" > "Acquisity Agent" has "Blocklist", "Cold email", "Skills" and "Permissions".',
  '- The agent\'s settings are one page, "Settings" > "Acquisity Agent", with "Permissions", "Skills", "Cold email" and "Blocklist" tabs. "Permissions" and "Skills" are only on workspaces where the Acquisity Agent has been turned on, never for Client users. "Cold email" and "Blocklist" are only on workspaces where the Cold Email Agent has been turned on.',
];
const WRONG_TAB_LINES = [
  // Run 52692124484's line at 06:13:04, refused then only for another line.
  '- The agent\'s settings are one page, "Settings" > "Acquisity Agent", with "Permissions", "Skills", "Cold email" and "Blocklist" tabs. "Permissions" and "Skills" are only on workspaces where Acquisity Agent has been turned on, never for Client users. "Cold email" and "Blocklist" are only on workspaces where Cold Email Engine has been turned on.',
  '- "Acquisity Agent" is one page with the tabs "Permissions", "Skills", "Cold email" and "Blocklist". "Permissions" and "Skills" are never shown to Client users.',
  // A condition around the list that names no tab again.
  '- Every workspace has the "Permissions", "Skills", "Cold email" and "Blocklist" tabs.',
  '- Only on workspaces where Cold Email Engine has been turned on: the "Permissions", "Skills", "Cold email" and "Blocklist" tabs.',
  '- The agent\'s settings have "Permissions", "Skills", "Cold email" and "Blocklist" tabs. "Everywhere" sets one preset for chat and campaigns.',
  // A partial list is not the list the note asks for.
  '- "Settings" > "Acquisity Agent" has "Skills" and "Cold email" tabs.',
  '- "Settings" > "Acquisity Agent" > "Permissions" sets it everywhere at once.',
];

test("the list of the agent settings' four tabs passes in any order, and a line that goes on about the tabs still needs their conditions", () => {
  for (const slug of [AI_AGENT, WORKSPACE_SETTINGS]) {
    for (const line of FOUR_TAB_LISTS) {
      assert.deepEqual(
        wrongClaims(slug, section(slug, line)),
        [],
        `${slug}: ${line}`
      );
    }
    for (const line of WRONG_TAB_LINES) {
      assert.notDeepEqual(
        wrongClaims(slug, section(slug, line)),
        [],
        `${slug}: ${line}`
      );
    }
  }
});

test("the four-tab list passes as a cited summary line, and a cited workspace claim is still refused (ENG-26198)", () => {
  const list = `${FOUR_TAB_LISTS[0]} {${WORKSPACE_SETTINGS}}`;
  assert.deepEqual(refuseSummaryLines({ cannot: [list], who: [] }).refused, []);
  const wrong = `- Every workspace has the "Permissions", "Skills", "Cold email" and "Blocklist" tabs. {${WORKSPACE_SETTINGS}}`;
  assert.deepEqual(refuseSummaryLines({ cannot: [wrong], who: [] }).refused, [
    wrong,
  ]);
});
