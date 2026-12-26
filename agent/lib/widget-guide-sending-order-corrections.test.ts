import assert from "node:assert/strict";
import { test } from "node:test";
import { failedChecks } from "./widget-guide-corrections.js";

const SLUG =
  "cold-email-agent/faq/campaigns/why-is-my-new-campaign-sending-so-few-emails";
const section = (...lines: string[]) =>
  [
    `### Why is my new campaign sending so few emails? {slug: ${SLUG}}`,
    'Get here: "Campaigns", open the campaign, "Analytics" tab',
    "- Low early volume is normal; it settles within a week.",
    '- Volume = inboxes × "Daily limit" (default 30, 1-300), shared by active campaigns.',
    ...lines,
  ].join("\n");
const missing = (text: string) =>
  failedChecks(SLUG, text).filter((c) => c.kind === "missing").length;

// Foreman#854's section, built from Acquisity 1e82e28c5dda (ENG-25781).
const FOREMAN_854 = section(
  "- Causes: mid-day launch, batch imports, new contacts ~70% of limit (follow-ups first unless new contacts go first), DFY ramp (no skip).",
  '- Flat zero: check "Attention Needed", sending hours, errored inboxes.'
);

test("Foreman#854's section, which says follow-ups go first for every campaign and drops the rising count, is asked again (ENG-25781)", () => {
  assert.equal(missing(FOREMAN_854), 4);
  // Main's section before Foreman#854 had the rising count but not the order.
  assert.equal(
    missing(
      section(
        "- Causes: mid-day launch, batch imports, new contacts ~70%, DFY ramp (no skip).",
        '- Rising is healthy; flat zero: check "Attention Needed", sending hours, errored inboxes.'
      )
    ),
    3
  );
  // Follow-ups first with no "new campaigns" reads as every campaign.
  assert.equal(
    missing(
      section(
        "- Follow-ups go first unless new contacts are set first in sending limits. Older campaigns are moving to this; copies keep the source's order.",
        '- Rising is healthy; flat zero: check "Attention Needed", sending hours, errored inboxes.'
      )
    ),
    1
  );
});

// Sections Sonnet 5.5 wrote from the page at 1e82e28c5dda with this fix's
// prompt, the first scoped to new campaigns as the correction's note asks.
test("sections that state the order and the rising count pass", () => {
  for (const lines of [
    [
      "- New contacts get at most ~70% of the daily limit, the rest is kept for follow-ups. Follow-ups go first on new campaigns unless new contacts go first in the campaign's sending limits. Older campaigns are being moved to this order; copies keep the source's order.",
      '- Rising sends are healthy. Flat zero: check pause, "Attention Needed", sending hours, errored inboxes.',
    ],
    [
      "- New campaigns send follow-ups first unless new contacts are set first in sending limits. Older campaigns are being moved to that order; copies keep the original's.",
      "- A small but increasing daily count is healthy.",
    ],
  ]) {
    assert.equal(missing(section(...lines)), 0, lines.join("\n"));
  }
});

// The page's own lines at Acquisity 1e82e28c5dda.
const PAGE_LINES = [
  "- **New contacts are capped.** Each day a campaign spends at most about 70% of its daily limit on new contacts and keeps the rest for follow-ups. Until follow-ups are due, it sends at most about 70% of its limit. New campaigns send due follow-ups first, unless you set new contacts to go first in the campaign's sending limits. Older campaigns made in Acquisity are being moved to the same order, and a copy keeps the order of the campaign it was made from. So on a day when shared or ramping inboxes have little room, new contacts get what is left.",
  "- **Healthy** — the daily count is small but increasing (a few dozen the first day, noticeably more the next). Nothing to fix; let it climb.",
];

test("the Help Centre page's own lines pass", () => {
  assert.equal(missing(section(...PAGE_LINES)), 0);
});
