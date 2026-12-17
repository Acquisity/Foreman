import assert from "node:assert/strict";
import { test } from "node:test";
import { missingFacts, section } from "./widget-guide-corrections.fixture.js";
import { correctionKeyInputs } from "./widget-guide-corrections.js";

const SLUG = "ai-sdr/personal-video";
const missing = (...lines: string[]) =>
  missingFacts(SLUG, section(SLUG, ...lines));

// Foreman#679's section at bot/widget-guide (Acquisity 016186d37bd5).
const THIN = [
  "- Makes a video for each interested prospect; the reply links to it.",
  "- Needs HeyGen look ID, voice ID and API key. HeyGen charges per video.",
  "- Script: 150 words or fewer.",
  "- Failed video: conversation goes to a person.",
];

// The Help Centre page's sentences at Acquisity 016186d37bd5, curly
// apostrophes kept, bold turned to the guide's quotes.
const PAGE = [
  "HeyGen charges your account for each video. Acquisity takes no credits for the video.",
  'For a "Prospect Said Yes" hand-off, connect "Make Personal Video" directly to one "Publish Report" step. If you put another step between them, the workflow stops before it requests the video.',
  "Each workspace can read 500 websites in 24 hours. If you reach that limit or a site can’t be read, the video uses the details you already have and a plain background.",
  "If the video fails or takes too long, the conversation goes to a person. No broken link goes out. Check the video ID in HeyGen before trying again so you don’t pay twice.",
];

test("Foreman#679's personal video section lacks every fact", () => {
  assert.equal(missing(...THIN).length, 5);
});

test("the Help Centre page's own wording meets every check", () => {
  assert.deepEqual(missing(...PAGE), []);
});

test("a distilled section in the guide's style passes", () => {
  assert.deepEqual(
    missing(
      ...THIN,
      "- HeyGen bills each video; Acquisity uses no credits for it.",
      '- "Prospect Said Yes" hand-off: connect "Make Personal Video" straight to one "Publish Report" step, or the workflow stops before requesting the video.',
      "- Each workspace reads up to 500 sites a day; past that, or if a site can't be read, the video gets a plain background.",
      "- Before retrying a failed video, check its video ID in HeyGen so you don't pay twice."
    ),
    []
  );
});

// Lines that name a fact's words but say it wrongly or only in part, from
// round 1 of review; each must leave its fact missing.
test("each fact is asked for on its own, and wrong wording doesn't meet it", () => {
  for (const line of [
    "- Acquisity charges credits for each video.",
    "- Acquisity charges credits for each video, not HeyGen.",
    "- Acquisity uses credits per video; no refund if it fails.",
    "- Acquisity doesn't refund the credits charged for the video.",
    "- HeyGen uses no credits.",
    "- The workflow reads 500 websites.",
    "- The workflow reads 500 websites a day.",
    '- Add "Make Personal Video" and a "Publish Report" step.',
    '- Connect "Make Personal Video" to "Publish Report" with another step between them, or the workflow stops.',
    "- Check HeyGen before trying again.",
    "- Retry the video, then check the video ID in HeyGen again.",
    "- Past the limit, the video uses a plain background.",
    "- Videos can use a plain background for a simpler style, even past the limit.",
  ]) {
    assert.equal(missing(...THIN, line).length, 5, line);
  }
  for (const line of [
    "- Acquisity credits aren’t used for the video.",
    "- Acquisity does not charge credits for the video.",
    "- Acquisity doesn’t charge credits for the video.",
    "- Each workspace reads up to 500 websites per 24-hour period.",
    "- Each workspace: 500 sites/day.",
    "- Past that limit, or when a site can’t be read, the video uses a plain background.",
    "- Check HeyGen for the video’s ID before retrying.",
  ]) {
    assert.equal(missing(...THIN, line).length, 4, line);
  }
});

test("the correction redoes the personal video section", () => {
  assert.equal(correctionKeyInputs(SLUG).length, 1);
});
