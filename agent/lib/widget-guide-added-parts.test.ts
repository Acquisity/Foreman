import assert from "node:assert/strict";
import { test } from "node:test";
import {
  WHATS_NEW_PAGE,
  WHATS_NEW_PAGE_BEFORE,
} from "./widget-guide-added-parts.fixture.js";
import { referenceFor } from "./widget-guide-references.js";
import {
  addedParts,
  answerLosses,
  lostGround,
} from "./widget-guide-validation.js";

const SLUG = "whats-new";
const PART = "Important updates that open by themselves";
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

const losses = (section: string, page = WHATS_NEW_PAGE) =>
  answerLosses(
    section,
    MAIN,
    new Map([[SLUG, page]]),
    new Map([[SLUG, addedParts(page, WHATS_NEW_PAGE_BEFORE)]])
  );
const dropped = (section: string, page?: string) =>
  losses(section, page)[0].dropped;

test("the part What's New gained is found by its heading, with words only its lines have (ENG-25142)", () => {
  const parts = addedParts(WHATS_NEW_PAGE, WHATS_NEW_PAGE_BEFORE);
  assert.deepEqual(
    parts.map((p) => p.heading),
    [PART]
  );
  // Words from its lines, not its heading ("themselves"), and none the rest of
  // the page or a common-word list has ("call", "only", "until").
  assert.deepEqual(parts[0].words, [
    "important",
    "owner",
    "admin",
    "close",
    "never",
    "wait",
    "end",
  ]);
  assert.deepEqual(
    addedParts(WHATS_NEW_PAGE_BEFORE, WHATS_NEW_PAGE_BEFORE),
    []
  );
  // A page main's commit didn't have has no section to compare with.
  assert.deepEqual(addedParts(WHATS_NEW_PAGE, undefined), []);
});

test("Foreman#745's What's New section, which leaves the part out, has lost ground", () => {
  const [loss] = losses(FOREMAN_745);
  assert.deepEqual(loss.dropped, [`part: ${PART}`]);
  assert.ok(lostGround(loss));
  // Without the added parts, as before ENG-25142, nothing flags it.
  const [unchecked] = answerLosses(
    FOREMAN_745,
    MAIN,
    new Map([[SLUG, WHATS_NEW_PAGE]])
  );
  assert.equal(lostGround(unchecked), false);
});

test("repeating the heading, or one of the part's words, doesn't count as carrying it", () => {
  for (const line of [
    "- Important updates open by themselves.",
    "- Menu card: click to read, X closes it for good.",
    "- The weekly issue never shows in partner workspaces.",
  ]) {
    assert.deepEqual(
      dropped(`${FOREMAN_745}\n${line}`),
      [`part: ${PART}`],
      line
    );
  }
});

test("a section that carries the part is not flagged", () => {
  const right = `${FOREMAN_745}\n- Important updates open by themselves once, never over a call (they wait until it ends); some only for owners and admins.`;
  assert.deepEqual(dropped(right), []);
});

test("lines added under a heading main's page has are a part of their own, a reworded line isn't", () => {
  const card = "If the left menu is collapsed,";
  const at = WHATS_NEW_PAGE_BEFORE.indexOf(card);
  const page = (line: string) =>
    `${WHATS_NEW_PAGE_BEFORE.slice(0, at)}${line}\n\n${WHATS_NEW_PAGE_BEFORE.slice(at)}`;
  const steps = page(
    "Pinned launches stay highlighted in yellow for fourteen days after release."
  );
  const [part] = addedParts(steps, WHATS_NEW_PAGE_BEFORE);
  assert.equal(part.heading.startsWith("new lines under "), true);
  assert.deepEqual(dropped(FOREMAN_745, steps), [`${"part: "}${part.heading}`]);
  assert.deepEqual(
    dropped(
      `${FOREMAN_745}\n- Pinned launches stay highlighted for fourteen days.`,
      steps
    ),
    []
  );
  // The card's own sentence said again in other words brings no new words.
  assert.deepEqual(
    addedParts(
      page("Either way, the card is gone for good once you close it."),
      WHATS_NEW_PAGE_BEFORE
    ),
    []
  );
});

test("a retry's prompt names the heading the page gained", () => {
  const parts = addedParts(WHATS_NEW_PAGE, WHATS_NEW_PAGE_BEFORE);
  assert.deepEqual(
    referenceFor(WHATS_NEW_PAGE, WHATS_NEW_PAGE_BEFORE, MAIN, 40, parts).added,
    [PART]
  );
});
