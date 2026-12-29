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
  summaryOutcome,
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

/** Foreman#895's summary lines on the review card (Acquisity b558f09e8a34), word for word (ENG-26081). */
const PR_895_REVIEW_CARD_WHO =
  '- Only an owner or admin can approve an agent-built campaign\'s emails in the review card; others see "Waiting for approval". {cold-email-agent/concepts/campaign-states}';
const PR_895_REVIEW_CARD_CANNOT = [
  '- Changing emails, inboxes, leads, schedule or settings after approval turns "Start campaign" off, so you must review and approve again. {cold-email-agent/concepts/campaign-states}',
  "- While an agent-built campaign waits for review, the agent can't change its emails and adds leads only from your enrichment list. {cold-email-agent/concepts/campaign-states}",
];

/** Unscoped rewordings a retry could write instead (ENG-26081 review). */
const UNSCOPED_REWORDINGS = [
  "- While an agent-built campaign is waiting for review, the agent can't change its emails. {cold-email-agent/concepts/campaign-states}",
  "- While an agent-built campaign is in review, the agent can't change its emails and adds leads only from your enrichment list. {cold-email-agent/concepts/campaign-states}",
  "- While an agent-built campaign is under review, the agent can't change its emails. {cold-email-agent/concepts/campaign-states}",
  '- Only owners and admins can click "Approve emails" on an agent-built campaign. {cold-email-agent/concepts/campaign-states}',
  "- Only an owner or admin can approve agent-built campaigns. {cold-email-agent/concepts/campaign-states}",
  "- Only owners and admins can approve campaigns the AI agent built. {cold-email-agent/concepts/campaign-states}",
  "- Only an owner or admin can approve your campaign's emails. {cold-email-agent/concepts/campaign-states}",
  "- An agent-built campaign's emails can only be approved by an owner or admin. {cold-email-agent/concepts/campaign-states}",
  "- An agent-built campaign's emails need approval from an owner or admin. {cold-email-agent/concepts/campaign-states}",
  "- While an agent-built campaign waits for approval, the agent can't change its emails. {cold-email-agent/concepts/campaign-states}",
  "- An agent-built campaign can't start until its emails are approved. {cold-email-agent/concepts/campaign-states}",
];

/** The same facts scoped to the workspaces that get the review card, as the page says. */
const SCOPED_REVIEW_CARD_WHO = [
  '- In some workspaces, only an owner or administrator can approve an agent-built campaign\'s emails in the review card; others see "Waiting for approval". {cold-email-agent/concepts/campaign-states}',
  '- In some workspaces, only owners and admins can approve an agent-built campaign\'s emails in the review card; others see "Waiting for approval". {cold-email-agent/concepts/campaign-states}',
  '- In some workspaces, only an owner or an admin can approve an agent-built campaign\'s emails in the review card; others see "Waiting for approval". {cold-email-agent/concepts/campaign-states}',
  '- In some workspaces, only an owner or admin can approve an agent-built campaign\'s emails in the review card; others see "Waiting for approval". {cold-email-agent/concepts/campaign-states}',
  '- Only an owner or admin can approve an agent-built campaign\'s emails in the review card, which only some workspaces get; others see "Waiting for approval". {cold-email-agent/concepts/campaign-states}',
];
const SCOPED_REVIEW_CARD_CANNOT = [
  '- In some workspaces, changing emails, inboxes, leads, schedule or settings after approval turns "Start campaign" off, so you must review and approve again. {cold-email-agent/concepts/campaign-states}',
  "- In workspaces where an agent-built campaign opens a review card, the agent can't change its emails while it waits for review and adds leads only from your enrichment list. {cold-email-agent/concepts/campaign-states}",
  '- In workspaces with the review card, changing emails after approval turns "Start campaign" off. {cold-email-agent/concepts/campaign-states}',
  "- If your workspace has the review card, the agent can't change emails while it waits for review. {cold-email-agent/concepts/campaign-states}",
  '- Where a campaign opens with a review card, changing emails after approval turns "Start campaign" off. {cold-email-agent/concepts/campaign-states}',
  "- Not every workspace gets the review card; where it does, the agent can't change a campaign's emails while it is waiting for review. {cold-email-agent/concepts/campaign-states}",
];

/** main's other Campaign states summary lines, which say nothing of the review card. */
const OTHER_STATES_LINES = [
  '- A "Finishing setup" campaign won\'t send until you launch it. {cold-email-agent/concepts/campaign-states}',
  '- An "Attention Needed" campaign (a safety pause) never auto-resumes; "Resume campaign" asks for confirmation first, and the campaign sometimes still sends. {cold-email-agent/concepts/campaign-states}',
  '- Without "Cold Email Engine" turned on, the agent never pauses a campaign by itself. {cold-email-agent/concepts/campaign-states}',
  "- In Agent mode, if pausing needs your approval, the agent asks you before it pauses a campaign. {cold-email-agent/concepts/campaign-states}",
];

const summary = (who: string[], cannot: string[]) =>
  ["## Who can do what", ...who, "## What Acquisity cannot do", ...cannot].join(
    "\n"
  );

test("Foreman#895's review card lines, which drop 'in some workspaces', are refused", () => {
  const wrong = [PR_895_REVIEW_CARD_WHO, ...PR_895_REVIEW_CARD_CANNOT];
  assert.deepEqual(
    refuseSummaryLines({
      cannot: [...PR_895_REVIEW_CARD_CANNOT, ...OTHER_STATES_LINES],
      who: [PR_895_REVIEW_CARD_WHO],
    }).refused,
    wrong
  );
});

test("unscoped rewordings of the review card lines are refused", () => {
  for (const line of UNSCOPED_REWORDINGS) {
    assert.deepEqual(
      refuseSummaryLines({ cannot: [line], who: [] }).refused,
      [line],
      line
    );
  }
});

test("review card lines scoped to some workspaces, and the page's other lines, pass", () => {
  assert.deepEqual(
    refuseSummaryLines({
      cannot: [...SCOPED_REVIEW_CARD_CANNOT, ...OTHER_STATES_LINES],
      who: SCOPED_REVIEW_CARD_WHO,
    }).refused,
    []
  );
});

test("the role summary must keep the scoped owner-or-admin approval line", () => {
  const without = summaryOutcome(summary([], OTHER_STATES_LINES), [STATES]);
  assert.equal(without.missing.length, 1);
  assert.deepEqual([...without.short], [STATES]);
  const unscoped = summaryOutcome(
    summary([PR_895_REVIEW_CARD_WHO], OTHER_STATES_LINES),
    [STATES]
  );
  assert.equal(unscoped.missing.length, 1);
  for (const line of SCOPED_REVIEW_CARD_WHO) {
    const outcome = summaryOutcome(summary([line], OTHER_STATES_LINES), [
      STATES,
    ]);
    assert.deepEqual(outcome.missing, [], line);
    assert.deepEqual(outcome.kept.get(STATES)?.who, [line]);
  }
  // A scoped line under "What Acquisity cannot do" is not in the role reminder.
  assert.equal(
    summaryOutcome(
      summary([], [...SCOPED_REVIEW_CARD_WHO, ...OTHER_STATES_LINES]),
      [STATES]
    ).missing.length,
    1
  );
});
