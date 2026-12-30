import assert from "node:assert/strict";
import { test } from "node:test";
import { stripGuideMdx } from "./widget-guide-articles.js";
import { guideArticleKey, storedSection } from "./widget-guide-cache.js";
import {
  articleChecks,
  refuseBatch,
  refuseSummaryLines,
  reusableSection,
} from "./widget-guide-corrections.js";
import { gateOnlyLabels } from "./widget-guide-gate-labels.js";

// Foreman#833 at ea6eb3b1, from Acquisity c0658e3028c0. The slugs are made
// up, so no correction reads them.
const SEQUENCES = "help/sequences";
const PAYMENT_START_UNGATED =
  /"When a payment link is sent" needs with CRM Payments/u;
const PART_SHORTHAND =
  /help\/brain@brain_sent_mail_style matches \/\\bwhere turned on\\b\/iu/u;
const BRAIN = "help/brain";
const GATES = {
  optIn: new Set(["brain_sent_mail_style", "crm_payments", "acquisity_agent"]),
  titles: new Map([
    ["acquisity_agent", "Acquisity Agent"],
    ["brain_sent_mail_style", "How you write"],
    ["crm_payments", "CRM Payments"],
  ]),
  // Both have a `not` gate elsewhere in the docs, so they stay as notes.
  version: new Set(["acquisity_agent", "crm_payments"]),
};

const article = (slug: string, mdx: string) => {
  const page = stripGuideMdx(mdx, slug, GATES.optIn, GATES);
  return { slug, text: page.body };
};

// crm/sequences.mdx:160-176: the payment starts sit in a crm_payments gate.
const sequences = article(
  SEQUENCES,
  [
    "---",
    "title: Sequences",
    "---",
    "",
    "## Starting by Itself",
    "",
    "Under **What starts this sequence**, pick an event:",
    "",
    "- **When someone books a meeting**: starts when a meeting is booked.",
    "- **When someone misses their meeting**: starts on a no-show.",
    "",
    '<FeatureGate feature="crm_payments">',
    "",
    "With Payments there are two more starts:",
    "",
    "- **When a payment link is sent**: starts when a payment link is created and stops when they pay.",
    "- **When a payment fails**: starts when a payment fails and stops when they pay.",
    "",
    "</FeatureGate>",
  ].join("\n")
);

const sequencesSection = (startLine: string) =>
  [
    `### Sequences {slug: ${SEQUENCES}}`,
    'Get here: In the left sidebar, click "Sequences".',
    "",
    "**Starting by itself**",
    '- "When someone books a meeting": starts when a meeting is booked.',
    '- "When someone misses their meeting": starts on a no-show.',
    "- Only on workspaces where CRM Payments has been turned on: two more starts:",
    '  - "When a payment link is sent": starts when a payment link is created and stops when they pay.',
    '  - "When a payment fails": starts when a payment fails and stops when they pay.',
    "",
    "**Put people on a sequence**",
    startLine,
  ].join("\n");

const WIDENED =
  '- A sequence can also start on its own from an event picked under "What starts this sequence", such as "When someone books a meeting", "When someone misses their meeting" or "When a payment link is sent".';
const KEPT =
  '- A sequence can also start on its own from an event picked under "What starts this sequence", such as "When someone books a meeting" or "When someone misses their meeting".';
const OPPOSITE_CONDITION =
  '- Without CRM Payments, a sequence can also start on its own, such as "When a payment link is sent".';
const KEPT_WITH_CONDITION =
  '- A sequence can also start on its own, such as "When someone books a meeting", or, where CRM Payments has been turned on, "When a payment link is sent".';

// workspace-settings/acquisity-brain.mdx:28-90: Agent-only memories, then the
// brain_sent_mail_style part.
const brain = article(
  BRAIN,
  [
    "---",
    "title: Acquisity Brain",
    "---",
    "",
    "Acquisity Brain holds what your AI agents know about your business.",
    "",
    '<FeatureGate feature="acquisity_agent">',
    "",
    "- **Just for you**, on **Just you**, holds memories only you can see.",
    "",
    "</FeatureGate>",
    "",
    '<FeatureGate feature="brain_sent_mail_style">',
    "",
    "- **How you write**, on **Just you**, reads your last 200 sent emails from the Gmail or Outlook inbox you connected.",
    "",
    "</FeatureGate>",
  ].join("\n")
);

