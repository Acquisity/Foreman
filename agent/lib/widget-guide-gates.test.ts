import assert from "node:assert/strict";
import { test } from "node:test";
import { failedChecks } from "./widget-guide-corrections.js";
import {
  featureMark,
  foldParts,
  type GuideGates,
  gatedParts,
  gateNote,
  markGates,
  pageIsOptIn,
  partOf,
  versionFeatures,
  withFeaturesOff,
} from "./widget-guide-gates.js";

const OPT_IN = new Set([
  "local_business_leads",
  "crm_payments",
  "parallel_dialer",
  "phone_calling",
]);

const TITLES = new Map([
  ["acquisity_agent", "Acquisity Agent"],
  ["cold_email_engine", "Cold Email Engine"],
  ["crm_payments", "CRM Payments"],
  ["local_business_leads", "Local Business Leads"],
  ["my_day", "My Day"],
  ["parallel_dialer", "Parallel Dialler"],
  ["phone_calling", "Phone Calling"],
]);
/** Gates as at Acquisity 30919913e52f, where these four have `not` gates (ENG-25087). */
const GATES: GuideGates = {
  optIn: new Set(["local_business_leads"]),
  titles: TITLES,
  version: new Set([
    "acquisity_agent",
    "crm_payments",
    "my_day",
    "phone_calling",
  ]),
};
const spelled = (mdx: string) => markGates(mdx, "page", GATES);

test("a version feature's gate keeps its feature, named, on exactly its own text", () => {
  // Shaped like crm/payments.mdx at Acquisity 2e4352eedb8f (ENG-20607).
  const mdx = [
    "Templates only: your admin chose templates.",
    '<FeatureGate feature="crm_payments">',
    "### From a Call",
    "Send a payment link while you're on a call.",
    "</FeatureGate>",
    "Click a lead's status to see its history.",
  ].join("\n");
  assert.equal(
    spelled(mdx),
    [
      "Templates only: your admin chose templates.",
      "",
      "### From a Call",
      "Note: Only on workspaces with CRM Payments.",
      "Send a payment link while you're on a call.",
      "(End of the part that is only on workspaces with CRM Payments.)",
      "",
      "Click a lead's status to see its history.",
    ].join("\n")
  );
});

test("each version feature's block in a page names its own feature", () => {
  // crm/sequences.mdx at Acquisity 30919913e52f: a regeneration called the
  // my_day and crm_payments blocks "With phone calling on" (ENG-25087).
  const out = spelled(
    [
      '<FeatureGate feature="my_day">',
      "Due call tasks show in the My Day queue.",
      "</FeatureGate>",
      '<FeatureGate feature="phone_calling">',
      "A sequence can also hold **Text** steps.",
      "</FeatureGate>",
      '<FeatureGate feature="crm_payments">',
      "Two more starts: a payment is made, a payment fails.",
      "</FeatureGate>",
      '<FeatureGate feature="crm_payments" not>',
      "Sequences start only by hand or from a stage.",
      "</FeatureGate>",
    ].join("\n")
  );
  assert.equal(
    out,
    [
      "",
      "Note: Only on workspaces with My Day.",
      "Due call tasks show in the My Day queue.",
      "(End of the part that is only on workspaces with My Day.)",
      "",
      "",
      "Note: Only on workspaces with Phone Calling.",
      "A sequence can also hold **Text** steps.",
      "(End of the part that is only on workspaces with Phone Calling.)",
      "",
      "",
      "Note: Only on workspaces with CRM Payments.",
      "Two more starts: a payment is made, a payment fails.",
      "(End of the part that is only on workspaces with CRM Payments.)",
      "",
      "",
      "Note: Only on workspaces without CRM Payments.",
      "Sequences start only by hand or from a stage.",
      "(End of the part that is only on workspaces without CRM Payments.)",
      "",
    ].join("\n")
  );
});

test("a gate that opens with a heading leaves the section before it ungated", () => {
  // Shaped like crm/sequences.mdx at Acquisity 51877a5e20c (ENG-24517).
  const mdx = [
    "### More than one start, and extra checks",
    "**Keep my changes** lets you save yours over theirs.",
    "",
    '<FeatureGate feature="phone_calling">',
    "",
    "## Texts and Call Tasks in Sequences",
    "",
    "With phone calling on, a sequence can also hold **Text** steps.",
    "",
    "</FeatureGate>",
  ].join("\n");
  assert.equal(
    spelled(mdx),
    [
      "### More than one start, and extra checks",
      "**Keep my changes** lets you save yours over theirs.",
      "",
      "",
      "## Texts and Call Tasks in Sequences",
      "Note: Only on workspaces with Phone Calling.",
      "",
      "With phone calling on, a sequence can also hold **Text** steps.",
      "(End of the part that is only on workspaces with Phone Calling.)",
      "",
    ].join("\n")
  );
});

