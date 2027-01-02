import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fromFirstSidebarPage,
  getHereFor,
  parseFeatureTitles,
  parseGuideSidebar,
  parseSettingsMenu,
  RETIRED_LABELS,
  retiredFor,
  startsAtSidebarPage,
  withoutHeadings,
  withoutRetiredStart,
  withRealGroups,
} from "./widget-guide-sidebar.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const page = (key: string, label: string, group: string, extra = "") => `  {
    key: '${key}',
    label: '${label}',
    icon: Icon,
    defaultGroupId: SIDEBAR_GROUP_IDS.${group},${extra}
    buildHref: (ctx) => ctx.basePath,
  },`;

/** Shaped like Acquisity's apps/web/lib/sidebar/catalog.ts. */
const CATALOG = `export const SIDEBAR_GROUP_IDS = {
  main: 'main',
  crm: 'crm',
  coldEmail: 'cold-email',
  build: 'build',
} as const;

export const SIDEBAR_CATALOG_GROUPS: readonly SidebarCatalogGroup[] = [
  { id: SIDEBAR_GROUP_IDS.main, label: '' },
  { id: SIDEBAR_GROUP_IDS.crm, label: 'CRM', tourId: 'tour-crm-group' },
  {
    id: SIDEBAR_GROUP_IDS.coldEmail,
    label: 'Cold Email',
  },
  { id: SIDEBAR_GROUP_IDS.build, label: 'Build', tourId: 'tour-build-group' },
];

const CRM_V2_PAGE_SPECS: readonly CrmPageSpec[] = [
  {
    key: 'crm-my-day',
    label: 'My Day',
    segment: 'my-day',
    isVisible: (ctx) => crmV2Access(ctx).myDay,
  },
  {
    key: 'crm-conversations',
    label: 'Conversations',
    segment: 'conversations',
    isVisible: (ctx) => crmV2Access(ctx).conversations,
  },
  { key: 'crm-deals', label: 'Deals', segment: 'deals' },
  { key: 'crm-people', label: 'People', segment: 'people' },
  { key: 'crm-companies', label: 'Companies', segment: 'companies' },
  { key: 'crm-meetings', label: 'Meetings', segment: 'meetings' },
  { key: 'crm-tasks', label: 'Tasks', segment: 'tasks' },
  {
    key: 'crm-sequences',
    label: 'Sequences',
    segment: 'sequences',
    isVisible: (ctx) => crmV2Access(ctx).sequences,
  },
  { key: 'crm-notes', label: 'Notes', segment: 'notes' },
  {
    key: 'crm-my-sales',
    label: 'My sales',
    segment: 'commissions',
    isVisible: (ctx) => crmV2Access(ctx).commissions,
  },
];

export const SIDEBAR_CATALOG_PAGES: SidebarCatalogPage[] = [
${[
  `  {
    key: 'dashboard',
    ...DASHBOARD_NAV,
    defaultGroupId: SIDEBAR_GROUP_IDS.main,
  },`,
  page("crm", "CRM", "main", "\n    isVisible: () => false,"),
  `  {
    key: 'old-inbox',
    label: 'Old Inbox',
    isVisible: () => false,
    icon: Icon,
    defaultGroupId: SIDEBAR_GROUP_IDS.coldEmail,
  },`,
  page("cold-email-campaigns", "Campaigns", "coldEmail"),
  page("cold-email-ai-inbox", "AI Inbox", "coldEmail"),
  page("cold-email-email-accounts", "Email accounts", "coldEmail"),
  page("cold-email-deliverability-v2", "Deliverability", "coldEmail"),
  // Shaped like Acquisity#12400: insertAfter sits between key and label.
  `  {
    key: 'cold-email-leads',
    insertAfter: 'cold-email-campaigns',
    label: 'Leads',
    icon: UserRoundSearch,
    defaultGroupId: SIDEBAR_GROUP_IDS.coldEmail,
    buildHref: (ctx) => \`\${ctx.basePath}/cold-email/leads\`,
    isVisible: (ctx) => notClient(ctx) && ctx.canViewLeads === true,
  },`,
  page(
    "workflows",
    "Workflows",
    "build",
    "\n    isVisible: (ctx) => feature(ctx, FEATURES.WORKFLOWS) && notClient(ctx),"
  ),
  page("sites", "Sites", "build"),
  page("growth-plan-creator", "Growth Plan Creator", "build"),
  page("market-researcher", "Market Researcher", "build"),
  page("offer-creator", "Offer Creator", "build"),
].join("\n")}
];
`;

/** Shaped like Acquisity's apps/web/lib/features.ts. */
const FEATURES = `export const FEATURES = {
  AI_WEBSITE_CREATOR: 'ai_website_creator',
  WORKFLOWS: 'workflow_builder',
  MY_DAY: 'my_day',
  CRM_PAYMENTS: CRM_PAYMENTS_FEATURE,
} as const;

