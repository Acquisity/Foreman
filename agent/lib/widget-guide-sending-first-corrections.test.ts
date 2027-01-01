import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import { failedChecks, summaryOutcome } from "./widget-guide-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const BUYING = "cold-email-agent/email-accounts/buying-inboxes";
const cited = (line: string) => `${line} {${BUYING}}`;
const outcome = (...cannot: string[]) =>
  summaryOutcome(
    [
      "## Who can do what",
      "## What Acquisity cannot do",
      ...cannot.map(cited),
    ].join("\n"),
    [BUYING]
  );

// Foreman#927's line, on main since, and the line before it (ENG-26303).
const SENDING_927 =
  '- Pre-warmed inboxes can\'t be bought until sending is set up; if it isn\'t, the card says "Set up sending before you buy" and shows "Set up sending" instead. Once sending is ready, click "Add inboxes" again.';
const SENDING_BEFORE_927 =
  '- Pre-warmed inboxes can\'t be bought until sending is set up; the card says "Set up sending before you buy pre-warmed inboxes". "Choose done-for-you" stays available either way.';

test("a buying-inboxes summary line giving the sending rule for pre-warmed alone, or exempting done-for-you, is refused", () => {
  const wrong = [
    SENDING_927,
    SENDING_BEFORE_927,
    "- Pre-warmed inboxes need sending set up; done-for-you remains available either way.",
    "- Pre-warmed inboxes need sending set up first; done-for-you inboxes don't.",
    '- Pre-warmed inboxes can\'t be bought until sending is set up. "Choose done-for-you" is still available.',
    '- "Choose done-for-you" works either way, but pre-warmed inboxes need sending set up first.',
    "- Until sending is set up, you can't buy pre-warmed inboxes either.",
    "- Either way, pre-warmed inboxes can't be bought until sending is set up.",
    "- You don't need sending set up for DFY inboxes, only for pre-warmed ones.",
    "- Pre-warmed inboxes require sending to be set up first.",
    "- Pre-warmed inboxes need sending set up; done-for-you inboxes are available without sending set up.",
  ];
  for (const line of wrong) {
    assert.deepEqual(outcome(line).refused, [cited(line)], line);
  }
});

test("the buying-inboxes summary is asked again until one line says both kinds need sending set up", () => {
  assert.notDeepEqual(outcome(SENDING_927).missing, []);
  assert.notDeepEqual(
    outcome("- Both kinds of inboxes do not need sending to be set up.")
      .missing,
    []
  );
  assert.notDeepEqual(
    outcome("- Done-for-you inboxes need sending set up first.").missing,
    []
  );
  const right = [
    '- Pre-warmed and done-for-you inboxes can\'t be bought until sending is set up; if it isn\'t, each card says "Set up sending before you buy" and shows "Set up sending" instead.',
    '- Both kinds of inboxes need sending set up first; if it isn\'t, each card shows "Set up sending" instead.',
    "- You can't buy pre-warmed or DFY inboxes until sending is set up.",
    "- No inboxes, pre-warmed or done for you, can be bought until sending is set up.",
    "- Neither kind of inbox can be bought until sending is set up.",
    "- You can't buy pre-warmed or done-for-you inboxes until you set sending up.",
    "- Both pre-warmed and done-for-you inboxes require sending to be set up first.",
    "- Sending must be set up before buying either pre-warmed or done-for-you inboxes.",
    "- Pre-warmed or done-for-you inboxes can't be bought without sending set up; done-for-you is not available until sending is set up.",
  ];
  for (const line of right) {
    const { missing, refused } = outcome(line);
    assert.deepEqual({ missing, refused }, { missing: [], refused: [] }, line);
  }
  assert.deepEqual(
    outcome(
      "- If the countdown timer at pre-warmed checkout runs out, the domains go back into the pool.",
      "- Neither kind of inbox can be bought until sending is set up."
    ).refused,
    []
  );
});

test("main's buying-inboxes section passes the correction, so a regeneration isn't stopped", () => {
  const committed = splitGuideSections(PRODUCT_GUIDE).get(BUYING);
  assert.ok(committed);
  assert.deepEqual(failedChecks(BUYING, committed), []);
});