test("every section in a gate carries the note, not only the first", () => {
  // Shaped like crm/calling-and-texting.mdx at Acquisity 51877a5e20c (ENG-24517).
  const mdx = [
    '<FeatureGate feature="phone_calling">',
    "## Power Dialer",
    "Call a list one person after another.",
    "",
    "## Power Dialer Setup Check",
    "Check your number before you start.",
    "</FeatureGate>",
  ].join("\n");
  assert.equal(
    spelled(mdx),
    [
      "",
      "## Power Dialer",
      "Note: Only on workspaces with Phone Calling.",
      "Call a list one person after another.",
      "",
      "## Power Dialer Setup Check",
      "Note: Only on workspaces with Phone Calling.",
      "Check your number before you start.",
      "(End of the part that is only on workspaces with Phone Calling.)",
      "",
    ].join("\n")
  );
});

test("an accordion's heading in a gate carries the note", () => {
  // crm/calling-a-list.mdx at Acquisity 51877a5e20c, after stripMdx turns the
  // accordion into a heading (ENG-24517).
  const out = markGates(
    '<FeatureGate feature="parallel_dialer">\n#### Someone Rang Me Back\n\n    Their name shows under **Missed callbacks**.\n  </FeatureGate>',
    "crm/calling-a-list",
    { ...GATES, version: new Set(["parallel_dialer"]) }
  );
  assert.ok(
    out.includes(
      "#### Someone Rang Me Back\nNote: Only on workspaces with Parallel Dialler.\n\n    Their name"
    )
  );
  assert.ok(!out.startsWith("\nNote:"));
});

test("a not gate says its text is for workspaces without the feature", () => {
  assert.equal(
    spelled(
      '<FeatureGate feature="local_business_leads" not>\n### Turning it on\nAsk support.\n</FeatureGate>'
    ),
    [
      "",
      "### Turning it on",
      "Note: Only on workspaces where Local Business Leads has not been turned on.",
      "Ask support.",
      "(End of the part that is only on workspaces where Local Business Leads has not been turned on.)",
      "",
    ].join("\n")
  );
  assert.equal(
    gateNote("My Day", true, false),
    "Only on workspaces without My Day."
  );
  assert.equal(
    gateNote("Phone Calling", false, true),
    "Only on workspaces where Phone Calling has been turned on."
  );
});

test("a nested gate keeps every enclosing feature and closes only its own text", () => {
  // cold-email-agent/campaigns/managing-campaigns/ai-agent.mdx:14-37 at
  // Acquisity 30919913e52f: the inner close used to end the outer gate, so the
  // `not` block landed ungated (ENG-25087).
  const mdx = [
    "The Cold Email Agent is the whole outreach product.",
    '<FeatureGate feature="cold_email_engine">',
    "## When the Cold Email Agent checks your campaigns",
    "The AI Agent tab shows its activity.",
    '<FeatureGate feature="acquisity_agent">',
    "Click **Change a rule** and tell the Acquisity Agent.",
    "</FeatureGate>",
    '<FeatureGate feature="acquisity_agent" not>',
    "To change a rule, click **Edit** on it, or click **Remove**.",
    "</FeatureGate>",
    "</FeatureGate>",
    "## The short version",
  ].join("\n");
  assert.deepEqual([...versionFeatures([mdx])], ["acquisity_agent"]);
  const page = "cold-email-agent/campaigns/managing-campaigns/ai-agent";
  const { parts, text } = gatedParts(
    markGates(mdx, page, {
      optIn: new Set(),
      titles: TITLES,
      version: versionFeatures([mdx]),
    })
  );
  assert.deepEqual(parts, [`${page}@cold_email_engine`]);
  assert.equal(
    text,
    [
      "The Cold Email Agent is the whole outreach product.",
      "",
      `[GATED PART ${page}@cold_email_engine]`,
      "## When the Cold Email Agent checks your campaigns",
      "The AI Agent tab shows its activity.",
      "",
      "Note: Only on workspaces with Acquisity Agent.",
      "Click **Change a rule** and tell the Acquisity Agent.",
      "(End of the part that is only on workspaces with Acquisity Agent.)",
      "",
      "",
      "Note: Only on workspaces without Acquisity Agent.",
      "To change a rule, click **Edit** on it, or click **Remove**.",
      "(End of the part that is only on workspaces without Acquisity Agent.)",
      `[END GATED PART ${page}@cold_email_engine]`,
      "",
      "## The short version",
    ].join("\n")
  );
});