export const OPT_IN_FEATURES: FeatureName[] = [
  FEATURES.AI_WEBSITE_CREATOR,
  FEATURES.WORKFLOWS,
  FEATURES.MY_DAY,
  FEATURES.CRM_PAYMENTS,
];`;

/** Shaped like Acquisity's apps/web/lib/crm/nav-access.ts at be9914cca150. */
const NAV_ACCESS = `export function resolveCrmNavAccess({
  allowedFeatures,
  memberRole,
  isOrganizationClient,
}: CrmNavAccessInput): CrmNavAccess {
  const myDay = isFeatureAllowed(allowedFeatures, FEATURES.MY_DAY);
  return {
    myDay,
    // Conversations ships inside the My Day feature.
    conversations: myDay,
    meetingRecordings: isMeetingRecordingsFeatureOn(allowedFeatures),
    scheduledMessages: !isOrganizationClient,
    commissions: Boolean(
      memberRole &&
      !isOrganizationClient &&
      allowedFeatures?.success &&
      allowedFeatures.result?.[FEATURES.CRM_PAYMENTS] === true
    ),
    // Follow-up sequences (ENG-14600): on with CRM v2, never for client accounts.
    sequences: !isOrganizationClient && isCrmV2ToolAllowed(allowedFeatures),
  };
}
`;

const sidebar = parseGuideSidebar(CATALOG, FEATURES, NAV_ACCESS);
const ENTRIES = new Set(["Home", "Dashboard", "Settings"]);
const QUOTED = /"([^"]+)"/gu;
const check = (path: string) => {
  const stripped = withoutHeadings(sidebar, path);
  return startsAtSidebarPage(
    sidebar,
    ENTRIES,
    stripped,
    [...stripped.matchAll(QUOTED)].map((m) => m[1])
  );
};

test("the guide's sidebar lists no page the app never shows", () => {
  assert.equal(
    sidebar.lines,
    [
      '- Under the "CRM" heading: "My Day" (only where turned on) [feature: my_day], "Conversations" (only where turned on) [feature: my_day], "Deals", "People", "Companies", "Meetings", "Tasks", "Sequences", "Notes", "My sales" (only where turned on) [feature: crm_payments]',
      '- Under the "Cold Email" heading: "Campaigns", "Leads" (only where turned on), "AI Inbox", "Email accounts", "Deliverability"',
      '- Under the "Build" heading: "Workflows" (only where turned on) [feature: workflow_builder], "Sites", "Growth Plan Creator", "Market Researcher", "Offer Creator"',
    ].join("\n")
  );
  assert.ok(!sidebar.pages.has("CRM"));
  assert.deepEqual(
    [...sidebar.optInFeatures],
    // A literal key is read as written; an imported one is the lowercased name.
    ["ai_website_creator", "workflow_builder", "my_day", "crm_payments"]
  );
  assert.ok(!sidebar.pages.has("Old Inbox"));
  assert.deepEqual([...sidebar.headings], ["CRM", "Cold Email", "Build"]);
});

test("a sidebar path must start at a page the sidebar shows", () => {
  assert.equal(check('In the left sidebar, click "Website Builder"'), false);
  assert.equal(
    check(
      'In the left sidebar, click "Cold Email Agent", then "Email Accounts"'
    ),
    false
  );
  assert.equal(check('In the left sidebar, click "CRM"'), false);
  assert.equal(
    check('In the left sidebar, click "Sites", then "Websites"'),
    true
  );
  assert.equal(check('In the left sidebar, click "CRM", then "Deals"'), true);
  assert.equal(
    check('In the left menu, open "Cold Email" and click "Email accounts"'),
    true
  );
  assert.equal(check('Click "Settings" at the bottom of the sidebar'), true);
  assert.equal(check('"Settings" > "Billing"'), true);
  assert.equal(check('In the left menu, click "Dashboard"'), true);
});

test("a heading written as a click is taken out of the path", () => {
  assert.equal(
    withoutHeadings(sidebar, '"Cold Email" > "Email accounts"'),
    '"Email accounts"'
  );
  assert.equal(
    withoutHeadings(sidebar, 'In the left sidebar, click "CRM", then "Deals"'),
    'In the left sidebar, click "Deals"'
  );
  const placed =
    'Click "Email accounts" under "Cold Email", then "Domain forwarding"';
  assert.equal(withoutHeadings(sidebar, placed), placed);
  const tab =
    'Click "Phone & dialling" under "CRM" > "Team calls" tab, then "Open"';
  assert.equal(withoutHeadings(sidebar, tab), tab);
  assert.equal(
    withoutHeadings(sidebar, 'Go to "Build" > "Sites"'),
    'Go to "Sites"'
  );
  assert.equal(
    withoutHeadings(sidebar, 'Open "Cold Email" and click "Email accounts"'),
    'Open "Email accounts"'
  );
  const settingsTab =
    '"Settings" > "Acquisity Agent" > "Cold email" > "Usage" > "Credits"';
  assert.equal(withoutHeadings(sidebar, settingsTab), settingsTab);
  const notAPage = 'Open "Cold Email" > "Usage"';
  assert.equal(withoutHeadings(sidebar, notAPage), notAPage);
});

test("no line of the guide tells a customer to click a sidebar heading", () => {
  const headings = new Set(
    [...PRODUCT_GUIDE.matchAll(/^- Under the "([^"]+)" heading:/gmu)].map(
      (m) => m[1]
    )
  );
  assert.ok(headings.has("Cold Email") && headings.has("CRM"));
  const pages = [
    ...PRODUCT_GUIDE.matchAll(/^- Under the "[^"]+" heading: (.*)$/gmu),
  ].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/gu)].map((p) => p[1]));
  const heading = `"(?:${[...headings].join("|")})"`;
  const sidebarPage = `"(?:${pages.join("|")})"`;
  // Written apart from withoutHeadings, so a form it misses still fails here.
  // Labels match case: the "Cold email" tab in Settings is not the heading.
  const click = new RegExp(
    `(?<!\\bunder )(?:\\b(?:[Cc]lick|[Oo]pen|[Gg]o to|[Ss]elect|[Tt]ap)(?: the)? ${heading}|${heading}(?: >|, then| and (?:click|open|then)) ${sidebarPage})`,
    "u"
  );
  assert.ok(click.test('Open "Cold Email" and click "Email accounts"'));
  assert.ok(!click.test('Click "Phone & dialling" under "CRM" > "Numbers"'));
  assert.ok(
    !click.test('"Settings" > "Acquisity Agent" > "Cold email" > "Usage"')
  );
  assert.deepEqual(
    PRODUCT_GUIDE.split("\n").filter((line) => click.test(line)),
    []
  );
});

test("each feature's app name is read by its key", () => {
  const titles = parseFeatureTitles(`${FEATURES}

