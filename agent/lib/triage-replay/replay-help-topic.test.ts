import assert from "node:assert/strict";
import { it } from "node:test";
import { ctx, outputOf, replayProcess } from "./fixtures.js";

process.env.LINEAR_CONNECTOR ??= "linear/test";

const { default: tool } = await import("../../tools/route_ticket.js");
const { criticRounds, triageDecisions } = await import("../triage-log.js");

const NOT_COUNTED = /helpTopic was not counted: only a how-to/u;
const helpTopic = {
  area: "account" as const,
  question: "how to add a teammate",
};

const route = async (
  state: string
): Promise<{ helpGap?: string; routed: boolean; warnings?: string[] }> => {
  assert.ok(tool.execute);
  return (await outputOf(
    tool.execute({ helpTopic, issue: "ENG-100", state }, {
      ...ctx,
      getToken: () =>
        Promise.reject(new Error("A replay must not read live Linear")),
    } as unknown as Parameters<NonNullable<typeof tool.execute>>[1])
  )) as { helpGap?: string; routed: boolean; warnings?: string[] };
};

it("route_ticket checks helpTopic against the ticket's recorded decision and the state it routed to (ENG-23845)", async (t) => {
  await replayProcess(t);
  t.mock.method(criticRounds, "get", () => ({}));
  const decided = (classification: string) =>
    t.mock.method(triageDecisions, "get", () => ({
      "ENG-100": {
        classification,
        issue: "ENG-100",
        outcome: "route",
        path: null,
      },
    }));

  decided("Bug");
  const bug = await route("Canceled");
  assert.equal(bug.routed, true);
  assert.equal(bug.helpGap, undefined);
  assert.ok(bug.warnings?.some((w) => NOT_COUNTED.test(w)));

  decided("User Error");
  const open = await route("Todo");
  assert.equal(open.routed, true);
  assert.ok(open.warnings?.some((w) => NOT_COUNTED.test(w)));

  const closed = await route("Canceled");
  assert.equal(closed.routed, true);
  assert.equal(
    closed.warnings?.some((w) => NOT_COUNTED.test(w)) ?? false,
    false
  );
});
