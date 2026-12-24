import assert from "node:assert/strict";
import { test } from "node:test";
import { articleWords } from "./widget-guide-allowance.js";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { refuseBatch } from "./widget-guide-corrections.js";
import {
  droppedPrices,
  pricesNote,
  tablePrices,
} from "./widget-guide-prices.js";

const COST = "cold-email-agent/faq/email-accounts/how-much-do-inboxes-cost";
const BUYING = "cold-email-agent/email-accounts/buying-inboxes";
const BILLING = "workspace-settings/billing";
const SWITCHER =
  "workspace-switcher/faq/why-am-i-being-asked-to-pay-for-workspaces-included-in-my-plan";
const LACKS_SIX = /lacks \/\^\(\?=\[\^\\n\]\*\\\$6/u;
const NOTES_SIX = /"\$6 per inbox a month"/u;

// The pages' tables at Acquisity 1150b513bb1f.
const COST_TEXT = [
  "Domains are billed yearly and inboxes are billed monthly, on top of your plan.",
  "",
  "| Kind | Inbox | Domain |",
  "| --- | --- | --- |",
  "| **Pre-warmed** | $8 per inbox a month | $18 per domain a year |",
  "| **Done-for-you** | $6 per inbox a month | The domain's registration price for the first year, then its renewal price each year. Both show next to each domain when you pick it |",
  "",
  "Checkout shows the exact total before you pay. In workspaces billed through a partner, checkout shows your partner's prices.",
].join("\n");
const BUYING_TEXT = [
  "| | Pre-Warmed Inboxes | Done-For-You (DFY) |",
  "|---|---|---|",
  "| **Inboxes per domain** | A set number, shown when you pick the domain | Exactly 3 (required) |",
  "| **Domain cost** | $18 per domain a year | The domain's registration price for the first year, then its renewal price each year. Both show next to each domain |",
  "| **Inbox cost** | $8 per inbox a month | $6 per inbox a month |",
].join("\n");
const BILLING_TEXT = [
  "| Plan | Price | Campaign leads | Credits included |",
  "| --- | --- | --- | --- |",
  "| **Base** | Free | None: cold email needs a paid plan | None |",
  "| **Growth** | $99 a month | Up to 5,000 at a time | None. Buy credits when you need them. |",
  "| **Pro** | $185 a month | Up to 25,000 at a time | 10,000 credits, once, when the plan starts |",
].join("\n");
const SWITCHER_TEXT = [
  "| Item | Cost |",
  "| --- | --- |",
  "| Sending domains | $18/year each |",
  "| Inboxes | $8/month each, sold with each domain |",
].join("\n");
// Example amounts from niche-researcher pages and
// sales-call-analyzer/recordings, which bill nothing.
const EXAMPLE_TEXT = [
  "| Retainer | Value | Fit |",
  "| --- | --- | --- |",
  "| **$3k/month** | Client needs to see $9k+/month value (3x ROI) | Feasible for growth-stage businesses |",
  "| **$500/month** | Client needs to see $1.5k+/month value | Solo operators can justify |",
  '| **Resource Constraints** | Yes | "20 hours per week, $5,000 to start, US clients only" |',
  '| **Yearly Revenue** | No | Pick a revenue range (e.g., "$1M-$10M"). |',
].join("\n");

// Main's sections at Foreman 97d223e25ada.
const MAIN_COST =
  "- Domains are billed yearly, inboxes monthly; exact prices show at checkout. Inboxes renew monthly on the day you bought them, domains yearly on the purchase date. Inbox purchases are not refundable.";
const MAIN_SWITCHER =
  "- Domains $18/year, inboxes $8/month, Done-For-You $6/inbox/month plus registration.";

const RIGHT_COST = [
  "- Pre-warmed: $8 per inbox a month and $18 per domain a year.",
  "- Done-for-you: $6 per inbox a month; the domain costs its registration price the first year, then its renewal price each year, both shown next to each domain when you pick it.",
  "- Checkout shows the exact total before you pay. These are the prices for workspaces Acquisity bills directly; in workspaces billed through a partner, checkout shows your partner's prices.",
];

const prices = (text: string) =>
  tablePrices(text).map(({ amount, column, row }) => [amount, row, column]);

test("a table's recurring prices are found with their row and column", () => {
  assert.deepEqual(prices(COST_TEXT), [
    ["$8", ["pre-warmed"], "inbox"],
    ["$18", ["pre-warmed"], "domain"],
    ["$6", ["done-for-you"], "inbox"],
  ]);
  assert.deepEqual(prices(BUYING_TEXT), [
    ["$18", ["domain"], "pre-warmed"],
    ["$8", ["inbox"], "pre-warmed"],
    ["$6", ["inbox"], "done-for-you"],
  ]);
  assert.deepEqual(prices(BILLING_TEXT), [
    ["$99", ["growth"], undefined],
    ["$185", ["pro"], undefined],
  ]);
  assert.deepEqual(prices(SWITCHER_TEXT), [
    ["$18", ["sending", "domain"], undefined],
    ["$8", ["inbox"], undefined],
  ]);
});

test("example amounts, row labels and prose prices are not table prices", () => {
  assert.deepEqual(tablePrices(EXAMPLE_TEXT), []);
  assert.deepEqual(
    tablePrices("Pre-warmed inboxes cost $8 per inbox a month."),
    []
  );
});

test("main's inbox prices section drops every table price; main's workspace section keeps its", () => {
  const cost = { slug: COST, text: COST_TEXT };
  assert.equal(droppedPrices(cost, section(COST, MAIN_COST)).length, 3);
  assert.deepEqual(droppedPrices(cost, section(COST, ...RIGHT_COST)), []);
  const switcher = { slug: SWITCHER, text: SWITCHER_TEXT };
  assert.deepEqual(
    droppedPrices(switcher, section(SWITCHER, MAIN_SWITCHER)),
    []
  );
});

test("a price on the wrong row or column counts as dropped", () => {
  const buying = { slug: BUYING, text: BUYING_TEXT };
  const swapped = section(
    BUYING,
    "- DFY inboxes are $8 per inbox a month.",
    "- Pre-warmed inboxes are $6 per inbox a month.",
    "- Pre-warmed domains: $18 a year."
  );
  assert.equal(droppedPrices(buying, swapped).length, 2);
  const right = section(
    BUYING,
    "- Pre-warmed: $18 per domain a year and $8 per inbox a month.",
    "- DFY inboxes: $6 per inbox a month."
  );
  assert.deepEqual(droppedPrices(buying, right), []);
});

test("an amount inside a larger one doesn't count as kept", () => {
  const billing = { slug: BILLING, text: BILLING_TEXT };
  const larger = section(BILLING, "- Growth is $990 a year; Pro is $1,185.");
  assert.equal(droppedPrices(billing, larger).length, 2);
  const right = section(BILLING, "- Growth: $99 a month. Pro: $185 a month.");
  assert.deepEqual(droppedPrices(billing, right), []);
});

test("a dropped table price refuses the batch before its last try only", () => {
  const articles = [{ slug: COST, text: COST_TEXT }];
  const main = `${section(COST, MAIN_COST)}\n`;
  assert.throws(() => refuseBatch(articles, main, false), LACKS_SIX);
  assert.doesNotThrow(() => refuseBatch(articles, main, true));
});

test("a page with table prices gets words and a note for them", () => {
  const plain = { slug: "x", text: "a".repeat(1224) };
  const priced = {
    slug: "x",
    text: `${"a".repeat(1224 - COST_TEXT.length)}${COST_TEXT}`,
  };
  assert.equal(articleWords(priced) - articleWords(plain), 30);
  assert.match(pricesNote(COST_TEXT), NOTES_SIX);
  assert.equal(pricesNote(EXAMPLE_TEXT), "");
});

test("the inbox prices correction asks again for main's section and passes the page's rows", () => {
  assert.equal(missingFacts(COST, section(COST, MAIN_COST)).length, 7);
  assert.deepEqual(missingFacts(COST, section(COST, ...RIGHT_COST)), []);
  assert.deepEqual(wrongClaims(COST, section(COST, ...RIGHT_COST)), []);
});

test("a done-for-you domain at $18 is refused on both inbox price pages", () => {
  const wrong = "- Done-for-you domains are $18 a year.";
  assert.equal(wrongClaims(COST, section(COST, wrong)).length, 1);
  assert.equal(wrongClaims(BUYING, section(BUYING, wrong)).length, 1);
});
