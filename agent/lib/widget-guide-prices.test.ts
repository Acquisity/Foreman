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
const BILLING = "workspace-settings/billing";
const LACKS_SIX = /lacks \/\\\$6/u;
const NOTES_SIX = /"\$6 per inbox a month"/u;

// The page's table at Acquisity 1150b513bb1f.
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

// workspace-settings/billing.mdx's plan rows, and example cells from
// niche-researcher and sales-call-analyzer/recordings, which bill nothing.
const BILLING_ROWS = [
  "| **Growth** | $99 a month | Up to 5,000 at a time | None. Buy credits when you need them. |",
  "| **Pro** | $185 a month | Up to 25,000 at a time | 10,000 credits, once, when the plan starts |",
].join("\n");
const EXAMPLE_ROWS = [
  '| **Resource Constraints (Time, Money, etc.)** | Yes | Any limits on your time, budget, or location | "20 hours per week, $5,000 to start, US clients only" |',
  '| **Yearly Revenue** | No | Pick a revenue range from the dropdown (e.g., "$1M-$10M"). |',
  "| **$1M+ Potential** | Whether this niche could reach $1M or more in revenue |",
].join("\n");

// Main's section at Foreman 97d223e25ada.
const MAIN_COST =
  "- Domains are billed yearly, inboxes monthly; exact prices show at checkout. Inboxes renew monthly on the day you bought them, domains yearly on the purchase date. Inbox purchases are not refundable.";

const RIGHT_COST = [
  "- Pre-warmed: $8 per inbox a month and $18 per domain a year.",
  "- Done-for-you: $6 per inbox a month; the domain costs its registration price the first year, then its renewal price each year, both shown next to each domain when you pick it.",
  "- Checkout shows the exact total before you pay. These are the prices for workspaces Acquisity bills directly; in workspaces billed through a partner, checkout shows your partner's prices.",
  "- Inboxes renew monthly on the day you bought them, domains yearly on the purchase date. Inbox purchases are not refundable.",
];

test("a table's recurring prices are found, and example amounts are not", () => {
  assert.deepEqual(tablePrices(COST_TEXT), [
    "$8 per inbox a month",
    "$18 per domain a year",
    "$6 per inbox a month",
  ]);
  assert.deepEqual(tablePrices(BILLING_ROWS), ["$99 a month", "$185 a month"]);
  assert.deepEqual(tablePrices(EXAMPLE_ROWS), []);
  assert.deepEqual(
    tablePrices("Pre-warmed inboxes cost $8 per inbox a month."),
    []
  );
});

test("main's inbox prices section drops every table price", () => {
  const cost = { slug: COST, text: COST_TEXT };
  assert.deepEqual(
    droppedPrices(cost, section(COST, MAIN_COST)).map((c) => String(c.pattern)),
    [
      String.raw`/\$8(?![\d,]|\.\d)/u`,
      String.raw`/\$18(?![\d,]|\.\d)/u`,
      String.raw`/\$6(?![\d,]|\.\d)/u`,
    ]
  );
  assert.deepEqual(droppedPrices(cost, section(COST, ...RIGHT_COST)), []);
});

test("an amount inside a larger one doesn't count as kept", () => {
  const billing = { slug: BILLING, text: BILLING_ROWS };
  const kept = section(BILLING, "- Growth is $990 a year; Pro is $1,185.");
  assert.equal(droppedPrices(billing, kept).length, 2);
  const right = section(BILLING, "- Growth: $99 a month. Pro: $185 a month.");
  assert.deepEqual(droppedPrices(billing, right), []);
});

test("a dropped table price refuses the batch before its last try only", () => {
  const articles = [{ slug: COST, text: COST_TEXT }];
  const main = `${section(COST, MAIN_COST).replace("Title", "How much do inboxes cost?")}\n`;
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
  assert.equal(pricesNote(EXAMPLE_ROWS), "");
});

test("the inbox prices correction asks again for main's section and passes the page's rows", () => {
  assert.equal(missingFacts(COST, section(COST, MAIN_COST)).length, 6);
  assert.deepEqual(missingFacts(COST, section(COST, ...RIGHT_COST)), []);
  assert.deepEqual(wrongClaims(COST, section(COST, ...RIGHT_COST)), []);
});
