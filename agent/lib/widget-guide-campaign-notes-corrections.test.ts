import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionNotes,
  sectionProblems,
} from "./widget-guide-corrections.js";

const CAMPAIGNS = "cold-email-agent/campaigns";
const OUT_OF_LEADS = /Out of leads today/u;
const MANUAL = /"Manual"/u;

// Main's section at Acquisity 99d1a7abf50a, word for word: it dropped the
// page's row notes, so Foreman guessed what "Out of leads today" and "Manual"
// mean (ENG-23467).
const DROPPED_NOTES = `### Overview {slug: ${CAMPAIGNS}}
Get here: In the left sidebar, click "Campaigns"
- Buttons: "New campaign", "Analytics", "Agent settings", "Review N decisions" (only when the agent awaits approval).
- Numbers: "Contacted leads", "Positive replies", "Calls booked", "Active campaigns".
- Filters: "Search campaigns", "Started: any time", status chips, "Built by agent", "Clear filters".
- Statuses: "Draft" not launched; "Active" sending; "Paused"; "Completed" all leads emailed; "Attention needed" open to fix; "Not sending" use "Restart sending", else support chat; "Archived" no longer sends.
- Row menu: "View details", "Continue setup", "Rename", "Duplicate", "Launch", "Pause", "Resume", "Restart sending", "Delete". Bulk: "Pause campaigns (N)", "Resume campaigns (N)", "Delete campaigns".
- Delete cannot be undone (by mistake: ask support chat); confirm "Delete campaign" or "Keep". "Pause" only stops sending.
- Badges "Launching when ready", "Finishing setup" offer "Cancel launch" or "Cancel setup"; campaign stays draft.
- Missing campaign: clear filters. Aggregates lag minutes; wait 15 minutes, then support chat.
- Empty: "Set up inboxes", "New campaign"; "Clear sample data".`;

const KEPT_NOTES = `### Overview {slug: ${CAMPAIGNS}}
Get here: In the left sidebar, click "Campaigns"
- Statuses: "Draft" not launched; "Active" sending; "Paused"; "Completed" all leads emailed.
- Row notes: "Last reply 2 hours ago" when the latest reply came in; "about 12 days left" or "Out of leads today" on an active campaign, roughly how long its leads will last; "Auto-pilot" or "Manual" on an active campaign, whether the AI agent acts by itself; "Built by agent" the AI agent built it; "Waiting on your approval" the AI agent wants you to approve something.`;

test("the Campaigns section that dropped the row notes is refused", () => {
  assert.deepEqual(sectionProblems(CAMPAIGNS, DROPPED_NOTES), [
    `${CAMPAIGNS} lacks /Last reply/u`,
    `${CAMPAIGNS} lacks /days left/u`,
    `${CAMPAIGNS} lacks /Out of leads today/u`,
    `${CAMPAIGNS} lacks /Auto-pilot/u`,
    `${CAMPAIGNS} lacks /\\bManual\\b/u`,
    `${CAMPAIGNS} lacks /Waiting on your approval/u`,
  ]);
});

test("a Campaigns section that keeps every row note passes", () => {
  assert.deepEqual(sectionProblems(CAMPAIGNS, KEPT_NOTES), []);
});

test("the Campaigns article tells the model to keep its row notes", () => {
  const [note] = correctionNotes(CAMPAIGNS);
  assert.match(note ?? "", OUT_OF_LEADS);
  assert.match(note ?? "", MANUAL);
});
