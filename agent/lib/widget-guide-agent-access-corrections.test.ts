import assert from "node:assert/strict";
import { test } from "node:test";
import { section, wrongClaims } from "./widget-guide-corrections.fixture.js";

const AGENT = "ai-consultant/acquisity-agent";

/** The section's parts, a blank line apart as the generator writes them. */
const claims = (...parts: string[][]) =>
  wrongClaims(AGENT, section(AGENT, ...parts.map((p) => p.join("\n"))));

// The Acquisity Agent section's last parts: Foreman#942's at e3c14ef2, and
// main's at a6508994, which has no "What Acquisity cannot do" part.
const GOOD_TO_KNOW = [
  "",
  "- Good to Know",
  "- It only sees the workspace you're in, and only what your role can see.",
  "- Each reply uses AI credits.",
];
const CLIENT_LIMIT = `- The Client Agent can't change anything or look at the CRM, and Clients have no "Ask Acquisity" panel.`;

test('the Agent section may not hold a "What Acquisity cannot do" part, however it is laid out (ENG-26443)', () => {
  const layouts = [
    [
      "",
      "- What Acquisity cannot do",
      "- Each reply uses AI credits.",
      CLIENT_LIMIT,
    ],
    ["", "**What Acquisity cannot do**", "", "- Each reply uses AI credits."],
    ["", "#### What Acquisity cannot do", "", "- Each reply uses AI credits."],
    ["", "- What Acquisity cannot do: each reply uses AI credits."],
  ];
  for (const layout of layouts) {
    assert.equal(claims(GOOD_TO_KNOW, layout).length, 1, layout.join("\n"));
  }
});

test("the Agent section with its credits line under Good to Know passes", () => {
  assert.deepEqual(claims(GOOD_TO_KNOW, ["", CLIENT_LIMIT]), []);
});
