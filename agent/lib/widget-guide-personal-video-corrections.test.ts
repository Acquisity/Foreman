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

// The Help Centre page's own sentences, bold turned to the guide's quotes.
const PAGE = [
  "HeyGen charges your account for each video. Acquisity takes no credits for the video.",
  'For a "Prospect Said Yes" hand-off, connect "Make Personal Video" directly to one "Publish Report" step. If you put another step between them, the workflow stops before it requests the video.',
  "Each workspace can read 500 websites in 24 hours. If you reach that limit or a site can't be read, the video uses the details you already have and a plain background.",
  "If the video fails or takes too long, the conversation goes to a person. No broken link goes out. Check the video ID in HeyGen before trying again so you don't pay twice.",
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

test("each fact is asked for on its own", () => {
  for (const [line, left] of [
    ["- Acquisity charges credits for each video.", 5],
    ["- HeyGen uses no credits.", 5],
    ["- The workflow reads 500 websites.", 5],
    ['- Add "Make Personal Video" and a "Publish Report" step.', 5],
    ["- Check HeyGen before trying again.", 5],
    ["- Past the limit, the video uses a plain background.", 4],
  ] as const) {
    assert.equal(missing(...THIN, line).length, left, line);
  }
});

test("the correction redoes the personal video section", () => {
  assert.equal(correctionKeyInputs(SLUG).length, 1);
});
