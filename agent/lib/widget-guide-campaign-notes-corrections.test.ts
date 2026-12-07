import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import {
  correctionNotes,
  sectionProblems,
} from "./widget-guide-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const CAMPAIGNS = "cold-email-agent/campaigns";

// The section main's guide had at Acquisity 99d1a7abf50a: it dropped the
// page's row notes, so Foreman guessed what "Out of leads today" and "Manual"
// mean (ENG-23467).
const DROPPED_NOTES = splitGuideSections(PRODUCT_GUIDE).get(CAMPAIGNS) ?? "";

const KEPT_NOTES = `### Overview {slug: ${CAMPAIGNS}}
Get here: In the left sidebar, click "Campaigns"
- Statuses: "Draft" not launched; "Active" sending; "Paused"; "Completed" all leads emailed.
- Row notes: "Last reply 2 hours ago" when the latest reply came in; "about 12 days left" or "Out of leads today" on an active campaign, roughly how long its leads will last; "Auto-pilot" or "Manual" on an active campaign, whether the AI agent acts by itself; "Built by agent" the AI agent built it; "Waiting on your approval" the AI agent wants you to approve something.`;

test("the Campaigns section that dropped the row notes is refused", () => {
  assert.match(DROPPED_NOTES, /Statuses:/u);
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
  assert.match(note ?? "", /Out of leads today/u);
  assert.match(note ?? "", /"Manual"/u);
});
