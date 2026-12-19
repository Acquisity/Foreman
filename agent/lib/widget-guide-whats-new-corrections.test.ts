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
  ...FOREMAN_745.slice(0, -1),
  "- Important updates open by themselves the next time Acquisity loads: each only once (X or a button or link stops it), never over a call (it waits until the call ends); some only for owners and admins. Still on the What's New page.",
  "- A partner chooses whether What's New is on; when it's off there is no card or page.",
  "- The weekly issue never shows in partner workspaces.",
];

test("Foreman#745's section is refused for its partner line and lacks every pop-up fact (ENG-25142)", () => {
  assert.equal(claims(...FOREMAN_745), 1);
  assert.equal(missing(...FOREMAN_745).length, 4);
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
    "- Now and then an important update opens by itself, on top of the page, the next time you load Acquisity. Some are only for workspace owners and admins.",
    "- You see each one only once. It never opens over a call you're on. It waits until the call ends.",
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
