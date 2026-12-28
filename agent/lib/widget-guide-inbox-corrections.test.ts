import assert from "node:assert/strict";
import { test } from "node:test";
import { guideArticleKey, storedSection } from "./widget-guide-cache.js";
import {
  correctionNotes,
  failedChecks,
  refuseSummaryLines,
  reusableSection,
  sectionProblems,
} from "./widget-guide-corrections.js";

const INBOX_FAQ = "cold-email-agent/faq/email-accounts";
const DFY = "cold-email-agent/email-accounts/dfy-warmup-and-reconnect-errors";
const WARMUP = "cold-email-agent/email-accounts/warmup";
const FIRST_CAMPAIGN = "cold-email-agent/getting-started/your-first-campaign";
const LAUNCH_FAQ =
  "onboarding/faq/what-are-the-steps-to-launch-my-first-campaign";
const ALERTS = "cold-email-agent/deliverability/alerts-and-pausing";
const ALREADY_LIVE = /already live/u;
const OLD_DFY_RULE = /warming up can[’']?t/u;
const WARMING_UP_CAN_SEND =
  /"Warming up" can go into a campaign straight away/u;
const POOR = /"Poor"/u;
const WAIT_BEFORE_SUPPORT = /"Error" 48 hours later/u;
const SUPPORT_STRAIGHT_AWAY =
  /no "Reconnect", ask in the support chat straight away/u;
const MOST_FINISH_FASTER = /Most reconnects finish much faster/u;
const RECONNECT_TIME =
  '- "OAuth reconnect initiated": up to 48 hours, most finish much faster.';

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

// Wrong lines are Foreman#370's at 8b46dd20 (ENG-21290), Foreman#468's at its
// 81b8a281bb07 regeneration (ENG-22613), main's at 5155aa58, or the same claims
// reworded in review. The Help Centre changed at Acquisity 559b3836ce14: a DFY
// inbox can join a live campaign while it warms up. Right lines are written to
// the Help Centre at Acquisity ade06d9a6780.
test("a DFY inbox, warming up or not, is never kept out of a live campaign", () => {
  const wrong: [string, string][] = [
    [
      INBOX_FAQ,
      section(
        INBOX_FAQ,
        "- Covers sender accounts, inboxes, warmup, domain setup.",
        "- A DFY inbox still warming up can't be added to a live campaign."
      ),
    ],
    [
      DFY,
      section(
        DFY,
        '- New DFY inboxes warm up for 2 weeks: "Status" "Warming up". They can\'t send campaign emails. They can\'t be added to a live campaign.'
      ),
    ],
    [
      DFY,
      section(
        DFY,
        "- Launch is blocked until selected DFY inboxes finish, unless you remove them."
      ),
    ],
    [
      DFY,
      section(
        DFY,
        "- Warming-up DFY inboxes aren't allowed in live campaigns."
      ),
    ],
    [
      DFY,
      section(
        DFY,
        "- A warming-up DFY inbox is never added to a live campaign."
      ),
    ],
    [DFY, section(DFY, '- "Warming up" inboxes won\'t send campaign emails.')],
    [DFY, section(DFY, "- Do not add DFY inboxes to a live campaign.")],
    [DFY, section(DFY, "- Warming-up DFY inboxes block launch.")],
    [
      DFY,
      section(
        DFY,
        "- Do not add DFY inboxes to a live campaign, even if they have no errors."
      ),
    ],
    [
      DFY,
      section(
        DFY,
        "- DFY inboxes cannot be added to a live campaign, even if they are not paused."
      ),
    ],
  ];
  for (const [slug, text] of wrong) {
    assert.notDeepEqual(sectionProblems(slug, text), [], text);
  }
  const right: [string, string][] = [
    [
      DFY,
      section(
        DFY,
        '- New DFY inbox: 2-week warmup, "Warming up". It can send campaigns straight away, including in a live campaign. Then "Active"; "Readiness" shows "Ready to send" once "Warm-up health" is 90% or higher and DNS checks pass.',
        '- 0 warmup emails in the first 24-48 hours is normal. "Paused": "…" > "Turn on". "Error": "…" > "Reconnect"; no "Reconnect": support chat.',
        '- "Verifying": test email sent; it can\'t send campaign emails until verified, a few minutes.',
        '- "Status unknown": it isn\'t counted as sending for a live campaign; check again in a few minutes.',
        "- A DFY inbox's warmup does not prevent it from joining a live campaign.",
        "- A DFY inbox can join a live campaign even if it is not fully warmed up, and it can send campaign emails straight away.",
        "- A DFY inbox doesn't need to wait for warmup before joining a live campaign.",
        "- A DFY inbox still warming up can send campaign emails, but if it's paused it can't send campaign emails.",
        "- A DFY inbox can send right away and warming up does not block launch.",
        '- Still "Error" after 48 hours: support chat with the inbox address.',
        RECONNECT_TIME
      ),
    ],
    [
      INBOX_FAQ,
      section(
        INBOX_FAQ,
        "- Covers sender accounts, inboxes, warmup, domain setup."
      ),
    ],
  ];
  for (const [slug, text] of right) {
    assert.deepEqual(sectionProblems(slug, text), [], text);
  }
  const lines = [
    `- A DFY inbox still warming up can't be added to a live campaign. {${DFY}}`,
    `- Warming-up DFY inboxes can't join an active campaign. {${INBOX_FAQ}}`,
    `- DFY inboxes can't be added to a live campaign. {${INBOX_FAQ}}`,
    `- Done-for-you inboxes cannot join a running campaign. {${DFY}}`,
    `- DFY inboxes can't be added to a live campaign. Check the warm-up status first. {${INBOX_FAQ}}`,
    `- You can't add DFY inboxes to a running campaign. {${DFY}}`,
    `- You can't add a DFY inbox to a campaign that's already live. {${DFY}}`,
    `- DFY inboxes don't join a live campaign. {${DFY}}`,
    `- Launch is blocked until selected DFY inboxes finish. {${DFY}}`,
    `- A DFY inbox can send campaign emails while it warms up, in a new or live campaign. {${DFY}}`,
    `- A DFY inbox marked "Ready to send" can be added to a live campaign. {${DFY}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: lines, who: [] }), {
    kept: { cannot: lines.slice(-2), who: [] },
    refused: lines.slice(0, -2),
  });
  assert.match(correctionNotes(DFY)[0], ALREADY_LIVE);
  assert.doesNotMatch(correctionNotes(DFY)[0], OLD_DFY_RULE);
  assert.deepEqual(correctionNotes(INBOX_FAQ), []);
});

// Wrong lines are Foreman#882's at Acquisity 569f6be6fa55 (ENG-25964): its
// "Your first campaign" section and summary line, on a page with no DFY
// correction, then the same claim reworded in review. Right lines are main's
// at afc3f094, the Help Centre's own, and true lines about other statuses or
// inboxes that a looser check refused.
const DFY_NOT_USABLE = [
  '- Needs billing in good standing, leads, inbox "Active", "Ready to send" (Done-For-You "Warming up" 2 weeks); add via "Email accounts" > "Add inboxes" > "Choose pre-warmed".',
  '- Needs billing in good standing, leads, inbox "Active", "Ready to send" (Done-For-You Warming up 2 weeks).',
  '- A Done-For-You inbox can\'t be used while it shows "Warming up".',
  '- A done-for-you inbox isn\'t usable while it shows "Warming up".',
  '- A done-for-you inbox is not usable until its two weeks of "Warming up" are over.',
  '- A done-for-you inbox can\'t send until "Warming up" is over.',
  '- DFY inboxes must finish "Warming up" before launch.',
  '- Before you can launch, wait until your DFY inbox finishes "Warming up".',
  "- While warming up, a done-for-you inbox cannot be used.",
  "- Warming-up DFY inboxes can't join an active campaign.",
  "- Launch is blocked until selected DFY inboxes finish.",
  '- A Done-For-You inbox is blocked from launch while "Warming up".',
  "- DFY inboxes are kept out of campaigns while they warm up.",
];
const DFY_USABLE = [
  '- Needs billing in good standing, leads, and an inbox "Active" and "Ready to send" (Done-For-You: "Warming up" 2 weeks, usable).',
  '- Needs inbox "Active" and "Ready to send" (a "Warming up" DFY inbox works too).',
  '- At least one inbox showing "Active" and "Ready to send", or a new done-for-you inbox showing "Warming up".',
  '- Send only from inboxes whose "Status" shows "Active" and whose "Readiness" shows "Ready to send", or from new done-for-you inboxes still "Warming up".',
  '- A new done-for-you inbox shows "Warming up" for its first 2 weeks and can go into a campaign straight away.',
  '- "Warming up": a new done-for-you inbox in its first 14 days of warm-up. It can already send campaign emails. Nothing to do: we manage its warm-up until the 14 days end.',
  "- A DFY inbox doesn't need to wait for warmup before joining a live campaign.",
  '- "Warming up" after 2 weeks: wait 3-5 more days before asking the support chat.',
  '- Your DFY inbox isn\'t ready to send while in "Error"; click "Reconnect".',
  '- A DFY inbox can\'t send campaign emails while "Paused".',
  "- DFY inboxes keep working until your paid period ends, so campaigns still send.",
  "- Wait until your own inbox finishes warming up before you add it to a campaign.",
  "- Cancelled DFY inboxes lose their warm-up, so new ones start warming up from zero.",
  "- Pre-warmed inboxes skip warming up; DFY inboxes show it for their first 2 weeks and can send during it.",
  "- A live campaign whose inboxes all stopped working gets healthy inboxes that have finished warming up and are free.",
  '- A DFY inbox is never blocked from a campaign while "Warming up".',
];

test("no page says a DFY inbox can't be used while it shows Warming up", () => {
  for (const line of DFY_NOT_USABLE) {
    assert.notDeepEqual(
      sectionProblems(FIRST_CAMPAIGN, section(FIRST_CAMPAIGN, line)),
      [],
      line
    );
  }
  for (const line of DFY_USABLE) {
    assert.deepEqual(
      sectionProblems(FIRST_CAMPAIGN, section(FIRST_CAMPAIGN, line)),
      [],
      line
    );
  }
  const lines = [
    `- A first campaign needs billing in good standing, leads, and an inbox that is "Active" and "Ready to send"; a Done-For-You inbox is not ready until its two weeks of "Warming up" are over. {${FIRST_CAMPAIGN}}`,
    `- Wait until a DFY inbox's "Warming up" is over before you launch. {${LAUNCH_FAQ}}`,
    `- A first campaign needs an inbox that is "Active" and "Ready to send", or a new done-for-you inbox still "Warming up". {${FIRST_CAMPAIGN}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: lines, who: [] }), {
    kept: { cannot: lines.slice(-1), who: [] },
    refused: lines.slice(0, -1),
  });
});

test("a stored section saying a DFY inbox isn't ready while Warming up is distilled again", () => {
  const call = (text: string) => ({
    article: { slug: FIRST_CAMPAIGN, text, title: "Your first campaign" },
    corrections: [],
    model: "m",
    prompt: "p",
  });
  const [wrong] = DFY_NOT_USABLE;
  const [right] = DFY_USABLE;
  const cache = {
    [guideArticleKey(call("a"))]: storedSection(right, ""),
    [guideArticleKey(call("b"))]: storedSection(wrong, ""),
  };
  assert.equal(reusableSection(cache, call("a"), "", false), right);
  assert.equal(reusableSection(cache, call("b"), "", false), undefined);
});

test("every page that lists a first campaign's inbox tells the model a Warming up inbox can send", () => {
  for (const slug of [FIRST_CAMPAIGN, LAUNCH_FAQ, WARMUP]) {
    assert.match(correctionNotes(slug)[0] ?? "", WARMING_UP_CAN_SEND, slug);
  }
});

test("a dropped warmup score pauses the inbox from campaigns, not the inbox", () => {
  const wrong = [
    "- Score drops: pause inbox, keep warmup on, recheck in 5-7 days.",
    "- Health: 80-90% is a warning, avoid new volume; below 80% pause from campaigns, replacing is safer. If it dropped: pause, keep warmup on, recheck in 5-7 days.",
    "- Pause the inbox and leave warmup running.",
    "- Score drops. Pause the inbox. Leave warmup running. Check again in 5–7 days.",
    "- Score drops: pause the inbox. Keep warmup on, then recheck in 5-7 days.",
  ];
  for (const line of wrong) {
    assert.ok(
      failedChecks(WARMUP, section(WARMUP, line)).some(
        (c) => c.kind === "claim"
      ),
      line
    );
  }
  const right = section(
    WARMUP,
    'Get here: In the left sidebar, click "Email accounts".',
    '- DFY: ~2 weeks "Warming up", can send; pre-warmed skip it.',
    '- 80-90%: keep warmup running, avoid new volume; under 80%: pause from campaigns; "Not tracked": wait days.',
    "- Score drops: pause the inbox from all campaigns, keep warmup on, recheck in 5-7 days.",
    "- Score drops. Pause the inbox from all campaigns. Leave warmup running. Check again in 5–7 days.",
    "- Score drops: pause campaign sends, leave warmup running.",
    '- "Error": "Reconnect", else support chat for a platform-managed inbox; an inbox from your own email provider is fixed in that provider.',
    "- Do not pause the inbox. Pause it from all campaigns and keep warmup running.",
    "- Pause sending from the inbox and keep warmup running.",
    "- Don't pause the inbox. Pause it from all campaigns and keep warmup running.",
    "- Pause campaigns for the affected inbox and keep warmup running.",
    '- Still "Warming up": "Error": "…" > "Reconnect"; "Paused": "Turn on"; over 3 weeks: support chat.'
  );
  assert.deepEqual(sectionProblems(WARMUP, right), []);
});

// Foreman#468 at ed9685d (ENG-22613): a limit line cited the guide itself.
test("a Deliverability line never cites the guide as its source", () => {
  assert.deepEqual(
    refuseSummaryLines({
      cannot: [
        `- The guide says "Pause rules: not yet", so pause rules are not available. {${ALERTS}}`,
        `- There's no screen to set up pause rules yet. {${ALERTS}}`,
      ],
      who: [],
    }).refused,
    [
      `- The guide says "Pause rules: not yet", so pause rules are not available. {${ALERTS}}`,
    ]
  );
  assert.match(correctionNotes(ALERTS)[0], POOR);
});