test("a gate inside a version feature's gate carries both notes", () => {
  const out = spelled(
    [
      '<FeatureGate feature="phone_calling">',
      "## Calling",
      "Call from a deal.",
      '<FeatureGate feature="parallel_dialer">',
      "### Several at once",
      "Ring three people.",
      "</FeatureGate>",
      "</FeatureGate>",
    ].join("\n")
  );
  assert.ok(
    out.includes(
      "### Several at once\nNote: Only on workspaces with Phone Calling.\nNote: Only on workspaces with Parallel Dialler.\nRing three people."
    )
  );
  assert.ok(!out.includes("GATED PART"));
});

test("a gate on a feature with no name stops the run, part or not", () => {
  for (const gate of [
    '<FeatureGate feature="new_thing" not>Text.</FeatureGate>',
    '<FeatureGate feature="new_thing">Text.</FeatureGate>',
  ]) {
    assert.throws(() => spelled(gate), {
      message: 'no name for the docs feature gate "new_thing"',
    });
  }
});

test("a gate never closed is left as text", () => {
  const mdx = '<FeatureGate feature="my_day">\nOpen My Day.';
  assert.equal(spelled(mdx), mdx);
});

test("a page is opt-in only when its front matter names an opt-in feature", () => {
  assert.equal(
    pageIsOptIn("title: Local\nfeatures: [local_business_leads]", OPT_IN),
    true
  );
  assert.equal(
    pageIsOptIn("title: Leads\nfeatures: [cold_email_agent]", OPT_IN),
    false
  );
  assert.equal(pageIsOptIn("title: Overview", OPT_IN), false);
});

test("a page's features written as a block list put it behind them too", () => {
  // Shaped like crm/phone-numbers.mdx at Acquisity 737fe3d3263f (ENG-25113).
  assert.equal(
    pageIsOptIn(
      "title: Phone Numbers\nfeatures:\n  - phone_calling\nkeywords:\n  - phone number",
      OPT_IN
    ),
    true
  );
  assert.equal(
    pageIsOptIn("title: Numbers\nfeatures:\n  - cold_email_agent", OPT_IN),
    false
  );
  assert.equal(
    pageIsOptIn("title: Numbers\nkeywords:\n  - phone_calling", OPT_IN),
    false
  );
});

test("a gate the app can report as off becomes a part of its page", () => {
  // Shaped like crm/deals.mdx and crm/sequences.mdx at Acquisity 22b8ff8b2454 (ENG-25041).
  const deals = [
    "Each deal has a **Notes** tab.",
    '<FeatureGate feature="crm_payments">',
    "Deals also have a **Payments** tab.",
    "</FeatureGate>",
    '<FeatureGate feature="phone_calling">',
    "With calling on, deals also have **Call** buttons.",
    "</FeatureGate>",
    '<FeatureGate feature="crm_payments">',
    "Payments show on the deal's timeline.",
    "</FeatureGate>",
    '<FeatureGate feature="acquisity_agent">',
    "Ask the Agent about a deal.",
    "</FeatureGate>",
  ].join("\n");
  const version = versionFeatures([
    deals,
    '<FeatureGate feature="acquisity_agent" not>Ask the AI Consultant.</FeatureGate>',
  ]);
  assert.deepEqual([...version], ["acquisity_agent"]);
  const { parts, text } = gatedParts(
    markGates(deals, "crm/deals", { optIn: new Set(), titles: TITLES, version })
  );
  assert.deepEqual(parts, [
    "crm/deals@crm_payments",
    "crm/deals@phone_calling",
  ]);
  assert.equal(
    text,
    [
      "Each deal has a **Notes** tab.",
      "",
      "[GATED PART crm/deals@crm_payments]",
      "Deals also have a **Payments** tab.",
      "[END GATED PART crm/deals@crm_payments]",
      "",
      "",
      "[GATED PART crm/deals@phone_calling]",
      "With calling on, deals also have **Call** buttons.",
      "[END GATED PART crm/deals@phone_calling]",
      "",
      "",
      "[GATED PART crm/deals@crm_payments]",
      "Payments show on the deal's timeline.",
      "[END GATED PART crm/deals@crm_payments]",
      "",
      // A version feature's gate stays in the page, its feature named.
      "",
      "Note: Only on workspaces with Acquisity Agent.",
      "Ask the Agent about a deal.",
      "(End of the part that is only on workspaces with Acquisity Agent.)",
      "",
    ].join("\n")
  );
  assert.deepEqual(partOf("crm/deals@crm_payments"), {
    feature: "crm_payments",
    page: "crm/deals",
  });
  assert.equal(partOf("crm/deals"), undefined);
});