export const FEATURE_DESCRIPTIONS: Record<FeatureName, string> = {
  [FEATURES.MY_DAY]: 'My Day',
  // Core tools
  [FEATURES.CRM_PAYMENTS]: 'CRM Payments',
  [FEATURES.WORKFLOWS]:
    'Workflows',
  [FEATURES.AI_WEBSITE_CREATOR]: "What's New",
};`);
  assert.deepEqual(
    [...titles],
    [
      ["my_day", "My Day"],
      ["crm_payments", "CRM Payments"],
      ["workflow_builder", "Workflows"],
      ["ai_website_creator", "What's New"],
    ]
  );
  assert.throws(() => parseFeatureTitles(FEATURES), {
    message: "features parse found no FEATURE_DESCRIPTIONS",
  });
});

test("a reshaped catalog fails instead of shipping a guide without a sidebar", () => {
  assert.throws(
    () => parseGuideSidebar("export const nothing = 1;", FEATURES, NAV_ACCESS),
    {
      message: "sidebar parse found 0 groups, 0 pages",
    }
  );
  assert.throws(
    () => parseGuideSidebar(CATALOG, "export const nothing = 1;", NAV_ACCESS),
    {
      message: "features parse found no OPT_IN_FEATURES",
    }
  );
  assert.throws(
    () =>
      parseGuideSidebar(
        CATALOG,
        "export const OPT_IN_FEATURES: FeatureName[] = [\n  FEATURES.MY_DAY,\n];",
        NAV_ACCESS
      ),
    { message: "features parse found no FEATURES block" }
  );
});

const MARKED_CONVERSATIONS =
  /"Conversations" \(only where turned on\) \[feature: my_day\]/u;

test("a CRM page behind a CRM switch the reader can't read fails instead of going unmarked", () => {
  const recordings = CATALOG.replace(
    "segment: 'commissions',\n    isVisible: (ctx) => crmV2Access(ctx).commissions,",
    "segment: 'commissions',\n    isVisible: (ctx) => crmV2Access(ctx).meetingRecordings,"
  );
  assert.throws(() => parseGuideSidebar(recordings, FEATURES, NAV_ACCESS), {
    message:
      "sidebar parse could not read the CRM gate meetingRecordings of My sales",
  });
  const aliased = NAV_ACCESS.replace(
    "scheduledMessages: !isOrganizationClient,",
    "scheduledMessages: meetingRecordings,"
  );
  assert.throws(
    () =>
      parseGuideSidebar(
        CATALOG.replace(".commissions,", ".scheduledMessages,"),
        FEATURES,
        aliased
      ),
    {
      message:
        "sidebar parse could not read the CRM gate scheduledMessages of My sales",
    }
  );
  const unknownName = NAV_ACCESS.replace(
    "conversations: myDay,",
    "conversations: myDayFlag,"
  );
  assert.throws(() => parseGuideSidebar(CATALOG, FEATURES, unknownName), {
    message:
      "sidebar parse could not read the CRM gate conversations of Conversations",
  });
  const compound = NAV_ACCESS.replace(
    "conversations: myDay,",
    "conversations: !isOrganizationClient && myDay,"
  );
  assert.match(
    parseGuideSidebar(CATALOG, FEATURES, compound).lines,
    MARKED_CONVERSATIONS
  );
  for (const gate of [
    "!isOrganizationClient && myDayFlag",
    "!myDay",
    "memberRole !== undefined",
  ]) {
    const unread = NAV_ACCESS.replace(
      "conversations: myDay,",
      `conversations: ${gate},`
    );
    assert.throws(() => parseGuideSidebar(CATALOG, FEATURES, unread), {
      message:
        "sidebar parse could not read the CRM gate conversations of Conversations",
    });
  }
  const missing = CATALOG.replace(".commissions,", ".payouts,");
  assert.throws(() => parseGuideSidebar(missing, FEATURES, NAV_ACCESS), {
    message: "sidebar parse could not read the CRM gate payouts of My sales",
  });
  assert.throws(
    () => parseGuideSidebar(CATALOG, FEATURES, "export const nothing = 1;"),
    { message: "CRM nav access parse found no resolveCrmNavAccess return" }
  );
});

test("a CRM switch with a comment after it on the same line is still read", () => {
  const commented = NAV_ACCESS.replace(
    "    myDay,\n",
    "    myDay, // the My Day feature\n"
  );
  assert.equal(
    parseGuideSidebar(CATALOG, FEATURES, commented).lines,
    sidebar.lines
  );
});

const UNREAD_KEY = /sidebar parse could not read the key of an entry/u;
const LEADS_ENTRY = /\n {2}\{\n {4}key: 'cold-email-leads',[\s\S]*?\n {2}\},/u;
const LINE_BREAK = /\n\s*/gu;
const LEADING_SPACE = /^ /u;

test("a catalog page the reader can't place fails instead of being dropped", () => {
  const unreadable = CATALOG.replace("label: 'Sites',", "label: SITES_LABEL,");
  assert.throws(() => parseGuideSidebar(unreadable, FEATURES, NAV_ACCESS), {
    message: "sidebar parse could not read the label or group of sites",
  });
  const keyedByConstant = CATALOG.replace("key: 'sites',", "key: SITES_KEY,");
  assert.throws(
    () => parseGuideSidebar(keyedByConstant, FEATURES, NAV_ACCESS),
    {
      message: UNREAD_KEY,
    }
  );
});

test("a catalog page written in another layout is still listed", () => {
  const leads = (catalog: string) =>
    parseGuideSidebar(catalog, FEATURES, NAV_ACCESS).lines.split("\n")[1];
  const expected =
    '- Under the "Cold Email" heading: "Campaigns", "Leads" (only where turned on), "AI Inbox", "Email accounts", "Deliverability"';
  assert.equal(
    leads(
      CATALOG.replace(
        "  {\n    key: 'cold-email-leads',",
        "  { key: 'cold-email-leads',"
      )
    ),
    expected
  );
  const oneLine = CATALOG.replace(LEADS_ENTRY, (entry) =>
    entry.replace(LINE_BREAK, " ").replace(LEADING_SPACE, "\n  ")
  );
  assert.ok(oneLine.includes("  { key: 'cold-email-leads', insertAfter"));
  assert.equal(leads(oneLine), expected);
});

test("a catalog that builds its pages from another array is still read (ENG-26441)", () => {
  // Shaped like Acquisity's catalog.ts at 01a14215c8f: the entries moved to
  // EVERY_PAGE and SIDEBAR_CATALOG_PAGES wraps each one's isVisible. An array
  // named with the same prefix comes first.
  const mapped = `${CATALOG.replace(
    "export const SIDEBAR_CATALOG_PAGES: SidebarCatalogPage[] = [",
    "const EVERY_PAGE_KEYS = [\n  { key: 'sites' },\n];\n\nconst EVERY_PAGE: SidebarCatalogPage[] = ["
  )}
