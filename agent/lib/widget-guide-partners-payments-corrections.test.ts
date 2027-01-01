import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionNotes,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const PARTNERS = "white-label-partners/users-workspaces";
const PAYMENTS = "crm/payments";

const WORKAROUND = /workaround/u;
const MANAGE_PORTAL = /manage the whole partner portal/u;
const CRM_PAYMENTS_OFF = /CRM payments aren't turned on/u;
const RECORD_A_REFUND = /"Record a refund"/u;
const START_FROM = /"Start from"/u;
const CONNECT_STRIPE = /"Connect Stripe"/u;
const STRIPE_UNSUPPORTED = /Stripe (?:is not|isn't) supported/u;

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

// Wrong lines are Foreman#492's at 7e700f1f (ENG-23002), or the same claim
// reworded. Right lines are #492's and main's other lines for these articles
// and the Help Centre's own at Acquisity 10e5ab658610.
const WRONG_SUMMARY = [
  `- There is no partner-level access for clients. {${PARTNERS}}`,
  `- Clients can't be given the "Member" role, which is internal with broader access. {${PARTNERS}}`,
  `- Clients cannot become a Member. {${PARTNERS}}`,
  `- Without Stripe, the "Payments" tab doesn't appear; ask support chat. {${PAYMENTS}}`,
  `- The "Payments" tab only shows once Stripe is connected. {${PAYMENTS}}`,
];

const RIGHT_SUMMARY = [
  `- Only owners and admins can use "Invite members" on an existing workspace. {${PARTNERS}}`,
  `- Only owners or admins can invite via "Invite members" and choose "Client" for end clients. {${PARTNERS}}`,
  `- Don't give clients partner-level access unless they should help manage the whole partner portal. {${PARTNERS}}`,
  `- Don't make an end client a "Member" as a workaround for app visibility. {${PARTNERS}}`,
  `- "Reassign" is blocked for payments that came through a payment link. {${PAYMENTS}}`,
  `- No "Payments" tab means CRM payments aren't on for the workspace; ask support chat. {${PAYMENTS}}`,
  `- Only owners and admins can connect Stripe. {${PAYMENTS}}`,
];

test("Foreman#492's wrong lines are dropped and the right ones kept", () => {
  assert.deepEqual(
    refuseSummaryLines({ cannot: WRONG_SUMMARY, who: RIGHT_SUMMARY }),
    { kept: { cannot: [], who: RIGHT_SUMMARY }, refused: WRONG_SUMMARY }
  );
});

test("a section carrying a wrong claim is refused", () => {
  for (const [slug, line] of [
    [
      PARTNERS,
      '- No partner-level access or "Member" for clients. App visibility: "Partner Panel" > "Features" once update reaches you; else contact support.',
    ],
    [PARTNERS, "- Clients can't have partner-level access."],
    [PARTNERS, '- End clients can\'t be made "Member".'],
    [PAYMENTS, '- No Stripe connected? The "Payments" tab won\'t show.'],
  ] as const) {
    assert.notDeepEqual(sectionProblems(slug, section(slug, line)), [], line);
  }
});

const RIGHT_SECTIONS: [string, string[]][] = [
  // #492's other lines, main's section, and the article's own words.
  [
    PARTNERS,
    [
      "- Each client sees only their workspace.",
      '- Existing workspace: open it > "Settings" > "Members" > "Invite members" (owners/admins only). "Client" for end clients; "Member" is internal, broader access. Exact invited email required. Resending a pending invite resends it.',
      '- Don\'t give clients partner-level access. Control client app visibility in "Partner Panel" > "Features" once that update reaches your portal; otherwise contact support.',
      "- Do not give a normal client partner-level access unless they should help manage the whole partner portal.",
      "- If that update or those controls are not available in your portal, contact support. Do not elevate an end client to Member as a workaround.",
      // True lines the round-1 review found refused (ENG-23002).
      "- Clients have no partner-level access by default.",
      "- Normal clients get no partner-level access.",
      "- Client users have no partner-level access. Give it only to a client who should help manage the portal.",
      '- "Workspaces" lists workspaces, creation dates, users. Impersonate only for client issues. Beta billing varies.',
    ],
  ],
  [
    PAYMENTS,
    [
      'Get here: "Settings" > "Payments" under "CRM". Reps: "Payments" tab on person, company or deal.',
      '- No "Payments"? Ask support chat. No Stripe.',
      "- If you don't see Payments in Settings or a Payments tab on a deal, they aren't on for your workspace yet: ask for a person in the support chat.",
      "- Payments go through your own Whop account.",
      // main's Stripe lines since Acquisity#13374 (ENG-26438).
      '- Open "Settings" > "Payments" > "Connect Stripe".',
      "- Use the live restricted key, publishable key and price ID from the same Stripe account. The form lists the permissions the key needs.",
      "- Take payments on deals with payment links. You connect your workspace's Whop, Commas or Stripe account.",
      '- The "Payments" tab appears once CRM payments are on, with no Stripe needed.',
      '- Stripe isn\'t needed: payments show in the "Payments" tab once Whop is connected.',
      '- "Record payment", "Deal", "Amount", "Currency", "Paid by"; optional "Product", "Note". "Record a refund" works on every payment. "Reassign" not for link payments.',
    ],
  ],
];

test("the Help Centre's own lines and #492's right lines pass", () => {
  for (const [slug, lines] of RIGHT_SECTIONS) {
    assert.deepEqual(sectionProblems(slug, section(slug, ...lines)), [], slug);
  }
});

test("each corrected article tells the model what it misread", () => {
  const [partners] = correctionNotes(PARTNERS);
  assert.match(partners ?? "", WORKAROUND);
  assert.match(partners ?? "", MANAGE_PORTAL);
  const [payments] = correctionNotes(PAYMENTS);
  assert.match(payments ?? "", CRM_PAYMENTS_OFF);
  assert.match(payments ?? "", RECORD_A_REFUND);
  assert.match(payments ?? "", START_FROM);
  assert.match(payments ?? "", CONNECT_STRIPE);
  assert.doesNotMatch(payments ?? "", STRIPE_UNSUPPORTED);
});