// Foreman#874 at Acquisity 5638d703063b (ENG-25920) kept "up to 48 hours" on
// the reconnect but cut it from when to ask support, in the section and in a
// new summary line. Right lines are main's before #874, the page's "If Error
// persists after 48 hours" reworded, and the review's other orderings.
test("an inbox still in Error goes to support after the 48-hour reconnect wait", () => {
  const wrong = [
    '- "Error": "…" > "Reconnect" (platform-managed only), up to 48 hours. No "Reconnect", or still "Error" after: support chat with address.',
    '- "Error": "…" > "Reconnect", up to 48 hours. Still "Error": support chat with the inbox address.',
    '- "Error" can take 48 hours, but contact support right away if this is inconvenient.',
    '- "Error": "…" > "Reconnect", up to 48 hours, then still "Error": support chat with address.',
    '- "Error": "…" > "Reconnect" (up to 48 hours) or, if absent, support chat with address.',
  ];
  for (const line of wrong) {
    assert.notDeepEqual(sectionProblems(DFY, section(DFY, line)), [], line);
  }
  const right = [
    '- "Error": "…" > "Reconnect" (platform-managed only), up to 48 hours. No "Reconnect", or still "Error" after 48 hours: support chat with the inbox address.',
    '- If an inbox is still in "Error" 48 hours after you clicked "Reconnect", ask for a person in the support chat with its address.',
    '- 48 hours after "Reconnect" and still "Error": support chat with address.',
    '- Support chat with the inbox address if there\'s no "Reconnect", or it\'s still in "Error" more than 48 hours after "Reconnect".',
    "- Support chat if the inbox remains in Error after waiting 48 hours.",
  ];
  for (const line of right) {
    assert.deepEqual(
      sectionProblems(DFY, section(DFY, line, RECONNECT_TIME)),
      [],
      line
    );
  }
  const vague = `- A platform-managed inbox with no "Reconnect" option, or one still in "Error" after reconnecting, can't be fixed from the app; contact the support chat with the inbox's address. {${DFY}}`;
  const kept = `- A platform-managed inbox with no "Reconnect" option, or one still in "Error" 48 hours after reconnecting, can't be fixed from the app; contact the support chat with the inbox's address. {${DFY}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [vague, kept], who: [] }).refused,
    [vague]
  );
  const [note] = correctionNotes(DFY);
  assert.match(note, WAIT_BEFORE_SUPPORT);
  assert.match(note, SUPPORT_STRAIGHT_AWAY);
});

// Foreman#877 at Acquisity d058aaefecb1 (ENG-25924) and main before it gave
// only "up to 48 hours" for a reconnect; the page says most finish much faster
// and 48 hours is the outer limit. Right lines are the page's own wording and
// reworded versions of it.
test("a reconnect's 48 hours is the outer limit, and most finish much faster", () => {
  const support =
    '- No "Reconnect", or still "Error" after 48 hours: support chat with address.';
  const wrong = [
    '- "Error": "…" > "Reconnect" (platform-managed only). "OAuth reconnect initiated": up to 48 hours. "Reconnect requested": minutes, once per 24 hours.',
    '- "Error": "…" > "Reconnect" (platform-managed only), up to 48 hours.',
    '- A toast says "OAuth reconnect initiated. This may take up to 48 hours to complete."',
    '- "Error": "…" > "Reconnect", up to 48 hours.\n- "Reconnect requested" is faster: a few minutes.',
    '- "OAuth reconnect initiated": up to 48 hours. "Reconnect requested": faster, minutes, once per 24 hours.',
    '- "Reconnect requested": usually minutes. "OAuth reconnect initiated": up to 48 hours.',
    '- "OAuth reconnect initiated": up to 48 hours, no faster.',
    '- "OAuth reconnect initiated": up to 48 hours. "Reconnect requested": well before 48 hours.',
  ];
  for (const line of wrong) {
    assert.notDeepEqual(
      sectionProblems(DFY, section(DFY, line, support)),
      [],
      line
    );
  }
  const right = [
    RECONNECT_TIME,
    '- "OAuth reconnect initiated. This may take up to 48 hours to complete." Most reconnects finish much faster, but 48 hours is the outer limit.',
    '- "Error": "…" > "Reconnect" (platform-managed only). "OAuth reconnect initiated": usually much sooner, 48 hours at most. "Reconnect requested": minutes, once per 24 hours.',
    "- Most reconnects finish well before 48 hours, the outer limit.",
    '- "Reconnect requested": minutes. "OAuth reconnect initiated": most finish well before 48 hours.',
    '- "OAuth reconnect initiated": up to 48 hours, usually within minutes.',
    '- "OAuth reconnect initiated": up to 48 hours; most take far less.',
    '- "OAuth reconnect initiated. This may take up to 48 hours to complete." In practice it\'s usually seconds.',
  ];
  for (const line of right) {
    assert.deepEqual(
      sectionProblems(DFY, section(DFY, line, support)),
      [],
      line
    );
  }
  assert.match(correctionNotes(DFY)[0], MOST_FINISH_FASTER);
});
