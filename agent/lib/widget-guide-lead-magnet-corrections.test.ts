import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const LEAD_MAGNETS = "cold-email-agent/campaigns/lead-magnet-campaigns";
const BUILDER = `${LEAD_MAGNETS}@workflows`;

/** "Making your own page" step 2 at Acquisity dd76a654895f. */
const SOURCE =
  "2. Fill in the **Builder**. The preview next to it shows what a buyer sees. A page is ready when it has a headline, a promise, at least one section, and a button with a link. Give each section a title and text.";

/** The page's section with its gated part's, as the generator checks them. */
const claims = (page: string[], part: string[] = []) =>
  wrongClaims(
    LEAD_MAGNETS,
    [section(LEAD_MAGNETS, ...page), section(BUILDER, ...part)].join("\n")
  );

test("a lead magnet page said to need one section, not at least one, is refused (ENG-26047)", () => {
  const wrong = [
    // Foreman#888's line.
    '- Click "New lead magnet", fill the "Builder". A page is ready with a headline, promise, one section (title and text) and a button with a link.',
    "- A page needs a headline, a promise, 1 section and a button.",
    "- Add a single section with a title and text.",
  ];
  for (const line of wrong) {
    assert.equal(claims([], [line]).length, 1, `part: ${line}`);
    assert.equal(claims([line]).length, 1, `page: ${line}`);
  }
});

test("the article's own step and wordings that keep at least one pass", () => {
  const right = [
    SOURCE,
    '- Click "New lead magnet", fill the "Builder". A page is ready with a headline, promise, at least one section (title and text) and a button with a link.',
    "- A page needs a headline, a promise, one or more sections and a button with a link.",
    '- Add it in the "Lead magnet resource" section; every Lead Magnet campaign needs exactly one resource.',
  ];
  for (const line of right) {
    assert.deepEqual(claims([], [line]), [], line);
  }
});

test("a summary line saying one section is dropped", () => {
  const wrong = `- A lead magnet page needs one section. {${BUILDER}}`;
  const right = `- A lead magnet page needs at least one section. {${BUILDER}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [wrong, right], who: [] }).refused,
    [wrong]
  );
});

test("the correction goes into the page's and its part's cache keys, so the next run redoes them", () => {
  for (const slug of [LEAD_MAGNETS, BUILDER]) {
    const [key] = correctionKeyInputs(slug);
    assert.ok(key?.includes("at least one section"), slug);
  }
});
