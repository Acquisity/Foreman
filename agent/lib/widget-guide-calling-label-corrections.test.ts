import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import { failedChecks } from "./widget-guide-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const CALLING = "crm/calling-and-texting";
const CALLING_LIST = "crm/calling-a-list";
const TRANSCRIPTS_LINE = /^- Transcripts:.*$/mu;

const committed = (slug: string) => {
  const section = splitGuideSections(PRODUCT_GUIDE).get(slug);
  assert.ok(section, slug);
  return section;
};
const claims = (slug: string, section: string) =>
  failedChecks(slug, section).filter((c) => c.kind === "claim");

// Main's guide is Foreman#597's (Acquisity bc553b3f3e17) (ENG-24534).
test("Calling and texting refuses the Transcripts default said twice", () => {
  const main = committed(CALLING);
  assert.equal(claims(CALLING, main).length, 1);
  const once = main.replace(
    "- Transcripts: they are off unless an owner or admin turns them on. ",
    "- Transcripts: "
  );
  assert.notEqual(once, main);
  assert.deepEqual(claims(CALLING, once), []);
  for (const line of [
    '- Transcripts: owners and admins turn on "Call transcripts" on the "Team calls" tab. It is off by default, and each transcript has a cost.',
    "- Transcripts are off unless an owner or admin turns them on, and each one has a cost.",
  ]) {
    assert.deepEqual(
      claims(CALLING, main.replace(TRANSCRIPTS_LINE, line)),
      [],
      line
    );
  }
});

test("Start calling a list names the Team menu's Whole workspace, never the Help Centre's lead-ins", () => {
  const main = committed(CALLING_LIST);
  const missing = failedChecks(CALLING_LIST, main).filter(
    (c) => c.kind === "missing"
  );
  assert.equal(missing.length, 1);
  const right = main.replace(
    '- Which outcomes a list shows: "Settings" > "Calling", per team. Pick the "Team" menu.',
    '- Which outcomes a list shows: "Settings" > "Calling", per team. Pick the team in the "Team" menu at the top, or "Whole workspace".'
  );
  assert.notEqual(right, main);
  assert.deepEqual(failedChecks(CALLING_LIST, right), []);
  for (const lead of [
    '"Which outcomes a calling list shows"',
    '"Which team you are editing"',
  ]) {
    assert.equal(
      claims(CALLING_LIST, `${right}\n- ${lead}: "Settings" > "Calling".`)
        .length,
      1,
      lead
    );
  }
});
