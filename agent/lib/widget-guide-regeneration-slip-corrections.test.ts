import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionPath,
  failedChecks,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

// Wrong lines are Foreman#573's guide from Acquisity 5463268054d6, listed in
// ENG-24397. Right lines follow the Help Centre at that commit.
const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");
const claims = (slug: string, text: string) =>
  failedChecks(slug, text).filter((c) => c.kind === "claim");
const missing = (slug: string, text: string) =>
  failedChecks(slug, text).filter((c) => c.kind === "missing");

const CALLING = "crm/calling-and-texting";
const OWN_NUMBER = "crm/calling-from-your-own-number";
const PAUSING =
  "cold-email-agent/faq/campaigns/pausing-a-campaign-vs-pausing-my-subscription";
const BRAIN = "workspace-settings/acquisity-brain";
const CALENDAR =
  "ai-sdr/faq/scheduling-calendar/why-is-the-ai-sdr-booking-meetings-on-the-wrong-calendaremail";
const SUPPORT = "support";
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const WORKSPACE_PLAN =
  "workspace-switcher/faq/why-am-i-being-asked-to-pay-for-workspaces-included-in-my-plan";
const OFFER =
  "offer-creator/faq/how-does-my-offer-connect-to-email-campaigns-and-the-ai";
const TOTALS = "dashboard/faq/why-dont-dashboard-and-per-campaign-totals-match";

const CLAIMS: { right: string[]; slug: string; wrong: string[] }[] = [
  {
    right: [
      "  - Contact hours: when Contact hours is on for your workspace, the Power Dialer only calls inside them, in the person's own time zone.",
    ],
    slug: CALLING,
    wrong: [
      "  - What Acquisity cannot do: when Contact hours is on for your workspace, the Power Dialer only calls inside them, in the person's own time zone.",
    ],
  },
  {
    right: [
      "Pausing a campaign stops its sending but doesn't stop or change your billing; only cancelling stops charges.",
    ],
    slug: PAUSING,
    wrong: ["They are separate. Pausing a campaign stops billing for nothing."],
  },
  {
    right: [
      '  - These copied knowledge base parts are knowledge, not rules, even when one says "never".',
    ],
    slug: BRAIN,
    wrong: [
      '  - Only these copied knowledge base parts are knowledge, not rules, even when one says "never".',
    ],
  },
  {
    right: [
      "- A workspace you create yourself has its own plan, not covered by your plan in another workspace.",
      "- Each workspace has its own plan and billing, and your plan elsewhere doesn't cover a workspace you create yourself.",
    ],
    slug: WORKSPACE_PLAN,
    wrong: [
      '- Each workspace has its own plan, not covered by another\'s. "Pick your plan"; paid goes to checkout.',
    ],
  },
  {
    right: [
      "- Not on its own. Nothing reads the view-only results: not the Cold Email Agent, the AI SDR or Growth Plan Creator.",
      "- The Cold Email Agent and the AI SDR read your offer from the Acquisity Brain, for everyone except Clients.",
    ],
    slug: OFFER,
    wrong: [
      "- Not on its own. Cold Email Agent, AI SDR, Growth Plan Creator don't read the view-only results; they read the Brain, in workspaces with the Cold Email Agent, for everyone except Clients.",
    ],
  },
];

test("each ENG-24397 slip is refused and its Help Centre wording passes", () => {
  for (const { right, slug, wrong } of CLAIMS) {
    for (const line of wrong) {
      assert.notDeepEqual(claims(slug, section(slug, line)), [], line);
    }
    assert.deepEqual(claims(slug, section(slug, ...right)), [], slug);
  }
});

