import assert from "node:assert/strict";
import { test } from "node:test";
import { splitGuideSections } from "./widget-guide-cache.js";
import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import {
  failedChecks,
  refuseSummaryLines,
  sectionProblems,
  summaryOutcome,
} from "./widget-guide-corrections.js";
import {
  REVIEW_CORRECTIONS,
  TEXT_LIMIT_PER_FILE,
} from "./widget-guide-review-corrections.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const MERGE = "crm/merging-records";
const PHONE = "crm/phone-numbers";
const FIRST = "cold-email-agent/getting-started/your-first-campaign";
const ONBOARDING = "onboarding";
const AGENT = "cold-email-agent/campaigns/managing-campaigns/ai-agent";
const MINE = "crm/conversations-mine";
const LOCAL =
  "cold-email-agent/faq/lead-search/why-did-my-local-search-find-fewer-businesses-than-the-preview";
const BUYING = "cold-email-agent/email-accounts/buying-inboxes";
const LOCAL_LEADS = "cold-email-agent/campaigns/local-business-leads";
const SEVERAL = "crm/calling-several-people-at-once";
const BREAKDOWN =
  "cold-email-agent/faq/lead-search/what-does-the-local-search-breakdown-card-mean";
const MESSAGING = "workspace-settings/messaging";

/**
 * Main's sections the ENG-24353, ENG-24553, ENG-24594, ENG-25228 and
 * ENG-25718 corrections refuse until the next rebuild, and the two naming the
 * agent settings Acquisity#13345 renamed (ENG-26088).
 */
const STILL_WRONG_ON_MAIN = [
  "ai-consultant",
  "cold-email-agent/campaigns/managing-campaigns/ai-agent",
  "crm/keeping-your-numbers-healthy",
  "crm/watching-calls-live",
  "ai-consultant/acquisity-agent/automations",
  "cold-email-agent/campaigns/managing-campaigns",
  "workspace-settings/records-and-fields",
  "workspace-settings/members",
  // Its "Blocklist" tab lines have no Cold Email Agent condition (ENG-26198).
  "workspace-settings",
];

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

// Main's guide at 37e81f4e (Acquisity 99d1a7abf50a) still says three wrong
// things, and its breakdown card and second-person sections two more
// (ENG-24312); every other section these corrections cover passes their
// rejects, so a regeneration isn't stopped by a too-strict check (ENG-21344).
// Its Messaging section says the same wrong thing as Foreman#518 (ENG-24326).
// A regeneration that fixes those six and STILL_WRONG_ON_MAIN leaves none
// failing.
test("main's sections pass these corrections' rejects, except the ones still wrong", () => {
  const sections = splitGuideSections(PRODUCT_GUIDE);
  const failing = REVIEW_CORRECTIONS.flatMap((c) => c.slugs).filter(
    (slug) => claims(slug, sections.get(slug) ?? "").length
  );
  assert.deepEqual(
    failing.filter(
      (slug) =>
        slug !== FIRST &&
        slug !== ONBOARDING &&
        slug !== BUYING &&
        slug !== BREAKDOWN &&
        slug !== SEVERAL &&
        slug !== MESSAGING &&
        !STILL_WRONG_ON_MAIN.includes(slug)
    ),
    []
  );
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
    [
      BUYING,
      "- Renews on the 15th monthly. Inbox purchases are not refundable; domains aren't once registered.",
    ],
    [
      BUYING,
      "- Inbox purchases are not refundable. Domains are not once registered.",
    ],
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
    [
      FIRST,
      "- Leads: a CSV (free, no minimum) or described people, at least 100.",
    ],
    [
      FIRST,
      "- Leads: upload a CSV with no minimum, or describe people, at least 100 needed.",
    ],
    [
      FIRST,
      "- CSV upload: free, no minimum. Or describe people, at least 100.",
    ],
    [
      MINE,
      '- "Unassigned" shows for admins and owners, and anyone who sees every conversation.',
    ],
    [
      MINE,
      '- "Unassigned" is for admins, owners and anyone else who can see every conversation.',
    ],
    [
      AGENT,
      '- If nobody answers within 24 hours, the agent proceeds only when that change is set to "Run automatically" and only in "Autopilot".',
    ],
    [
      BUYING,
      "- Renews on the 15th monthly. Inbox purchases are not refundable; domains aren't refundable once registered.",
    ],
    [
      BUYING,
      "- Inbox purchases are not refundable. Domains aren't either, once registered.",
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
      `- Members cannot request an iMessage line. {${PHONE}}`,
    ],
  });
  assert.equal(refused.length, 2);
  assert.deepEqual(kept, {
    cannot: [
      `- "Merge all" leaves in the list other pairs with two different real names or different owners. {${MERGE}}`,
    ],
    who: [
      `- Owners and admins can request an iMessage line, only in the full phone bundle. {${PHONE}}`,
      `- Members cannot request an iMessage line. {${PHONE}}`,
    ],
  });
});

test("the facts the review found still dropped are asked for", () => {
  const cases: [string, string, string][] = [
    [
      "cold-email-agent/email-accounts/buying-inboxes",
      '- "Provisioning failed": click "Retry". "We\'ve refunded your order": click "Got it".',
      '- "Provisioning failed": setup stopped and isn\'t retried automatically; click "Retry". "We\'ve refunded your order": to your card (5-10 business days), as credit, or as a new credit for a discount. Pre-warmed inboxes all use Google.',
    ],
    [
      "crm/contact-hours-and-calling-settings",
      '- "Outcomes" (Power Dialer only); hand-sent texts go out.',
      '- "Team" picker: whole workspace or one team; "Change for this team only"; "Go back to workspace settings". "Queues" and "Outcomes" only with the Power Dialer. Team ringing: up to 11 people. "Confirmation": "Text people to confirm their booked call", "Send the text", "Call people who haven\'t replied by", "The text". Sequence texts follow Sequences\' text hours.',
    ],
    [
      "crm/calling-a-list",
      '- Skipped: "Already a customer", "Called recently".',
      '- Save any changes first. Check the Caller ID and ring time. In another tab the next call waits unless "Keep calling when I switch tabs" is on. Who gets skipped: "Already a customer", "Called recently", people you can\'t call right now. Owners and admins pick a team in the "Team" menu, or "Whole workspace".',
    ],
    [
      "ai-consultant/acquisity-agent/memories",
      "- Needs Acquisity Brain, with the Cold Email Agent. Lessons from recorded calls.",
      "- Needs Acquisity Brain, with the Cold Email Agent. A call lesson never quotes a call or names anyone; each rep can turn this off.",
    ],
  ];
  for (const [slug, thin, full] of cases) {
    assert.notDeepEqual(sectionProblems(slug, section(slug, thin)), [], thin);
    assert.deepEqual(sectionProblems(slug, section(slug, full)), [], full);
  }
});

