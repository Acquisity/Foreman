import assert from "node:assert/strict";
import { test } from "node:test";
import { wrongClaims } from "./widget-guide-corrections.fixture.js";
import { refuseSummaryLines } from "./widget-guide-corrections.js";

const SNAPSHOTS = "workspace-settings/workspace-snapshots";
const AGENT = "ai-consultant/acquisity-agent";

const refused = (...cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

// Foreman#942's summary lines at e3c14ef2, from Acquisity 01a14215c8f0.
const UNSCOPED_942 = [
  `- The "Workspace Snapshots" page needs a computer; it doesn't work on a phone. {${SNAPSHOTS}}`,
  `- A saved snapshot does not include people, companies, deals and every other record, the team and its conversations, files, keys and connected accounts, phone numbers, mailboxes, campaigns, websites and funnels. {${SNAPSHOTS}}`,
  `- Workspace Snapshots: funnels and cold email campaigns listed in a snapshot are skipped for now and counted under "Skipped" when you apply it. {${SNAPSHOTS}}`,
];
const BOTH_SIDES_942 = [
  `- Applying a snapshot only adds things; nothing is changed or deleted. Most items that already exist in the workspace are skipped. Websites are the exception: each time you apply a snapshot with a website in it, you get a new copy. {${SNAPSHOTS}}`,
  `- A workflow in a snapshot whose trigger has been switched off, such as "Recall Calendar Recording Completed", is skipped because it would never start. {${SNAPSHOTS}}`,
  `- A built-in snapshot version that shows "Applied" can't be applied again. {${SNAPSHOTS}}`,
  `- "Apply latest version" is off while you have unsaved changes to a custom snapshot. {${SNAPSHOTS}}`,
];

test("Workspace Snapshots lines true on one side of Custom apps only are refused without it (ENG-26443)", () => {
  assert.deepEqual(refused(...UNSCOPED_942), UNSCOPED_942);
  assert.deepEqual(refused(...BOTH_SIDES_942), []);
});

test("the same lines pass once they say their side", () => {
  const scoped = [
    `- Only on workspaces where "Custom apps" has not been turned on: the "Workspace Snapshots" page needs a computer; it doesn't work on a phone. {${SNAPSHOTS}}`,
    `- Without Custom apps, the "Workspace Snapshots" page needs a computer. {${SNAPSHOTS}}`,
    `- Only on workspaces where "Custom apps" has been turned on: a saved snapshot does not include people, companies or deals. {${SNAPSHOTS}}`,
    `- On workspaces with Custom apps, what stays here when you save a snapshot: records, files and mailboxes. {${SNAPSHOTS}}`,
    `- Where Custom apps isn't turned on, funnels and cold email campaigns in a snapshot are skipped for now. {${SNAPSHOTS}}`,
  ];
  assert.deepEqual(refused(...scoped), []);
});

test("a line naming the wrong side is still refused", () => {
  const wrongSide = [
    `- Only on workspaces where "Custom apps" has been turned on: the "Workspace Snapshots" page needs a computer. {${SNAPSHOTS}}`,
    `- Only on workspaces where "Custom apps" has not been turned on: a saved snapshot does not include people, companies or deals. {${SNAPSHOTS}}`,
  ];
  assert.deepEqual(refused(...wrongSide), wrongSide);
});

// The Acquisity Agent section's last parts: Foreman#942's at e3c14ef2, and main's at a6508994.
const GOOD_TO_KNOW = [
  "- Good to Know",
  "- It only sees the workspace you're in, and only what your role can see.",
  "- Each reply uses AI credits.",
];
const CANNOT_942 = [
  "- What Acquisity cannot do",
  "- Each reply uses AI credits.",
  `- The Client Agent can't change anything or look at the CRM, and Clients have no "Ask Acquisity" panel.`,
];
const CREDITS_UNDER_CANNOT = /What Acquisity cannot do/u;
const agentClaims = (...parts: string[][]) =>
  wrongClaims(
    AGENT,
    [
      `### Acquisity Agent {slug: ${AGENT}}`,
      ...parts.map((p) => p.join("\n")),
    ].join("\n\n")
  ).filter(({ pattern }) => CREDITS_UNDER_CANNOT.test(String(pattern)));

test('the Agent section\'s "What Acquisity cannot do" part may not list the credits cost (ENG-26443)', () => {
  assert.equal(agentClaims(GOOD_TO_KNOW, CANNOT_942).length, 1);
  assert.equal(
    agentClaims(["- What Acquisity cannot do: each reply uses AI credits."])
      .length,
    1
  );
  assert.deepEqual(agentClaims(GOOD_TO_KNOW), []);
  assert.deepEqual(
    agentClaims(GOOD_TO_KNOW, [CANNOT_942[0], CANNOT_942[2]]),
    []
  );
  assert.deepEqual(
    agentClaims([CANNOT_942[0], CANNOT_942[2]], GOOD_TO_KNOW),
    []
  );
});

test("the summary's credits line, which ENG-26189 keeps, is not refused", () => {
  assert.deepEqual(
    refused(`- Each Acquisity Agent reply uses AI credits. {${AGENT}}`),
    []
  );
});