test("a part the MDX strip emptied, or broke, leaves no marker behind", () => {
  // The FAQ index pages gate question lists, which the strip removes whole.
  assert.deepEqual(
    gatedParts(
      "Questions:\n[GATED PART crm/faq@power_dialer]\n\n[END GATED PART crm/faq@power_dialer]\nMore."
    ),
    { names: {}, parts: [], text: "Questions:\n\nMore.", titles: {} }
  );
  assert.deepEqual(
    gatedParts("Intro.\n[GATED PART crm/faq@power_dialer]\nKept text."),
    { names: {}, parts: [], text: "Intro.\nKept text.", titles: {} }
  );
});

const NAVIGATION = [
  `- Under the "CRM" heading: "My Day" (only where turned on)${featureMark(["my_day"])}, "Deals", "People"`,
  `- Under the "Build" heading: "Workflows" (only where turned on)${featureMark(["workflow_builder"])}`,
  `- Settings menu, by group, as an owner sees it: "Account": "Profile"; "Workspace": "General", "Members", "Teams"${featureMark(["workspace_rbac"])}, "Roles & Permissions"${featureMark(["workspace_rbac"])}, "Billing"; "CRM": "Pipelines", "Payments"${featureMark(["crm_payments"])}; "Agents": "Your Niche & Offer" (or "Acquisity Brain" where turned on), "Skills"${featureMark(["acquisity_agent"])}; "Partners": "Earnings"${featureMark(["affiliates"])}. "Account" holds each person's own settings.`,
].join("\n");

test("navigation drops the entries for features the customer lacks and keeps the rest unmarked", () => {
  assert.equal(
    withFeaturesOff(NAVIGATION, new Set()),
    [
      '- Under the "CRM" heading: "My Day" (only where turned on), "Deals", "People"',
      '- Under the "Build" heading: "Workflows" (only where turned on)',
      '- Settings menu, by group, as an owner sees it: "Account": "Profile"; "Workspace": "General", "Members", "Teams", "Roles & Permissions", "Billing"; "CRM": "Pipelines", "Payments"; "Agents": "Your Niche & Offer" (or "Acquisity Brain" where turned on), "Skills"; "Partners": "Earnings". "Account" holds each person\'s own settings.',
    ].join("\n")
  );
  assert.equal(
    withFeaturesOff(
      NAVIGATION,
      new Set([
        "my_day",
        "workflow_builder",
        "workspace_rbac",
        "crm_payments",
        "affiliates",
      ])
    ),
    [
      '- Under the "CRM" heading: "Deals", "People"',
      '- Settings menu, by group, as an owner sees it: "Account": "Profile"; "Workspace": "General", "Members", "Billing"; "CRM": "Pipelines"; "Agents": "Your Niche & Offer" (or "Acquisity Brain" where turned on), "Skills". "Account" holds each person\'s own settings.',
    ].join("\n")
  );
});

test("navigation with nothing marked is left as it was", () => {
  const plain =
    '- Under the "CRM" heading: "My Day" (only where turned on), "Deals"';
  assert.equal(withFeaturesOff(plain, new Set(["my_day"])), plain);
});

const OPT_OUT_CHECK = String(/"Opt-out line on the first text"/u);

test("a page's corrections are checked with its parts folded in", () => {
  // crm/sequences requires its opt-out line, which sits in a phone_calling
  // gate at Acquisity b1b9662f4dcd, so it is written in the part (ENG-25041).
  const page = [
    "### Sequences {slug: crm/sequences}",
    'Get here: In the left sidebar, click "Sequences"',
    "- A sequence sends emails in order.",
  ].join("\n");
  const part = [
    "### Sequences {slug: crm/sequences@phone_calling}",
    "- Only on workspaces that have this feature.",
    '- "Opt-out line on the first text" adds a line telling people how to stop texts.',
  ].join("\n");
  const missing = (text: string) =>
    failedChecks("crm/sequences", text)
      .filter((check) => check.kind === "missing")
      .map((check) => String(check.pattern));
  assert.ok(missing(page).includes(OPT_OUT_CHECK));
  assert.ok(!missing(foldParts(`${page}\n\n${part}`)).includes(OPT_OUT_CHECK));
  assert.equal(
    foldParts(`${page}\n\n${part}`),
    `${page}\n\n${part.split("\n").slice(1).join("\n")}`
  );
});

