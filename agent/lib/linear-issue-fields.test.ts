import assert from "node:assert/strict";
import { test } from "node:test";
import { fieldsToFix } from "./linear-issue-fields.js";

const sent = {
  assigneeId: "aaron",
  labelIds: ["chore"],
  priority: 3,
  projectId: "widget",
  stateId: "todo",
};
const saved = {
  assignee: { id: "aaron" },
  labels: { nodes: [{ id: "chore" }] },
  priority: 3,
  project: { id: "widget" },
  state: { id: "todo" },
};

test("a ticket Linear saved as sent needs nothing written again", () => {
  assert.equal(fieldsToFix(sent, saved), null);
});

test("every field Linear dropped is written again, and labels are only added", () => {
  assert.deepEqual(
    fieldsToFix(sent, {
      assignee: null,
      labels: { nodes: [{ id: "fixy" }] },
      priority: 0,
      project: null,
      state: { id: "triage" },
    }),
    {
      addedLabelIds: ["chore"],
      assigneeId: "aaron",
      priority: 3,
      projectId: "widget",
      stateId: "todo",
    }
  );
});
