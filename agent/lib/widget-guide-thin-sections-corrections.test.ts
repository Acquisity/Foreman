import assert from "node:assert/strict";
import { test } from "node:test";
import { failedChecks } from "./widget-guide-corrections.js";

const EMAIL_ACCOUNTS = "cold-email-agent/email-accounts";
const WARMUP = "cold-email-agent/email-accounts/warmup";
const SETTINGS = "cold-email-agent/settings";
const MESSAGING = "workspace-settings/messaging";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");
const PANEL_LINE =
  "- If it can't be reconnected from the app, the panel says to contact support.";
const missing = (slug: string, ...lines: string[]) =>
  failedChecks(slug, section(slug, ...lines))
    .filter((c) => c.kind === "missing")
    .map((c) => String(c.pattern));

// A denial or a vague either-or in the page's own "fix it in" wording (ENG-24522).
const DENIED_OWN_PROVIDER_FIX = [
  "- You cannot fix it in your own email provider; ask support chat.",
  "- No need to fix it in your own email provider: ask support chat.",
  "- Don't try to fix it in your own email provider; ask the support chat.",
  '- "Error": if "Reconnect" is absent, fix in your email provider or ask support chat.',
  '- "Error": if "Reconnect" is absent, fix it in your own email provider or ask support chat.',
];

// Thin lines are main's at cc61890a and Foreman#585's at 4605a28d (Acquisity
// 9a253bd39545); the wrong ones reword a fact into its opposite. Right lines
// are written to the Help Centre at Acquisity main on 14 Dec 2026 (ENG-24518).
test("Email accounts asks for the own-provider fix until a line says it", () => {
  for (const line of [
    '- "Reconnect" appears only for a platform-managed inbox in "Error"; otherwise ask the support chat.',
    "- Your own provider cannot fix this inbox; ask support.",
    "- An inbox from your own email provider is never fixed in that provider.",
    "- The platform provider is fixed.",
    "- An inbox from your own email provider isn't fixed in that provider.",
    ...DENIED_OWN_PROVIDER_FIX,
  ]) {
    assert.equal(missing(EMAIL_ACCOUNTS, line, PANEL_LINE).length, 1, line);
  }
  for (const lines of [
    [
      "- If a platform-managed inbox in Error has no Reconnect, ask for a person in the support chat to have it repaired; an inbox from your own email provider is fixed in that provider.",
    ],
    [
      '- For a platform-managed inbox in "Error", use "Reconnect" if available, otherwise ask support.',
      '- Your own inboxes ("Your own") are fixed in your email provider.',
    ],
  ]) {
    assert.deepEqual(
      failedChecks(
        EMAIL_ACCOUNTS,
        section(EMAIL_ACCOUNTS, ...lines, PANEL_LINE)
      ),
      [],
      lines.join("\n")
    );
  }
});

// The wrong line is main's at d096f5bb (Acquisity 9a253bd39545). The first
// right line rewrites it; the second is warmup.mdx:89 at Acquisity main on 14
// Dec 2026 (ENG-24522).
test("Inbox warmup asks for the own-provider fix until a line says it", () => {
  for (const line of [
    '- No warm-up emails: "Paused": "Turn on"; "Warm-up" switch; "Error": "Reconnect", else support chat.',
    '- "Error": "Reconnect"; your own provider can\'t fix it, so ask the support chat.',
    "- An inbox from your own email provider isn't fixed in that provider.",
    "- Don't fix it in your own email provider; ask the support chat.",
    ...DENIED_OWN_PROVIDER_FIX,
  ]) {
    assert.equal(missing(WARMUP, line).length, 1, line);
  }
  for (const line of [
    '- No warm-up emails: "Paused": "Turn on"; "Warm-up" switch; "Error": "Reconnect", or support chat for a platform-managed inbox without it; an inbox from your own email provider is fixed in that provider.',
    '- "Error": "Reconnect". If it isn\'t there, fix it in your own email provider if you connected it from there; otherwise ask for a person in the support chat.',
  ]) {
    assert.deepEqual(failedChecks(WARMUP, section(WARMUP, line)), [], line);
  }
});

