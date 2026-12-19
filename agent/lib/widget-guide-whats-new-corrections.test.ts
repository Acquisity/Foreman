import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { refuseSummaryLines } from "./widget-guide-corrections.js";

const SLUG = "whats-new";
const claims = (...lines: string[]) =>
  wrongClaims(SLUG, section(SLUG, ...lines)).length;
const missing = (...lines: string[]) =>
  missingFacts(SLUG, section(SLUG, ...lines));

// Foreman#745's whats-new section at ff88e930 (Acquisity 5d8f3ef580f2).
const FOREMAN_745 = [
  `Get here: In the left sidebar, click "What's New".`,
  `- Newest first; weekly issue: "This week's big one", "Also new", "Improvements", "Fixes".`,
  "- Menu card: click to read, X hides for good.",
  '- Page: "Big launches", "Search updates", "Show older weeks".',
  '- Stop emails: "Settings" > "Notifications" > "Product update emails".',
  "- Partner may turn it off (no weekly issue).",
];
const RIGHT = [
  ...FOREMAN_745.slice(0, -1).map((line) =>
    line.replace("- Menu card", "- Left-menu card")
  ),
  "- Important updates open by themselves the next time Acquisity loads: each only once (X or a button or link stops it), never over a call (it waits until the call ends); some only for owners and admins. Still on the What's New page.",
  "- A partner chooses whether What's New is on; when it's off there is no card or page.",
  "- The weekly issue never shows in partner workspaces.",
];

test("Foreman#745's section is refused for its partner line and lacks every pop-up fact (ENG-25142)", () => {
  assert.equal(claims(...FOREMAN_745), 1);
  // The four pop-up and partner facts, and where the card sits.
  assert.equal(missing(...FOREMAN_745).length, 5);
});

test("a section with the pop-up updates and the partner rule passes", () => {
  assert.equal(claims(...RIGHT), 0);
  assert.deepEqual(missing(...RIGHT), []);
});

test("the partner rule passes in other words, and the off-only line is refused in others", () => {
  for (const line of [
    "- Partner workspaces never get the weekly issue; a partner may also turn What's New off.",
    "- Partner may turn it off; no weekly issue in partner workspaces either way.",
    "- The weekly issue doesn't show in partner workspaces, on or off.",
  ]) {
    assert.equal(claims(line), 0, line);
    assert.deepEqual(missing(...RIGHT.slice(0, -1), line), [], line);
  }
  for (const line of [
    "- Partners may turn off the What's New page, in which case there is no weekly issue.",
    "- If a partner turns What's New off, you see no card, no page and no weekly issue.",
    "- Partner may disable it, leaving the workspace without the weekly issue.",
  ]) {
    assert.equal(claims(line), 1, line);
  }
});

test("the role summary's off-only partner line is refused", () => {
  const wrong =
    "- Partners may turn off the What's New page, in which case there is no weekly issue. {whats-new}";
  const right =
    "- The weekly issue never shows in partner workspaces; a partner chooses whether What's New is on. {whats-new}";
  const { refused } = refuseSummaryLines({ cannot: [], who: [wrong, right] });
  assert.deepEqual(refused, [wrong]);
});

test("the page's own words pass every check", () => {
  const page = [
    "What's New is where we post every product update, newest first.",
    "- Now and then an important update opens by itself, on top of the page, the next time you load Acquisity. Some are only for workspace owners and admins.",
    "- You see each one only once. It never opens over a call you're on. It waits until the call ends.",
    "- When we ship something worth knowing about, a small card shows above **Help Center** in the left menu.",
    "- Click **Show older weeks** to load more. It works in both views.",
    "- If your workspace belongs to a partner, the partner chooses whether What's New is turned on. When it's off, you won't see the card or the page. Our weekly issue names our own tools, so it doesn't show in partner workspaces.",
  ];
  assert.equal(claims(...page), 0);
  assert.deepEqual(missing(...page), []);
});

test("the weekly issue's \"once a week\" doesn't stand for a pop-up opening only once", () => {
  const weekly = RIGHT.map((line) =>
    line.replace("each only once", "each again")
  ).concat("- One issue once a week.");
  assert.equal(missing(...weekly).length, 1);
});

