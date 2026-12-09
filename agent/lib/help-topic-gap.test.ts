import assert from "node:assert/strict";
import { test } from "node:test";
import { fileHelpTopic } from "./help-topic-gap.js";
import { fileCapabilityGap } from "./widget-capability-gaps.js";
import { fakeLinear } from "./widget-capability-gaps-fixtures.js";

const COUNT_THREE = /^- Conversations: 3$/mu;
const FOUND_BY_TRIAGE =
  /^- Found by: Foreman's triage, from a how-to question it closed as user error$/mu;
const RERUNS_CONVERSATIONS = /reruns the check/u;
const { signal } = new AbortController();

test("three how-to tickets triage closed on one topic leave one Docs gap counted 3, with no master", async () => {
  const linear = fakeLinear();
  const file: typeof fileCapabilityGap = (filed, seen, abort, _request, team) =>
    fileCapabilityGap(filed, seen, abort, linear.request as never, team);
  const topic = {
    area: "campaigns" as const,
    question: "How to change the booking link in emails",
  };
  const results: { helpGap?: string }[] = [];
  const warnings: string[] = [];
  for (const identifier of ["ENG-101", "ENG-102", "ENG-103"]) {
    results.push(
      // biome-ignore lint/performance/noAwaitInLoops: each ticket counts on the one the first filed.
      await fileHelpTopic(
        topic,
        "User Error",
        { identifier, state: "Canceled", warnings },
        "session-1",
        signal,
        file
      )
    );
  }
  assert.deepEqual(results, [
    { helpGap: "ENG-1" },
    { helpGap: "ENG-1" },
    { helpGap: "ENG-1" },
  ]);
  assert.deepEqual(warnings, []);
  assert.deepEqual(
    linear.calls
      .filter((c) => c.name === "CapabilityGapFind")
      .map((c) => c.variables.team),
    ["ENG", "ENG", "ENG"]
  );
  assert.equal(linear.issues.length, 1);
  const [issue] = linear.issues;
  const create = linear.calls.find((c) => c.name === "CapabilityGapCreate")
    ?.variables.input as Record<string, unknown>;
  assert.equal(
    create.title,
    "The Help Centre doesn't explain how to change the booking link in emails, for campaigns"
  );
  assert.equal(create.parentId, undefined);
  assert.deepEqual(issue?.labels, ["label-Improvement", "label-Docs Gap"]);
  assert.match(issue?.description ?? "", COUNT_THREE);
  assert.match(issue?.description ?? "", FOUND_BY_TRIAGE);
  assert.doesNotMatch(issue?.description ?? "", RERUNS_CONVERSATIONS);
  assert.deepEqual(
    issue?.comments.map((c) => c.body),
    [
      "Seen in closed ticket ENG-101 (Foreman run session-1).",
      "Seen in closed ticket ENG-102 (Foreman run session-1).",
      "Seen in closed ticket ENG-103 (Foreman run session-1).",
    ]
  );
});

test("a how-to topic counts only for a User Error the route closed, in general words", async () => {
  const linear = fakeLinear();
  const file: typeof fileCapabilityGap = (filed, seen, abort, _request, team) =>
    fileCapabilityGap(filed, seen, abort, linear.request as never, team);
  const counted = async (
    classification: string,
    state: string,
    question = "how to add a teammate"
  ) => {
    const routed = { identifier: "ENG-9", state, warnings: [] as string[] };
    const filed = await fileHelpTopic(
      { area: "account", question },
      classification,
      routed,
      "session-1",
      signal,
      file
    );
    return { ...filed, warned: routed.warnings.length };
  };
  const untouched = { identifier: "ENG-9", warnings: [] as string[] };
  assert.deepEqual(
    await fileHelpTopic(undefined, "User Error", untouched, "s", signal, file),
    {}
  );
  assert.deepEqual(untouched.warnings, []);
  assert.deepEqual(await counted("Bug", "Canceled"), { warned: 1 });
  assert.deepEqual(await counted("User Error", "Backlog"), { warned: 1 });
  assert.deepEqual(await counted("User Error", "Done", "how to invite Sam"), {
    warned: 1,
  });
  assert.equal(linear.issues.length, 0);
  assert.deepEqual(await counted("User Error", "Done"), {
    helpGap: "ENG-1",
    warned: 0,
  });
});

test("a SAN how-to counts on SAN, and a cancelled turn is rethrown rather than counted as a warning", async () => {
  const teams: unknown[] = [];
  const routed = {
    identifier: "SAN-7",
    state: "Canceled",
    warnings: [] as string[],
  };
  const topic = { area: "account" as const, question: "how to add a teammate" };
  await fileHelpTopic(
    topic,
    "User Error",
    routed,
    "s",
    signal,
    (_g, _s, _a, _r, team) => {
      teams.push(team);
      return Promise.resolve({ identifier: "SAN-1", outcome: "filed" });
    }
  );
  assert.deepEqual(teams, ["SAN"]);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    fileHelpTopic(topic, "User Error", routed, "s", controller.signal, () =>
      Promise.reject(new DOMException("aborted", "AbortError"))
    )
  );
  assert.deepEqual(routed.warnings, []);
});
