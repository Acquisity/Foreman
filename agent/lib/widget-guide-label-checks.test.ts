import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  correctionPath,
  refuseSummaryLines,
  sectionProblems,
  summaryOutcome,
} from "./widget-guide-corrections.js";

const BILLING = "workspace-settings/billing";
const KNOWLEDGE_BASE = "ai-sdr/knowledge-base";
const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";
const PAYMENTS = "crm/payments";
const HIGH_VOLUME = "crm/high-volume-calling";
const CONVERSATIONS = "crm/conversations";
const OWN_NUMBER = "crm/calling-from-your-own-number";
const NUMBERS_PATH = /"Phone & dialling" under "CRM", then the "Numbers" tab/u;

const summary = (cannot: string[]) => refuseSummaryLines({ cannot, who: [] });

// Wrong lines are Foreman#725's guide at 32f71d12; right ones say what the
// Help Centre at Acquisity 15bb766cdc34 says.
test("summary lines that drop a version feature's condition, or quote a label the app lacks, are refused", () => {
  const wrong = [
    `- In "Billing", "Phone costs" is for Owners and Admins. {${BILLING}}`,
    `- Who you sell to and what you sell are shared in "Acquisity Brain". {${KNOWLEDGE_BASE}}`,
    `- Only owners and admins can change the "Agent mode on this campaign" settings. {${OPTIONS}@cold_email_engine}`,
    `- An email to a person marked Do not contact after scheduling doesn't go out and shows under "Scheduled". {${CONVERSATIONS}}`,
    `- Only the buyer's name and email are never added to the after-payment web address. {${PAYMENTS}}`,
    `- High-volume calling cannot be bought where "Not available to buy yet" shows. {${HIGH_VOLUME}}`,
    `- "Phone costs" is available with Phone Calling in "Billing". {${BILLING}}`,
    `- Cold Email Agent shares who you sell to and what you sell in "Acquisity Brain". {${KNOWLEDGE_BASE}}`,
    `- In "Acquisity Brain", every agent shares who you sell to and what you sell. {${KNOWLEDGE_BASE}}`,
  ];
  const right = [
    `- Only on workspaces where Phone Calling has been turned on: in "Billing", "Phone costs" is for Owners and Admins. {${BILLING}}`,
    `- Owners and Admins see "Phone costs" only on workspaces with phone calling. {${BILLING}}`,
    `- Owners and Admins can see "Phone costs", only where calling is turned on. {${BILLING}}`,
    `- In "Acquisity Brain", every agent shares who you sell to and what you sell, only on workspaces with the Cold Email Agent. {${KNOWLEDGE_BASE}}`,
    `- Only on workspaces with the Cold Email Agent: who you sell to and what you sell are shared in "Acquisity Brain". {${KNOWLEDGE_BASE}}`,
    `- Only owners and admins can see and change the campaign's "Cold Email Agent" section; other members see a note saying so. {${OPTIONS}@cold_email_engine}`,
    `- An email to a person marked Do not contact after it was scheduled doesn't go out and shows under "Failed". {${CONVERSATIONS}}`,
    `- With "Attach payment details" ticked, the buyer's name and email are never added to the after-payment web address. {${PAYMENTS}}`,
    `- High-volume calling cannot be added until calls are approved to show your business name ("Signed calls not approved"). {${HIGH_VOLUME}}`,
  ];
  assert.deepEqual(summary([...wrong, ...right]), {
    kept: { cannot: right, who: [] },
    refused: wrong,
  });
});