test("dropping the last of adjacent marked entries leaves no dangling comma", () => {
  // The Build line and the Agents group at Acquisity b1b9662f4dcd (ENG-25041 review).
  const build = `- Under the "Build" heading: "Workflows" (only where turned on)${featureMark(["workflows"])}, "Sites" (only where turned on)${featureMark(["ai_website_creator"])}\n`;
  assert.equal(
    withFeaturesOff(build, new Set(["ai_website_creator"])),
    '- Under the "Build" heading: "Workflows" (only where turned on)\n'
  );
  const agents = `Settings: "Agents": "Skills"${featureMark(["acquisity_agent"])}, "AI SDR Agent"${featureMark(["ai_sdr"])}, "Sales Call Analyzer"${featureMark(["sales_call_analyzer"])}; "Developers": "API Keys". Owners see all.`;
  assert.equal(
    withFeaturesOff(agents, new Set(["sales_call_analyzer"])),
    'Settings: "Agents": "Skills", "AI SDR Agent"; "Developers": "API Keys". Owners see all.'
  );
  assert.equal(
    withFeaturesOff(agents, new Set(["ai_sdr", "sales_call_analyzer"])),
    'Settings: "Agents": "Skills"; "Developers": "API Keys". Owners see all.'
  );
  assert.equal(
    withFeaturesOff(
      `"U", "D"${featureMark(["a", "b"])}, "E"${featureMark(["c"])}`,
      new Set(["b"])
    ),
    '"U", "E"'
  );
});

test("a part with one headed block is titled by that heading, even with unheaded blocks", () => {
  // Shaped like cold-email-agent/settings/index.mdx and crm/calling-and-texting.mdx
  // at Acquisity 1e3ba1bff20b (ENG-25073).
  const settings = "cold-email-agent/settings@big_daddy_agent";
  const dialer = "crm/calling-and-texting@power_dialer";
  const { parts, titles } = gatedParts(
    [
      `[GATED PART ${settings}]`,
      "## Preview a new email template",
      "Open **Agent activity** and select **Email templates**.",
      `[END GATED PART ${settings}]`,
      `[GATED PART ${dialer}]`,
      "**Live coaching**: listen to calls live.",
      `[END GATED PART ${dialer}]`,
      "## Texting",
      `[GATED PART ${dialer}]`,
      "## Power Dialer",
      "It calls the people in a saved view.",
      `[END GATED PART ${dialer}]`,
    ].join("\n")
  );
  assert.deepEqual(parts, [settings, dialer]);
  assert.deepEqual(titles, {
    [dialer]: "Power Dialer",
    [settings]: "Preview a new email template",
  });
});

test("a part whose only headed block sits among unheaded notes is titled by that heading (ENG-25660)", () => {
  // Shaped like cold-email-agent/settings/index.mdx at Acquisity 66af67b58989,
  // where Foreman#827 headed its Agent mode part "Overview".
  const engine = "cold-email-agent/settings@cold_email_engine";
  const block = (...lines: string[]) => [
    `[GATED PART ${engine}]`,
    ...lines,
    `[END GATED PART ${engine}]`,
  ];
  const twoHeadings = "crm/calling-and-texting@power_dialer";
  const { titles } = gatedParts(
    [
      ...block(
        "Changes in **What goes in your emails** wait for **Save changes** too."
      ),
      ...block(
        "## Agent mode",
        "Use **Agent mode** to pick how much the agent does."
      ),
      ...block(
        "Changes in **What goes in your emails** also wait for **Save changes**."
      ),
      `[GATED PART ${twoHeadings}]`,
      "## Power Dialer",
      `[END GATED PART ${twoHeadings}]`,
      `[GATED PART ${twoHeadings}]`,
      "## Parallel dialing",
      `[END GATED PART ${twoHeadings}]`,
    ].join("\n")
  );
  assert.deepEqual(titles, { [engine]: "Agent mode" });
});

// A part's names are matched against plain summary lines, so a heading's
// markup and anchor go (ENG-25667).
test("a part's names are its blocks' headings without markup", () => {
  assert.deepEqual(
    gatedParts(
      "[GATED PART p@f]\n## **Agent mode** {#agent-mode}\nText.\n### `Credits` and room\n[END GATED PART p@f]"
    ).names,
    { "p@f": ["Agent mode", "Credits and room"] }
  );
});