// The skip line on main's guide at 37e81f4e (Acquisity 99d1a7abf50a). Right
// lines follow the Help Centre's Leads page at Acquisity 56eae6f2dd9.
test("the Leads article keeps every skip reason, scoped to this workspace", () => {
  const LEADS = "cold-email-agent/campaigns/managing-campaigns/leads";
  const status = '- "Status" has "Now" or "At any time".';
  const reasons = (another: string, uploaded: string) =>
    `- Skip reasons: duplicates in the file, ${another}, already emailed in an earlier campaign, company email filter, DNC list, cold email blocklist, no email, broken email, failed verification, missing required info, already in this campaign or ${uploaded}.`;
  const thin = [
    '- Status cards: "Running", "Done" or "Failed", "N leads were skipped". Skipped leads are never emailed. Reasons include duplicates, already in another campaign, DNC or blocklist, missing or broken email, and failed "Verify lead emails on upload".',
    [
      reasons("already in another campaign", "weren't uploaded"),
      "- Duplicates are checked across every campaign in your workspace.",
    ].join("\n"),
  ];
  for (const line of thin) {
    assert.notDeepEqual(
      sectionProblems(LEADS, section(LEADS, status, line)),
      [],
      line
    );
  }
  const full = [
    reasons(
      "already in another campaign in this workspace",
      "weren't uploaded"
    ),
    reasons("already in another of your campaigns", "weren’t uploaded"),
    reasons("in another campaign in your workspace", "were not uploaded"),
  ];
  for (const line of full) {
    assert.deepEqual(
      sectionProblems(LEADS, section(LEADS, status, line)),
      [],
      line
    );
  }
});

test("a can't line alone doesn't stand in for who can request a phone line", () => {
  const summary = (...who: string[]) =>
    [
      "## Who can do what",
      ...who.map((line) => `${line} {${PHONE}}`),
      "## What Acquisity cannot do",
    ].join("\n");
  const negativeOnly = summary(
    '- Owners and admins can use "Request number" to get a phone line or iMessage line.',
    "- Members cannot request an iMessage line."
  );
  assert.equal(summaryOutcome(negativeOnly, [PHONE]).missing.length, 1);
  const full = summary(
    '- Owners and admins can use "Request number" for a phone line, or an iMessage line on the full phone bundle.',
    "- Members cannot request an iMessage line."
  );
  assert.deepEqual(summaryOutcome(full, [PHONE]).missing, []);
});

// ENG-21427: Foreman#384 dropped the activation fallback from the whole guide.
// The wrong section is #384's; the right one is main's at 37e81f4e.
const ACTIVATION = /activation/u;

test("the onboarding section keeps the activation fallback", () => {
  const missing = (text: string) =>
    failedChecks(ONBOARDING, section(ONBOARDING, text)).filter(
      (c) => c.kind === "missing"
    );
  assert.notDeepEqual(
    missing('- "Exit onboarding" deletes answers. Payment is safe.'),
    []
  );
  assert.deepEqual(
    missing(
      '- "Exit onboarding" deletes answers. If activation fails, press its button again, else support chat.\n- Website ("I don\'t have one yet"), workspace name and job title (optional pictures), calendar and meeting link. Setup page: "Check again" or "Try again".'
    ),
    []
  );
  // Only the activation fallback: Foreman#827's section lacks the screens
  // ENG-25660 asks for until the next rebuild.
  assert.deepEqual(
    failedChecks(
      ONBOARDING,
      splitGuideSections(PRODUCT_GUIDE).get(ONBOARDING) ?? ""
    ).filter((c) => c.kind === "missing" && ACTIVATION.test(String(c.pattern))),
    []
  );
});

