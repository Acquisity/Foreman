import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import { failedChecks } from "./widget-guide-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const EMAIL_ACCOUNTS = "cold-email-agent/email-accounts";
const SETTINGS = "cold-email-agent/settings";
const MESSAGING = "workspace-settings/messaging";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");
const failing = (slug: string, text: string, kind: "claim" | "missing") =>
  failedChecks(slug, text)
    .filter((c) => c.kind === kind)
    .map((c) => String(c.pattern));
const committed = (slug: string) => {
  const text = splitGuideSections(PRODUCT_GUIDE).get(slug);
  assert.ok(text, slug);
  return text;
};

// Wrong lines are main's at cc61890a and Foreman#585's at 4605a28d (Acquisity
// 9a253bd39545). Right lines are written to the Help Centre at Acquisity
// main on 14 Dec 2026 (ENG-24518).
test("an inbox from the customer's own provider is never sent to the support chat", () => {
  const wrong =
    '- "Reconnect" appears only for a platform-managed inbox in "Error"; otherwise ask the support chat.';
  assert.notDeepEqual(
    failing(EMAIL_ACCOUNTS, section(EMAIL_ACCOUNTS, wrong), "claim"),
    []
  );
  assert.notDeepEqual(
    failing(EMAIL_ACCOUNTS, committed(EMAIL_ACCOUNTS), "claim"),
    []
  );
  const right = [
    '- "Reconnect" shows only for a platform-managed inbox in "Error"; if it has none, ask for a person in the support chat. An inbox from your own email provider is fixed in that provider.',
    "- The … menu at the end of a row has Settings, Open details, Pause or Turn on, Reconnect for a platform-managed inbox in Error, and Replace for a pre-warmed inbox that expires within 14 days or has expired. If a platform-managed inbox in Error has no Reconnect, ask for a person in the support chat to have it repaired; an inbox from your own email provider is fixed in that provider.",
  ];
  for (const line of right) {
    assert.deepEqual(
      failedChecks(EMAIL_ACCOUNTS, section(EMAIL_ACCOUNTS, line)),
      [],
      line
    );
  }
  assert.deepEqual(
    failedChecks(
      EMAIL_ACCOUNTS,
      section(
        EMAIL_ACCOUNTS,
        '- A platform-managed inbox in "Error" with no "Reconnect": ask for a person in the support chat.',
        '- Your own inbox ("Your own" type) is fixed in your email provider.'
      )
    ),
    []
  );
});

const SETTINGS_RIGHT = [
  '- "Custom" ("Minimum threshold", "Base threshold", start 75, 200): click "Save changes" or press Enter in either box.',
  '- "Approvals": "Optimize email variants" (recommended Run automatically); "Add more leads", "Start new campaigns" and "Pause underperforming campaigns" (others Ask first).',
  '- "Guarantee and other customers" ("Your guarantee", "Other customers you can name").',
  '- "Agent activity" > "Email templates": "Blocked"; "Original"; "Keep edits and refresh version" or "Discard edits". Asks appear under "Waiting for you".',
];

test("Cold Email Agent settings keeps its labels, all three Ask first actions and Enter", () => {
  const thin = section(
    SETTINGS,
    '- "Approvals" ("Run automatically", "Ask first", "Off"; greyed out while AI management is off): "Optimize email variants" (recommended Run automatically), "Add more leads" (spends lead credits), "Start new campaigns", "Pause underperforming campaigns" (recommended Ask first).',
    '- "What goes in your emails" under "What it knows about you" (only when saved): "Email sign-off", "Guarantee and other customers", "More for direct emails". New campaigns only.',
    '- Only where turned on: "Agent activity" > "Email templates"; 8 words per field, 25 for "How you help"; admins "Save new version".'
  );
  const missing = failing(SETTINGS, thin, "missing").join("\n");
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
    assert.match(missing, new RegExp(fact, "u"), fact);
  }
  // main kept every label and "others Ask first"; only Enter is new.
  assert.deepEqual(
    failing(SETTINGS, committed(SETTINGS), "missing").filter(
      (p) => !p.includes("Enter")
    ),
    []
  );
  assert.deepEqual(failedChecks(SETTINGS, committed(SETTINGS)).length, 1);
  const right = section(
    SETTINGS,
    '- "Agent mode" is also at "Settings" > "Agent permissions", on its "Cold Email Agent" tab; its "All agents" tab sets one preset.',
    '- "How your emails sign off": job title and company under the inbox\'s name.',
    ...SETTINGS_RIGHT
  );
  assert.deepEqual(failedChecks(SETTINGS, right), []);
});

test("Messaging keeps what an agent can and can't do with templates", () => {
  const thin = section(
    MESSAGING,
    "- Agent-added templates: Team, no creator, Owners/Admins edit. An agent can't add past 1,000 email or 1,000 text templates."
  );
  assert.equal(failing(MESSAGING, thin, "missing").length, 3);
  assert.equal(failing(MESSAGING, committed(MESSAGING), "missing").length, 3);
  for (const lines of [
    [
      "- An agent connected through the API or MCP can add, edit, delete and share email and text templates. It can use text templates only when the workspace has phone calling. It can't add or change attachments.",
    ],
    [
      "- Agents (API or MCP) can add, edit, delete and share email and text templates; text templates need phone calling; agents can't add or change attachments.",
    ],
    [
      "- An agent can edit, delete and share templates.",
      "- An agent uses text templates only with phone calling.",
      "- An agent can't change attachments.",
    ],
  ]) {
    assert.deepEqual(
      failing(MESSAGING, section(MESSAGING, ...lines), "missing"),
      [],
      lines.join("\n")
    );
  }
});