// Foreman#746's whats-new section at Acquisity 3a127620b88c, written with the
// pop-up correction: it says "Menu card" without where the card sits, and
// drops "Show older weeks".
const FOREMAN_746 = [
  `Get here: In the left sidebar, click "What's New".`,
  `- Weekly: "This week's big one", "Also new", "Improvements", "Fixes".`,
  "- Menu card: click to read; X hides it.",
  "- Important updates open by themselves over the page when Acquisity next loads, once (X, button or link stops it); never over a call (waits); some owners/admins only; readable on the page.",
  '- Page: "Big launches", "Search updates".',
  '- Stop emails: "Settings" > "Notifications" > "Product update emails".',
  "- Partner chooses if on; off: no card or page.",
  "- Weekly issue never shows in partner workspaces.",
];

test('Foreman#746\'s section lacks where the card sits, "Show older weeks" and newest first', () => {
  assert.equal(claims(...FOREMAN_746), 0);
  assert.equal(missing(...FOREMAN_746).length, 3);
});

test("the card's place passes in the guide's and the page's words", () => {
  for (const line of [
    "- Left-menu card: click to read, or X to hide for good.",
    '- Card above "Help Center" in the left menu: click to read; X hides it.',
    "- An update shows as a card in the left sidebar; X hides it.",
    "- A small card shows above **Help Center** in the left menu.",
    "- Card above **Help Center**: click to read; X hides it.",
  ]) {
    const lines = FOREMAN_746.map((l) =>
      l.startsWith("- Menu card") ? line : l
    ).concat('- "Show older weeks" loads more.', "- Newest first.");
    assert.deepEqual(missing(...lines), [], line);
  }
});

test("a card said not to be in the left menu, or a click path past one, doesn't place it", () => {
  for (const line of [
    "- The update card is not in the left menu.",
    "- There is no card in the left sidebar.",
    "- No update card in the left menu for partner workspaces.",
    "- In the left menu, click the card for What's New.",
  ]) {
    const lines = FOREMAN_746.concat(
      '- "Show older weeks" loads more.',
      "- Newest first.",
      line
    );
    assert.equal(missing(...lines).length, 1, line);
  }
});

// Foreman#746's whats-new section at Acquisity 17ad124b1dab: it keeps every
// fact above but cuts "Newest first; weekly issue" to "Weekly issue"
// (ENG-25152).
const FOREMAN_746_17AD = [
  `Get here: In the left sidebar, click "What's New".`,
  `- Weekly issue: "This week's big one", "Also new", "Improvements", "Fixes".`,
  '- Left-menu card above "Help Center": click to read or X to hide; gone for good.',
  "- Important updates open by themselves over the page at next load; some for owners and admins only. Each opens once (X, button or link ends it), never over a call (waits until it ends), and stays readable on the page.",
  '- Page: "Big launches", "Search updates", "Show older weeks".',
  '- Stop emails: "Settings" > "Notifications" > "Product update emails".',
  "- A partner chooses whether What's New is on; when off, no card or page.",
  "- The weekly issue never shows in partner workspaces.",
];

test("Foreman#746's section at 17ad124b1dab lacks only newest first (ENG-25152)", () => {
  assert.equal(claims(...FOREMAN_746_17AD), 0);
  const lacks = missing(...FOREMAN_746_17AD);
  assert.equal(lacks.length, 1);
  assert.ok(lacks[0]?.includes("newest to oldest"));
});

test("newest first passes in the guide's and the page's words", () => {
  for (const line of [
    `- Newest first; weekly issue: "This week's big one", "Also new", "Improvements", "Fixes".`,
    "- Updates are listed newest first.",
    "- Weekly issues, newest first.",
    "- Each week is one entry, newest first, with the big launches between them by date.",
    "- Listed from newest to oldest.",
    "- Most recent first.",
    "- Not on partner workspaces; updates are listed newest first.",
    "- No sign-up needed. Newest first.",
  ]) {
    assert.deepEqual(missing(...FOREMAN_746_17AD, line), [], line);
  }
});

test("the card's newest update, or a page said not to be newest first, doesn't state the order", () => {
  for (const line of [
    "- Updates are not listed newest first.",
    "- The page is not newest first.",
    "- Not sorted from newest to oldest.",
    "- Updates aren't listed newest first.",
    "- Updates aren’t sorted from newest to oldest.",
    "- The page is never newest first.",
    "- Updates doesn’t list newest first.",
    "- The page is not ordered from newest to oldest.",
    "- Updates aren't ordered newest first.",
    "- The card only shows the newest update, and only if it went out after you joined.",
    "- The newest big one is at the top, with its picture or video.",
  ]) {
    assert.equal(missing(...FOREMAN_746_17AD, line).length, 1, line);
  }
});
