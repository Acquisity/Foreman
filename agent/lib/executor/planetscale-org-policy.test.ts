import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { asksPerson } from "../../../.github/executor/apps/planetscale/policy.js";
import {
  FOREMAN_READ_TOOLS,
  routeAccounts,
} from "../../../.github/executor/apps/planetscale-org/policy.js";

const shared = { id: "acc_shared", scope: "app" };
const writes = [
  "execute_write_query",
  "update_payment_method",
  "update_billing_email",
  "a_tool_planetscale_adds_later",
];

test("the shared account reaches Foreman's reads and nothing else", () => {
  const route = routeAccounts([shared], []);
  assert.deepEqual(route.accounts, [shared]);
  assert.equal(route.allowed(shared, "execute_read_query"), true);
  for (const tool of writes) {
    assert.equal(route.allowed(shared, tool), false, tool);
  }
});

test("a caller's own link of the shared key wins and keeps writes", () => {
  const own = { id: "acc_shared", scope: "user" };
  const route = routeAccounts([shared], [own]);
  assert.deepEqual(route.accounts, [own]);
  assert.equal(route.allowed(own, "execute_write_query"), true);
});

test("another own account leaves the shared account restricted", () => {
  const own = { id: "acc_own", scope: "user" };
  const route = routeAccounts([shared], [own]);
  assert.deepEqual(route.accounts, [own, shared]);
  assert.equal(route.allowed(own, "execute_write_query"), true);
  assert.equal(route.allowed(shared, "execute_write_query"), false);
});

test("every planetscale-org tool a manifest lists is allowed", () => {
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
      if (path.startsWith("planetscale-org.")) {
        const tool = path.slice("planetscale-org.".length);
        assert.ok(FOREMAN_READ_TOOLS.has(tool), `${name}manifest: ${tool}`);
      }
    }
  }
});

test("the everyone app asks a person unless a tool is marked read-only", () => {
  assert.equal(asksPerson({ readOnlyHint: true }), false);
  assert.equal(asksPerson({ readOnlyHint: false }), true);
  assert.equal(asksPerson({}), true);
  assert.equal(asksPerson(undefined), true);
});