// ENG-24312: wrong lines are Foreman#518's at 34b9e8bb (guide lines 952, 1426
// and 3930) or the same claims reworded. Right lines are main's 914 and the
// Help Centre's own, at Acquisity 6ca3950397fb.
test("Local Business Leads keeps the partner's choice to hide it", () => {
  const wrong = [
    `- Local Business Leads is available in every workspace except those of a white-label partner, where it is hidden. {${LOCAL_LEADS}}`,
    `- Local Business Leads is hidden on white-label partner workspaces. {${LOCAL_LEADS}}`,
  ];
  const right = [
    `- Local Business Leads is available in every workspace, unless a white-label partner hides it. {${LOCAL_LEADS}}`,
    `- Every workspace has it, unless a white-label partner hides it. There is nothing to turn on. {${LOCAL_LEADS}}`,
    `- A white-label partner can hide Local Business Leads from its workspaces. {${LOCAL_LEADS}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: wrong, who: right }), {
    kept: { cannot: [], who: right },
    refused: wrong,
  });
  assert.notDeepEqual(
    claims(
      LOCAL_LEADS,
      section(
        LOCAL_LEADS,
        "- Every workspace except those of a white-label partner, where it is hidden."
      )
    ),
    []
  );
});

test("a search that stopped early is free only when it found no emails", () => {
  const wrong = [
    `- A local search that stops early adds nothing and charges nothing. {${BREAKDOWN}}`,
    `- If a local search stopped early, you weren't charged. {${BREAKDOWN}}`,
  ];
  const right = [
    `- A local search that stopped before it found any emails adds nothing and charges nothing. {${BREAKDOWN}}`,
    `- If a search finished and nothing was added, the title says "No new leads added", and you weren't charged. {${BREAKDOWN}}`,
    `- "verified leads added" cost 2 credits each; "found but not added" is free. {${BREAKDOWN}}`,
    `- If a search stopped early for a reason you can fix, such as running out of lead credits, a yellow note says what to do. {${BREAKDOWN}}`,
    `- A search that stopped partway (out of lead credits) kept the leads it added at 2 credits each; leads still waiting are not charged until you click "Add the rest". {${BREAKDOWN}}`,
    `- Stopped partway, such as running out of lead credits: added leads cost 2 credits each; there is no charge for the leads waiting. {${BREAKDOWN}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: wrong, who: right }), {
    kept: { cannot: [], who: right },
    refused: wrong,
  });
  assert.notDeepEqual(
    claims(
      BREAKDOWN,
      section(BREAKDOWN, "- Stopped early: nothing added or charged.")
    ),
    []
  );
  assert.deepEqual(
    claims(
      BREAKDOWN,
      section(
        BREAKDOWN,
        "- Stopped before it found any emails: nothing added or charged.",
        '- Out of lead credits partway: the leads added so far cost 2 credits each; top up, then "Add the rest".'
      )
    ),
    []
  );
});

// ENG-24326: wrong lines are Foreman#518's at 97f7dd7e (guide lines 1614 and
// 5582), main's 4820, or the same claim reworded. Right lines are the Help
// Centre's own, at Acquisity b63b6ecf8da3 (messaging.mdx:62-69).
test("Duplicate shows on every template, team and personal", () => {
  const wrong = [
    `- "Duplicate" and "Share with team" for templates are available only with personal templates. {${MESSAGING}}`,
    `- "Duplicate" is only on personal templates. {${MESSAGING}}`,
    `- "Duplicate" and "Share with team" show only on personal templates. {${MESSAGING}}`,
    `- Only personal templates can be duplicated. {${MESSAGING}}`,
    `- You can only duplicate personal templates. {${MESSAGING}}`,
    `- Duplicating is limited to personal templates. {${MESSAGING}}`,
    `- You can duplicate only personal templates. {${MESSAGING}}`,
    `- Only your personal templates can be duplicated. {${MESSAGING}}`,
    `- "Duplicate" is restricted to personal templates. {${MESSAGING}}`,
    `- "Duplicate" and "Share with team" appear just on personal templates. {${MESSAGING}}`,
    `- You can't duplicate a team template. {${MESSAGING}}`,
    `- Team templates can't be duplicated. {${MESSAGING}}`,
  ];
  const right = [
    `- "Duplicate" makes your own personal copy; it shows on every template, team and personal. {${MESSAGING}}`,
    `- "Share with team" moves a personal template to "Team"; it shows only on personal templates you can edit. {${MESSAGING}}`,
    `- "Duplicate" and "Share with team" show only when your workspace has personal templates. {${MESSAGING}}`,
    `- Without personal templates, every template is a team template and neither "Duplicate" nor "Share with team" shows. {${MESSAGING}}`,
    `- "Duplicate" (on every template) and "Share with team" (only on personal templates you can edit) need a workspace with personal templates. {${MESSAGING}}`,
    `- You can't share a team template, but you can duplicate it. {${MESSAGING}}`,
    `- "Duplicate" makes your own personal copy, and "Share with team" shows only on personal templates you can edit. {${MESSAGING}}`,
    `- "Duplicate" saves a personal template only you and admins can see. {${MESSAGING}}`,
    `- "Duplicate" makes a personal copy, while sharing is only for personal templates you can edit. {${MESSAGING}}`,
    `- "Duplicate" makes your own personal copy, and "Share with team" options are only on personal templates you can edit. {${MESSAGING}}`,
    `- Members can duplicate team templates to edit them, and share with team only on personal templates. {${MESSAGING}}`,
    `- "Duplicate" makes a copy, while sharing is restricted to personal templates. {${MESSAGING}}`,
    `- Both template types support Duplicate, while Share with team is only on personal templates you can edit. {${MESSAGING}}`,
    `- Only personal templates you can edit can be shared with team, while team templates can be duplicated. {${MESSAGING}}`,
    `- "⋯": "Edit", "Duplicate" (personal copy), "Share with team" (only on personal templates you can edit), "Delete". {${MESSAGING}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: wrong, who: right }), {
    kept: { cannot: [], who: right },
    refused: wrong,
  });
  for (const line of [
    '- "Personal" (you, Admins)/"Team" sections show with personal templates. "⋯": "Edit", "Duplicate" (personal copy), "Share with team" (those two only with personal), "Delete" (sent messages keep text), "Delete selected".',
    '- "⋯": "Edit", "Duplicate", "Share with team" (the last two only with personal templates), "Delete".',
  ]) {
    assert.notDeepEqual(claims(MESSAGING, section(MESSAGING, line)), []);
  }
  assert.deepEqual(
    claims(
      MESSAGING,
      section(
        MESSAGING,
        '- "Personal" (you, Admins)/"Team" sections show with personal templates. "⋯": "Edit", "Duplicate" (personal copy, any template), "Share with team" (your personal templates you can edit), "Delete" (sent messages keep text), "Delete selected".',
        '- "Duplicate" and "Share with team" show only when the workspace has personal templates.',
        '- "Duplicate" makes your own personal copy, and "Share with team" shows only on personal templates you can edit.'
      )
    ),
    []
  );
});

// ENG-24348: Foreman#518 (Acquisity eb9a8674e913) put the "On shift" switch on
// a team row; crm/contact-hours-and-calling-settings puts it on a member's row
// inside a team. The kept lines are #518's own section line, the article's,
// and a line that denies the team row (review round 1).
test("a summary line putting the On shift switch on a team row is refused", () => {
  const HOURS = "crm/contact-hours-and-calling-settings";
  const wrong = `- Settings for "Ring available teammates" and per-team phone settings can be changed by owners and admins; in "Settings" > "Teams", owners and admins turn the "On shift" switch on a team row. {${HOURS}}`;
  const right = [
    `- Owners/admins: "Settings" > "Teams" > pick team > "On shift" switch on a row. {${HOURS}}`,
    `- Owners and admins: open Settings, then Teams, pick a team, and use the On shift switch on a member's row. {${HOURS}}`,
    `- Owners and admins use the On shift switch on a member's row, never on a team row. {${HOURS}}`,
  ];
  const { kept, refused } = refuseSummaryLines({
    cannot: [],
    who: [wrong, ...right],
  });
  assert.deepEqual(refused, [wrong]);
  assert.deepEqual(kept.who, right);
});