const brainSection = (partLine: string) =>
  [
    `### Acquisity Brain {slug: ${BRAIN}}`,
    'Get here: "Settings" > "Acquisity Brain"',
    "- Acquisity Brain holds what your AI agents know about your business.",
    '- "Where turned on" below means workspaces where the Acquisity Agent has been turned on.',
    '- Where turned on, "Just for you", on "Just you", holds memories only you can see.',
    "",
    `### Acquisity Brain {slug: ${BRAIN}@brain_sent_mail_style}`,
    'Get here: "Settings" > "Acquisity Brain" > "Just you"',
    partLine,
  ].join("\n");

const AGENT_GATED =
  '- Where turned on (Acquisity Agent), "How you write", on "Just you", reads your last 200 sent emails from the Gmail or Outlook inbox you connected.';
const PART_ONLY =
  '- "How you write", on "Just you", reads your last 200 sent emails from the Gmail or Outlook inbox you connected.';

const refused = (
  a: { slug: string; text: string },
  section: string,
  last = false
) => {
  try {
    refuseBatch([a], section, last);
    return "";
  } catch (error) {
    return String(error);
  }
};

test("a label only a gate shows needs its feature, with and without notes in common", () => {
  assert.deepEqual(
    [...gateOnlyLabels(sequences.text)],
    [
      [
        "when a payment link is sent",
        [{ feature: "CRM Payments", not: false }],
      ],
      ["when a payment fails", [{ feature: "CRM Payments", not: false }]],
    ]
  );
  const both = article(
    "help/both",
    [
      "---",
      "title: Both",
      "---",
      '<FeatureGate feature="crm_payments">',
      "Click **Send**.",
      "</FeatureGate>",
      '<FeatureGate feature="crm_payments" not>',
      "Click **Send**.",
      "</FeatureGate>",
    ].join("\n")
  );
  assert.deepEqual([...gateOnlyLabels(both.text)], []);
});

test("Foreman#833's example start every workspace reads is asked again", () => {
  assert.match(
    refused(sequences, sequencesSection(WIDENED)),
    PAYMENT_START_UNGATED
  );
  assert.match(
    refused(sequences, sequencesSection(OPPOSITE_CONDITION)),
    PAYMENT_START_UNGATED
  );
  assert.equal(refused(sequences, sequencesSection(KEPT)), "");
  assert.equal(refused(sequences, sequencesSection(KEPT_WITH_CONDITION)), "");
});

test("the last try keeps the widened line and reports it", () => {
  assert.equal(refused(sequences, sequencesSection(WIDENED), true), "");
  assert.deepEqual(
    articleChecks(sequences, sequencesSection(WIDENED)).map((c) => c.slug),
    [SEQUENCES]
  );
});

test("a page's shorthand names its feature for the lines using it", () => {
  assert.equal(refused(brain, brainSection(PART_ONLY)), "");
});

test("Foreman#833's part section saying the page's shorthand is asked again", () => {
  assert.match(refused(brain, brainSection(AGENT_GATED)), PART_SHORTHAND);
});

test("a stored section offering a gated label without its feature is distilled again", () => {
  const call = (a: { slug: string; text: string }) => ({
    article: { ...a, title: "t" },
    corrections: [],
    model: "m",
    prompt: "p",
  });
  const cache = (a: { slug: string; text: string }, section: string) => ({
    [guideArticleKey(call(a))]: storedSection(section, ""),
  });
  const kept = sequencesSection(KEPT);
  assert.equal(
    reusableSection(cache(sequences, kept), call(sequences), "", false),
    kept
  );
  assert.equal(
    reusableSection(
      cache(sequences, sequencesSection(WIDENED)),
      call(sequences),
      "",
      false
    ),
    undefined
  );
  assert.equal(
    reusableSection(
      cache(brain, brainSection(AGENT_GATED)),
      call(brain),
      "",
      false
    ),
    undefined
  );
});

