import assert from "node:assert/strict";
import { test } from "node:test";
import { LAUNCHING_WAITS } from "./widget-guide-campaign-states-corrections.js";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const CAMPAIGNS = "cold-email-agent/campaigns";
const STATES = "cold-email-agent/concepts/campaign-states";

const claims = (slug: string, ...lines: string[]) =>
  wrongClaims(slug, section(slug, ...lines));

/** Foreman#781's lines (Acquisity 5c86d628cbac), word for word (ENG-25315). */
const PR_781_LAUNCH_SUMMARY =
  '- Campaigns showing "Launching when ready" or "Finishing setup" will not send until launched; cancelling via "Cancel launch" or "Cancel setup" leaves the campaign as a draft. {cold-email-agent/campaigns}';
const PR_781_LAUNCH_SECTION =
  '- Badges "Launching when ready", "Finishing setup" (won\'t send until launched): click badge, "Cancel launch" or "Cancel setup"; campaign stays draft.';
const PR_781_ATTENTION =
  '- "Attention Needed": safety pause (bounces, provider safety, AI flag, inbox/domain issue), sometimes still sends; read status reason; "Resume campaign" confirms first; never auto-resumes.';
const PR_781_ROW_NOTES = [
  '- "Last reply 2 hours ago": when the latest reply came in. {cold-email-agent/campaigns}',
  '- "about 12 days left" or "Out of leads today": shown on an active campaign, roughly how long its leads last. {cold-email-agent/campaigns}',
  '- "Auto-pilot" or "Manual": shown on an active campaign, whether the agent acts by itself. {cold-email-agent/campaigns}',
  '- "Built by agent": the agent built the campaign; it also names any campaign the agent copied. {cold-email-agent/campaigns}',
  '- "Waiting on your approval": the agent wants your approval. {cold-email-agent/campaigns}',
];

/** Lines that give each badge its own meaning: main's, and Cubic's rewrite. */
const RIGHT_LAUNCH = [
  '- "Launching when ready" (starts once ready) / "Finishing setup" (waits for launch): click badge, "Cancel launch" or "Cancel setup".',
  '- "Launching when ready" (starts once ready), "Finishing setup" (waits for launch): click badge, "Cancel launch" or "Cancel setup".',
  '- Badges "Launching when ready", "Finishing setup" offer "Cancel launch" or "Cancel setup"; campaign stays draft.',
  '- Campaigns showing "Launching when ready" start on their own once ready; "Finishing setup" campaigns wait for you to launch. Cancelling via "Cancel launch" or "Cancel setup" leaves the campaign as a draft.',
  '- "Launching when ready": starts on its own once its emails and people are ready. "Finishing setup": won\'t send until you launch it.',
];

/** The Help Centre's "Finished with leads never emailed" row, and a short form of it. */
const NEVER_EMAILED = [
  "- Finished with leads never emailed: the email platform finished the campaign while some leads were never emailed; the reason says how many and why. If the end date passed, change or remove it in the campaign's settings, then resume. Otherwise delete those leads from the campaign and add them again.",
  '- Finished with leads never emailed (reason says how many, why): end date passed, change or remove it in "Settings", then resume; else delete those leads and add them again.',
];

test("Foreman#781's 'Launching when ready' waits-for-launch lines are refused", () => {
  assert.notDeepEqual(claims(CAMPAIGNS, PR_781_LAUNCH_SECTION), []);
  assert.notDeepEqual(claims(STATES, PR_781_LAUNCH_SECTION), []);
  assert.deepEqual(
    refuseSummaryLines({ cannot: [PR_781_LAUNCH_SUMMARY], who: [] }).refused,
    [PR_781_LAUNCH_SUMMARY]
  );
});

test("lines that give each badge its own meaning pass", () => {
  for (const line of RIGHT_LAUNCH) {
    assert.deepEqual(claims(CAMPAIGNS, line), [], line);
    assert.deepEqual(claims(STATES, line), [], line);
  }
});

test("Foreman#781's Campaign states section lacks the never-emailed case, and passes with it", () => {
  assert.notDeepEqual(
    missingFacts(STATES, section(STATES, PR_781_ATTENTION)),
    []
  );
  for (const line of NEVER_EMAILED) {
    assert.deepEqual(
      missingFacts(STATES, section(STATES, PR_781_ATTENTION, line)),
      [],
      line
    );
  }
});

test("each fix is required: the end date with resume, and deleting and adding again", () => {
  const [full] = NEVER_EMAILED;
  for (const cut of [
    full.replace(
      " If the end date passed, change or remove it in the campaign's settings, then resume.",
      ""
    ),
    full.replace(
      " Otherwise delete those leads from the campaign and add them again.",
      ""
    ),
  ]) {
    assert.notDeepEqual(missingFacts(STATES, section(STATES, cut)), [], cut);
  }
});

test("a summary line that only says what a label means is refused, for any article", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: PR_781_ROW_NOTES, who: [] }).refused,
    PR_781_ROW_NOTES
  );
  const elsewhere =
    '- "Warm-up health": how well the inbox is warming up. {cold-email-agent/email-accounts}';
  assert.deepEqual(
    refuseSummaryLines({ cannot: [elsewhere], who: [] }).refused,
    [elsewhere]
  );
});

test("a role line that names a label is kept", () => {
  const who = '- "Pipelines": Owners, Admins and Members. {crm/deals}';
  assert.deepEqual(refuseSummaryLines({ cannot: [], who: [who] }).refused, []);
});

test("a label line that states a limit is kept", () => {
  const limits = [
    '- "Export CSV": shows on a computer, not on a phone. {crm/people}',
    '- "Daily limit": 1 to 300 a day. {cold-email-agent/email-accounts}',
    '- "Members": only Owners and Admins can open it. {workspace-settings/members}',
    '- "Restart sending" works only on a campaign that never started. {cold-email-agent/campaigns}',
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: limits, who: [] }).refused, []);
});

test("both articles' cache keys carry the new checks, so the next run redoes them", () => {
  for (const slug of [CAMPAIGNS, STATES]) {
    const [key] = correctionKeyInputs(slug);
    assert.ok(key?.includes(JSON.stringify(String(LAUNCHING_WAITS))), slug);
    assert.ok(key?.includes("Launching when ready"), slug);
  }
  assert.ok(
    correctionKeyInputs(STATES)[0]?.includes("never (?:been )?emailed")
  );
});
