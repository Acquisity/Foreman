import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import {
  failedChecks,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";
import { REVIEW_CORRECTIONS } from "./widget-guide-review-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const MERGE = "crm/merging-records";
const PHONE = "crm/phone-numbers";
const FIRST = "cold-email-agent/getting-started/your-first-campaign";
const ONBOARDING = "onboarding";
const AGENT = "cold-email-agent/campaigns/managing-campaigns/ai-agent";
const MINE = "crm/conversations-mine";
const LOCAL =
  "cold-email-agent/faq/lead-search/why-did-my-local-search-find-fewer-businesses-than-the-preview";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");
const claims = (slug: string, text: string) =>
  failedChecks(slug, text).filter((c) => c.kind === "claim");

test("each article has at most one correction, so none silently replaces another", () => {
  // corrections are looked up by slug in a Map: a second entry wins outright.
  const slugs = GUIDE_CORRECTIONS.flatMap((c) => c.slugs);
  assert.deepEqual(
    slugs.filter((slug, i) => slugs.indexOf(slug) !== i),
    []
  );
});

// Main's guide at 37e81f4e (Acquisity 99d1a7abf50a) still says these two
// wrong things; every other section these corrections cover passes their
// rejects, so a regeneration isn't stopped by a too-strict check (ENG-21344).
test("main's sections pass these corrections' rejects, except the two still wrong", () => {
  const sections = splitGuideSections(PRODUCT_GUIDE);
  const failing = REVIEW_CORRECTIONS.flatMap((c) => c.slugs).filter(
    (slug) => claims(slug, sections.get(slug) ?? "").length
  );
  assert.deepEqual(failing, [FIRST, ONBOARDING]);
});

// Wrong lines are Foreman#518's (ENG-23227) or main's at 37e81f4e. Right lines
// are written to the Help Centre at Acquisity 56eae6f2dd9.
test("the wrong section lines from Foreman#518's reviews are refused", () => {
  const wrong: [string, string][] = [
    [
      FIRST,
      "- Leads: CSV (name, email, industry) or described people, minimum 100.",
    ],
    [
      FIRST,
      "- Leads: CSV (name, email, industry) or described people, min 100",
    ],
    [ONBOARDING, "- Creates no campaign or CRM data."],
    [ONBOARDING, "- No campaign or CRM data is created."],
    [
      AGENT,
      '- Plans for unanswered questions run after 24 hours only in "Autopilot".',
    ],
    [AGENT, "- New rules are followed only by the Cold Email Agent."],
    [MINE, '- The "Unassigned" view is for admins.'],
    [LOCAL, "- Catch-all emails: kept, 2 credits each."],
  ];
  for (const [slug, line] of wrong) {
    assert.notDeepEqual(claims(slug, section(slug, line)), [], line);
  }
});

test("the Help Centre's own lines for these articles pass", () => {
  const right: [string, string][] = [
    [
      FIRST,
      "- Leads: a CSV (name, email, industry; free, no minimum) or described people (at least 100).",
    ],
    [
      ONBOARDING,
      "- Onboarding does not create a cold email campaign, CRM contacts or client workspace data.",
    ],
    [
      AGENT,
      '- If nobody answers within 24 hours, the agent goes ahead only in "Autopilot" and only when that kind of change is set to "Run automatically".',
    ],
    [
      AGENT,
      '- A new rule is followed only by the Cold Email Agent by default, until you change "Who follows it".',
    ],
    [
      MINE,
      '- Owners, admins and anyone else who can see every conversation also get "Unassigned".',
    ],
    [
      LOCAL,
      '- Catch-all emails are kept aside for free; once "Send to catch-all emails" is on, each costs 2 credits when added.',
    ],
    [
      LOCAL,
      "- Catch-all emails are kept aside for free and cost 2 credits each once added.",
    ],
  ];
  for (const [slug, line] of right) {
    assert.deepEqual(claims(slug, section(slug, line)), [], line);
  }
});

test("a section missing a dropped label is asked for again", () => {
  assert.notDeepEqual(
    sectionProblems(
      PHONE,
      section(
        PHONE,
        '- Owners/admins: "Request number": "Phone line" or "iMessage line".'
      )
    ),
    []
  );
  assert.deepEqual(
    sectionProblems(
      PHONE,
      section(
        PHONE,
        '- Owners/admins: "Request number": "Phone line" or "iMessage line" (only in the full phone bundle).'
      )
    ),
    []
  );
});

test("summary lines that drop a condition are refused, and the full ones kept", () => {
  const { kept, refused } = refuseSummaryLines({
    cannot: [
      `- "Merge all" leaves in the list pairs with two different real names or different owners. {${MERGE}}`,
      `- "Merge all" leaves in the list other pairs with two different real names or different owners. {${MERGE}}`,
    ],
    who: [
      `- Owners and admins can use "Request number" to get a phone line or iMessage line. {${PHONE}}`,
      `- Owners and admins can request an iMessage line, only in the full phone bundle. {${PHONE}}`,
    ],
  });
  assert.equal(refused.length, 2);
  assert.deepEqual(kept, {
    cannot: [
      `- "Merge all" leaves in the list other pairs with two different real names or different owners. {${MERGE}}`,
    ],
    who: [
      `- Owners and admins can request an iMessage line, only in the full phone bundle. {${PHONE}}`,
    ],
  });
});
