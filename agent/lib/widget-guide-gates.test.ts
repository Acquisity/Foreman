import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OPT_IN_NOTE,
  pageIsOptIn,
  spellOutOptInGates,
} from "./widget-guide-gates.js";

const OPT_IN = new Set([
  "local_business_leads",
  "crm_payments",
  "parallel_dialer",
  "phone_calling",
]);

test("an opt-in section gate keeps its condition on exactly its own text", () => {
  // Shaped like crm/payments.mdx at Acquisity 2e4352eedb8f (ENG-20607).
  const mdx = [
    "Templates only: your admin chose templates.",
    '<FeatureGate feature="crm_payments">',
    "### From a Call",
    "Send a payment link while you're on a call.",
    "</FeatureGate>",
    "Click a lead's status to see its history.",
  ].join("\n");
  assert.equal(
    spellOutOptInGates(mdx, OPT_IN),
    [
      "Templates only: your admin chose templates.",
      "",
      "### From a Call",
      `Note: ${OPT_IN_NOTE}`,
      "Send a payment link while you're on a call.",
      "(End of the part that is only on workspaces where it has been turned on.)",
      "",
      "Click a lead's status to see its history.",
    ].join("\n")
  );
});

test("a gate that opens with a heading leaves the section before it ungated", () => {
  // Shaped like crm/sequences.mdx at Acquisity 51877a5e20c (ENG-24517).
  const mdx = [
    "### More than one start, and extra checks",
    "**Keep my changes** lets you save yours over theirs.",
    "",
    '<FeatureGate feature="phone_calling">',
    "",
    "## Texts and Call Tasks in Sequences",
    "",
    "With phone calling on, a sequence can also hold **Text** steps.",
    "",
    "</FeatureGate>",
  ].join("\n");
  assert.equal(
    spellOutOptInGates(mdx, OPT_IN),
    [
      "### More than one start, and extra checks",
      "**Keep my changes** lets you save yours over theirs.",
      "",
      "",
      "## Texts and Call Tasks in Sequences",
      `Note: ${OPT_IN_NOTE}`,
      "",
      "With phone calling on, a sequence can also hold **Text** steps.",
      "(End of the part that is only on workspaces where it has been turned on.)",
      "",
    ].join("\n")
  );
});

test("every section in a gate carries the note, not only the first", () => {
  // Shaped like crm/calling-and-texting.mdx at Acquisity 51877a5e20c (ENG-24517).
  const mdx = [
    '<FeatureGate feature="phone_calling">',
    "## Power Dialer",
    "Call a list one person after another.",
    "",
    "## Power Dialer Setup Check",
    "Check your number before you start.",
    "</FeatureGate>",
  ].join("\n");
  assert.equal(
    spellOutOptInGates(mdx, OPT_IN),
    [
      "",
      "## Power Dialer",
      `Note: ${OPT_IN_NOTE}`,
      "Call a list one person after another.",
      "",
      "## Power Dialer Setup Check",
      `Note: ${OPT_IN_NOTE}`,
      "Check your number before you start.",
      "(End of the part that is only on workspaces where it has been turned on.)",
      "",
    ].join("\n")
  );
});

test("an accordion's heading in a gate carries the note", () => {
  // crm/calling-a-list.mdx at Acquisity 51877a5e20c, after stripMdx turns the
  // accordion into a heading (ENG-24517).
  const out = spellOutOptInGates(
    '<FeatureGate feature="parallel_dialer">\n#### Someone Rang Me Back\n\n    Their name shows under **Missed callbacks**.\n  </FeatureGate>',
    OPT_IN
  );
  assert.ok(
    out.includes(
      `#### Someone Rang Me Back\nNote: ${OPT_IN_NOTE}\n\n    Their name`
    )
  );
  assert.ok(!out.startsWith("\nNote:"));
});

test("a not gate says its text is for workspaces without the feature", () => {
  const out = spellOutOptInGates(
    '<FeatureGate feature="local_business_leads" not>Ask support to turn it on.</FeatureGate>',
    OPT_IN
  );
  assert.ok(
    out.includes("Note: Only on workspaces where it has not been turned on.")
  );
  assert.ok(!out.includes(OPT_IN_NOTE));
  assert.equal(
    spellOutOptInGates(
      '<FeatureGate feature="local_business_leads" not>\n### Turning it on\nAsk support.\n</FeatureGate>',
      OPT_IN
    ),
    [
      "",
      "### Turning it on",
      "Note: Only on workspaces where it has not been turned on.",
      "Ask support.",
      "(End of the part that is only on workspaces where it has not been turned on.)",
      "",
    ].join("\n")
  );
});

test("a gate on a feature that is on by default is left for the MDX strip", () => {
  const gate =
    '<FeatureGate feature="cold_email_agent">Open Campaigns.</FeatureGate>';
  assert.equal(spellOutOptInGates(gate, OPT_IN), gate);
});

test("a page is opt-in only when its front matter names an opt-in feature", () => {
  assert.equal(
    pageIsOptIn("title: Local\nfeatures: [local_business_leads]", OPT_IN),
    true
  );
  assert.equal(
    pageIsOptIn("title: Leads\nfeatures: [cold_email_agent]", OPT_IN),
    false
  );
  assert.equal(pageIsOptIn("title: Overview", OPT_IN), false);
});
