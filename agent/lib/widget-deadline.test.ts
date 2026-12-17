import assert from "node:assert/strict";
import { test } from "node:test";
import { untilAborted, within } from "./widget-deadline.js";

const FINISH = /finish deadline/u;

test("a step that never settles is cut off when its deadline passes", async () => {
  const never = new Promise<string>(() => undefined);
  const started = Date.now();
  await assert.rejects(untilAborted(never, within(50)), {
    name: "TimeoutError",
  });
  assert.ok(Date.now() - started < 1000);
});

test("a run's finish deadline cuts a step short, and a step that settles first is returned", async () => {
  const finish = new AbortController();
  const pending = untilAborted(
    new Promise<string>(() => undefined),
    within(60_000, finish.signal)
  );
  finish.abort(new Error("finish deadline"));
  await assert.rejects(pending, FINISH);
  assert.equal(await untilAborted(Promise.resolve("kb"), within(60_000)), "kb");
  await assert.rejects(
    untilAborted(Promise.resolve("kb"), finish.signal),
    FINISH
  );
});