test("sections with ENG-25111's slips are refused, and the Help Centre's wording passes", () => {
  const wrong: [string, string][] = [
    [
      KNOWLEDGE_BASE,
      '- Who you sell to and what you sell are shared in "Acquisity Brain". Your website and your own booking link are in its AI SDR part.',
    ],
    [
      OPTIONS,
      'Get here: In the left sidebar, click "Campaigns", open the campaign, click the "Settings" tab, scroll to "Agent mode on this campaign".',
    ],
    [
      PAYMENTS,
      "- The page can then match a booking to its payment. Only the buyer's name and email are never added.",
    ],
    [HIGH_VOLUME, '- "Not available to buy yet": not available to buy yet.'],
    [
      CONVERSATIONS,
      '- An email to a person marked Do not contact after scheduling doesn\'t go out and shows under "Scheduled".',
    ],
  ];
  for (const [slug, line] of wrong) {
    assert.equal(wrongClaims(slug, section(slug, line)).length, 1, line);
  }
  const right: [string, string][] = [
    [
      KNOWLEDGE_BASE,
      '- Only on workspaces with Cold Email Agent: who you sell to and what you sell are short facts every agent shares in "Acquisity Brain".',
    ],
    [
      KNOWLEDGE_BASE,
      '- Your website and your own booking link are in "Acquisity Brain"\'s AI SDR part.',
    ],
    [
      OPTIONS,
      'Get here: In the left sidebar, click "Campaigns", open the campaign, click the "Settings" tab, scroll to the "Cold Email Agent" section.',
    ],
    [
      PAYMENTS,
      "- The page can then match a booking to its payment. The buyer's name and email are never added.",
    ],
    [
      HIGH_VOLUME,
      '- "Before you can add it" lists what is missing: "The CRM is off", "Billed through a partner", "Shared billing account", "Numbers not on your own phone account", "Signed calls not approved".',
    ],
    [
      CONVERSATIONS,
      '- "Scheduled" above the list: texts and emails waiting to send. Failed messages show under "Failed" with the reason. An email to a person marked Do not contact after it was scheduled doesn\'t go out and shows under "Failed" too.',
    ],
  ];
  for (const [slug, line] of right) {
    assert.deepEqual(wrongClaims(slug, section(slug, line)), [], line);
  }
});

test("the Agent mode part's role summary says other members see a note", () => {
  const part = `${OPTIONS}@cold_email_engine`;
  const outcome = (line: string) =>
    summaryOutcome(
      ["## Who can do what", line, "## What Acquisity cannot do"].join("\n"),
      [part]
    );
  assert.deepEqual(
    [
      ...outcome(
        `- Only owners and admins can see and change what the agent may do in a campaign. {${part}}`
      ).short,
    ],
    [part]
  );
  assert.deepEqual(
    [
      ...outcome(
        `- Only owners and admins can see and change what the agent may do in a campaign; other members see a note saying so. {${part}}`
      ).short,
    ],
    []
  );
});

test("a gated part gets its page's fixed Get here path", () => {
  const path = correctionPath(OWN_NUMBER);
  assert.match(path ?? "", NUMBERS_PATH);
  assert.equal(correctionPath(`${OWN_NUMBER}@texting`), path);
  assert.equal(correctionPath(`${OWN_NUMBER}@power_dialer`), path);
});

test("a billing role summary without its scoped Phone costs line is asked for again", () => {
  const lacks = (who: string) =>
    summaryOutcome(
      ["## Who can do what", who, "## What Acquisity cannot do"].join("\n"),
      [BILLING]
    ).missing.some((gap) => gap.includes("Phone costs"));
  assert.equal(
    lacks(`- Only the Owner can change the plan. {${BILLING}}`),
    true
  );
  assert.equal(
    lacks(
      `- Owners and Admins see "Phone costs" only on workspaces where Phone Calling has been turned on. {${BILLING}}`
    ),
    false
  );
});

// Foreman run 50436793643 stopped when crm/conversations was redone: its
// "Unassigned" line now sits in the conversations_responsible_mine part.
test("the Conversations page passes when Unassigned is in its gated part", () => {
  const page = [
    `### Conversations {slug: ${CONVERSATIONS}}`,
    '- "Everyone": every conversation in the workspace you are allowed to see.',
    `### Conversations {slug: ${CONVERSATIONS}@conversations_responsible_mine}`,
    '- "Unassigned" is also in the switch: people nobody is responsible for yet.',
  ].join("\n");
  assert.deepEqual(sectionProblems(CONVERSATIONS, page), []);
  assert.deepEqual(
    sectionProblems(CONVERSATIONS, page.split("\n").slice(0, 2).join("\n")),
    [
      `${CONVERSATIONS} lacks /\\bsome workspaces\\b/iu`,
      `${CONVERSATIONS} lacks /\\bUnassigned\\b/u`,
    ]
  );
});

test("the Campaign brief's On phone calls card passes from its gated part", () => {
  const brief = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
  const part = [
    `### Campaign brief {slug: ${brief}@ai_sdr_voice_calls}`,
    '- A fourth card, "On phone calls", holds what to ask or stress on an AI phone call.',
  ].join("\n");
  const onPage = section(
    brief,
    '- A fourth card, "On phone calls", holds what to ask or stress on an AI phone call.'
  );
  const lacksCondition = (text: string) =>
    missingFacts(brief, text).some((fact) => fact.includes("On phone calls"));
  assert.equal(lacksCondition(`${section(brief)}\n${part}`), false);
  assert.equal(lacksCondition(onPage), true);
  assert.equal(
    lacksCondition(
      section(
        brief,
        '- Email replies only use the first cards; AI phone calls use "On phone calls".'
      )
    ),
    true
  );
});