const SETTINGS_KEPT = [
  '- Only where the Acquisity Agent has been turned on, "Agent mode" is also at "Settings" > "Acquisity Agent" > "Permissions", on its "On your campaigns" tab; its "Everywhere" tab sets one preset.',
  '- "How your emails sign off": job title and company under the inbox\'s name.',
  '- "Guarantee and other customers" ("Your guarantee", "Other customers you can name").',
  '- "Agent activity" > "Email templates": "Blocked"; "Original"; "Keep edits and refresh version" or "Discard edits". Asks appear under "Waiting for you".',
  '- "Approvals": "Optimize email variants" (recommended Run automatically); "Add more leads", "Start new campaigns" and "Pause underperforming campaigns" (others Ask first).',
  '- "Show 7 actions" (or however many a group has) sets each action on its own.',
];

test("the cold email settings ask for their labels, all three Ask first actions and Enter", () => {
  const thin = missing(
    SETTINGS,
    '- "Approvals" ("Run automatically", "Ask first", "Off"): "Optimize email variants" (recommended Run automatically), "Add more leads", "Start new campaigns", "Pause underperforming campaigns" (recommended Ask first).',
    '- "What goes in your emails": "Email sign-off", "Guarantee and other customers", "More for direct emails".',
    '- Only where turned on: "Agent activity" > "Email templates"; admins "Save new version".'
  ).join("\n");
  for (const fact of [
    "Your guarantee",
    "Other customers you can name",
    "Blocked",
    "Original",
    "Keep edits and refresh version",
    "Discard edits",
    "Waiting for you",
    "Ask first",
    "Enter",
  ]) {
    assert.match(thin, new RegExp(fact, "u"), fact);
  }
  for (const enter of [
    '- Enter your title in "Job title".',
    '- Enter your custom thresholds and click "Save changes".',
    "- Press Enter in either box to move to the next field.",
    '- "Custom" ("Minimum threshold", "Base threshold"): click "Save changes".',
  ]) {
    assert.deepEqual(
      missing(SETTINGS, ...SETTINGS_KEPT, enter).map((p) =>
        p.includes("Enter")
      ),
      [true],
      enter
    );
  }
  for (const enter of [
    '- "Custom" ("Minimum threshold", "Base threshold"): click "Save changes" or press Enter in either box.',
    "- Enter in either threshold box saves them too.",
    "- Press Enter in either threshold box to save them.",
  ]) {
    assert.deepEqual(missing(SETTINGS, ...SETTINGS_KEPT, enter), [], enter);
  }
});

test("Messaging asks for what an agent can and can't do with templates, as the page says it", () => {
  for (const [line, count] of [
    [
      "- Agent-added templates: Team, no creator, Owners/Admins edit. An agent can't add past 1,000 email or 1,000 text templates.",
      3,
    ],
    [
      "- Agents can edit, delete and share email templates. Text templates need phone calling. Agent-added templates have no creator. Agents can change attachments.",
      2,
    ],
    [
      "- An agent can't edit, delete or share text templates, doesn't need phone calling for them, and can't add attachments.",
      3,
    ],
    [
      "- An agent can add, edit, delete and share email and text templates; it can use text templates without phone calling; it can't add or change attachments.",
      1,
    ],
    [
      "- Agents can edit, delete and share email templates but not text templates. Text templates need phone calling. Agents can't add attachments but can change attachments.",
      2,
    ],
    [
      "- Agents can edit, delete and share email templates, while text templates need phone calling. Agents can't add or change attachments.",
      1,
    ],
  ] as const) {
    assert.equal(missing(MESSAGING, line).length, count, line);
  }
  for (const lines of [
    [
      "- An AI agent connected through the API or MCP can add, edit, delete and share email and text templates under the same rules. An agent can use text templates only when the workspace has phone calling. It can't add or change attachments.",
    ],
    [
      "- Agents (API or MCP) can add, edit, delete and share email and text templates; text templates need phone calling; agents can't add or change attachments.",
    ],
    [
      "- An agent can edit, delete and share email and text templates.",
      "- An agent uses text templates only with phone calling.",
      "- An agent can't change attachments.",
    ],
  ]) {
    assert.deepEqual(missing(MESSAGING, ...lines), [], lines.join("\n"));
  }
});
