import assert from "node:assert/strict";
import { test } from "node:test";
import { section } from "./widget-guide-corrections.fixture.js";
import { sectionProblems } from "./widget-guide-corrections.js";

const DOMAINS =
  "workspace-settings/faq/billing-subscriptions/what-happens-to-my-domains-if-i-cancel";
const PAUSING =
  "workspace-settings/faq/billing-subscriptions/does-pausing-a-campaign-stop-billing";

const around = (slug: string, line: string) =>
  section(
    slug,
    "- Cancelling the subscription cancels only the domains and inboxes billed with your plan. They keep working until the plan ends, then are cancelled and billing stops.",
    '- Domains billed on their own are cancelled from "Email domains and inboxes".',
    line
  );

// Lines from widget-guide run 53121862609 (Acquisity 8436d3fa769c), which
// refused the page on every try (ENG-26396). The page says "Deleting a
// workspace also cancels its domains and inboxes" word for word, and says
// the cancel emails go out only "If you have domains billed with your plan".
test("a line on deleting a workspace may say it cancels the domains", () => {
  const right = [
    "- Deleting a workspace also cancels its domains and inboxes.",
    '- Deleting a workspace also cancels its domains and inboxes. See "Delete a workspace" in "General".',
    "- If domains are billed with your plan, owners and admins are emailed when you cancel (list of domains and inboxes that will stop), a week before the end if the plan ends more than eight days later, and again once cancelled.",
  ];
  for (const slug of [DOMAINS, PAUSING]) {
    for (const line of right) {
      assert.deepEqual(sectionProblems(slug, around(slug, line)), [], line);
    }
  }
});

test("a cancel line about the plan still needs billed with your plan, beside a deletion", () => {
  const wrong = [
    "- Emails: when you cancel, the workspace's owners and admins are emailed a list of the domains and inboxes that will stop. If the plan ends more than eight days later, a reminder follows a week before it ends. They're emailed again once cancelled.",
    "- On cancelling, the workspace's owners and admins get an email listing the domains and inboxes that will stop. If the plan ends more than eight days later, they get a reminder a week before. They get another email once cancelled.",
    "- Deleting a workspace cancels its domains. Cancelling the plan also cancels every domain.",
    "- Cancelling the plan cancels every domain, as deleting a workspace does.",
    "- Cancel subscription stops all domain charges; deleting a workspace does too.",
  ];
  for (const slug of [DOMAINS, PAUSING]) {
    for (const line of wrong) {
      assert.notDeepEqual(sectionProblems(slug, around(slug, line)), [], line);
    }
  }
});
