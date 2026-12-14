import assert from "node:assert/strict";
import { test } from "node:test";
import { failedChecks, summaryOutcome } from "./widget-guide-corrections.js";

const PERSONALIZATION = "cold-email-agent/concepts/personalization";
const ACCOUNT = "account-settings";
const BRAIN = "workspace-settings/acquisity-brain";
const SETTINGS = "cold-email-agent/settings";
const KB = "ai-sdr/knowledge-base";
const CALLING = "crm/calling-and-texting";
const CONVERSATIONS = "crm/conversations";
const CONVERSATIONS_MINE = "crm/conversations-mine";
const EMAIL_ACCOUNTS = "cold-email-agent/email-accounts";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");
const checks = (slug: string, ...lines: string[]) =>
  failedChecks(slug, section(slug, ...lines)).map(
    (c) => `${c.kind} ${String(c.pattern)}`
  );
const summary = (slug: string, who: string[], cannot: string[] = []) =>
  summaryOutcome(
    [
      "## Who can do what",
      ...who.map((l) => `${l} {${slug}}`),
      "## What Acquisity cannot do",
      ...cannot.map((l) => `${l} {${slug}}`),
    ].join("\n"),
    [slug]
  );

// Wrong and thin lines are Foreman#597's (Acquisity be3dee280bcc), or the
// same claims reworded. Right lines are written to the Help Centre at
// Acquisity 49ec73cbab5 (ENG-22419).
test("Personalization refuses {{name}} and asks whose title signs off", () => {
  const thin = checks(
    PERSONALIZATION,
    "- `{{name}}` fills at send; case-sensitive, double braces, no spaces.",
    "- 17 built-in: firstName, lastName, jobTitle, companyName."
  );
  assert.equal(thin.filter((c) => c.startsWith("claim")).length, 1);
  assert.equal(thin.filter((c) => c.startsWith("missing")).length, 2);
  assert.equal(
    checks(PERSONALIZATION, "- Variables are written as `{{ name }}`.").filter(
      (c) => c.startsWith("claim")
    ).length,
    1
  );
  for (const lines of [
    [
      "- Variables are written as `{{variableName}}` and fill in at send.",
      '- The job title in the AI\'s sign-off is the title of the person who builds the campaign, set in "Settings" > "Profile". If they have none, it\'s the workspace owner\'s title.',
    ],
    [
      "- Placeholders like `{{firstName}}` fill at send.",
      "- Sign-off job title: whoever built the campaign; without one, the owner's title.",
    ],
  ]) {
    assert.deepEqual(checks(PERSONALIZATION, ...lines), [], lines.join("\n"));
  }
});

test("Account settings asks for job title as the exception to settings following you", () => {
  assert.equal(
    checks(
      ACCOUNT,
      "- Personal settings control your profile and integrations and follow you across all workspaces, whichever workspace you are in.",
      "  - It signs the emails sent for you. Each teammate sets their own, and you can have a different title in each workspace."
    ).length,
    1
  );
  for (const line of [
    "- Personal settings control your profile and integrations and follow you across all workspaces, except your job title, which can be different in each workspace.",
    "- Your settings follow you across workspaces, apart from job title: you can have a different one in each workspace.",
    "- Job title is the exception: you can set a different one in each workspace.",
  ]) {
    assert.deepEqual(checks(ACCOUNT, line), [], line);
  }
});

test("Brain refuses a bare Members-save-changes beside the Your business limit", () => {
  for (const line of [
    "  - Where turned on, everyone on your team sees these and Owners and Admins change them. This is the only part limited to Owners and Admins. Members still open the Brain and save changes.",
    '- With the Acquisity Agent layout, only Owners and Admins change "Your business"; Members can still save changes.',
  ]) {
    assert.equal(
      checks(BRAIN, line).filter((c) => c.startsWith("claim")).length,
      1,
      line
    );
  }
  for (const line of [
    '- It is one record for the whole workspace, so everyone works from the same Brain. Owners, Admins and Members all open it and save changes. Where the Acquisity Agent layout is turned on, only "Your business" is limited to Owners and Admins. Members can still save "Details" and their own "Just you" memories.',
    '  - Where turned on, only Owners and Admins change these. Members can save "Details" and their own "Just you" memories.',
    "- Owners, Admins and Members can open Acquisity Brain and save changes; Client users don't see it.",
  ]) {
    assert.deepEqual(
      checks(BRAIN, line).filter((c) => c.startsWith("claim")),
      [],
      line
    );
  }
});

