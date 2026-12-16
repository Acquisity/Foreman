import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const SLUG = "ai-sdr/setup";
const claims = (...lines: string[]) =>
  wrongClaims(SLUG, section(SLUG, ...lines)).map((c) => String(c.pattern));
const missing = (...lines: string[]) =>
  missingFacts(SLUG, section(SLUG, ...lines));

// Foreman#648's ai-sdr/setup lines at ec952e4 (Acquisity 5728ecbbbd4a), which
// state both sides of the zoom_cloud_recording_sync gate for every workspace.
const ALL_OFF =
  '- Recording: personal link uses your own Zoom settings; with "Zoom" they don\'t apply. By default auto recording is off: host clicks "Record" in Zoom. Cloud recording needs a paid Zoom plan.';
const ALL_ON =
  '- If an owner or admin turns on "Record Zoom meetings" ("Settings" > "Meetings" > "Recording"), later bookings record to cloud. Hosts need paid Zoom and may need to reconnect ("Some hosts must reconnect", "A host cannot record in Zoom"); until then auto recording is off, but "Record" still works.';

// Both sides kept, as the correction's note asks.
const SCOPED_ON =
  '- Only on workspaces where it has been turned on: an owner or admin can turn on "Record Zoom meetings" in "Settings" > "Meetings" > "Recording", and later bookings record to the cloud. Hosts may need to reconnect ("Some hosts must reconnect"); until then automatic recording is off, but "Record" still works.';
const SCOPED_OFF =
  '- On workspaces without that setting, Acquisity creates Zoom meetings with automatic recording off; the host clicks "Record" in Zoom once the meeting starts.';

test("Foreman#648's recording lines are refused, each for the side of the gate it drops", () => {
  const off = claims(ALL_OFF);
  const on = claims(ALL_ON);
  assert.equal(off.length, 1);
  assert.equal(on.length, 1);
  assert.notDeepEqual(off, on);
  assert.equal(
    claims(
      ALL_OFF,
      ALL_ON,
      "- A Zoom admin's locked auto recording setting overrides this."
    ).length,
    2
  );
});

test("a condition that names no workspaces doesn't count", () => {
  const wrong = [
    '- Owners and admins can turn on "Record Zoom meetings" only for future bookings.',
    '- Owners and admins can turn on "Record Zoom meetings" only in "Settings" > "Meetings" > "Recording".',
    '- An owner or admin can turn on "Record Zoom meetings" ("Settings" > "Meetings" > "Recording") so later bookings record to the cloud; otherwise auto recording is off and the host clicks "Record" in Zoom.',
    '- An owner or admin turns on "Record Zoom meetings"; it works only on paid Zoom plans.',
    "- Owners can turn on Record Zoom meetings in Settings.",
    "- Owners can turn on “Record Zoom meetings” in Settings.",
    '- Automatic recording is off until the host clicks "Record" in Zoom.',
    '- With "Zoom", meetings are created with recording off: the host clicks "Record" in Zoom.',
  ];
  for (const line of wrong) {
    assert.equal(claims(line).length, 1, line);
  }
});

test("recording lines that keep the workspace condition pass", () => {
  const right = [
    SCOPED_ON,
    SCOPED_OFF,
    '- "Record Zoom meetings" ("Settings" > "Meetings" > "Recording") is only on workspaces where it has been turned on.',
    '- On workspaces where it has not been turned on, auto recording is off; the host clicks "Record" in Zoom once the meeting starts.',
    '- Elsewhere, automatic recording is off and the host clicks "Record" in Zoom.',
    '- Otherwise, automatic recording is turned off: the host clicks "Record".',
    '- With your personal link, your own Zoom recording settings apply; with "Zoom" they don\'t.',
    "- A Zoom admin's locked automatic recording setting overrides this.",
    "- Cloud recording needs a paid Zoom plan.",
  ];
  for (const line of right) {
    assert.deepEqual(claims(line), [], line);
  }
});

test("a condition on a sub-heading covers the lines under it, so a correct layout never stops the run", () => {
  assert.deepEqual(
    claims(
      "- **Only on workspaces where it has been turned on:**",
      '  - An owner or admin turns on "Record Zoom meetings" in "Settings" > "Meetings" > "Recording".',
      "- **On workspaces without that setting:**",
      '  - Automatic recording is off. The host clicks "Record" in Zoom.'
    ),
    []
  );
});

test("a section that drops either side of the gate is asked again, then reported", () => {
  assert.deepEqual(missing(SCOPED_ON, SCOPED_OFF), []);
  assert.equal(missing(SCOPED_ON).length, 1);
  assert.equal(missing(SCOPED_OFF).length, 1);
  assert.equal(missing("- Cloud recording needs a paid Zoom plan.").length, 2);
});

test("a condition kept on the off side doesn't cover an unconditional setting line", () => {
  const offLines = [
    '- Recording: with "Zoom" your own settings don\'t apply. On workspaces without that setting, auto recording is off: host clicks "Record" in Zoom.',
    '- Only on workspaces where it has not been turned on: auto recording is off and the host clicks "Record" in Zoom.',
    '- Where "Record Zoom meetings" isn\'t turned on for the workspace, meetings are created with automatic recording off: the host clicks "Record" in Zoom.',
  ];
  for (const off of offLines) {
    assert.equal(claims(off, ALL_ON).length, 1, off);
  }
});

test("an on-side-only section with its own 'until then, recording is off' line is reported, not refused", () => {
  const lines = [
    '- Only on workspaces where it has been turned on: an owner or admin can turn on "Record Zoom meetings".',
    "- Hosts need a paid Zoom plan and may need to reconnect first.",
    '- Until then, their meetings are created with automatic recording off; "Record" still works.',
  ];
  assert.deepEqual(claims(...lines), []);
  assert.equal(missing(...lines).length, 1);
});

test("the host's Record click counts in curly quotes", () => {
  assert.deepEqual(
    missing(
      SCOPED_ON,
      "- On workspaces without that setting, automatic recording is off: the host clicks “Record” in Zoom."
    ),
    []
  );
});

test("a summary line naming the setting without the condition is dropped", () => {
  const wrong = [
    `- A Zoom admin's locked auto recording setting overrides the "Record Zoom meetings" setting. {${SLUG}}`,
    `- A Zoom admin's locked auto recording setting overrides the Record Zoom meetings setting. {${SLUG}}`,
    `- Owners and admins can turn on "Record Zoom meetings" in "Settings" > "Meetings" > "Recording". {${SLUG}}`,
    `- Owners can turn on "Record Zoom meetings" only for future bookings. {${SLUG}}`,
  ];
  const right = [
    `- "Record Zoom meetings" is only on workspaces where it has been turned on; a Zoom admin's locked auto recording setting overrides it. {${SLUG}}`,
    `- Cloud recording needs a paid Zoom plan. {${SLUG}}`,
    `- With the "Zoom" meeting link type, your own Zoom recording settings don't apply (they apply only with a personal link). {${SLUG}}`,
    `- Up to 5 calendar accounts can be connected. {${SLUG}}`,
    `- Hosts can record Zoom meetings by clicking "Record" in Zoom. {${SLUG}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }).refused,
    wrong
  );
});

test("the correction's note and checks go into ai-sdr/setup's cache key, so the next run redoes it", () => {
  const [key] = correctionKeyInputs(SLUG);
  assert.ok(key.includes("only on workspaces where it has been turned on"));
  assert.ok(key.includes("Record Zoom meetings"));
});
