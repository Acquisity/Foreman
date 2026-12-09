import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveTriage } from "./jev-decisions.js";
import { routesFeatureRequest } from "./route-grouping.js";
import { bugAnswers, pick, triageInput } from "./triage-fixtures.js";

/** ENG's labels after the 9 Dec 2026 clean-up, read from Linear (ENG-23988). */
const ENG_LABELS = new Set([
  "Bug",
  "Chore",
  "Design",
  "Feature",
  "Improvement",
  "Performance",
  "Refactor",
  "Savings",
  "Security",
]);

const routeOf = (decision: ReturnType<typeof resolveTriage>) => {
  assert.ok(decision.outcome === "route");
  return decision.route;
};

test("a Bug routes with only labels ENG has (ENG-23988)", () => {
  const route = routeOf(resolveTriage(triageInput(), bugAnswers()));
  assert.deepEqual(route.addLabels, ["Bug"]);
});

test("a feature request routes with only labels ENG has and waits in Backlog with James (ENG-23988)", () => {
  const route = routeOf(
    resolveTriage(
      triageInput(),
      bugAnswers({ classification: pick("feature_request") })
    )
  );
  assert.deepEqual(route.addLabels, ["Feature"]);
  assert.deepEqual(route.removeLabels, ["Improvement"]);
  assert.equal(route.state, "Backlog");
  assert.equal(route.assignee, "James Keeble");
});

test("an engineer's own Feature ticket is triaged on its evidence, not held as a customer request (ENG-23988)", () => {
  const decision = resolveTriage(
    { ...triageInput(), ticketLabels: ["Feature"] },
    bugAnswers({ classification: pick("user_error") })
  );
  const route = routeOf(decision);
  assert.ok(decision.outcome === "route");
  assert.equal(decision.classification, "User Error");
  for (const name of route.addLabels) {
    assert.ok(ENG_LABELS.has(name), name);
  }
});

test("retriage keeps a ticket an earlier triage recorded as a Feature Request open, even on a clear explanation", () => {
  const decision = resolveTriage(
    { ...triageInput(), priorClassification: "Feature Request" },
    bugAnswers({
      classification: pick("platform_limitation", 0.95),
      path: pick("Platform Limitation"),
    })
  );
  const route = routeOf(decision);
  assert.ok(decision.outcome === "route");
  assert.equal(decision.classification, "Feature Request");
  assert.equal(route.state, "Backlog");
  assert.equal(route.assignee, "James Keeble");
});

test("an undecided triage route is a feature request only when it adds Feature itself; an untriaged ticket never is", () => {
  assert.equal(routesFeatureRequest(null, { addLabels: ["feature"] }), true);
  assert.equal(routesFeatureRequest(null, {}), false);
  assert.equal(routesFeatureRequest(null, { addLabels: ["Bug"] }), false);
  assert.equal(
    routesFeatureRequest(undefined, { addLabels: ["Feature"] }),
    false
  );
  assert.equal(routesFeatureRequest("Bug", { addLabels: ["Feature"] }), false);
  assert.equal(routesFeatureRequest("Feature Request", {}), true);
});
