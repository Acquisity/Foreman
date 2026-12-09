import assert from "node:assert/strict";
import { test } from "node:test";
import { SupportRefusal } from "./errors.js";
import { assertTriageOutputs } from "./triage-completion.js";

/** Completion for feature requests and repeats left for grouping (ENG-15932, ENG-17138). */

const report = {
  assignee: "Area Owner",
  documents: [{ id: "document-1", title: "Triage investigation" }],
  id: "ENG-13629",
  labels: ["intercom-sourced", "Customer reported", "Bug"],
  parentId: "ENG-13136",
  priority: { value: 2 },
  project: "Core Platform",
  status: "Todo",
};
const document = {
  content: `# Triage investigation\n**Classification**: Bug\n**Review**: Approved 2026-09-10T12:00:00Z at ${"a".repeat(40)}`,
  url: "https://linear.app/acquisity/document/investigation-1",
};
const comments = [
  {
    body: `The failure is routed. [Triage investigation](${document.url})`,
    id: "comment-1",
  },
];

const CLOSED_UNSEEN =
  /A Feature Request never closes in triage\. Route it to Backlog for James/u;

test("completion accepts a Feature Request waiting in Backlog and refuses one closed in any state, whatever its labels (ENG-15932, ENG-23988)", () => {
  const waiting = {
    ...report,
    assignee: "James Keeble",
    labels: ["intercom-sourced", "Customer reported", "Feature"],
    parentId: null,
    project: null,
    status: "Backlog",
  };
  const content = {
    ...document,
    content:
      "# Triage investigation\n**Classification**: Feature Request\n**Handling path**: Feature Request\n**Review**: Not required",
  };
  assert.doesNotThrow(() => assertTriageOutputs(waiting, content, comments));
  for (const status of ["Canceled", "Done", "Duplicate"]) {
    assert.throws(
      () =>
        assertTriageOutputs(
          {
            ...waiting,
            assignee: null,
            relations: status === "Duplicate" ? { duplicateOf: "ENG-9" } : null,
            status,
          },
          content,
          comments
        ),
      (error: unknown) =>
        error instanceof SupportRefusal && CLOSED_UNSEEN.test(error.message),
      status
    );
  }
  assert.throws(
    () =>
      assertTriageOutputs(
        {
          ...waiting,
          labels: waiting.labels.filter((label) => label !== "Feature"),
        },
        content,
        comments
      ),
    SupportRefusal
  );
});

test("completion accepts a repeat report left open in Backlog (C6)", () => {
  for (const classification of ["User Error", "Bug"]) {
    const grouped = {
      ...report,
      assignee: "Aaron Fraga",
      labels: [
        "intercom-sourced",
        "Customer reported",
        ...(classification === "Bug" ? ["Bug"] : []),
      ],
      parentId: null,
      project: null,
      status: "Backlog",
    };
    const content = {
      ...document,
      content: `# Triage investigation\n**Classification**: ${classification}\n**Handling path**: Duplicate\n**Review**: Approved 2026-09-10T12:00:00Z at ${"a".repeat(40)}`,
    };
    assert.doesNotThrow(
      () => assertTriageOutputs(grouped, content, comments),
      classification
    );
  }
});
