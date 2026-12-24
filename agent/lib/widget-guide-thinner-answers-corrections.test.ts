import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { refuseSummaryLines } from "./widget-guide-corrections.js";

// Thin lines are Foreman#827's guide (from Acquisity 66af67b58989), listed in
// ENG-25660. Full lines follow the Help Centre at that commit.

const INBOXES = "cold-email-agent/email-accounts/buying-inboxes";
const SKILLS = "ai-consultant/acquisity-agent/skills";
const SWITCHER = "workspace-switcher";
const ONBOARDING = "onboarding";
const BILLING = "workspace-settings/billing";
const PEOPLE = "crm/people";

const refused = (lines: string[]) =>
  refuseSummaryLines({ cannot: lines, who: [] }).refused;

/** The facts a section lacks, of those this ticket asks it to keep. */
const lacks = (slug: string, text: string, wanted: RegExp) =>
  missingFacts(slug, text).filter((pattern) => wanted.test(pattern));

test("the buying inboxes section says pre-warmed inboxes all use Google", () => {
  const google = /Google/u;
  assert.equal(
    lacks(
      INBOXES,
      section(
        INBOXES,
        '- Review table columns: "Provider" (an icon), "Persona" (first and last name, with profile picture), "Email", "Domain", "Price" (current monthly price for that inbox).'
      ),
      google
    ).length,
    1
  );
  assert.deepEqual(
    lacks(
      INBOXES,
      section(
        INBOXES,
        '- Review table columns: "Provider" (Google icon: pre-warmed inboxes all use Google), "Persona", "Email", "Domain", "Price".'
      ),
      google
    ),
    []
  );
});

test("the skills section lists Deal summary among the starter skills", () => {
  const deal = /Deal summary/u;
  assert.equal(
    lacks(
      SKILLS,
      section(
        SKILLS,
        '- Starter skills (Today, Meeting prep): switch off, can\'t delete; "Reset to ours" restores ours for everyone.'
      ),
      deal
    ).length,
    1
  );
  assert.deepEqual(
    lacks(
      SKILLS,
      section(
        SKILLS,
        '- Starter skills (Today, Meeting prep, Deal summary): switch off, can\'t delete; "Reset to ours" restores ours for everyone.'
      ),
      deal
    ),
    []
  );
});

test('an Inactive workspace is reset from "Settings" > "General", never "Settings" > "Onboarding"', () => {
  for (const line of [
    '- Yellow "Inactive" badge: "Exit onboarding" was clicked. Owners and Admins: "Settings" > "Onboarding" > "Reset onboarding". Owner can delete it.',
    '- Owners and Admins can reset onboarding via "Settings" > "Reset onboarding" on an "Inactive" workspace.',
  ]) {
    assert.equal(wrongClaims(SWITCHER, section(SWITCHER, line)).length, 1);
  }
  assert.deepEqual(
    refused([
      '- Owners and Admins can reset onboarding via "Settings" > "Reset onboarding" on an "Inactive" workspace. Only the Owner can delete it. {workspace-switcher}',
    ]).length,
    1
  );
  const right = section(
    SWITCHER,
    '- Yellow "Inactive" badge: "Exit onboarding" was clicked. Owners and Admins: "Settings" > "General", "Onboarding" section, "Reset onboarding". Or the Owner deletes it from its settings.'
  );
  assert.deepEqual(wrongClaims(SWITCHER, right), []);
  assert.deepEqual(missingFacts(SWITCHER, right), []);
  assert.deepEqual(
    refused([
      '- Owners and Admins reset an "Inactive" workspace in "Settings" > "General" > "Reset onboarding". {workspace-switcher}',
    ]),
    []
  );
});

test("onboarding keeps the website, workspace and calendar screens and the setup page's Try again", () => {
  const thin = section(
    ONBOARDING,
    '- 3 min, progress saved. Screens: "Get started", "What do you sell?", "Pick your plan", "Ready".',
    '- "Base" free, no card. Paid ("Pro"): checkout, then setup page (keep open; "Check again"). "Annual": "Coming soon". "Add promotion code".',
    "- Activation fails: same button again, then support chat."
  );
  const screens = /have one yet|job title|calendar|Check again/u;
  assert.equal(lacks(ONBOARDING, thin, screens).length, 4);
  const full = section(
    ONBOARDING,
    '- About 3 min, progress saved. Screens: "Get started", website ("I don\'t have one yet"), workspace name and job title, "What do you sell?", "Pick your plan", calendar/meeting link, "Ready".',
    '- "Base" free, no card. "Pro": checkout, then setup page (keep open; "Check again"/"Try again").',
    "- Activation fails: same button again, then support chat."
  );
  assert.deepEqual(lacks(ONBOARDING, full, screens), []);
});

test("billing's auto top-up notes keep the line saying they show above the row", () => {
  const leadIn = /above the row/u;
  const notes = [
    "- \"We couldn't take the payment\": the first failure is retried the next day automatically; you need do nothing.",
    '- "Monthly limit reached": click "Raise limit", or wait for next month.',
  ];
  assert.equal(
    lacks(
      BILLING,
      section(
        BILLING,
        '- The row shows "Unsaved" until you save. "Paused" means on but waiting; the note above the row says why.',
        "- In partner-billed workspaces it shows \"Not available\": buy credits through your partner.",
        ...notes
      ),
      leadIn
    ).length,
    1
  );
  for (const lead of [
    "- Notes above the row:",
    "- If something stops it, a note appears above the row:",
  ]) {
    assert.deepEqual(
      lacks(BILLING, section(BILLING, lead, ...notes), leadIn),
      []
    );
  }
  assert.deepEqual(
    lacks(
      BILLING,
      section(
        BILLING,
        "- Notes above the row: \"We couldn't take the payment\": the first failure is retried the next day."
      ),
      leadIn
    ),
    []
  );
});

test("a People summary line about the Acquisity Agent keeps where it's turned on", () => {
  assert.deepEqual(
    refused([
      '- The Acquisity Agent territory request works only while "Assign new leads automatically" is on. {crm/people}',
    ]).length,
    1
  );
  assert.deepEqual(
    refused([
      '- Only on workspaces where Acquisity Agent has been turned on: Owners and Admins can also ask the Acquisity Agent to send leads to one person by territory, such as "Send new Texas leads to Maria Lopez". {crm/people}',
      '- Only on workspaces where Acquisity Agent has been turned on, the Acquisity Agent territory request works only while "Assign new leads automatically" is on. {crm/people}',
      "- Owners and Admins can have an AI agent or a script send a bulk email or text, using a personal access token with the \"Bulk emails and texts\" permission. {crm/people}",
    ]),
    []
  );
});
