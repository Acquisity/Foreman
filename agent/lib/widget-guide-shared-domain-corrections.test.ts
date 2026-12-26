import assert from "node:assert/strict";
import { test } from "node:test";
import { failedChecks } from "./widget-guide-corrections.js";

const SLUG = "workspace-settings/cancel";
const section = (...lines: string[]) =>
  [
    `### Cancel your plan, domains or inboxes {slug: ${SLUG}}`,
    'Get here: Click "Settings" at the bottom of the sidebar > "Billing" under "Workspace".',
    ...lines,
  ].join("\n");
const missing = (text: string) =>
  failedChecks(SLUG, text).filter((c) => c.kind === "missing").length;

// Foreman#859's section, built from Acquisity fb78b9940bd0 (ENG-25802).
const FOREMAN_859 = [
  "- Plan and domains cancel separately. Cancel both to stop all billing.",
  '- Plan (Owner only): "Cancel subscription" > reason > "Continue" > offer or "No thanks, keep cancelling" > "Continue" > "Cancel subscription". It ends for every workspace it covers.',
  '- At period end, campaigns stop, billed domains and inboxes cancel, and warm-up is lost. Before then, click "Reactivate Subscription".',
  '- Whop or partner billing: "Manage billing in Whop" or "Manage subscription".',
  '- Domains (Owner/Admin): "Email domains and inboxes" > "⋯" > "Cancel domain…" > "Cancel domain". Most end at month end, some at once. Or "Cancel all domains and inboxes" > "Cancel all". Irreversible.',
  "- One inbox can't be cancelled. \"Pause\" doesn't stop billing.",
];

test("Foreman#859's cancel section, which leaves out the domain another billing account still uses, is asked again (ENG-25802)", () => {
  assert.equal(missing(section(...FOREMAN_859)), 1);
});

// The page's own sentence, and the lines Foreman#859 wrote for the billing
// page and the domains FAQ from the same change.
test("sections that say a domain on another billing account keeps billing pass", () => {
  for (const line of [
    "- A domain that a workspace on another billing account still sends from keeps running, and its billing doesn't stop on its own. Contact support to move that billing.",
    "- A domain that a workspace on another billing account still sends from isn't counted: it keeps running, and its billing doesn't stop on its own.",
    "- A domain still used by a workspace on another billing account keeps running, billing continues; contact support.",
  ]) {
    assert.equal(missing(section(...FOREMAN_859, line)), 0, line);
  }
});