export const SIDEBAR_CATALOG_PAGES: SidebarCatalogPage[] = EVERY_PAGE.map(
  (page) => ({
    ...page,
    isVisible: (ctx) =>
      (onlyPages(ctx)?.includes(page.key) ?? true) &&
      !ctx.allowedFeatures?.withoutPages?.includes(\`\${WITHOUT}\${page.key}\`) &&
      page.isVisible(ctx),
  })
);

const PAGES_BY_KEY = new Map(SIDEBAR_CATALOG_PAGES.map((p) => [p.key, p]));
`;
  assert.ok(
    !mapped.includes("SIDEBAR_CATALOG_PAGES: SidebarCatalogPage[] = [")
  );
  assert.equal(
    parseGuideSidebar(mapped, FEATURES, NAV_ACCESS).lines,
    sidebar.lines
  );
  const wrapped = CATALOG.replace(
    "export const SIDEBAR_CATALOG_PAGES: SidebarCatalogPage[] = [",
    "  export const SIDEBAR_CATALOG_PAGES:\n    SidebarCatalogPage[] =\n  ["
  );
  assert.equal(
    parseGuideSidebar(wrapped, FEATURES, NAV_ACCESS).lines,
    sidebar.lines
  );
});

test("a sidebar path that opens at a retired label starts again at its first sidebar page", () => {
  const repaired = (path: string) =>
    fromFirstSidebarPage(sidebar, ENTRIES, path);
  // Foreman#274's guide at 30052833 (ENG-20575).
  assert.equal(
    repaired(
      'In the left sidebar, click "Cold Email Agent", then "Deliverability" > "Results".'
    ),
    'In the left sidebar, click "Deliverability" > "Results".'
  );
  assert.equal(
    repaired(
      'In the left sidebar, click "Cold Email Agent", then "Deliverability."'
    ),
    'In the left sidebar, click "Deliverability."'
  );
  // Other routes, and paths with no sidebar page, stay as they were.
  for (const path of [
    'In the left sidebar, click "Website Builder"',
    '"Settings" > "Billing"',
    'In the left sidebar, click your name, then "Edit sidebar", and turn on "Workflows"',
    'In the sidebar, click "Settings", then "Cold Email Agent" and "Email accounts"',
    'In the Settings left menu, click "Cold Email Agent", then "Email accounts"',
  ]) {
    assert.equal(repaired(path), path);
  }
});

/** One route row shaped like Acquisity's apps/web/lib/new-design/settings-nav.ts. */
const route = (segment: string, group?: string, label?: string, extra = "") =>
  `  {\n    segment: '${segment}',${group ? `\n    group: '${group}',` : ""}${label ? `\n    label: '${label}',` : ""}${extra}\n  },`;
const SETTINGS_NAV = [
  "const FALLBACK_GROUP = 'Workspace';",
  ...[
    ["Account", ["Profile", "Notifications", "Appearance", "Security"]],
    ["Your calendar", ["Email & Calendar", "Availability"]],
    ["Workspace", ["General", "Members", "Teams", "Billing", "Integrations"]],
    [
      "CRM",
      ["Pipelines", "Records & fields", "Messaging", "Phone", "Payments"],
    ],
  ].flatMap(([group, labels]) =>
    (labels as string[]).map((label) =>
      route(label.toLowerCase(), group as string, label)
    )
  ),
  route(
    "niche-offer",
    "Outreach",
    "Your Niche & Offer",
    "\n    altSegments: ['acquisity-brain'],"
  ),
  route("cold-email-agent", "Outreach", "Cold Email Agent"),
  "  { segment: 'calendly', label: 'Calendly', wide: true },",
  route("acquisity-brain", undefined, "Acquisity Brain"),
  "  { segment: 'scheduling', tool: ACTIVATION_TOOLS.SettingsScheduling },",
].join("\n");
/** Production items shaped like settings-menu-items.tsx. */
const menuItem = (label: string, segment: string, visible = "true") =>
  `      {\n        label: '${label}',\n        href: \`\${settingsBasePath}/${segment}\`,\n        icon: Icon,\n        isVisible:\n          ${visible},\n        aliases: isFeatureAllowed(orgAllowedFeatures, FEATURES.WORKFLOWS) ? ['A'] : [],\n      },`;
/** The menu's gate helpers, as settings-menu-items.tsx writes them. */
const MENU_HELPERS = `function canSeeCalendlySettings({
  isOwnerOrAdmin,
  canViewPipelineSettings,
  allowedFeatures,
}: {
  isOwnerOrAdmin: boolean;
  canViewPipelineSettings: boolean;
  allowedFeatures: Parameters<typeof isFeatureAllowed>[0];
}): boolean {
  return (
    (isOwnerOrAdmin || canViewPipelineSettings) &&
    isFeatureAllowed(allowedFeatures, FEATURES.CALENDLY_INTEGRATION)
  );
}

function canSeeIntegrationsSettings(args: {
  allowedFeatures: Parameters<typeof isFeatureAllowed>[0];
}): boolean {
  return isAnyFeatureAllowed(
    args.allowedFeatures,
    INTEGRATIONS_SETTINGS_FEATURES
  );
}
`;
/** Integrations' helper as one feature check, as at Acquisity 970c81f71ea (ENG-25069). */
const ONE_FEATURE_INTEGRATIONS = `function canSeeIntegrationsSettings(args: {
  allowedFeatures: Parameters<typeof isFeatureAllowed>[0];
}): boolean {
  return isFeatureAllowed(args.allowedFeatures, FEATURES.CALENDLY_INTEGRATION);
}
`;
const SETTINGS_MENU = [
  MENU_HELPERS,
  menuItem("Members", "members"),
  // Shaped like settings-menu-items.tsx at Acquisity 22b8ff8b2454 (ENG-25041).
  menuItem(
    "Teams",
    "teams",
    "isOrganizationAdmin &&\n          isFeatureAllowed(orgAllowedFeatures, FEATURES.WORKSPACE_RBAC)"
  ),
  menuItem(
    "Payments",
    "payments",
    "isOwnerOrAdmin &&\n        isFeatureAllowed(allowedFeatures, FEATURES.CRM_PAYMENTS)"
  ),
  // The same page in another menu list, behind a bracketed role check.
  menuItem(
    "Payments",
    "payments",
    "(isOrganizationOwner || isOrganizationAdmin) &&\n          isFeatureAllowed(orgAllowedFeatures, FEATURES.CRM_PAYMENTS)"
  ),
  // An "or" gate, or a negated one, needs neither feature: never marked.
  menuItem(
    "Meetings",
    "meetings",
    "isOrganizationAdmin || isFeatureAllowed(allowedFeatures, FEATURES.ZOOM_CLOUD_RECORDING_SYNC)"
  ),
  // Integrations' gate sits in a helper, as at Acquisity c2c25698876 (ENG-25108).
  menuItem(
    "Integrations",
    "integrations",
    "canSeeIntegrationsSettings({ allowedFeatures })"
  ),
  menuItem(
    "Integrations",
    "integrations",
    "isCrmBlocked(orgAllowedFeatures) &&\n          canSeeIntegrationsSettings({\n            allowedFeatures: orgAllowedFeatures,\n          })"
  ),
  menuItem("Scheduling", "scheduling"),
  menuItem("Calendly", "calendly"),
  menuItem("Email Templates", "email-templates"),
  menuItem(
    "Workflow Notifications",
    "workflow-notifications",
    "!isFeatureAllowed(orgAllowedFeatures, FEATURES.CRM_V2)"
  ),
  // A negated helper, and a helper that is more than one feature check, need no feature.
  menuItem(
    "Webhooks",
    "webhooks",
    "!canSeeIntegrationsSettings({ allowedFeatures })"
  ),
  menuItem(
    "Booking",
    "booking",
    "canSeeCalendlySettings({\n            isOwnerOrAdmin,\n            canViewPipelineSettings,\n            allowedFeatures,\n          })"
  ),
].join("\n");
/** Shaped like Acquisity's apps/web/lib/crm-v2/settings-routes.ts. */
const CRM_ROUTES = `export const LEGACY_CRM_SETTINGS_TARGETS = {
  'email-templates': { page: 'messaging', params: { channel: 'email' } },
  scheduling: { page: 'meetings', params: { tab: 'types' } },
} as const satisfies Record<string, LegacyCrmSettingsTarget>;`;

test("the settings menu follows the app's grouping, with alternate slots and its other pages", () => {
  assert.equal(
    parseSettingsMenu(
      SETTINGS_NAV,
      SETTINGS_MENU,
      CRM_ROUTES,
      FEATURES,
      AGENT_NAMES
    ),
    '"Account": "Profile", "Notifications", "Appearance", "Security"; "Your calendar": "Email & Calendar", "Availability"; "Workspace": "General", "Members", "Teams" [feature: workspace_rbac], "Billing", "Integrations" [feature: integrations_page], "Meetings", "Workflow Notifications", "Webhooks", "Booking"; "CRM": "Pipelines", "Records & fields", "Messaging", "Phone", "Payments" [feature: crm_payments]; "Outreach": "Your Niche & Offer" (or "Acquisity Brain" where turned on), "Cold Email Agent"'
  );
  assert.throws(() => parseSettingsMenu("", "", "", FEATURES, AGENT_NAMES), {
    message: "settings menu parse found 0 groups, 0 pages",
  });
});

/** The agent page's row and menu item as Acquisity 808d2324dd73 writes them, its label a constant. */
const AGENT_ROW =
  "  {\n    segment: 'agent',\n    group: 'Agents',\n    label: ACQUISITY_AGENT_NAME,\n    namedAfterAgent: true,\n    icon: Bot,\n  },";
const AGENT_ITEM = menuItem(
  "Acquisity Agent",
  "agent",
  "agentSettingsTabs({ allowedFeatures: orgAllowedFeatures }).length > 0"
).replace(
  "label: 'Acquisity Agent'",
  "label: agentName(organization?.partnerId)"
);
const AGENT_NAMES = "export const ACQUISITY_AGENT_NAME = 'Acquisity Agent';";
const RENAMED_AGENT = /; "Agents": "Acquisity Assistant"$/u;
const AGENTS_GROUP_LAST = /; "Agents": "Acquisity Agent"$/u;
const UNREAD_LABEL = /agentName|ACQUISITY_AGENT_NAME/u;

test("the agent settings page is named though the app labels it with a constant (ENG-26088)", () => {
  const menu = (names: string, nav = AGENT_ROW) =>
    parseSettingsMenu(
      `${SETTINGS_NAV}\n${nav}`,
      `${SETTINGS_MENU}\n${AGENT_ITEM}`,
      CRM_ROUTES,
      FEATURES,
      names
    );
  assert.match(menu(AGENT_NAMES), AGENTS_GROUP_LAST);
  assert.doesNotMatch(menu(AGENT_NAMES), UNREAD_LABEL);
  // A later rename of the constant reaches the menu, so a stale path shows.
  assert.match(
    menu(AGENT_NAMES.replace("Acquisity Agent", "Acquisity Assistant")),
    RENAMED_AGENT
  );
  assert.throws(() => menu(""), {
    message: "agent-name.ts has no ACQUISITY_AGENT_NAME to read",
  });
  assert.throws(
    () => menu(AGENT_NAMES, AGENT_ROW.replace("ACQUISITY_AGENT_NAME", "NAME")),
    { message: "settings nav row agent has no label to read" }
  );
});

const INTEGRATIONS_ENTRY = /"Integrations"(?: \[feature: [a-z_, ]+\])?/u;

test("a one-feature helper marks its feature, an any-of helper the docs gate it opens, and an unknown list stops the parse (ENG-25108)", () => {
  const integrations = (menu: string) =>
    parseSettingsMenu(
      SETTINGS_NAV,
      menu,
      CRM_ROUTES,
      FEATURES,
      AGENT_NAMES
    ).match(INTEGRATIONS_ENTRY)?.[0];
  assert.equal(
    integrations(SETTINGS_MENU.replace(MENU_HELPERS, ONE_FEATURE_INTEGRATIONS)),
    '"Integrations" [feature: calendly_integration]'
  );
  assert.throws(
    () =>
      integrations(
        SETTINGS_MENU.replace(
          "INTEGRATIONS_SETTINGS_FEATURES",
          "CALLING_SETTINGS_FEATURES"
        )
      ),
    {
      message:
        "settings menu helper canSeeIntegrationsSettings checks any of CALLING_SETTINGS_FEATURES, which opens no known docs gate",
    }
  );
});

test("a path that opens at a retired sidebar label opens at the real page", () => {
  const fixed = (path: string) =>
    withoutRetiredStart(retiredFor("workspace-settings/faq"), path);
  // Foreman#274's guide at 61b34ffa (ENG-20601).
  assert.equal(
    fixed('"Cold Email Agent" > "Deliverability", "Results" tab.'),
    '"Deliverability", "Results" tab.'
  );
  assert.equal(
    fixed('"Cold Email Agent" > "Email Accounts"'),
    '"Email accounts"'
  );
  assert.equal(
    fixed('"Cold Email Agent" > "Email Accounts".'),
    '"Email accounts".'
  );
  assert.equal(
    fixed('"Cold email agent" > "Email accounts"'),
    '"Email accounts"'
  );
  assert.equal(
    fixed('"Cold Email Agent" > campaign > "Leads"'),
    '"Campaigns" > campaign > "Leads"'
  );
  // A campaign tab named like a sidebar page elsewhere stays a campaign tab.
  assert.equal(
    fixed('"Cold Email Agent" > campaign > "Sequences" tab'),
    '"Campaigns" > campaign > "Sequences" tab'
  );
  assert.equal(
    fixed(
      'In the left sidebar, click "Cold Email Agent", open a campaign, then click the "Sequences" tab.'
    ),
    'In the left sidebar, click "Campaigns", open a campaign, then click the "Sequences" tab.'
  );
  // Settings named in a later sentence doesn't stop a sidebar repair.
  assert.equal(
    fixed(
      'In the left sidebar, click "Cold Email Agent", open a campaign, then click the "AI Agent" tab. Settings: "Settings" > "Cold Email Agent".'
    ),
    'In the left sidebar, click "Campaigns", open a campaign, then click the "AI Agent" tab. Settings: "Settings" > "Cold Email Agent".'
  );
  assert.equal(
    fixed('In the left sidebar, click "Dashboard".'),
    'In the left sidebar, click "Home".'
  );
  for (const path of [
    '"Settings" > "Cold Email Agent"',
    'In the left sidebar, click "Settings", then "Cold Email Agent"',
    '"Campaigns" > "New campaign"',
    'Settings > "Cold Email Agent"',
    '"Cold Email Agent" section of a campaign\'s "Settings" tab',
  ]) {
    assert.equal(fixed(path), path);
  }
  // Client users do have "Dashboard"; everyone else has "Home".
  const dashboard = 'In the left sidebar, click "Dashboard".';
  assert.equal(
    withoutRetiredStart(retiredFor("client-portal/faq"), dashboard),
    dashboard
  );
  assert.equal(retiredFor("client-portal"), RETIRED_LABELS);
});

test("a refused Get here path borrows no parent's, and a missing one does", () => {
  const paths = new Map([
    ["account-settings", '"Settings" > "Profile"'],
    ["account-settings/faq/notifications", '"Settings" > "Notifications"'],
  ]);
  // Foreman#274 at 77de3dc7: the course-login FAQ's sign-in path was refused.
  const refused = new Set(["account-settings/faq/course-login"]);
  assert.equal(
    getHereFor("account-settings/faq/course-login", paths, refused),
    undefined
  );
  assert.equal(
    getHereFor("account-settings/faq/course-login/old", paths, refused),
    undefined
  );
  assert.equal(
    getHereFor("account-settings/faq/password", paths, refused),
    '"Settings" > "Profile"'
  );
  assert.equal(
    getHereFor("account-settings/faq/notifications", paths, refused),
    '"Settings" > "Notifications"'
  );
});

test("a sidebar page named under the wrong heading is named under its real one", () => {
  // Foreman#274 at 87a8b4be: Campaigns moved from Outreach to Cold Email (ENG-20629).
  assert.equal(
    withRealGroups(
      sidebar,
      'In the left sidebar, click "Campaigns" (under "Outreach"), then the campaign'
    ),
    'In the left sidebar, click "Campaigns" (under "Cold Email"), then the campaign'
  );
  assert.equal(
    withRealGroups(sidebar, 'click "Campaigns" (under the "Outreach" group)'),
    'click "Campaigns" (under the "Cold Email" group)'
  );
  for (const path of [
    'click "Campaigns" (under "Cold Email")',
    'click "Profile" (under "Account")',
    // A Settings page groups differently from the sidebar.
    '"Settings" > "Sites" (under "Outreach")',
  ]) {
    assert.equal(withRealGroups(sidebar, path), path);
  }
  assert.equal(sidebar.groupOf.get("Deals"), "CRM");
  // Settings named after the page, in a later step, doesn't block the fix.
  assert.equal(
    withRealGroups(
      sidebar,
      'click "Campaigns" (under "Outreach"), open the campaign, then its "Settings" tab'
    ),
    'click "Campaigns" (under "Cold Email"), open the campaign, then its "Settings" tab'
  );
  // The stored path behind Foreman#274's "Campaigns" (under "Outreach"), after
  // the retired-label rewrite, as the generator runs them.
  assert.equal(
    withRealGroups(
      sidebar,
      withoutRetiredStart(
        retiredFor("cold-email-agent/faq/lead-search/x"),
        '"Cold Email Agent" (under "Outreach") > the campaign > "Leads" tab.'
      )
    ),
    '"Campaigns" (under "Cold Email") > the campaign > "Leads" tab.'
  );
});

test("a section the model gave no Get here line keeps main's before borrowing a parent's", () => {
  // Foreman#439: "Can I search by city or state?" lost main's `"Campaigns"` (ENG-22037).
  const city = "cold-email-agent/faq/lead-search/can-i-search-by-city-or-state";
  const paths = new Map([["cold-email-agent/faq", '"Help Center"']]);
  const previous = new Map([[city, '"Campaigns"']]);
  assert.equal(getHereFor(city, paths, new Set(), previous), '"Campaigns"');
  // A line the model wrote, or refused, still wins over main's.
  assert.equal(
    getHereFor(
      city,
      new Map([[city, '"Campaigns" > "New"']]),
      new Set(),
      previous
    ),
    '"Campaigns" > "New"'
  );
  assert.equal(getHereFor(city, paths, new Set([city]), previous), undefined);
});

test("a gated part with no Get here path takes its page's", () => {
  const paths = new Map([
    ["crm", 'In the left sidebar, click "Deals"'],
    ["crm/deals", 'In the left sidebar, click "Deals", then open a deal'],
  ]);
  assert.equal(
    getHereFor("crm/deals@crm_payments", paths, new Set()),
    'In the left sidebar, click "Deals", then open a deal'
  );
  // A refused page lends its part no path, as it lends a child article none.
  assert.equal(
    getHereFor("crm/deals@crm_payments", paths, new Set(["crm/deals"])),
    'In the left sidebar, click "Deals", then open a deal'
  );
  assert.equal(
    getHereFor("crm/people@crm_payments", paths, new Set(["crm/people"])),
    undefined
  );
  assert.equal(
    getHereFor("crm/people@crm_payments", paths, new Set()),
    'In the left sidebar, click "Deals"'
  );
});
