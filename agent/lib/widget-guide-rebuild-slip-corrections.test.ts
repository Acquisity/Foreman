import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import {
  failedChecks,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

// Wrong lines are main's at b0e952ef (Foreman#518 from Acquisity 2cbd7fee8a01),
// listed in ENG-24348's review comments. Right lines follow the Help Centre at
// that commit (ENG-24353).
const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");
const claims = (slug: string, text: string) =>
  failedChecks(slug, text).filter((c) => c.kind === "claim");
const mainSection = (slug: string) =>
  splitGuideSections(PRODUCT_GUIDE).get(slug) ?? "";

const BILLING = "workspace-settings/billing";
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const CEA_BILLING = "cold-email-agent/settings/billing";
const MY_DAY = "crm/my-day";
const CONSULTANT = "ai-consultant";
const LEAD_LIMIT =
  "workspace-settings/faq/billing-subscriptions/is-there-a-limit-on-how-many-leads-i-can-upload-or-store";
const HEALTHY = "crm/keeping-your-numbers-healthy";
const TOTALS = "dashboard/faq/why-dont-dashboard-and-per-campaign-totals-match";
const TAKE_OVER = "crm/faq/why-does-the-power-dialer-show-take-over-here";
const AUTOMATIONS = "ai-consultant/acquisity-agent/automations";
const MESSAGING = "workspace-settings/messaging";

const CASES: { right: string[]; slug: string; wrong: string[] }[] = [
  {
    right: ['- "Open" invoices are unpaid: nothing was collected.'],
    slug: BILLING,
    wrong: [
      'What Acquisity cannot do: "Open" does not mean charged; "Open" invoices are unpaid, nothing collected.',
    ],
  },
  {
    right: [
      "- It always asks, on any preset, before a guest meeting or a bug report.",
    ],
    slug: PERMISSIONS,
    wrong: [
      "- What Acquisity cannot do: skip asking, on any preset, before a guest meeting or a bug report.",
    ],
  },
  {
    right: [
      "- Unused time isn't credited: a domain sends until its renewal date.",
    ],
    slug: CEA_BILLING,
    wrong: [
      "- What Acquisity cannot do: credit unused time (domain sends until renewal date; part-month inbox charged in full), or pause all billing with one toggle.",
    ],
  },
  {
    right: [
      '- Outcome names are shared by the whole workspace. Which ones a calling list shows, their order and what follows each are set per team in "Settings" > "Calling".',
    ],
    slug: MY_DAY,
    wrong: [
      '- Outcomes are set per team in "Settings" > "Calling". Owners and admins manage them in "Settings" > "Records & fields".',
    ],
  },
  {
    right: [
      '- With the Cold Email Agent, it also reads who you sell to, what you sell and your website from "Acquisity Brain".',
    ],
    slug: CONSULTANT,
    wrong: [
      '- Chat for growth strategy. Answers from training knowledge, your chat input and "Acquisity Brain" (who you sell to, what you sell, website).',
    ],
  },
  {
    right: [
      '- Errors: "File too large" (100MB, 20,000 rows).',
      "- Each campaign CSV upload is limited to 100MB and 20,000 rows.",
    ],
    slug: LEAD_LIMIT,
    wrong: ["- File uploads are limited to 100MB and 20,000 rows."],
  },
  {
    right: [
      '- Only owners and admins can open "Phone & dialling"; a rep asks one of them to check a number\'s health word.',
      "- Only owners and admins see and change numbers.",
    ],
    slug: HEALTHY,
    wrong: [
      '- Owners/admins only. "Watch": half daily calls.',
      "- Keeping Your Numbers Healthy is for owners and admins only.",
    ],
  },
  {
    right: [
      '- Fix: pick "All time", compare with "Cold Email" > "Campaigns". Small differences can still happen.',
    ],
    slug: TOTALS,
    wrong: [
      '- Home totals and per-campaign totals can still differ slightly ("Small gaps can remain").',
    ],
  },
  {
    right: [
      'Opening it in a second tab doesn\'t stop the first. Click "Resume session" in the tab to keep; the other tab stops.',
    ],
    slug: TAKE_OVER,
    wrong: [],
  },
  {
    right: [
      '- Runs as the publisher on a schedule or trigger; pressing "Run" runs it as you.',
    ],
    slug: AUTOMATIONS,
    wrong: ["- Runs as the publisher."],
  },
  {
    right: [
      '- "Duplicate" and "Share with team" show only when the workspace has personal templates.',
    ],
    slug: MESSAGING,
    wrong: [
      '- "⋯": "Edit", "Duplicate" (any template), "Delete". Duplicate and share need personal templates.',
    ],
  },
];

test("each ENG-24353 slip is refused and its Help Centre wording passes", () => {
  for (const { right, slug, wrong } of CASES) {
    for (const line of wrong) {
      assert.notDeepEqual(claims(slug, section(slug, line)), [], line);
    }
    assert.deepEqual(claims(slug, section(slug, ...right)), [], slug);
  }
});

// Main's lead limit, totals and Take over sections are right; only their summary lines
// drop the scope or quote a label the page doesn't have.
test("main's guide still carries the slips these checks refuse", () => {
  for (const slug of [
    BILLING,
    PERMISSIONS,
    CEA_BILLING,
    MY_DAY,
    CONSULTANT,
    HEALTHY,
    AUTOMATIONS,
    MESSAGING,
  ]) {
    assert.notDeepEqual(claims(slug, mainSection(slug)), [], slug);
  }
});

test("summary lines that drop the template or agent scope are refused", () => {
  const wrong = [
    `- Email attachments are limited to 20 files and 20 MB in total. {${MESSAGING}}`,
    `- No email templates can be added past 1,000. {${MESSAGING}}`,
    `- File uploads are limited to 100MB and 20,000 rows. {${LEAD_LIMIT}}`,
    `- Only one tab runs your Power Dialer; the other tab stops. {${TAKE_OVER}}`,
    `- Keeping Your Numbers Healthy is for owners and admins only. {${HEALTHY}}`,
    `- Home totals and per-campaign totals can still differ slightly even after you select "All time" ("Small gaps can remain"). {${TOTALS}}`,
  ];
  const right = [
    `- Email template attachments are limited to 20 files and 20 MB in total. {${MESSAGING}}`,
    `- An agent can't add an email template once the workspace has 1,000. {${MESSAGING}}`,
    `- No agent-added email templates are added past 1,000 email templates. {${MESSAGING}}`,
    `- Campaign CSV uploads are limited to 100MB and 20,000 rows. {${LEAD_LIMIT}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    {
      kept: { cannot: right, who: [] },
      refused: wrong,
    }
  );
});
