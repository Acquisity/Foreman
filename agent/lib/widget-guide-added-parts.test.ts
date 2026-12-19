import assert from "node:assert/strict";
import { test } from "node:test";
import { referenceFor } from "./widget-guide-references.js";
import {
  addedParts,
  answerLosses,
  lostGround,
} from "./widget-guide-validation.js";

// The What's New page around the part it gained between Acquisity d23824d5e988
// and 5d8f3ef580f2, as the generator reads it.
const CARD =
  "## The update card\n\nThe newest update shows as a card in the left menu. Click it to read it, or click the **X** to hide it. Either way the card goes away for good. You only ever see the newest update on the card.";
const PAGE_LIST =
  "## The What's New page\n\nClick **What's New** in the left menu, or **See all updates** at the top of an update, to open the page. Each week's issue has This week's big one, Also new, Improvements and Fixes. A call you're on is never interrupted by the card.";
const POP_UPS =
  "## Important updates that open by themselves\n\nNow and then an important update opens by itself, on top of the page, the next time you load Acquisity. Some are only for workspace owners and admins.\n\n- You see each one only once. Close it with the **X**, or click one of its buttons or links, and it won't open again.\n- It never opens over a call you're on. It waits until the call ends.\n- You can still read it any time on the What's New page.";
const BEFORE = [CARD, PAGE_LIST].join("\n\n");
const AFTER = [CARD, POP_UPS, PAGE_LIST].join("\n\n");

const SLUG = "whats-new";
const MAIN = [
  `### What's New {slug: ${SLUG}}`,
  `Get here: In the left sidebar, click "What's New".`,
  `- Updates, newest first; weekly issue: "This week's big one", "Also new", "Improvements", "Fixes".`,
  "- Left-menu card: click to read, or X to hide for good.",
  '- Page: "Big launches", "Search updates", "Show older weeks".',
  '- Stop emails: "Settings" > "Notifications" > "Product update emails".',
  "- Partner may turn it off.",
].join("\n");
// Foreman#745's section at ff88e930, written after the page gained the part.
const FOREMAN_745 = [
  `### What's New {slug: ${SLUG}}`,
  `Get here: In the left sidebar, click "What's New".`,
  `- Newest first; weekly issue: "This week's big one", "Also new", "Improvements", "Fixes".`,
  "- Menu card: click to read, X hides for good.",
  '- Page: "Big launches", "Search updates", "Show older weeks".',
  '- Stop emails: "Settings" > "Notifications" > "Product update emails".',
  "- Partner may turn it off (no weekly issue).",
].join("\n");
const WITH_POP_UPS = `${FOREMAN_745}\n- Important updates open by themselves once, never over a call; some only for owners and admins. Still on the page.`;

const losses = (section: string) =>
  answerLosses(
    section,
    MAIN,
    new Map([[SLUG, AFTER]]),
    new Map([[SLUG, addedParts(AFTER, BEFORE)]])
  );

test("a part the page gained is found by its heading, with the words only it has (ENG-25142)", () => {
  const [part, ...others] = addedParts(AFTER, BEFORE);
  assert.deepEqual(others, []);
  assert.equal(part.heading, "Important updates that open by themselves");
  for (const word of ["important", "owner", "admin", "wait"]) {
    assert.ok(part.words.includes(word), word);
  }
  // Words the rest of the page has too say nothing about the part.
  for (const word of ["call", "never", "page", "update"]) {
    assert.ok(!part.words.includes(word), word);
  }
  assert.deepEqual(addedParts(BEFORE, BEFORE), []);
  // A page main's commit didn't have has no section to compare with.
  assert.deepEqual(addedParts(AFTER, undefined), []);
});

test("Foreman#745's What's New section, which leaves the part out, has lost ground", () => {
  const [loss] = losses(FOREMAN_745);
  assert.deepEqual(loss.dropped, [
    "part: Important updates that open by themselves",
  ]);
  assert.ok(lostGround(loss));
  // Without the added parts, as before ENG-25142, nothing flags it.
  const [unchecked] = answerLosses(FOREMAN_745, MAIN, new Map([[SLUG, AFTER]]));
  assert.equal(lostGround(unchecked), false);
});

test("a section that carries the part is not flagged", () => {
  const [loss] = losses(WITH_POP_UPS);
  assert.deepEqual(loss.dropped, []);
  assert.equal(lostGround(loss), false);
});

test("a retry's prompt names the heading the page gained", () => {
  const reference = referenceFor(AFTER, BEFORE, MAIN, 40);
  assert.deepEqual(reference.added, [
    "Important updates that open by themselves",
  ]);
  assert.deepEqual(referenceFor(BEFORE, BEFORE, MAIN, 40).added, []);
});
