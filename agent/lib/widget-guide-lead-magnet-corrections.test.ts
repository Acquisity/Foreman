import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { joinGuideLimits } from "./widget-guide-cache.js";
import {
  correctionKeyInputs,
  refuseSummaryLines,
  summaryOutcome,
} from "./widget-guide-corrections.js";

const LEAD_MAGNETS = "cold-email-agent/campaigns/lead-magnet-campaigns";
const BUILDER = `${LEAD_MAGNETS}@workflows`;

/** "Making your own page" step 2 at Acquisity dd76a654895f. */
const SOURCE =
  "2. Fill in the **Builder**. The preview next to it shows what a buyer sees. A page is ready when it has a headline, a promise, at least one section, and a button with a link. Give each section a title and text.";

/** The page's section with its gated part's, as the generator checks them. */
const page = (own: string[], part: string[] = []) =>
  [section(LEAD_MAGNETS, ...own), section(BUILDER, ...part)].join("\n");

const claims = (own: string[], part: string[] = []) =>
  wrongClaims(LEAD_MAGNETS, page(own, part));

/** Foreman#888's line with "at least" put back. */
const FIXED_888 =
  '- Click "New lead magnet", fill the "Builder". A page is ready with a headline, promise, at least one section (title and text) and a button with a link.';

test("a lead magnet page said to need one section, not at least one, is refused (ENG-26047)", () => {
  const wrong = [
    // Foreman#888's line.
    '- Click "New lead magnet", fill the "Builder". A page is ready with a headline, promise, one section (title and text) and a button with a link.',
    "- A page needs a headline, a promise, 1 section and a button.",
    "- Add a single section with a title and text.",
  ];
  for (const line of wrong) {
    assert.equal(claims([], [line]).length, 1, line);
  }
});

test("the article's own step and wordings that keep at least one pass", () => {
  const right = [
    SOURCE,
    FIXED_888,
    "- A page needs a headline, a promise, one or more sections and a button with a link.",
    "- A page needs a headline, a promise, one section or more and a button with a link.",
    "- A page needs at least a headline, a promise and one section, and a button with a link.",
    "- A page needs a minimum of one section. You can add more than one section.",
    "- A page needs at least **one section**.",
    '- Add it in the "Lead magnet resource" section; every Lead Magnet campaign needs exactly one resource.',
  ];
  for (const line of right) {
    assert.deepEqual(claims([], [line]), [], line);
  }
});

test("the page needs the minimum and each section's title and text, said in the workflows part", () => {
  assert.deepEqual(missingFacts(LEAD_MAGNETS, page([], [FIXED_888])), []);
  assert.deepEqual(missingFacts(LEAD_MAGNETS, page([], [SOURCE])), []);
  assert.equal(
    missingFacts(
      LEAD_MAGNETS,
      page(
        [],
        ["- A page needs a headline, a promise, a section and a button."]
      )
    ).length,
    2
  );
  assert.equal(
    missingFacts(
      LEAD_MAGNETS,
      page([], ["- A page needs at least one section and a button."])
    ).length,
    1
  );
});

test("the builder's minimum in the page's own section, outside the workflows gate, is refused", () => {
  assert.equal(claims([FIXED_888], [FIXED_888]).length, 1);
  assert.deepEqual(
    claims(
      ["- Every Lead Magnet campaign needs exactly one resource."],
      [FIXED_888]
    ),
    []
  );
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

test("a summary line calling video links https Loom, YouTube or Vimeo links is dropped for the Help Centre's wording", () => {
  // Main's line at Foreman 8eb03afa, from the Foreman#888 review.
  const wrong = `- Video URL resources must be https Loom, YouTube or Vimeo links. {${LEAD_MAGNETS}}`;
  const right = `- Video links must start with https and point to Loom, YouTube or Vimeo. {${LEAD_MAGNETS}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [wrong, right], who: [] }).refused,
    [wrong]
  );
  const [key] = correctionKeyInputs(LEAD_MAGNETS);
  assert.ok(key?.includes("must start with https"));
});

test("a summary that drops the video link rule is asked again, and the section's own wording stays allowed", () => {
  const missing = (...cannot: string[]) =>
    summaryOutcome(joinGuideLimits([{ cannot, who: [] }]), [LEAD_MAGNETS])
      .missing.length;
  assert.equal(
    missing(
      `- Video URL resources must be https Loom, YouTube or Vimeo links. {${LEAD_MAGNETS}}`
    ),
    1
  );
  assert.equal(
    missing(
      `- Video links must start with https and point to Loom, YouTube or Vimeo. {${LEAD_MAGNETS}}`
    ),
    0
  );
  // Main's and Foreman#890's section line, which the summary-only check leaves alone.
  assert.deepEqual(
    claims([
      '- "Lead magnet resource": "Upload" (PDF, PNG, JPG, JPEG, 25 MB max) or "Video URL" (https Loom, YouTube, Vimeo).',
    ]),
    []
  );
});