test("a Brain summary line about How you write needs no Agent layout condition", () => {
  const PART = "workspace-settings/acquisity-brain@brain_sent_mail_style";
  const PAGE = "workspace-settings/acquisity-brain";
  const kept = [
    `- "How you write", on "Just you", skips personal emails and anything that looks like private information. {${PART}}`,
    `- Where turned on, "Generate with Acquisity" skips "Show and episode links". {${PAGE}}`,
  ];
  const wrong = [
    `- "Generate with Acquisity" skips "Show and episode links". {${PAGE}}`,
    // Main's line at Acquisity 26959bb8cfda.
    `- Where turned on, "How you write" skips personal emails and anything that looks like private information. {${PART}}`,
    `- "How you write" comes with the Acquisity Agent. {${PART}}`,
    `- "How you write" and "Generate with Acquisity" skip personal emails. {${PAGE}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...kept, ...wrong], who: [] }),
    { kept: { cannot: kept, who: [] }, refused: wrong }
  );
});

// ai-consultant/acquisity-agent/permissions.mdx at Acquisity 51879fd78c18
// names the "Cold email" tab only in its cold_email_engine gate, but the tab
// is on the agent settings page without that feature
// (apps/web/lib/agent-settings/tabs.ts). Run 52679411290 refused this line,
// which AGENT_SETTINGS_NOTE asks for (ENG-26195).
const COLD_EMAIL_UNGATED = /"Cold email" needs with Cold Email Engine/u;
const AGENT_SETTINGS_TABS_LINE =
  '- The agent\'s settings are one page, "Settings" > "Acquisity Agent", with "Permissions", "Skills", "Cold email" and "Blocklist" tabs.';
// Run 52684055514 wrote the page's name without its path, and the check
// refused it (ENG-26198).
const AGENT_SETTINGS_PAGE_LINE =
  '- The "Acquisity Agent" settings page has "Permissions", "Skills", "Cold email" and "Blocklist" tabs.';
// Other right ways to write the list, and the condition AGENT_SETTINGS_NOTE
// asks for on its own line (ENG-26198).
const RIGHT_TAB_LINES = [
  AGENT_SETTINGS_TABS_LINE,
  AGENT_SETTINGS_PAGE_LINE,
  '- The agent\'s settings page has "Permissions", "Skills", "Cold email" and "Blocklist" tabs.',
  '- "Acquisity Agent" settings has four tabs: "Permissions", "Skills", "Cold email" and "Blocklist".',
  '- "Cold email" and "Blocklist" are only on workspaces where the Cold Email Agent has been turned on.',
  '- Only on workspaces where the Cold Email Agent has been turned on: the "Cold email" and "Blocklist" tabs.',
];

test("the agent settings tab list needs no condition from the page's gate", () => {
  const gates = {
    optIn: new Set(["cold_email_engine"]),
    titles: new Map([["cold_email_engine", "Cold Email Engine"]]),
    version: new Set(["cold_email_engine"]),
  };
  const slug = "help/permissions";
  const page = {
    slug,
    text: stripGuideMdx(
      [
        "---",
        "title: Agent Permissions",
        "---",
        "",
        "Agent permissions set how much the agent does on its own.",
        "",
        '<FeatureGate feature="cold_email_engine">',
        "",
        "The same switch shows on the **Cold email** tab.",
        "",
        "</FeatureGate>",
      ].join("\n"),
      slug,
      gates.optIn,
      gates
    ).body,
  };
  const withLine = (line: string) =>
    [
      `### Agent Permissions {slug: ${slug}}`,
      'Get here: "Settings" > "Acquisity Agent" > "Permissions".',
      "- Agent permissions set how much the agent does on its own.",
      line,
      "",
      "**Only on workspaces where Cold Email Engine has been turned on**",
      '- The same switch shows on the "Cold email" tab.',
    ].join("\n");
  for (const line of RIGHT_TAB_LINES) {
    assert.equal(refused(page, withLine(line)), "", line);
  }
  for (const line of [
    '- The same switch shows on the "Cold email" tab.',
    '- The same switch shows in "Settings" > "Acquisity Agent" > "Cold email", so turning it on or off in one place changes both.',
    '- Only on workspaces where the Cold Email Agent has been turned on, the same switch shows on the "Cold email" tab.',
    '- "Cold email" and "Blocklist" hold the same switch.',
  ]) {
    assert.match(refused(page, withLine(line)), COLD_EMAIL_UNGATED, line);
  }
});
