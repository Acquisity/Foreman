import assert from "node:assert/strict";
import { test } from "node:test";
import { previousSummary, previousSummaryNote } from "./widget-guide-cache.js";
import {
  failedChecks,
  refuseSummaryLines,
  summaryOutcome,
  withoutRefusedLines,
} from "./widget-guide-corrections.js";
import { refusedNote, summariseInBatches } from "./widget-guide-summary.js";
import {
  SIGN_OFF_WAITS,
  WHAT_GOES_WAITS,
} from "./widget-guide-thin-slips-checks.js";

// Lines the summary retries of Foreman#839 and Foreman#845 kept or refused,
// from their workflow runs' logs (ENG-25718).
const SETTINGS = "cold-email-agent/settings";
const WATCH = "crm/watching-calls-live";

const refused = (line: string) =>
  refuseSummaryLines({ cannot: [line], who: [] }).refused.length > 0;

const summary = (cannot: string[]) =>
  `## Who can do what\n\n\n## What Acquisity cannot do\n\n${cannot.join("\n")}\n`;

const lacks = (slug: string, cannot: string[]) =>
  summaryOutcome(
    summary(cannot),
    [slug],
    previousSummary("", [slug], new Map([[slug, ""]]))
  ).missing.filter((m) => m.startsWith(`${slug} `));

// Both runs wrote the line the note asks for, and a check meant for "only
// these need Save changes" refused it for "(Cold Email Engine only)".
const SETTINGS_REFUSED = [
  `- On every workspace, custom speed thresholds ("Minimum threshold", "Base threshold") and edits to "How your emails sign off" wait until you click "Save changes"; where "What goes in your emails" shows (Cold Email Engine only), its changes wait for "Save changes" too. {${SETTINGS}}`,
  `- On every workspace, custom speed thresholds ("Minimum threshold", "Base threshold") and edits to "How your emails sign off" don't save by themselves; they wait for "Save changes" in the bar at the bottom of the page. Where "What goes in your emails" shows (Cold Email Engine only), its changes wait for "Save changes" too. {${SETTINGS}}`,
];

test("a Save changes line scoped with (Cold Email Engine only) isn't read as only these waiting", () => {
  for (const line of SETTINGS_REFUSED) {
    assert.ok(!refused(line), line);
    assert.ok(
      !lacks(SETTINGS, [line]).some((m) => m.endsWith(String(SIGN_OFF_WAITS))),
      line
    );
  }
  for (const line of [
    `- Only custom thresholds ("Minimum threshold", "Base threshold") and edits to "How your emails sign off" need "Save changes"; most other changes save at once. {${SETTINGS}}`,
    `- Only custom thresholds and "How your emails sign off" (on every workspace) wait for "Save changes". {${SETTINGS}}`,
  ]) {
    assert.ok(refused(line), line);
  }
});

test("the settings note asks for the What goes in your emails line in the wording its check reads", () => {
  const line = `- Only on workspaces where Cold Email Engine has been turned on, changes in "What goes in your emails" wait for "Save changes" too. {${SETTINGS}}`;
  assert.ok(!refused(line));
  assert.ok(
    !lacks(SETTINGS, [...SETTINGS_REFUSED.slice(0, 1), line]).some((m) =>
      m.endsWith(String(WHAT_GOES_WAITS))
    )
  );
});

// Main's line, and Foreman#845's rewrite of it.
const MY_DAY_LINES = [
  `- Watching live calls ("Calling now") is only on workspaces where "My Day" has been turned on. {${WATCH}}`,
  `- Watching live calls ("Calling now") is only on workspaces where "My Day" has been turned on (the page's own condition is that Power Dialer has been turned on); "Calling now" opens from "My Day", and "My Day" alone does not show it. {${WATCH}}`,
];

test("a line gating watching live calls on My Day is refused, and Power Dialer's isn't", () => {
  for (const line of MY_DAY_LINES) {
    assert.ok(refused(line), line);
  }
  for (const line of [
    `- Watching live calls ("Calling now") is only on workspaces where Power Dialer and "My Day" have been turned on. {${WATCH}}`,
    `- Watching live calls is only on workspaces where Power Dialer has been turned on, and "Calling now" opens from "My Day". {${WATCH}}`,
    `- Watching live calls is only on workspaces where it has been turned on. {${WATCH}}`,
  ]) {
    assert.ok(!refused(line), line);
  }
});

// Foreman#845's reused section opened with these lines.
const WATCH_SECTION = `### Watch Calls Live {slug: ${WATCH}}
Get here: On workspaces where "My Day" has been turned on, in the left menu under "CRM", click "My Day". If you see a switch at the top between "My day" and "Whole team", click "Whole team" to open Floor Command, then scroll to the "Calling now" card.
- Only on workspaces where it has been turned on.

- What Acquisity cannot do: watching live calls ("Calling now") is only on workspaces where "My Day" has been turned on. "Listen" from "Calling now" only works on Power Dialer calls, not direct calls from a record.`;

const MY_DAY_REJECT = /My Day/u;

test("the reused Watch Calls Live section that gates live calls on My Day is redone", () => {
  assert.ok(
    failedChecks(WATCH, WATCH_SECTION).some(
      (c) => c.kind === "claim" && MY_DAY_REJECT.test(String(c.pattern))
    )
  );
  const fixed = WATCH_SECTION.replace(
    'only on workspaces where "My Day" has been turned on.',
    "only on workspaces where Power Dialer has been turned on."
  );
  assert.ok(
    !failedChecks(WATCH, fixed).some(
      (c) => c.kind === "claim" && MY_DAY_REJECT.test(String(c.pattern))
    )
  );
});

test("main's summary lines a correction refuses don't go back to the model as lines to keep", () => {
  const main = `## Who can do what

## What Acquisity cannot do

${MY_DAY_LINES[0]}
- "Listen" from "Calling now" only works on Power Dialer calls, not direct calls from a record. {${WATCH}}

## Articles
`;
  const previous = previousSummary(main, [WATCH], new Map([[WATCH, ""]]));
  const note = previousSummaryNote(withoutRefusedLines(previous.limits), [
    WATCH,
  ]);
  assert.ok(note.includes('"Listen" from "Calling now" only works'));
  assert.ok(!note.includes('where "My Day" has been turned on'), note);
});

test("a summary retry quotes the lines the last try had refused", async () => {
  const asked: string[] = [];
  await summariseInBatches(
    [[WATCH]],
    previousSummary("", [WATCH], new Map([[WATCH, ""]])),
    2,
    (_batch, lacked, dropped) => {
      asked.push(refusedNote(lacked, dropped));
      return Promise.resolve({ fresh: true, text: summary(MY_DAY_LINES) });
    },
    async (items, work) => {
      await work(items[0], 0);
    }
  );
  assert.equal(asked[0], "");
  for (const line of MY_DAY_LINES) {
    assert.ok(
      asked[1].includes(
        `REVIEW NOTE; write what the note asks in its place: ${line.slice(2)}`
      ),
      asked[1]
    );
  }
});
