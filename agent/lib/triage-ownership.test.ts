import assert from "node:assert/strict";
import { test } from "node:test";
import { type Ownership, ownershipRoute } from "./triage-ownership.js";

const ownership: Ownership = {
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
    ownershipRoute({ ...ownership, path: "Feature Request" }, ["Feature"])
      .removeLabels,
    ["Improvement"]
  );
  assert.deepEqual(
    ownershipRoute({ ...ownership, dropsFeature: true }, ["Bug"]).removeLabels,
    ["Feature", "Improvement"]
  );
  assert.equal(
    "removeLabels" in ownershipRoute(ownership, ["Customer reported"]),
    false
  );
});