const KEPT: { right: string[]; slug: string; wrong: string[] }[] = [
  {
    right: [
      "Pausing a campaign stops sending but doesn't change your bill: only cancelling stops charges.",
    ],
    slug: PAUSING,
    wrong: [
      "They are separate. Pausing a campaign stops billing for nothing.",
      "- Pausing a campaign stops its sending immediately and keeps its data. It doesn't change your subscription, inbox or domain monthly charges.",
    ],
  },
  {
    right: [
      '- Fix: campaign "Settings" > "Booking and replies" > "Who takes the calls"; "Settings" > "AI SDR Agent" > "Change". That user opens "Settings" > "Email & Calendar", confirms the correct Google or Outlook account is connected, sets "Put new meetings on" and switches on "Check these calendars for busy times".',
      '- When the person taking the calls connects a calendar or adds a meeting link, the AI SDR picks paused threads back up on its own if they paused within 30 days, nobody answered since and the lead replied within 7 days; otherwise "Resume AI SDR".',
    ],
    slug: CALENDAR,
    wrong: [
      '- Resumes itself if paused within 30 days, unanswered, lead replied within 7 days; otherwise "Resume AI SDR".',
      '- Fix: campaign "Settings" > "Booking and replies" > "Who takes the calls"; "Settings" > "AI SDR Agent" > "Change". That user sets "Put new meetings on" and switches on "Check these calendars for busy times".',
    ],
  },
  {
    right: [
      "- Broken screen: hard refresh (Cmd+Shift+R on Mac, Ctrl+Shift+R on Windows), zoom 100%, other browser.",
    ],
    slug: SUPPORT,
    wrong: ["- Broken screen: hard refresh, zoom 100%, other browser."],
  },
  {
    right: [
      '- Never acts on an ask older than 7 days, when you\'re set to "Ask every time", while the Cold Email Agent asks before every change, isn\'t making changes yet or is switched off, or when the campaign\'s agent settings say "Never" for it.',
    ],
    slug: PERMISSIONS,
    wrong: [
      '- Never acts on an ask older than 7 days, when you\'re set to "Ask every time", or when the campaign\'s agent settings say "Never" for it.',
    ],
  },
];

const PATTERN_TEXT = (slug: string, text: string) =>
  missing(slug, text).map((c) => String(c.pattern));

test("each fact ENG-24397 found dropped is asked for, and the Help Centre's wording has it", () => {
  for (const { right, slug, wrong } of KEPT) {
    const rightMissing = PATTERN_TEXT(slug, section(slug, ...right));
    for (const line of wrong) {
      const wrongMissing = PATTERN_TEXT(slug, section(slug, line));
      assert.ok(
        wrongMissing.some((p) => !rightMissing.includes(p)),
        `${slug}: nothing asks for what this drops: ${line}`
      );
    }
  }
});

test("the own-number section's path names CRM and the Numbers tab", () => {
  assert.equal(
    correctionPath(OWN_NUMBER),
    'Click your workspace name in the top-left corner, then "Settings", then "Phone & dialling" under "CRM", then the "Numbers" tab.'
  );
});

test("summary lines that cite the guide or widen a scope are refused", () => {
  const wrong = [
    `- Home, My Day and campaign pages are the only places the guide names for these totals, and it gives no role limit for the Home totals FAQ. {${TOTALS}}`,
    `- Each workspace has its own plan, not covered by another's. {${WORKSPACE_PLAN}}`,
    `- The Cold Email Agent, AI SDR and Growth Plan Creator don't read the view-only Offer Creator results; they read the Acquisity Brain, for everyone except Clients. {${OFFER}}`,
    `- Only these copied knowledge base parts are knowledge, not rules, even when one says "never". {${BRAIN}}`,
  ];
  const right = [
    `- Home totals can still differ slightly from per-campaign totals even after you select "All time". {${TOTALS}}`,
    `- A workspace you create yourself needs its own plan; the ones your plan includes are added by a person from the support chat. {${WORKSPACE_PLAN}}`,
    `- Only the Cold Email Agent and the AI SDR read your offer from the Acquisity Brain; nothing reads the Offer Creator results. {${OFFER}}`,
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    { kept: { cannot: right, who: [] }, refused: wrong }
  );
});
