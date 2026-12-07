import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionKeyInputs,
  correctionWords,
  sectionProblems,
} from "./widget-guide-corrections.js";

const CAMPAIGNS = "cold-email-agent/campaigns";
const HEAD = `### Overview {slug: ${CAMPAIGNS}}\nGet here: In the left sidebar, click "Campaigns"`;

// Main's section at Acquisity 99d1a7abf50a, word for word: it dropped the
// page's row notes, so Foreman guessed what "Out of leads today" and "Manual"
// mean (ENG-23467).
const DROPPED_NOTES = `${HEAD}
- Buttons: "New campaign", "Analytics", "Agent settings", "Review N decisions" (only when the agent awaits approval).
- Numbers: "Contacted leads", "Positive replies", "Calls booked", "Active campaigns".
- Filters: "Search campaigns", "Started: any time", status chips, "Built by agent", "Clear filters".
- Statuses: "Draft" not launched; "Active" sending; "Paused"; "Completed" all leads emailed; "Attention needed" open to fix; "Not sending" use "Restart sending", else support chat; "Archived" no longer sends.
- Row menu: "View details", "Continue setup", "Rename", "Duplicate", "Launch", "Pause", "Resume", "Restart sending", "Delete". Bulk: "Pause campaigns (N)", "Resume campaigns (N)", "Delete campaigns".
- Delete cannot be undone (by mistake: ask support chat); confirm "Delete campaign" or "Keep". "Pause" only stops sending.
- Badges "Launching when ready", "Finishing setup" offer "Cancel launch" or "Cancel setup"; campaign stays draft.
- Missing campaign: clear filters. Aggregates lag minutes; wait 15 minutes, then support chat.
- Empty: "Set up inboxes", "New campaign"; "Clear sample data".`;

const FILTERS =
  '- Filters: "Search campaigns", "Started: any time", status chips, "Built by agent", "Clear filters".';

const NOTES = [
  '- "Last reply 2 hours ago": when the latest reply came in.',
  '- "about 12 days left" or "Out of leads today": on an active campaign, roughly how long its leads will last; "Out of leads today" means they run out today.',
  '- "Auto-pilot" or "Manual": on an active campaign, whether the AI agent acts by itself.',
  '- "Built by agent": the AI agent built it; names the campaign it copied, if any.',
  '- "Waiting on your approval": the AI agent wants you to approve something.',
];

const withNotes = (notes: string[]) =>
  [HEAD, FILTERS, "- Row notes:", ...notes].join("\n");

test("the Campaigns section that dropped the row notes is refused", () => {
  assert.notDeepEqual(sectionProblems(CAMPAIGNS, DROPPED_NOTES), []);
});

test("a Campaigns section that keeps every row note passes", () => {
  assert.deepEqual(sectionProblems(CAMPAIGNS, withNotes(NOTES)), []);
});

test("dropping any one row note is refused, the Built by agent filter included", () => {
  for (const dropped of NOTES) {
    const section = withNotes(NOTES.filter((note) => note !== dropped));
    assert.notDeepEqual(sectionProblems(CAMPAIGNS, section), [], dropped);
  }
});

test("the Built by agent filter described in the article's words isn't the row note", () => {
  const section = [
    HEAD,
    '- Filter "Built by agent": shows only the campaigns the AI agent built for you.',
    "- Row notes:",
    ...NOTES.filter((note) => note !== NOTES[3]),
  ].join("\n");
  assert.notDeepEqual(sectionProblems(CAMPAIGNS, section), []);
  assert.deepEqual(sectionProblems(CAMPAIGNS, `${section}\n${NOTES[3]}`), []);
});

test("a note kept without its meaning is refused", () => {
  for (const [full, bare] of [
    [NOTES[1], '- "about 12 days left" or "Out of leads today".'],
    [NOTES[2], '- "Auto-pilot" or "Manual".'],
  ]) {
    const section = withNotes(
      NOTES.map((note) => (note === full ? bare : note))
    );
    assert.notDeepEqual(sectionProblems(CAMPAIGNS, section), [], bare);
  }
});

test("the meanings Foreman guessed in chats are refused", () => {
  for (const wrong of [
    "- The second label is the daily free preview limit.",
    "- In the second mode, you write your own emails.",
    '- "Out of leads today": the leads run out when you reach the daily limit.',
    '- "Out of leads today": the daily free preview limit; leads last until tomorrow.',
    '- "Manual": you write your own emails; "Auto-pilot": the AI agent acts by itself.',
  ]) {
    assert.notDeepEqual(
      sectionProblems(CAMPAIGNS, withNotes([...NOTES, wrong])),
      [],
      wrong
    );
  }
});

test("rewordings of the meanings pass", () => {
  for (const [full, reworded] of [
    [
      NOTES[2],
      '- "Auto-pilot" or "Manual": whether the AI agent acts automatically.',
    ],
    [NOTES[3], '- "Built by agent": the campaign was built by the AI agent.'],
  ]) {
    const section = withNotes(
      NOTES.map((note) => (note === full ? reworded : note))
    );
    assert.deepEqual(sectionProblems(CAMPAIGNS, section), [], reworded);
  }
});

test("the Campaigns article is redistilled with room for its notes", () => {
  assert.equal(correctionKeyInputs(CAMPAIGNS).length, 1);
  assert.ok(correctionWords(CAMPAIGNS) > 0);
});