// ENG-24349: the first wrong line is Foreman#518's at 70ef9793 (guide line
// 1618); the rest reword it. Right lines are the Help Centre's at Acquisity
// eb9a8674e913 (messaging.mdx:81), the app's own (template-attachments-
// editor.tsx:229), #518's line 5645 and main's 4821.
test("the 5 MB and 600 KB text attachment limits are totals, not per file", () => {
  const wrong = [
    `- Text attachments are limited to 10 files, with images up to 5 MB and other files up to 600 KB each. {${MESSAGING}}`,
    `- Text templates take up to 10 files: images up to 5 MB each, other files up to 600 KB each. {${MESSAGING}}`,
    `- Each image on a text can be up to 5 MB, and each other file up to 600 KB. {${MESSAGING}}`,
    `- Texts allow 10 files, 5 MB per image and 600 KB per file. {${MESSAGING}}`,
    `- A text can carry 10 attachments of up to 600KB apiece. {${MESSAGING}}`,
  ];
  const right = [
    `- Text templates: up to 10 files. Images up to 5 MB in total, other files up to 600 KB in total. {${MESSAGING}}`,
    `- Text attachments: up to 10 files. Images up to 5 MB total; other files up to 600 KB total. {${MESSAGING}}`,
    `- A text can carry up to 10 files, with images up to 5 MB combined and other files up to 600 KB combined. {${MESSAGING}}`,
    `- "Attach files": email 20 files/20 MB; text 10 files, images 5 MB, others 600 KB. Scheduled texts: no files. Sequences: no attachments. {${MESSAGING}}`,
    `- Each text template can carry up to 10 files, with images up to 5 MB and other files up to 600 KB in total. {${MESSAGING}}`,
    `- Email templates take up to 20 files, 20 MB in total, and each file shows under the message. {${MESSAGING}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: wrong, who: right }), {
    kept: { cannot: [], who: right },
    refused: wrong,
  });
  assert.notDeepEqual(claims(MESSAGING, section(MESSAGING, wrong[0])), []);
  assert.deepEqual(claims(MESSAGING, section(MESSAGING, ...right)), []);
  // Main's Messaging section fails only its Duplicate checks (ENG-24326).
  const mainSection = splitGuideSections(PRODUCT_GUIDE).get(MESSAGING) ?? "";
  assert.ok(mainSection.includes("600 KB"));
  assert.deepEqual(
    claims(MESSAGING, mainSection).filter(
      (c) => c.pattern === TEXT_LIMIT_PER_FILE
    ),
    []
  );
});

// The Owners and admins line is Foreman#597's (Acquisity bc553b3f3e17); the
// bold lead-ins are calling-a-list.mdx's there, not labels in the app (ENG-24534).
test("Start calling a list asks for Whole workspace and refuses the Help Centre's lead-ins quoted", () => {
  const LIST = "crm/calling-a-list";
  const kept = [
    '- Save any changes first. Check the Caller ID and ring time. In another tab the next call waits unless "Keep calling when I switch tabs" is on.',
    '- Who gets skipped: "Already a customer", "Called recently", people you can\'t call right now.',
  ];
  const thin = section(
    LIST,
    ...kept,
    '- Which outcomes a list shows: "Settings" > "Calling", per team. Pick the "Team" menu.'
  );
  const right = section(
    LIST,
    ...kept,
    '- Which outcomes a list shows: "Settings" > "Calling", per team. Pick the team in the "Team" menu at the top, or "Whole workspace".'
  );
  assert.equal(sectionProblems(LIST, thin).length, 1);
  assert.deepEqual(sectionProblems(LIST, right), []);
  for (const lead of [
    '"Which outcomes a calling list shows"',
    '"Which team you are editing"',
  ]) {
    assert.equal(
      claims(LIST, `${right}\n- ${lead}: "Settings" > "Calling".`).length,
      1,
      lead
    );
  }
});

// Wrong lines are Foreman#608's (Acquisity 144cb3d7c7a5), still on main
// until the next regeneration, and Foreman#612's (Acquisity 4a9645818ff6).
// Right lines are #612's own and hand-written variants of the Help Centre's
// sentence. It hides "Campaign brief" and "Settings" from Client users
// (ENG-24564), and "Cancel launch" stops the queued launch (ENG-24553).
test("Managing Campaigns hides Campaign brief and Settings from Client users and says Cancel launch stops the launch", () => {
  const CAMPAIGN = "cold-email-agent/campaigns/managing-campaigns";
  const TABS =
    '- Tabs, in order: "Analytics", "AI Agent", "Leads", "Sequence", "Campaign brief" (not in some workspaces), "Settings".';
  const launch = '- "Cancel launch" stops the queued launch; stays Draft.';
  const wrong = section(
    CAMPAIGN,
    '- Tabs: "Analytics", "AI Agent", "Leads", "Sequence", "Settings" (not for Client users).',
    '- "Cancel launch": stays Draft.'
  );
  assert.equal(claims(CAMPAIGN, wrong).length, 1);
  assert.equal(sectionProblems(CAMPAIGN, wrong).length, 3);
  for (const lines of [
    [
      TABS,
      '- Client users don\'t see "Campaign brief". Client users don\'t see "Settings".',
      '- "Queued to launch": "Cancel launch" stops it; campaign stays Draft.',
    ],
    [
      TABS,
      '- Client users don\'t see the "Campaign brief" or "Settings" tabs.',
      '- "Cancel launch" stops a queued launch; campaign stays Draft.',
    ],
    [
      TABS,
      '- Client users see every tab except "Campaign brief" and "Settings".',
      '- "Cancel launch" cancels the queued launch; stays Draft.',
    ],
    [
      TABS,
      '- Client users see every campaign tab but "Settings" and "Campaign brief".',
      launch,
    ],
    [
      TABS,
      '- Client users don\'t see the header buttons, "Settings" or "Campaign brief".',
      launch,
    ],
    [
      TABS,
      '- Client users don\'t see "Settings". They don\'t see "Campaign brief" either.',
      launch,
    ],
    [
      TABS,
      '- Client users don\'t see "Campaign brief" (not in some workspaces) or "Settings".',
      launch,
    ],
    [
      TABS,
      '- The "Campaign brief" and "Settings" tabs are hidden from Client users.',
      launch,
    ],
    [
      TABS,
      '- Client users see every tab except "Settings" (and "Campaign brief").',
      launch,
    ],
    [
      TABS,
      '- Client users see every campaign tab except "Settings", "Campaign brief".',
      launch,
    ],
  ]) {
    assert.deepEqual(
      sectionProblems(CAMPAIGN, section(CAMPAIGN, ...lines)),
      [],
      lines.join(" ")
    );
  }
  const client = '- Client users don\'t see "Campaign brief" or "Settings".';
  for (const badLaunch of [
    '- "Cancel launch": stays Draft; "Pause campaign" stops sending.',
    '- "Cancel launch" keeps it Draft, "Pause campaign" stops sending.',
    '- Header: "Pause campaign" stops sending, "Cancel launch" keeps it Draft.',
    '- "Cancel launch" or "Cancel setup"; campaign stays Draft.',
    '- "Cancel launch" stops the queued launch.',
  ]) {
    assert.equal(
      sectionProblems(CAMPAIGN, section(CAMPAIGN, TABS, client, badLaunch))
        .length,
      1,
      badLaunch
    );
  }
  assert.deepEqual(
    sectionProblems(
      CAMPAIGN,
      section(
        CAMPAIGN,
        TABS,
        '- Client users don\'t see "Settings" or "Campaign brief", but they can still see "Analytics".',
        launch
      )
    ),
    []
  );
  for (const hidesOther of [
    '- Client users don\'t see any campaign tab, including "Settings".',
    '- Client users can\'t see "Analytics", "Campaign brief" or "Settings".',
    '- Client users can open nothing but "Settings".',
    '- Client users don\'t see "Settings".',
    '- Client users don\'t see the header buttons or "Settings".',
    '- Client users don\'t see "Settings", but they can still see "Campaign brief" and "Analytics".',
    '- Client users see every campaign tab except "Settings", "Campaign brief", and "Analytics".',
    '- Tabs: "Campaign brief", "Settings". Client users don\'t see "Settings".',
  ]) {
    assert.equal(
      sectionProblems(CAMPAIGN, section(CAMPAIGN, TABS, hidesOther, launch))
        .length,
      1,
      hidesOther
    );
  }
  for (const everyButSettings of [
    '- Client users see every tab except "Settings".',
    '- Client users see every campaign tab but "Settings". Client users don\'t see "Campaign brief" or "Settings".',
    '- Client users see all tabs except the "Settings" tab.',
    '- Client users see every campaign tab except "Settings" ("Campaign brief" is also not shown in some workspaces).',
    '- Client users see every campaign tab except "Settings" (and "Campaign brief" is also not shown in some workspaces).',
  ]) {
    assert.equal(
      claims(
        CAMPAIGN,
        section(CAMPAIGN, TABS, client, everyButSettings, launch)
      ).length,
      1,
      everyButSettings
    );
  }
  const summary = (...who: string[]) =>
    [
      "## Who can do what",
      ...who.map((line) => `${line} {${CAMPAIGN}}`),
      "## What Acquisity cannot do",
    ].join("\n");
  const pr612 = [
    '- Client users see every campaign tab except "Settings". Client users don\'t see "Settings".',
    '- Client users don\'t see the campaign header buttons ("Launch campaign", "Pause campaign", "Resume campaign", "Restart sending") or the "More campaign actions" menu ("Duplicate campaign", "Delete campaign").',
    '- Client users don\'t see the "Campaign brief" tab, and it is also not shown in some workspaces.',
  ];
  const thin = summaryOutcome(summary(...pr612), [CAMPAIGN]);
  assert.deepEqual(thin.kept.get(CAMPAIGN)?.who, [
    `${pr612[1]} {${CAMPAIGN}}`,
    `${pr612[2]} {${CAMPAIGN}}`,
  ]);
  assert.equal(thin.missing.length, 1);
  assert.deepEqual(
    summaryOutcome(
      summary(
        ...pr612.slice(1),
        '- Client users don\'t see the "Campaign brief" or "Settings" tabs.'
      ),
      [CAMPAIGN]
    ).missing,
    []
  );
});

// Foreman#620 shortened Outcomes to "shared call and meeting results", which
// tells a workspace without calling it can log call outcomes; main has that
// line until the next rebuild (ENG-24594).
test("Records & fields gives call outcomes only to workspaces with calling", () => {
  const RECORDS = "workspace-settings/records-and-fields";
  const STATUS =
    '- Status can\'t be deleted or archived. Meanings: "Do not contact" (blocks Acquisity emails, texts, calls; workflow email step doesn\'t check), "Customer".';
  for (const line of [
    '- "Outcomes": "Add outcome", shared call and meeting results.',
    '- "Outcomes": results logged after calls and meetings.',
    "- Outcomes are logged after a call or meeting.",
    '- "Outcomes": "Add outcome". Shared call and meeting results.',
    '- "Outcomes": "Add outcome"; logs results after calls and meetings.',
  ]) {
    assert.equal(
      claims(RECORDS, section(RECORDS, STATUS, line)).length,
      1,
      line
    );
  }
  for (const line of [
    '- "Outcomes": "Add outcome".',
    '- "Outcomes": "Add outcome", one shared list of results after meetings and, when the workspace has calling, after calls.',
    "- **Outcomes** at the bottom of Records & fields is one shared list of results your team logs after a meeting, or after a call too when your workspace has calling, so reports line up. Click **Add outcome** to add one.",
    '- "Outcomes": meeting results; call results too with calling.',
  ]) {
    assert.deepEqual(claims(RECORDS, section(RECORDS, STATUS, line)), [], line);
  }
  const wrong = `- Outcomes cover calls and meetings. {${RECORDS}}`;
  const access = `- Only Owners and Admins can use Settings > Records & fields. {${RECORDS}}`;
  const { kept, refused } = refuseSummaryLines({
    cannot: [],
    who: [wrong, access],
  });
  assert.deepEqual(refused, [wrong]);
  assert.deepEqual(kept.who, [access]);
});

// Wrong line is Foreman#629's; the facts are Acquisity 1c1aff66b221's "Why
// fewer people ring than you picked" (ENG-24643).
const FEWER_RING = [
  "- Near the 3% limit we ring fewer: at most 2 from 2% dropped, one at a time from 2.8%, a little sooner if 30% or more answer.",
  "- Back up by itself within about 15 seconds as more people answer without being dropped.",
  '- Your choice in "Lines at once" stays as you set it.',
  '- Exception: a session that drops too many of its own answers after its first 30 lowers it by one and shows "Now calling 2 at a time" (or 1). Raise it again any time.',
];

test("the fewer-people-ring section is refused for the bare drop line and kept whole", () => {
  const wrong =
    '- Over limit: "Lines at once" drops, "Now calling 2 at a time".';
  assert.equal(
    claims(SEVERAL, section(SEVERAL, ...FEWER_RING, wrong)).length,
    1
  );
  assert.deepEqual(failedChecks(SEVERAL, section(SEVERAL, ...FEWER_RING)), []);
  const facts: [string, string][] = [
    ["at most 2 from 2% dropped, ", ""],
    [", one at a time from 2.8%", ""],
    [", a little sooner if 30% or more answer", ""],
    ["a little sooner if ", ""],
    ["drops too many of its own answers ", ""],
    ["within about 15 seconds ", ""],
    [" without being dropped", ""],
    [" as more people answer", ""],
    ["stays as you set it", "is a setting"],
    ["after its first 30 ", ""],
    ['"Now calling 2 at a time" (or 1)', "a notice"],
    ["Raise it again any time.", ""],
  ];
  for (const [fact, instead] of facts) {
    const text = section(SEVERAL, ...FEWER_RING).replace(fact, instead);
    const missing = failedChecks(SEVERAL, text).filter(
      (c) => c.kind === "missing"
    );
    assert.equal(missing.length, 1, fact);
  }
});

// Foreman#632's bullet, which kept the 15 seconds and lost what brings the
// dialer back up, with its other facts on the same line (ENG-24656).
const FEWER_RING_632 =
  '- Under 2% dropped, everyone rings. From 2% the dialer rings at most 2, and from 2.8% one at a time, a little sooner at 30%+ answered. It goes back up within about 15 seconds. "Lines at once" stays as set. Only if a session drops more than the limit (3% unless an admin set lower) after its first 30 answers does it lower by one and show "Now calling 2 at a time" (or 1). Reps can raise it again.';

test("going back up needs more people answering without being dropped in the same sentence", () => {
  const missing = (line: string) =>
    failedChecks(SEVERAL, section(SEVERAL, line)).filter(
      (c) => c.kind === "missing"
    ).length;
  assert.equal(missing(FEWER_RING_632), 1);
  for (const [from, to] of [
    [
      "within about 15 seconds.",
      "within about 15 seconds if calls aren't dropped.",
    ],
    ["stays as set.", "stays as set and is not dropped."],
    [
      "answered. It goes back up",
      "answered so calls aren't dropped, and it goes back up",
    ],
    [
      "a little sooner at 30%+ answered. It goes back up",
      "a little sooner when 30% or more answer so calls aren't dropped, and it goes back up",
    ],
  ]) {
    assert.equal(missing(FEWER_RING_632.replace(from, to)), 1, to);
  }
  for (const recovery of [
    "within about 15 seconds as more people answer without being dropped.",
    "within about 15 seconds once people answer and aren't dropped.",
    "within about 15 seconds as answers come in that are not dropped.",
    "within about 15s as more answered calls don't get dropped.",
    "within about 15 seconds while people answer and haven't been dropped.",
  ]) {
    assert.equal(
      missing(FEWER_RING_632.replace("within about 15 seconds.", recovery)),
      0,
      recovery
    );
  }
  for (const recovery of [
    "More people answer without being dropped; then the dialer goes back up within about 15 seconds.",
    "When more people answer without being dropped, it goes back up by itself within about 15 seconds.",
  ]) {
    assert.equal(
      missing(
        FEWER_RING_632.replace(
          "It goes back up within about 15 seconds.",
          recovery
        )
      ),
      0,
      recovery
    );
  }
});

test("true lines about Lines at once pass the drop check, and the drop near the limit doesn't", () => {
  const helpCentre =
    "While you call, we slow down as your dropped calls get close to the 3% limit, so you never hit it and get stuck on one line. Under 2% of answered people dropped, we ring everyone you picked. From 2%, we ring at most 2 people at once, and from 2.8% one at a time. If many people answer your calls (30% or more), we slow down a little sooner, because more answers at once means more drops. When more people answer without being dropped, we go back up by ourselves, within about 15 seconds. Your choice in **Lines at once** stays as you set it. The one exception is a session that drops too many of its own answers after its first 30 (more than your workspace limit, 3% unless an admin set it lower): then we lower **Lines at once** by one and show **Now calling 2 at a time** (or 1). Raise it again whenever you like.";
  const mainBefore629 = [
    'Get here: "Settings" > "Phone & dialling" > "Power Dialer"',
    '- Choose "1 at a time", "2 at once", "3 at once"; greyed if "You need" numbers, "Paused" (dropped calls over 3%), or "we couldn\'t check dropped calls".',
    '- "Dropped" bar: 15 minutes; "Call back now", "After this call"; auto retry about 2 minutes.',
  ];
  for (const line of [
    helpCentre,
    ...mainBefore629,
    '- Near the limit, "Lines at once" does not drop; we ring fewer people.',
    'Near the limit, we reduce the number of people ringing while "Lines at once" stays unchanged.',
    'Near the limit, we reduce the number of people ringing without changing "Lines at once".',
    '- A session that drops over 3% of its answers after 30 lowers "Lines at once" by one ("Now calling 2 at a time" or 1); raise it again any time.',
    '- "Lines at once": after a session\'s 30th answer, too many drops lower it by one.',
    '- Change "Lines at once" any time in "Caller ID, ring time and lines"; raise or lower it.',
    '- Calling screen: "One line at a time", "2 lines at once", "3 lines at once"; a lower choice near the limit rings fewer people.',
  ]) {
    assert.deepEqual(claims(SEVERAL, section(SEVERAL, line)), [], line);
  }
  for (const line of [
    '- Over limit: "Lines at once" drops, "Now calling 2 at a time".',
    '- "Lines at once" drops near the limit and stays lower until you raise it.',
    '- "Lines at once" lowers near the 3% limit.',
    '- Close to the limit, "Lines at once" goes down to 2.',
    'Near the limit we lower "Lines at once" to 2.',
  ]) {
    assert.equal(claims(SEVERAL, section(SEVERAL, line)).length, 1, line);
  }
});

// Foreman#637's summary line put the limit's "at or below 3%" where the pause
// condition goes, so a reader takes it as pausing under 3% (ENG-24670).
const PAUSED_637 =
  '- The "2 at once" and "3 at once" choices are greyed when you need more ready numbers than you have, when the dropped-call limit has them "Paused" (dropped calls kept at or below 3% of people who answered in the last 30 days), or when "we couldn\'t check dropped calls" (close and reopen the start screen in a few minutes).';
const PAUSED_RIGHT =
  '- The "2 at once" and "3 at once" choices are greyed when you need more ready numbers than you have, when "Paused" (dropped calls over 3% of answered people in 30 days), or when "we couldn\'t check dropped calls" (reopen the start screen in a few minutes).';

test("a Paused summary line must give the over-3% condition, not the limit's at-or-below", () => {
  const cited = (line: string) => `${line} {${SEVERAL}}`;
  const wrong = [
    PAUSED_637,
    PAUSED_637.replace("in the last 30 days", "over the last 30 days"),
    `${PAUSED_637} It comes back as more people answer.`,
    '- "2 at once" and "3 at once" show "Paused" while dropped calls are under 3% of answered people.',
    '- Greyed "Paused": dropped calls at most 3% of people who answered in 30 days.',
    '- Greyed "Paused" (dropped calls kept to 3% or less of people who answered).',
    '- Greyed "Paused" (dropped calls kept to not more than 3%).',
  ].map(cited);
  const right = [
    PAUSED_RIGHT,
    '- "Paused" means ringing more people would push dropped calls over the limit, which keeps them at or below 3% of people who answered in the last 30 days.',
    '- "Paused" choices come back once dropped calls are back under 3%.',
    '- "Paused" choices return when ringing more would keep dropped calls within 3%.',
    "- The Power Dialer calls 2 or 3 people at once only while at most 3% of the people who answered were dropped in the last 30 days.",
  ].map(cited);
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    {
      kept: { cannot: right, who: [] },
      refused: wrong,
    }
  );
});

test("a summary whose only Paused line was refused is asked for again", () => {
  const summary = (...cannot: string[]) =>
    [
      "## Who can do what",
      "## What Acquisity cannot do",
      ...cannot.map((line) => `${line} {${SEVERAL}}`),
    ].join("\n");
  const missing = (...cannot: string[]) =>
    summaryOutcome(summary(...cannot), [SEVERAL]).missing.length;
  assert.equal(missing(PAUSED_637), 1);
  assert.equal(
    missing("- If your saved choice is paused, none is selected."),
    1
  );
  assert.equal(missing(PAUSED_637, PAUSED_RIGHT), 0);
  assert.equal(
    missing(
      '- "Paused" on "2 at once" or "3 at once" means ringing that many would push dropped calls over the 3% limit.'
    ),
    0
  );
});

const ASKING_TIMES =
  "ai-sdr/faq/scheduling-calendar/why-is-the-ai-sdr-asking-prospects-for-their-times-instead-of-offering-slots";
// Foreman#640's summary line and main's both say the AI SDR asks prospects
// for times when no slot fits, where the page says it pauses and alerts
// "No meeting times available" (ENG-24674).
const ASKS_640 =
  "- The AI SDR does not offer slots when none in the next 14 days fits availability hours, calendar and buffers; it looks up to 60 days ahead, then sends your booking link, and otherwise asks prospects for their times.";
const ASKS_MAIN =
  "- The AI SDR does not offer slots when none in the next 14 days fits availability hours, calendar and buffers; it asks prospects for their times instead.";
const PAUSES_640 =
  '- When no meeting times are available after searching up to 60 days and there is no saved booking link, the AI SDR pauses the conversation and alerts you once with "No meeting times available".';

test("a meeting-times summary line may not say the AI SDR asks prospects for times when none is free", () => {
  const cited = (line: string) => `${line} {${ASKING_TIMES}}`;
  const wrong = [
    ASKS_640,
    ASKS_MAIN,
    "- With no slot in 60 days and no booking link, the AI SDR asks the prospect to share times.",
    "- No slot in the 14-day or 60-day search, so it asks prospects for their times.",
  ].map(cited);
  const right = [
    PAUSES_640,
    '- No slot in 14 days fits, so it looks up to 60 days ahead, then sends your booking link, else pauses and alerts "No meeting times available".',
    "- A calendar with no open slots in the next 14 days doesn't on its own make it ask prospects for their times.",
    '- The AI SDR asks prospects for their times only when it couldn\'t read your calendar, after a "No meeting times available" alert, or when they ask for your booking link and none is saved.',
    "- The AI SDR skips 24, 25, 26 December, 31 December and 1 January when proposing times, unless the prospect names that exact date.",
  ].map(cited);
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }),
    {
      kept: { cannot: right, who: [] },
      refused: wrong,
    }
  );
});

test("a meeting-times summary without the 60-day pause line is asked for again", () => {
  const missing = (...cannot: string[]) =>
    summaryOutcome(
      [
        "## Who can do what",
        "## What Acquisity cannot do",
        ...cannot.map((line) => `${line} {${ASKING_TIMES}}`),
      ].join("\n"),
      [ASKING_TIMES]
    ).missing.length;
  assert.equal(missing(ASKS_640), 1);
  assert.equal(
    missing(
      '- If no slot fits in 60 days, the AI SDR pauses and alerts "No meeting times available".'
    ),
    1
  );
  assert.equal(missing(ASKS_640, PAUSES_640), 0);
  assert.equal(
    missing(
      '- After a 60-day search with no booking link saved, the AI SDR pauses and alerts "No meeting times available".'
    ),
    0
  );
  assert.equal(
    missing(
      '- When no meeting times are available after searching up to 60 days and the booking link fallback, the AI SDR pauses and alerts "No meeting times available".'
    ),
    0
  );
});

const INTEGRATIONS =
  "account-settings/faq/can-i-connect-acquisity-to-claude-zapier-slack-or-ghl";

// Foreman#640's integrations section dropped that MCP and the public APIs
// reach the Cold Email Agent, so Claude reads as reaching only the CRM
// (ENG-24674).
test("the integrations section says MCP covers the Cold Email Agent", () => {
  const kinds = (...lines: string[]) =>
    failedChecks(INTEGRATIONS, section(INTEGRATIONS, ...lines)).map(
      (check) => check.kind
    );
  assert.deepEqual(
    kinds(
      "- Claude: yes, via MCP. No native Zapier, Slack, GoHighLevel, Salesforce, HubSpot or Pipedrive integration.",
      "- Developers can build connections with the Cold Email API (campaigns, leads, results, webhooks) or CRM REST API (can send texts).",
      '- CSV export: "Export" in CRM People, Companies, Deals, Meetings ("More" on last two). Import: CRM, Cold Email Agent campaigns.'
    ),
    ["missing"]
  );
  assert.deepEqual(
    kinds(
      "Acquisity offers public REST APIs and MCP connections for CRM records and the **Cold Email Agent**:"
    ),
    []
  );
  // Main's section is #640's until the next regeneration: it may lack the
  // fact, which only asks again, but never carries a claim that stops a run.
  const committed = splitGuideSections(PRODUCT_GUIDE).get(INTEGRATIONS);
  assert.ok(committed);
  assert.deepEqual(claims(INTEGRATIONS, committed), []);
});

// Main's summary line and Foreman#927's both give the set-up-sending rule for
// pre-warmed inboxes only, where the page (Acquisity#13449) blocks both kinds
// until sending is set up (ENG-26303).
const SENDING_MAIN = `- Pre-warmed inboxes can't be bought until sending is set up; the card says "Set up sending before you buy pre-warmed inboxes". "Choose done-for-you" stays available either way. {${BUYING}}`;
const SENDING_927 = `- Pre-warmed inboxes can't be bought until sending is set up; if it isn't, the card says "Set up sending before you buy" and shows "Set up sending" instead. Once sending is ready, click "Add inboxes" again. {${BUYING}}`;
const SENDING_BOTH = `- Pre-warmed and done-for-you inboxes can't be bought until sending is set up; if it isn't, each card says "Set up sending before you buy" and shows "Set up sending" instead. {${BUYING}}`;

test("the buying-inboxes summary says both kinds of inbox need sending set up first", () => {
  const summary = (...cannot: string[]) =>
    ["## Who can do what", "## What Acquisity cannot do", ...cannot].join("\n");
  const outcome = (...cannot: string[]) =>
    summaryOutcome(summary(...cannot), [BUYING]);
  assert.deepEqual(outcome(SENDING_MAIN).refused, [SENDING_MAIN]);
  assert.deepEqual(outcome(SENDING_927).refused, [SENDING_927]);
  assert.notDeepEqual(outcome(SENDING_927).missing, []);
  const right = [
    SENDING_BOTH,
    `- Both kinds of inboxes need sending set up first; if it isn't, each card shows "Set up sending" instead. {${BUYING}}`,
    `- You can't buy pre-warmed or DFY inboxes until sending is set up. {${BUYING}}`,
  ];
  for (const line of right) {
    assert.deepEqual(outcome(line).refused, [], line);
    assert.deepEqual(outcome(line).missing, [], line);
  }
  assert.deepEqual(
    outcome(
      `- If the countdown timer at pre-warmed checkout runs out, the domains go back into the pool. {${BUYING}}`
    ).refused,
    []
  );
});
