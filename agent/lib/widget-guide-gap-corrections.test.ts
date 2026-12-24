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
const failed = (slug: string, ...lines: string[]) =>
  failedChecks(slug, section(slug, ...lines));
const claims = (slug: string, ...lines: string[]) =>
  failed(slug, ...lines).filter((c) => c.kind === "claim");
/** The checks a section fails without `added` that it passes with it. */
const cleared = (slug: string, lines: string[], added: string) => {
  const after = failed(slug, ...lines, added).map((c) => c.pattern);
  return failed(slug, ...lines).filter((c) => !after.includes(c.pattern));
};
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
  const thin = failed(
    PERSONALIZATION,
    "- `{{name}}` fills at send; case-sensitive, double braces, no spaces.",
    "- 17 built-in: firstName, lastName, jobTitle, companyName."
  );
  assert.deepEqual(
    thin.map((c) => c.kind),
    ["claim", "missing", "missing"]
  );
  assert.equal(
    claims(PERSONALIZATION, "- Variables are written as `{{ name }}`.").length,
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
    assert.deepEqual(failed(PERSONALIZATION, ...lines), [], lines.join("\n"));
  }
});

test("Account settings asks for job title as the exception to settings following you", () => {
  assert.equal(
    failed(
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
    assert.deepEqual(failed(ACCOUNT, line), [], line);
  }
});

test("Brain refuses Members still saving changes beside the Your business limit, unless it names what they save", () => {
  for (const line of [
    "  - Where turned on, everyone on your team sees these and Owners and Admins change them. This is the only part limited to Owners and Admins. Members still open the Brain and save changes.",
    '- With the Acquisity Agent layout, only Owners and Admins change "Your business"; Members can still save changes.',
    '- Only Owners and Admins change "Your business"; Members still save changes to "Details".',
  ]) {
    assert.equal(claims(BRAIN, line).length, 1, line);
  }
  for (const line of [
    '- It is one record for the whole workspace, so everyone works from the same Brain. Owners, Admins and Members all open it and save changes. Where the Acquisity Agent layout is turned on, only "Your business" is limited to Owners and Admins. Members can still save "Details" and their own "Just you" memories.',
    '- Owners, Admins and Members all open it and save changes; with the Acquisity Agent layout only "Your business" is limited to Owners and Admins.',
    '- Only Owners and Admins change "Your business"; Members can still save changes to "Details" and their own "Just you" memories.',
    "- Only Owners and Admins can delete the workspace; Members save changes to their own profile.",
    "- Owners, Admins and Members can open Acquisity Brain and save changes; Client users don't see it.",
  ]) {
    assert.deepEqual(claims(BRAIN, line), [], line);
  }
});

test("Cold Email Agent settings drops a no-pause line without Agent mode and asks for however many", () => {
  const kept = (line: string) =>
    summary(SETTINGS, [], [line]).kept.get(SETTINGS)?.cannot.length;
  for (const line of [
    '- The agent doesn\'t pause a campaign by itself: "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action.',
    "- The agent never pauses a campaign on its own.",
  ]) {
    assert.equal(kept(line), 0, line);
  }
  assert.equal(
    kept(
      '- Without Agent mode, the agent does not pause a campaign by itself; the setting for "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action.'
    ),
    1
  );
  const thin =
    '- With "Agent mode": 12 actions in 4 groups. Set a group to Do it, Ask me first or Never, or "Show 7 actions" / "Show all 12 actions" to set each.';
  assert.equal(
    cleared(
      SETTINGS,
      [thin],
      '- "Show 7 actions" (or however many a group has) sets each action on its own.'
    ).length,
    1
  );
});

test("Knowledge Base asks for Brain offering the new text", () => {
  const thin = [
    '- Once copied into "Acquisity Brain" and switched over, it\'s read from there. Saves copy within a minute; your Brain edits are kept.',
  ];
  for (const line of [
    '- What you save in "Business notes" still copies into Brain within a minute. If you changed that part in Brain yourself, Brain keeps your version and offers the new text for you to accept.',
    "- If you edited it in Brain, your version stays and you can accept the new text.",
  ]) {
    assert.equal(cleared(KB, thin, line).length, 1, line);
  }
});

test("Calling summary asks for Personal lists beside admins' Team lists", () => {
  const who = (line: string) => summary(CALLING, [line]).missing;
  const right = who(
    '- Anyone can add a calling list as "Personal"; workspace admins can also choose "Team".'
  );
  assert.equal(
    who(
      '- Workspace admins can choose "Team" under "Add as" to add a calling list for a whole team.'
    ).length,
    right.length + 1
  );
  assert.deepEqual(
    who(
      '- Workspace admins can add a calling list as "Team" for a whole team; everyone else adds lists as "Personal".'
    ),
    right
  );
});

test("Conversations drops Everyone as see-all only and asks for its scope", () => {
  const wrong =
    '- "Everyone" and "Unassigned" in Conversations are only for people who see every conversation: owners, admins and others whose role does.';
  for (const slug of [CONVERSATIONS, CONVERSATIONS_MINE]) {
    assert.equal(summary(slug, [wrong]).kept.get(slug)?.who.length, 0, slug);
    for (const scope of [
      "you are allowed to see",
      "you can see",
      "you may see",
    ]) {
      const right = `- "Everyone" shows every conversation ${scope}; "Unassigned" is only for people who see every conversation.`;
      assert.equal(summary(slug, [right]).kept.get(slug)?.who.length, 1, right);
    }
  }
  const thin =
    '- Switch: "Mine", "Also involved", "Everyone", "Unassigned" (only people who see every conversation: owners, admins, others whose role does).';
  assert.equal(failed(CONVERSATIONS, thin).length, 2);
  assert.equal(failed(CONVERSATIONS_MINE, thin).length, 1);
  assert.deepEqual(
    failed(
      CONVERSATIONS,
      '- Switch: "Mine", "Also involved", "Everyone" (every conversation in the workspace you are allowed to see), "Unassigned" (shown in some workspaces, only to people who see every conversation).'
    ),
    []
  );
  assert.deepEqual(
    failed(
      CONVERSATIONS_MINE,
      '- "Everyone": every conversation in the workspace you are allowed to see.'
    ),
    []
  );
});

test("Email accounts asks for the panel's contact-support note", () => {
  const kept =
    '- "Reconnect" appears only for a platform-managed inbox in "Error". Without it, ask for a person in the support chat ("Feedback" in the account menu). A "Your own" inbox is fixed in its email provider.';
  assert.equal(failed(EMAIL_ACCOUNTS, kept).length, 1);
  for (const line of [
    'A platform-managed inbox in "Error" shows "Reconnect" in its panel, unless it can\'t be reconnected from the app, in which case the panel says to contact support.',
    "If it can't be reconnected from the app, the panel says to contact support.",
  ]) {
    assert.deepEqual(failed(EMAIL_ACCOUNTS, kept, `- ${line}`), [], line);
  }
});

// The doubled line is Foreman#597's (Acquisity bc553b3f3e17) (ENG-24534).
test("Calling and texting refuses the Transcripts default said twice", () => {
  for (const line of [
    '- Transcripts: they are off unless an owner or admin turns them on. Owners and admins decide on the "Team calls" tab whether calls get a written transcript. "Call transcripts" is off by default. Each transcript has a cost, so it is only made after calls once an owner or admin turns it on.',
    '- Transcripts: "Call transcripts" is off by default. Each transcript has a cost, so it is only made after calls once an owner or admin turns it on.',
    '- Transcripts are off until an owner or admin turns them on. "Call transcripts" is off by default.',
    "- Transcripts are off unless an owner or admin turns them on.\n- Call transcripts are disabled by default.",
  ]) {
    assert.equal(claims(CALLING, line).length, 1, line);
  }
  for (const line of [
    '- Transcripts: owners and admins turn on "Call transcripts" on the "Team calls" tab. It is off by default, and each transcript has a cost.',
    "- Transcripts are off until an owner or admin turns them on, and each one has a cost.",
    '- Suggested outcome (when call transcripts are on).\n- Transcripts: "Call transcripts" is off by default and costs per transcript.',
  ]) {
    assert.deepEqual(claims(CALLING, line), [], line);
  }
});

// Foreman#833's page line and page section (Acquisity 2e06c08b688d): the
// Agent mode 8% bounce pause, which the Help Centre gives only inside the
// cold_email_engine gate, joined to lines every workspace sees, the summary's
// without its condition (ENG-25686). Main's lines keep it in the part.
test("Cold Email Agent settings keeps the 8% bounce pause off the page's lines", () => {
  const part = `${SETTINGS}@cold_email_engine`;
  const bounce =
    "when 8% or more of a campaign's new leads bounce on their first email, the agent pauses that campaign, or asks first if that's how pausing is set; set to Never, it only shows the alert.";
  const noPause =
    '- Without Agent mode, the agent does not pause a campaign by itself; the setting for "Pause underperforming campaigns" applies only when the agent also has an enabled replacement-campaign action.';
  const kept = (line: string) =>
    summaryOutcome(
      ["## Who can do what", "## What Acquisity cannot do", line].join("\n"),
      [SETTINGS, part]
    ).kept;
  const cannot = (line: string) =>
    [...kept(line).values()].flatMap((limits) => limits.cannot);
  for (const line of [
    `${noPause} Exception: ${bounce} {${SETTINGS}}`,
    `${noPause} In Agent mode, ${bounce} {${SETTINGS}} {${part}}`,
  ]) {
    assert.deepEqual(cannot(line), [], line);
  }
  for (const line of [
    `${noPause} {${SETTINGS}}`,
    `- In Agent mode, ${bounce} {${part}}`,
  ]) {
    assert.deepEqual(cannot(line), [line], line);
  }
  const page = (pause: string) =>
    failedChecks(
      SETTINGS,
      [
        `### Overview {slug: ${SETTINGS}}`,
        pause,
        "",
        `### Agent mode {slug: ${part}}`,
        `- Bounce alert: ${bounce}`,
      ].join("\n")
    ).filter((c) => c.kind === "claim" && String(c.pattern).includes("bounc"));
  assert.equal(
    page(
      `- "Pause underperforming campaigns": pauses campaigns unlikely to improve without changes. On this "Agent automation" and "Approvals" version of the page, the agent does not pause a campaign by itself. Exception, only on the newer agent version of the page: ${bounce}`
    ).length,
    1
  );
  assert.deepEqual(
    page(
      '- "Pause underperforming campaigns": pauses campaigns unlikely to improve without changes. On this "Agent automation" and "Approvals" version of the page, the agent does not pause a campaign by itself.'
    ),
    []
  );
});
