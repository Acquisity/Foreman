import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";

const BILLING = "workspace-settings/billing";
const CREDITS_PAGES = [
  BILLING,
  "cold-email-agent/concepts/credits",
  "workspace-settings/faq/billing-subscriptions/when-do-my-credits-reset",
];
const DOMAIN_PRICE_PAGES = [
  BILLING,
  "cold-email-agent/faq/email-accounts/how-much-do-inboxes-cost",
  "cold-email-agent/email-accounts/buying-inboxes",
];

const CANCEL_DOMAINS_PAGES = [
  "workspace-settings/faq/billing-subscriptions/what-happens-to-my-domains-if-i-cancel",
  "workspace-settings/faq/billing-subscriptions/does-pausing-a-campaign-stop-billing",
];

const holds = (pages: string[], right: string[], wrong: string[]) => {
  for (const slug of pages) {
    for (const line of right) {
      assert.deepEqual(wrongClaims(slug, section(slug, line)), [], line);
    }
    for (const line of wrong) {
      assert.notDeepEqual(wrongClaims(slug, section(slug, line)), [], line);
    }
  }
};

// Lines the widget-guide run of 24 Dec 2026 refused (ENG-25656), each true by
// Acquisity's billing page: Pro's 10,000 credits are plan credits, and credits
// don't reset on the billing date.
test("a pronoun carries its sentence's subject into the credits checks", () => {
  holds(
    CREDITS_PAGES,
    [
      "- Pro's 10,000 credits are added once. They don't refill each month, but they never expire.",
      "- Pro's 10,000 credits are added once. They don't refill monthly but never expire.",
      "- My credits did not reset on my billing date. They aren't meant to reset.",
    ],
    [
      "- Monthly-pack credits are added each month. They never expire.",
      "- Pro's 10,000 credits are added once. Credits never expire or reset.",
      "- Pro's 10,000 credits are added once. Monthly packs never expire.",
      "- Pro's 10,000 credits are added once, and monthly-pack credits never expire.",
      "- Pack credits are added monthly. They aren't meant to reset.",
      "- Your billing date is the 1st. Monthly-pack credits never expire.",
    ]
  );
});

// The Legacy Pro row the widget-guide run of 30 Dec 2026 refused (ENG-26238),
// word for word from Acquisity 521500be7d66's billing page: the plan's included
// credits are plan credits, with the row's own comma clauses before the claim.
test("a plan's included credits row may say they never expire", () => {
  holds(
    CREDITS_PAGES,
    [
      "- Credits included: 10,000 credits, once, when the plan starts. They don't refill each month, but they never expire.",
      '- Legacy Pro, "Credits included" row: 10,000 credits, once, when the plan starts. They don\'t refill each month, but they never expire.',
    ],
    [
      "- Credits included: 10,000 credits, once, when the plan starts. Credits never expire or reset.",
      "- Credits included: 10,000 credits, once, and monthly-pack credits never expire.",
      "- Credits included: 10,000 credits. Monthly packs never expire.",
      "- Credits included: 10,000 credits, once, and pack credits never expire.",
      "- Credits included: 10,000 credits, once, when the plan starts, and credits never expire or reset.",
      "- Credits included: 10,000 credits, plus monthly packs. They never expire.",
      "- Included credits are monthly packs. They never expire.",
      "- After your included credits, monthly packs add credits. They never expire.",
      "- Buy more on top of your included credits, with monthly packs. They never expire.",
      "- After your included credits run out, pack credits never expire.",
    ]
  );
});

// Pre-warmed domains are $18 a year (ENG-25656: the run wrote it quoted, and the
// inbox prices page names pre-warmed once for both prices).
test("a quoted Pre-warmed keeps its $18 domain price", () => {
  holds(
    DOMAIN_PRICE_PAGES,
    [
      '- "Pre-warmed" domains cost $18 per year each.',
      "- “Pre-warmed” domains cost $18 per year each.",
      "- ‘Pre-warmed’ domains cost $18 per year each.",
      "- 'Pre-warmed' domains cost $18 per year each.",
      "- Billed by Acquisity, pre-warmed inboxes cost $8 a month, domains $18 a year.",
      "- Pre-warmed inboxes are $8 a month, and domains $18 a year.",
    ],
    [
      '- "Done-for-you" domains cost $18 per year each.',
      "- Domains cost $18 per year each.",
    ]
  );
});

// Lines from widget-guide run 53121862609 (Acquisity 8436d3fa769c), which
// refused the domains page on every try (ENG-26396). The page says "Deleting a
// workspace also cancels its domains and inboxes" word for word, and says the
// cancel emails go out only "If you have domains billed with your plan".
test("a deletion line may say it cancels the domains, but a plan cancel beside it is still checked", () => {
  holds(
    CANCEL_DOMAINS_PAGES,
    [
      "- Deleting a workspace also cancels its domains and inboxes.",
      '- Deleting a workspace also cancels its domains and inboxes. See "Delete a workspace" in "General".',
      "- If domains are billed with your plan, owners and admins are emailed when you cancel (list of domains and inboxes that will stop), a week before the end if the plan ends more than eight days later, and again once cancelled.",
    ],
    [
      "- Emails: when you cancel, the workspace's owners and admins are emailed a list of the domains and inboxes that will stop. If the plan ends more than eight days later, a reminder follows a week before it ends. They're emailed again once cancelled.",
      "- On cancelling, the workspace's owners and admins get an email listing the domains and inboxes that will stop. If the plan ends more than eight days later, they get a reminder a week before. They get another email once cancelled.",
      "- Deleting a workspace cancels its domains. Cancelling the plan also cancels every domain.",
      "- Cancelling the plan cancels every domain, as deleting a workspace does.",
      "- Cancel subscription stops all domain charges; deleting a workspace does too.",
      "- Deleting a workspace cancels its domains, and cancelling the plan also cancels every domain.",
      "- Deleting a workspace or cancelling the plan cancels every domain.",
      "- Deleting a workspace, like cancelling the plan, cancels all its domains and inboxes.",
      "- Instead of deleting the workspace, cancel the plan: every domain stops.",
    ]
  );
});
