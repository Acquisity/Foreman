import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionAuthContext } from "eve/context";
import { sandboxSessionOptions } from "../sandbox.js";
import { sessionLane } from "./session-lane.js";
import { isUnattended } from "./trust.js";
import { verifiedWidgetContext } from "./widget.fixture.js";
import {
  isWidgetSupport,
  requireWidgetContext,
  WIDGET_SUPPORT_ISSUER,
  widgetAuth,
  widgetContext,
} from "./widget-scope.js";

const EXCLUDED_TOOLS =
  /widget_provider|find_function_runs|find_help_article|read_(autumn|stripe)_billing|planetscale_execute_read_query/;
const NO_CUSTOMER_TEXT = /never address the customer/;
const NO_SCOPE = /no valid verified scope/;

test("stamps the verified scope, unattended, under the widget issuer", () => {
  const auth = widgetAuth(verifiedWidgetContext);
  assert.equal(auth.issuer, WIDGET_SUPPORT_ISSUER);
  assert.equal(auth.principalId, verifiedWidgetContext.userId);
  assert.equal(isUnattended(auth), true);
  assert.deepEqual(widgetContext(auth), verifiedWidgetContext);
  assert.deepEqual(requireWidgetContext(auth), verifiedWidgetContext);
});

test("a widget session is recognized as widget support", () => {
  assert.equal(isWidgetSupport(widgetAuth(verifiedWidgetContext)), true);
});

test("the widget lane keeps Executor helpers and strips repository and sandbox network", () => {
  const auth = widgetAuth(verifiedWidgetContext);
  const lane = sessionLane(auth);
  assert.equal(lane.broadExecutor, false);
  assert.equal(lane.customer, true);
  assert.equal(lane.repository, false);
  assert.doesNotMatch(lane.discovery, EXCLUDED_TOOLS);
  assert.match(lane.instructions ?? "", NO_CUSTOMER_TEXT);
  assert.deepEqual(sandboxSessionOptions(auth), {
    keepLastSnapshots: { count: 1 },
    networkPolicy: "deny-all",
    snapshotExpiration: 604_800_000,
  });
});

test("a malformed widget issuer stays in the lane but has no usable scope", () => {
  const forged = {
    ...widgetAuth(verifiedWidgetContext),
    attributes: { ...verifiedWidgetContext, organizationId: "not-a-workspace" },
  } satisfies SessionAuthContext;
  assert.equal(isWidgetSupport(forged), true);
  assert.equal(widgetContext(forged), null);
  assert.throws(() => requireWidgetContext(forged));
  assert.match(sessionLane(forged).instructions ?? "", NO_SCOPE);
});
