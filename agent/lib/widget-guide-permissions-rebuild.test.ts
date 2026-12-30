import assert from "node:assert/strict";
import { test } from "node:test";
import { sectionProblems } from "./widget-guide-corrections.js";

// Lines from run 52679411290's tries at Acquisity 51879fd78c18, which refused
// ai-consultant/acquisity-agent/permissions on all three and stopped the
// guide rebuild (ENG-26195). The section is the page's cold_email_engine part,
// since it holds "Keep going if I'm busy".
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";

const PRESETS =
  '- "Ask me first": asks before any change. "Co-pilot" (default): asks before spending credits or deleting for good. "Autopilot": does everything straight away, including spending credits and deleting.';
const ALWAYS_ASKS_BUT_MAILBOX =
  '- No preset skips everything. On "Ask me first", "Co-pilot" and "Autopilot" alike, the agent always asks first before: a meeting that invites a guest, a bug report to the Acquisity team, an answer to a question a lead asked the AI SDR.';
const DENIAL = '"Autopilot" does not mean it never asks.';
const MAILBOX =
  '- Only on workspaces where "My Day" has been turned on: an email from your own mailbox also always asks first, on every preset.';
const REST = [
  '- A new webhook waits for "Create webhook".',
  '- On your campaigns, "Autopilot" spends credits, launches campaigns and clears out old leads without asking.',
  '- "Keep going if I\'m busy" is on the "Everywhere" tab; Owners and Admins change it.',
  "- In chat: goes ahead after a day only when a background job asked to pause a campaign, switch off one email or lower daily sending limits. Every other ask still waits for you.",
  "- On your campaigns: goes ahead after a day, but asks to clear out old leads and locked actions still wait.",
  '- Never acts on an ask older than 7 days, or when you\'re set to "Ask every time".',
  "- It never acts while it asks before every change on your campaigns, isn't making changes there yet or is switched off.",
];

const section = (denial: string, mailbox: string) =>
  [
    `### Title {slug: ${PERMISSIONS}@cold_email_engine}`,
    PRESETS,
    `${ALWAYS_ASKS_BUT_MAILBOX} ${denial}`,
    mailbox,
    ...REST,
  ].join("\n");

test("a denied never asks passes, in the wordings a retry may use", () => {
  for (const denial of [
    DENIAL,
    '"Autopilot" doesn\'t mean the agent never asks.',
    '"Autopilot" doesn\'t mean that the agent never asks.',
    'That does not mean "Autopilot" never asks.',
  ]) {
    assert.deepEqual(
      sectionProblems(PERMISSIONS, section(denial, MAILBOX)),
      [],
      denial
    );
  }
  assert.notDeepEqual(
    sectionProblems(PERMISSIONS, section('"Autopilot" never asks.', MAILBOX)),
    []
  );
});

test("an item just before always asks first counts, and one that doesn't ask doesn't", () => {
  for (const right of [
    MAILBOX,
    '- An email from your own mailbox, where "My Day" has been turned on, also always asks first, on every preset.',
    '- An email from your own mailbox (only where "My Day" has been turned on) always asks first, on every preset.',
  ]) {
    assert.deepEqual(
      sectionProblems(PERMISSIONS, section(DENIAL, right)),
      [],
      right
    );
  }
  for (const wrong of [
    '- On "Autopilot" an email from your own mailbox is sent straight away, while a bug report always asks first.',
    '- An email from your own mailbox goes out without asking on "Autopilot", and the rest always asks first.',
    '- An email from your own mailbox asks first on "Ask me first" only, and Autopilot always sends it.',
    "- An email from your own mailbox no longer always asks first.",
    "- An email from your own mailbox goes ahead, though the rest always asks first.",
    "- An email from your own mailbox is sent at once, a bug report always asks first.",
    "- An email from your own mailbox is sent on its own, and a bug report always asks first.",
    "- An email from your own mailbox sends itself and a new webhook always asks first.",
    "- An email from your own mailbox isn't one that always asks first.",
    "- An email from your own mailbox is not on the list that always asks first.",
    "- An email from your own mailbox almost always asks first.",
    '- An email from your own mailbox always asks first on "Ask me first" only.',
  ]) {
    assert.notDeepEqual(
      sectionProblems(PERMISSIONS, section(DENIAL, wrong)),
      [],
      wrong
    );
  }
});
