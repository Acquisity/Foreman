import assert from "node:assert/strict";
import { test } from "node:test";
import {
  refusedGetHerePaths,
  refuseGetHerePaths,
} from "./widget-guide-final-paths.js";
import { guideLogFailure } from "./workflow-failure-ticket.js";

const CREDITS = "cold-email-agent/concepts/credits";
const RIGHT = '"Settings" > "Acquisity Agent" > "Cold email" > "Usage"';

const guide = (getHere: string) =>
  [
    "### Leads {slug: lead-generation}",
    'Get here: In the left sidebar, click "Leads".',
    "",
    `### Credits {slug: ${CREDITS}}`,
    `Get here: ${getHere}`,
    "- Credits reset each billing period.",
  ].join("\n");

const COLD_EMAIL_STEP = /^(Get here: .*) > "Cold email"/mu;

/** What ENG-26112's heading rewrite did: "Cold email" matched the sidebar's "Cold Email" heading. */
const droppingTheTab = (text: string) => text.replace(COLD_EMAIL_STEP, "$1");

/** The run's log as the failure step reads it: what refuseGetHerePaths logged, then the error. */
const failedRun = (text: string): string => {
  const logged: string[] = [];
  const { log } = console;
  console.log = (line: string) => logged.push(line);
  try {
    refuseGetHerePaths(text);
  } catch (error) {
    logged.push(String(error));
  } finally {
    console.log = log;
  }
  return logged.join("\n");
};

test("a stored section with the right path fails the run once a rewrite skips the tab", () => {
  const stored = guide(RIGHT);
  assert.doesNotThrow(() => refuseGetHerePaths(stored));
  const rewritten = droppingTheTab(stored);
  assert.throws(
    () => refuseGetHerePaths(rewritten),
    new RegExp(`${CREDITS} Get here: "Settings" > "Acquisity Agent" > "Usage"`)
  );
  const { page, refusals } = guideLogFailure(failedRun(rewritten));
  assert.equal(page, CREDITS);
  assert.deepEqual(
    refusals.map((r) => r.lines),
    [['Get here: "Settings" > "Acquisity Agent" > "Usage"']]
  );
});

test("a final path naming a renamed agent settings page is refused", () => {
  assert.deepEqual(
    refusedGetHerePaths(guide('"Settings" > "Cold Email Agent"')).map(
      (r) => r.slug
    ),
    [CREDITS]
  );
});

test("only Get here lines are read, not the section's facts", () => {
  assert.deepEqual(
    refusedGetHerePaths(
      `${guide('"Settings" > "Billing" > "Credits"')}\n- See ENG-26112.`
    ),
    []
  );
});
