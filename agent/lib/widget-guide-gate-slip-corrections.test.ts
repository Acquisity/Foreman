import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import { refuseSummaryLines } from "./widget-guide-corrections.js";

const KB = "ai-sdr/knowledge-base";
const CALL_SUGGESTIONS = "crm/call-suggestions";

/** Wrong lines are Foreman#725's guide, from Acquisity 30919913e52f (ENG-25087). */
const WRONG = [
  "- In the CRM, Clients can see only own or unowned deals, and tasks they created or that are assigned to them. {client-portal}",
  "- Dialling speed numbers start from the day it was switched on, so earlier days show no calls; only the last 90 days can be picked. {crm/calling-and-texting@power_dialer}",
  '- Call suggestions in "phone_basic" workspaces are only on workspaces where it has been turned on. {crm/call-suggestions@phone_basic}',
  '- Not on its own, with one exception: "Clear out old leads" can remove finished leads in two cases, clearing space and bounced leads when it pauses a campaign (or when a campaign\'s bounce rate gets too high). {cold-email-agent/faq/campaigns/does-acquisity-delete-my-leads-automatically@cold_email_engine}',
  '- The lead "Stage" is locked on Do not contact or "AI SDR paused" threads; ask support. {ai-sdr/inbox}',
  '- "Suggested rules" are rolling out gradually; a workspace that sees none isn\'t included yet. {ai-sdr/knowledge-base}',
];

/** Right lines are written to the same pages at Acquisity 30919913e52f. */
const RIGHT = [
  "- In the CRM, Clients can change only deals they own or that have no owner, and only tasks they created or that are assigned to them. {client-portal}",
  "- Clients see only their own AI Account Manager chats. {client-portal}",
  "- Dialling speed numbers start from the day it was switched on; only the last 90 days can be picked. {crm/calling-and-texting}",
  "- The Power Dialer only calls inside Contact hours when your workspace has them on. {crm/calling-and-texting@power_dialer}",
  "- On Dialling speed, overlapping calls count as one busy period. {crm/calling-and-texting@power_dialer}",
  "- Call suggestions in the Power Dialer wrap-up are only on workspaces where the Power Dialer has been turned on. {crm/call-suggestions@power_dialer}",
  '- Call suggestions only suggest; nothing is logged until you click "Log call". {crm/call-suggestions}',
  '- "Clear out old leads" removes finished leads in three cases: clearing space, making room in your other campaigns, running ones included, and bounced leads when it pauses a campaign. {cold-email-agent/faq/campaigns/does-acquisity-delete-my-leads-automatically@cold_email_engine}',
  '- A thread showing "AI SDR paused" blocks stage changes; ask for a person in the support chat with the prospect\'s email address. {ai-sdr/inbox}',
  "- You can't change the stage while the address is on Do not contact: remove them from Do not contact first. {ai-sdr/inbox}",
  '- "Suggested rules" apply only after "Add to rules", add none while 50 wait, and read 25 replies a day. {ai-sdr/knowledge-base}',
];

test("summary lines that tie a fact to the wrong feature, or contradict their page, are refused", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...WRONG, ...RIGHT], who: [] }),
    {
      kept: { cannot: RIGHT, who: [] },
      refused: WRONG,
    }
  );
});

test("the knowledge base and call suggestions sections can't bring the slips back", () => {
  assert.equal(
    wrongClaims(
      KB,
      section(
        KB,
        '- "Suggested rules" are rolling out to workspaces gradually.'
      )
    ).length,
    1
  );
  assert.equal(
    wrongClaims(
      CALL_SUGGESTIONS,
      section(CALL_SUGGESTIONS, '- Only in "phone_basic" workspaces.')
    ).length,
    1
  );
  assert.deepEqual(
    wrongClaims(
      CALL_SUGGESTIONS,
      section(
        CALL_SUGGESTIONS,
        "- Call suggestions show on the deal after each call."
      )
    ),
    []
  );
});
