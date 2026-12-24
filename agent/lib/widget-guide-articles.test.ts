import assert from "node:assert/strict";
import { test } from "node:test";
import {
  guideNotes,
  ownSlugs,
  partsNote,
  sectionTitle,
  stripGuideMdx,
} from "./widget-guide-articles.js";
import { GATED_NOTE, OPT_IN_NOTE } from "./widget-guide-gates.js";

// Shaped like crm/deals.mdx at Acquisity b1b9662f4dcd (ENG-25041).
const DEALS = [
  "---",
  "title: Deals and Pipelines",
  "description: Track deals through your pipeline.",
  "---",
  "",
  "import { Callout } from 'fumadocs-ui/components/callout';",
  "",
  "Each deal has a **Notes** tab.",
  "",
  '<FeatureGate feature="crm_payments">',
  "Deals also have a **Payments** tab.",
  "</FeatureGate>",
  "",
  '<FeatureGate feature="acquisity_agent">',
  "Ask the Agent about a deal.",
  "</FeatureGate>",
  "",
  '<FeatureGate feature="power_dialer">',
  "<QuestionList>",
  '<QuestionItem href="/docs/crm/faq" />',
  "</QuestionList>",
  "</FeatureGate>",
].join("\n");

test("a page's gated blocks become its parts, and the rest stays its text", () => {
  const page = stripGuideMdx(DEALS, "crm/deals", new Set(["crm_payments"]), {
    optIn: new Set(["crm_payments"]),
    titles: new Map([
      ["acquisity_agent", "Acquisity Agent"],
      ["crm_payments", "CRM Payments"],
      ["power_dialer", "Power Dialer"],
    ]),
    version: new Set(["acquisity_agent"]),
  });
  assert.equal(page.title, "Deals and Pipelines");
  assert.equal(page.optIn, false);
  // The power_dialer block held only a question list, which the strip removes.
  assert.deepEqual(page.parts, ["crm/deals@crm_payments"]);
  assert.equal(
    page.body,
    [
      "Track deals through your pipeline.",
      "",
      "Each deal has a **Notes** tab.",
      "",
      "[GATED PART crm/deals@crm_payments]",
      "Deals also have a **Payments** tab.",
      "[END GATED PART crm/deals@crm_payments]",
      "",
      "Note: Only on workspaces with Acquisity Agent.",
      "Ask the Agent about a deal.",
      "(End of the part that is only on workspaces with Acquisity Agent.)",
    ].join("\n")
  );
});

test("only an article with parts is told how to write them, and each part gets its note", () => {
  const article = {
    file: "apps/web/content/docs/crm/deals.mdx",
    optIn: false,
    partNames: {},
    parts: ["crm/deals@crm_payments", "crm/deals@phone_calling"],
    partTitles: { "crm/deals@phone_calling": "From a Call" },
    section: "crm",
    slug: "crm/deals",
    text: "",
    title: "Deals and Pipelines",
  };
  assert.deepEqual(ownSlugs(article), [
    "crm/deals",
    "crm/deals@crm_payments",
    "crm/deals@phone_calling",
  ]);
  const note = partsNote(article);
  assert.ok(
    note.includes(
      '"### Deals and Pipelines {slug: crm/deals@crm_payments}", "### Deals and Pipelines {slug: crm/deals@phone_calling}"'
    )
  );
  const settings = {
    ...article,
    parts: ["cold-email-agent/settings@big_daddy_agent"],
    partTitles: {
      "cold-email-agent/settings@big_daddy_agent":
        "Preview a new email template",
    },
    slug: "cold-email-agent/settings",
    title: "Overview",
  };
  assert.equal(
    sectionTitle(settings, "cold-email-agent/settings@big_daddy_agent"),
    "Preview a new email template"
  );
  assert.equal(sectionTitle(settings, "cold-email-agent/settings"), "Overview");
  assert.ok(note.includes("never write that condition in the part's section"));
  assert.equal(partsNote({ ...article, parts: [] }), "");
  assert.deepEqual(
    [
      ...guideNotes(
        [article, { ...article, optIn: true, parts: [], slug: "crm/my-day" }],
        new Set(["crm_payments"])
      ),
    ],
    [
      ["crm/my-day", OPT_IN_NOTE],
      ["crm/deals@crm_payments", OPT_IN_NOTE],
      ["crm/deals@phone_calling", GATED_NOTE],
    ]
  );
});

// Shaped like cold-email-agent/settings/index.mdx at Acquisity 66af67b58989:
// the cold_email_engine part is three blocks, and a rule for workspaces
// without it names it by a heading in them (ENG-25667).
test("a part is named by every heading in its blocks and its feature's name", () => {
  const settings = [
    "---",
    "title: Overview",
    "---",
    "",
    '<FeatureGate feature="cold_email_engine">',
    "Changes in What goes in your emails wait for **Save changes** too.",
    "</FeatureGate>",
    "",
    "## Approvals",
    "",
    "On this version, the agent does not pause a campaign by itself.",
    "",
    '<FeatureGate feature="cold_email_engine">',
    "## Agent mode",
    "",
    "Pick how much the agent does by itself.",
    "",
    "### What goes in your emails",
    "",
    "How every email ends.",
    "</FeatureGate>",
    "",
    '<FeatureGate feature="cold_email_engine">',
    "Changes in **What goes in your emails** also wait for **Save changes**.",
    "</FeatureGate>",
  ].join("\n");
  const page = stripGuideMdx(settings, "cold-email-agent/settings", new Set(), {
    optIn: new Set(),
    titles: new Map([["cold_email_engine", "Cold Email Engine"]]),
    version: new Set(),
  });
  const part = "cold-email-agent/settings@cold_email_engine";
  assert.deepEqual(page.parts, [part]);
  assert.deepEqual(page.partTitles, { [part]: "Agent mode" });
  assert.deepEqual(page.partNames, {
    [part]: ["Agent mode", "What goes in your emails", "Cold Email Engine"],
  });
});
