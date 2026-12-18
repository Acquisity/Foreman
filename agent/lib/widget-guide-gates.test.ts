import assert from "node:assert/strict";
import { test } from "node:test";
import { failedChecks } from "./widget-guide-corrections.js";
import {
  featureMark,
  foldParts,
  gatedParts,
  markGatedParts,
  OPT_IN_NOTE,
  pageIsOptIn,
  partOf,
  spellOutOptInGates,
  versionFeatures,
  withFeaturesOff,
} from "./widget-guide-gates.js";

const OPT_IN = new Set([
  "local_business_leads",
  "crm_payments",
  "parallel_dialer",
  "phone_calling",
]);

test("an opt-in section gate keeps its condition on exactly its own text", () => {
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
    spellOutOptInGates(mdx, OPT_IN),
    [
      "Templates only: your admin chose templates.",
      "",
      "### From a Call",
      `Note: ${OPT_IN_NOTE}`,
      "Send a payment link while you're on a call.",
      "(End of the part that is only on workspaces where it has been turned on.)",
      "",
      "Click a lead's status to see its history.",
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
    spellOutOptInGates(mdx, OPT_IN),
    [
      "### More than one start, and extra checks",
      "**Keep my changes** lets you save yours over theirs.",
      "",
      "",
      "## Texts and Call Tasks in Sequences",
      `Note: ${OPT_IN_NOTE}`,
      "",
      "With phone calling on, a sequence can also hold **Text** steps.",
      "(End of the part that is only on workspaces where it has been turned on.)",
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
    spellOutOptInGates(mdx, OPT_IN),
    [
      "",
      "## Power Dialer",
      `Note: ${OPT_IN_NOTE}`,
      "Call a list one person after another.",
      "",
      "## Power Dialer Setup Check",
      `Note: ${OPT_IN_NOTE}`,
      "Check your number before you start.",
      "(End of the part that is only on workspaces where it has been turned on.)",
      "",
    ].join("\n")
  );
});

test("an accordion's heading in a gate carries the note", () => {
  // crm/calling-a-list.mdx at Acquisity 51877a5e20c, after stripMdx turns the
  // accordion into a heading (ENG-24517).
  const out = spellOutOptInGates(
    '<FeatureGate feature="parallel_dialer">\n#### Someone Rang Me Back\n\n    Their name shows under **Missed callbacks**.\n  </FeatureGate>',
    OPT_IN
  );
  assert.ok(
    out.includes(
      `#### Someone Rang Me Back\nNote: ${OPT_IN_NOTE}\n\n    Their name`
    )
  );
  assert.ok(!out.startsWith("\nNote:"));
});

test("a not gate says its text is for workspaces without the feature", () => {
  const out = spellOutOptInGates(
    '<FeatureGate feature="local_business_leads" not>Ask support to turn it on.</FeatureGate>',
    OPT_IN
  );
  assert.ok(
    out.includes("Note: Only on workspaces where it has not been turned on.")
  );
  assert.ok(!out.includes(OPT_IN_NOTE));
  assert.equal(
    spellOutOptInGates(
      '<FeatureGate feature="local_business_leads" not>\n### Turning it on\nAsk support.\n</FeatureGate>',
      OPT_IN
    ),
    [
      "",
      "### Turning it on",
      "Note: Only on workspaces where it has not been turned on.",
      "Ask support.",
      "(End of the part that is only on workspaces where it has not been turned on.)",
      "",
    ].join("\n")
  );
});

test("a gate on a feature that is on by default is left for the MDX strip", () => {
  const gate =
    '<FeatureGate feature="cold_email_agent">Open Campaigns.</FeatureGate>';
  assert.equal(spellOutOptInGates(gate, OPT_IN), gate);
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
    markGatedParts(deals, "crm/deals", version)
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
      // A version feature's gate stays in the page for the MDX strip.
      '<FeatureGate feature="acquisity_agent">',
      "Ask the Agent about a deal.",
      "</FeatureGate>",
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
    { parts: [], text: "Questions:\n\nMore.", titles: {} }
  );
  assert.deepEqual(
    gatedParts("Intro.\n[GATED PART crm/faq@power_dialer]\nKept text."),
    { parts: [], text: "Intro.\nKept text.", titles: {} }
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

test("a part that is one headed block is titled by its heading, any other by its page", () => {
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
  assert.deepEqual(titles, { [settings]: "Preview a new email template" });
});
