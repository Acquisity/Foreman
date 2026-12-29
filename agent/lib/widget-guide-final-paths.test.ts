import assert from "node:assert/strict";
import { test } from "node:test";
import { refusedGetHerePaths } from "./widget-guide-corrections.js";

const CREDITS = "lead-generation/understanding-credits";

const guide = (getHere: string) =>
  [
    "## Leads {slug: lead-generation}",
    'Get here: In the left sidebar, click "Leads".',
    "",
    `### Understanding credits {slug: ${CREDITS}}`,
    `Get here: ${getHere}`,
    "- Credits reset each billing period.",
  ].join("\n");

// ENG-26112: the model wrote the right path; the heading rewrite dropped
// "Cold email", and the guide-wide check had already run on the model's text.
test("a final Get here path a rewrite broke is refused, with its section", () => {
  assert.deepEqual(
    refusedGetHerePaths(
      guide('"Settings" > "Acquisity Agent" > "Cold email" > "Usage"')
    ),
    []
  );
  assert.deepEqual(
    refusedGetHerePaths(guide('"Settings" > "Acquisity Agent" > "Usage"')),
    [`${CREDITS}: "Settings" > "Acquisity Agent" > "Usage"`]
  );
});

test("a final path naming a renamed agent settings page is refused", () => {
  assert.deepEqual(
    refusedGetHerePaths(guide('"Settings" > "Cold Email Agent"')),
    [`${CREDITS}: "Settings" > "Cold Email Agent"`]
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
