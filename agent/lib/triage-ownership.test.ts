import assert from "node:assert/strict";
import { test } from "node:test";
import { type Ownership, ownershipRoute } from "./triage-ownership.js";

const ownership: Ownership = {
  approval: "not-applicable",
  area: null,
  assignee: null,
  path: "Engineering Todo",
  releaseDeveloper: false,
};

test("a widget case triaged as a Bug or Feature Request drops its provisional Improvement label (ENG-23747)", () => {
  assert.deepEqual(ownershipRoute(ownership, ["Bug"]).removeLabels, [
    "Improvement",
  ]);
  assert.deepEqual(
    ownershipRoute({ ...ownership, approval: "needed" }, ["Feature Request"])
      .removeLabels,
    ["Improvement"]
  );
  assert.deepEqual(
    ownershipRoute({ ...ownership, dropsFeature: true }, ["Bug"]).removeLabels,
    ["Feature Request", "Needs approval", "Improvement"]
  );
  assert.equal(
    "removeLabels" in ownershipRoute(ownership, ["Customer reported"]),
    false
  );
});
