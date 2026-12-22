import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  approvalFor,
  FOREMAN_LINEAR_TOOLS,
} from "../../../.github/executor/apps/linear-foreman/policy.js";
import { LINEAR_ISSUE_UPDATE_PATH, LINEAR_TICKET_PATH } from "./dispatch.js";

const tool = (path: string) => path.slice("linear-foreman.".length);

test("Foreman's Linear writes and reads are allowed under the new names", () => {
  for (const name of [
    tool(LINEAR_TICKET_PATH),
    tool(LINEAR_ISSUE_UPDATE_PATH),
    "ListIssues",
    "RetrieveEntities",
    "QueryIssueActivity",
    "PostComment",
    "CreateDocument",
  ]) {
    assert.equal(approvalFor(name), undefined, name);
  }
});

test("merges, deletes of issues and documents, and unknown tools are denied", () => {
  for (const name of [
    "MergePullRequest",
    "EnablePullRequestAutoMerge",
    "DeleteIssue",
    "DeleteProject",
    "DeleteDocument",
    "BulkUpdateIssue",
    "UpdateTeam",
    "save_issue",
    "a_tool_linear_adds_later",
  ]) {
    assert.equal(approvalFor(name)?.(), "denied", name);
  }
});

test("every linear-foreman tool a manifest lists is allowed", () => {
  for (const name of ["", "support-", "widget-"]) {
    const manifest = JSON.parse(
      readFileSync(
        new URL(
          `../../../.github/executor/${name}toolkit-manifest.json`,
          import.meta.url
        ),
        "utf8"
      )
    ) as { toolkit: { paths: string[] } };
    for (const path of manifest.toolkit.paths) {
      if (path.startsWith("linear-foreman.")) {
        assert.ok(
          FOREMAN_LINEAR_TOOLS.has(tool(path)),
          `${name}manifest: ${path}`
        );
      }
    }
  }
});
