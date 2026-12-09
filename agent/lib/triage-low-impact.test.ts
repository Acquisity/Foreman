import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveTriage } from "./jev-decisions.js";
import { bugAnswers, pick, triageInput } from "./triage-fixtures.js";

const lowImpact = (classification: string) =>
  resolveTriage(
    triageInput(),
    bugAnswers({
      area: pick("ai_sdr"),
      classification: pick(classification),
      path: pick("Backlog/low-impact"),
    })
  );

test("a low-impact ticket closes Canceled with nobody left on it (ENG-23889)", () => {
  for (const classification of ["bug", "user_error", "platform_limitation"]) {
    const decision = lowImpact(classification);
    assert.ok(decision.outcome === "route", classification);
    assert.equal(decision.path, "Backlog/low-impact", classification);
    assert.equal(decision.route.state, "Canceled", classification);
    assert.equal(decision.route.assignee, undefined, classification);
  }
});

test("an unapproved feature request judged low impact still waits in Backlog for approval", () => {
  const decision = lowImpact("feature_request");
  assert.ok(decision.outcome === "route");
  assert.equal(decision.path, "Feature Request");
  assert.equal(decision.route.state, "Backlog");
  assert.equal(decision.route.assignee, "James Keeble");
  assert.ok(decision.route.addLabels.includes("Needs approval"));
});
