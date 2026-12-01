import assert from "node:assert/strict";
import { test } from "node:test";
import { composerInput } from "./widget-egress.js";
import type { WidgetFindings } from "./widget-findings.js";
import {
  filedTicketResult,
  laterTicket,
  withFiledTicket,
} from "./widget-ticket-result.js";

const URL = "https://linear.app/acquisity/issue/ENG-22/x";
const findings = (needsHuman: boolean): WidgetFindings =>
  ({
    confidence: "high",
    facts: [],
    needsHuman,
    recommendation: "r",
    report: "x",
  }) as unknown as WidgetFindings;

test("a filed feature request reaches the composer as one, and keeps the person handoff for the rest of the turn", () => {
  const ticket = filedTicketResult({
    kind: "tool-result",
    output: {
      existing: false,
      feature: true,
      identifier: "ENG-22",
      refund: false,
      url: URL,
    },
    toolName: "widget_file_ticket",
  });
  assert.deepEqual(ticket, { feature: true, id: "ENG-22", url: URL });
  const joined = withFiledTicket(ticket, findings(true));
  assert.equal(joined?.needsHuman, true);
  assert.deepEqual(joined?.ticket, {
    featureRequest: true,
    id: "ENG-22",
    url: URL,
  });
  const input = composerInput(joined as WidgetFindings);
  assert.equal(input.featureRequest, true);
  assert.equal(input.ticketFiled, true);
  // A refund is still the handoff to billing; a case carries no feature flag.
  assert.equal(
    withFiledTicket({ id: "ENG-22", refund: true, url: URL }, findings(true))
      ?.needsHuman,
    false
  );
  assert.equal(
    composerInput(
      withFiledTicket(
        { id: "ENG-22", url: URL },
        findings(false)
      ) as WidgetFindings
    ).featureRequest,
    undefined
  );
});

test("a feature request filed after a case or refund in the same turn never takes its place", () => {
  const bug = { id: "ENG-20", url: URL };
  const feature = { feature: true as const, id: "ENG-22", url: URL };
  assert.equal(laterTicket(bug, feature), bug);
  assert.equal(laterTicket(feature, bug), bug);
  assert.equal(laterTicket(null, feature), feature);
  assert.equal(laterTicket(bug, null), bug);
});