test("Cold Email Agent settings drops a no-pause line without Agent mode and asks for however many", () => {
  for (const line of [
    '- The agent doesn\'t pause a campaign by itself: "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action.',
    "- The agent never pauses a campaign on its own.",
  ]) {
    assert.equal(
      summary(SETTINGS, [], [line]).kept.get(SETTINGS)?.cannot.length,
      0,
      line
    );
  }
  const right =
    "- The agent doesn't pause a campaign by itself, except in Agent mode, which pauses one when 8% or more of its new leads bounce.";
  assert.deepEqual(summary(SETTINGS, [], [right]).kept.get(SETTINGS)?.cannot, [
    `${right} {${SETTINGS}}`,
  ]);
  const show = (line: string) =>
    checks(SETTINGS, line).filter((c) => c.includes("however"));
  assert.equal(
    show(
      '- With "Agent mode": 12 actions in 4 groups. Set a group to Do it, Ask me first or Never, or "Show 7 actions" / "Show all 12 actions" to set each.'
    ).length,
    1
  );
  assert.deepEqual(
    show(
      '- With "Agent mode": set a group, or click "Show 7 actions" (or however many a group has) or "Show all 12 actions".'
    ),
    []
  );
});

test("Knowledge Base asks for Brain offering the new text", () => {
  const offer = (line: string) =>
    checks(KB, line).filter((c) => c.includes("accept"));
  assert.equal(
    offer(
      '- Once copied into "Acquisity Brain" and switched over, it\'s read from there. Saves copy within a minute; your Brain edits are kept.'
    ).length,
    1
  );
  for (const line of [
    '- What you save in "Business notes" still copies into Brain within a minute. If you changed that part in Brain yourself, Brain keeps your version and offers the new text for you to accept.',
    "- Saves copy within a minute; if you edited it in Brain, your version stays and Brain offers the new text to accept.",
  ]) {
    assert.deepEqual(offer(line), [], line);
  }
});

test("Calling summary asks for everyone else adding calling lists as Personal", () => {
  const lacks = (line: string) =>
    summary(CALLING, [line]).missing.filter((m) => m.includes('("who")'));
  assert.equal(
    lacks(
      '- Workspace admins can choose "Team" under "Add as" to add a calling list for a whole team.'
    ).length,
    1
  );
  assert.deepEqual(
    lacks(
      '- Workspace admins can add a calling list as "Team" for a whole team; everyone else adds lists as "Personal".'
    ),
    []
  );
});

test("Conversations drops Everyone as see-all only and asks for its scope", () => {
  const wrong =
    '- "Everyone" and "Unassigned" in Conversations are only for people who see every conversation: owners, admins and others whose role does.';
  for (const slug of [CONVERSATIONS, CONVERSATIONS_MINE]) {
    assert.equal(summary(slug, [wrong]).kept.get(slug)?.who.length, 0, slug);
    const right = `- "Everyone" shows every conversation you are allowed to see; "Unassigned" is only for people who see every conversation.`;
    assert.equal(summary(slug, [right]).kept.get(slug)?.who.length, 1, slug);
  }
  const thin =
    '- Switch: "Mine", "Also involved", "Everyone", "Unassigned" (only people who see every conversation: owners, admins, others whose role does).';
  assert.equal(checks(CONVERSATIONS, thin).length, 2);
  assert.equal(checks(CONVERSATIONS_MINE, thin).length, 1);
  assert.deepEqual(
    checks(
      CONVERSATIONS,
      '- Switch: "Mine", "Also involved", "Everyone" (every conversation in the workspace you are allowed to see), "Unassigned" (shown in some workspaces, only to people who see every conversation).'
    ),
    []
  );
  assert.deepEqual(
    checks(
      CONVERSATIONS_MINE,
      '- "Everyone": every conversation in the workspace you are allowed to see.'
    ),
    []
  );
});

test("Email accounts asks for the panel's contact-support note", () => {
  const kept =
    '- "Reconnect" appears only for a platform-managed inbox in "Error". Without it, ask for a person in the support chat ("Feedback" in the account menu). A "Your own" inbox is fixed in its email provider.';
  assert.equal(checks(EMAIL_ACCOUNTS, kept).length, 1);
  for (const line of [
    'A platform-managed inbox in "Error" shows "Reconnect" in its panel, unless it can\'t be reconnected from the app, in which case the panel says to contact support.',
    "If it can't be reconnected from the app, the panel says to contact support.",
  ]) {
    assert.deepEqual(checks(EMAIL_ACCOUNTS, kept, `- ${line}`), [], line);
  }
});
