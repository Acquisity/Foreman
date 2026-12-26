import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CANCEL_PAGE,
  CANCEL_PAGE_BEFORE,
  WHATS_NEW_PAGE,
  WHATS_NEW_PAGE_BEFORE,
} from "./widget-guide-added-parts.fixture.js";
import { previousNote, referenceFor } from "./widget-guide-references.js";
import {
  addedParts,
  answerLosses,
  lostGround,
} from "./widget-guide-validation.js";

const SLUG = "whats-new";
const PART = "Important updates that open by themselves";
const MAIN = [
  `### What's New {slug: ${SLUG}}`,
  `Get here: In the left sidebar, click "What's New".`,
  `- Updates, newest first; weekly issue: "This week's big one", "Also new", "Improvements", "Fixes".`,
  "- Left-menu card: click to read, or X to hide for good.",
  '- Page: "Big launches", "Search updates", "Show older weeks".',
  '- Stop emails: "Settings" > "Notifications" > "Product update emails".',
  "- Partner may turn it off.",
].join("\n");
// Foreman#745's section at ff88e930, written after the page gained the part.
const FOREMAN_745 = [
  `### What's New {slug: ${SLUG}}`,
  `Get here: In the left sidebar, click "What's New".`,
  `- Newest first; weekly issue: "This week's big one", "Also new", "Improvements", "Fixes".`,
  "- Menu card: click to read, X hides for good.",
  '- Page: "Big launches", "Search updates", "Show older weeks".',
  '- Stop emails: "Settings" > "Notifications" > "Product update emails".',
  "- Partner may turn it off (no weekly issue).",
].join("\n");

const losses = (section: string, page = WHATS_NEW_PAGE) =>
  answerLosses(
    section,
    MAIN,
    new Map([[SLUG, page]]),
    new Map([[SLUG, addedParts(page, WHATS_NEW_PAGE_BEFORE)]])
  );
const dropped = (section: string, page?: string) =>
  losses(section, page)[0].dropped;

test("the part What's New gained is found by its heading, with words only its lines have (ENG-25142)", () => {
  const parts = addedParts(WHATS_NEW_PAGE, WHATS_NEW_PAGE_BEFORE);
  assert.deepEqual(
    parts.map((p) => p.heading),
    [PART]
  );
  // Words from its lines, not its heading ("themselves"), and none the rest of
  // the page or a common-word list has ("call", "only", "until").
  assert.deepEqual(parts[0].words, [
    "important",
    "owner",
    "admin",
    "close",
    "never",
    "wait",
    "end",
  ]);
  assert.deepEqual(
    addedParts(WHATS_NEW_PAGE_BEFORE, WHATS_NEW_PAGE_BEFORE),
    []
  );
  // A page main's commit didn't have has no section to compare with.
  assert.deepEqual(addedParts(WHATS_NEW_PAGE, undefined), []);
});

test("Foreman#745's What's New section, which leaves the part out, has lost ground", () => {
  const [loss] = losses(FOREMAN_745);
  assert.deepEqual(loss.dropped, [`part: ${PART}`]);
  assert.ok(lostGround(loss));
  // Without the added parts, as before ENG-25142, nothing flags it.
  const [unchecked] = answerLosses(
    FOREMAN_745,
    MAIN,
    new Map([[SLUG, WHATS_NEW_PAGE]])
  );
  assert.equal(lostGround(unchecked), false);
});

test("repeating the heading, or one of the part's words, doesn't count as carrying it", () => {
  for (const line of [
    "- Important updates open by themselves.",
    "- Menu card: click to read, X closes it for good.",
    "- The weekly issue never shows in partner workspaces.",
  ]) {
    assert.deepEqual(
      dropped(`${FOREMAN_745}\n${line}`),
      [`part: ${PART}`],
      line
    );
  }
});

test("a section that carries the part is not flagged", () => {
  const right = `${FOREMAN_745}\n- Important updates open by themselves once, never over a call (they wait until it ends); some only for owners and admins.`;
  assert.deepEqual(dropped(right), []);
});

test("lines added under a heading main's page has are a part of their own, a reworded line isn't", () => {
  const card = "If the left menu is collapsed,";
  const at = WHATS_NEW_PAGE_BEFORE.indexOf(card);
  const page = (line: string) =>
    `${WHATS_NEW_PAGE_BEFORE.slice(0, at)}${line}\n\n${WHATS_NEW_PAGE_BEFORE.slice(at)}`;
  const steps = page(
    "Pinned launches stay highlighted in yellow for fourteen days after release."
  );
  const [part] = addedParts(steps, WHATS_NEW_PAGE_BEFORE);
  assert.equal(part.heading.startsWith("new lines under "), true);
  assert.deepEqual(dropped(FOREMAN_745, steps), [`${"part: "}${part.heading}`]);
  assert.deepEqual(
    dropped(
      `${FOREMAN_745}\n- Pinned launches stay highlighted for fourteen days.`,
      steps
    ),
    []
  );
  // The card's own sentence said again in other words brings no new words.
  assert.deepEqual(
    addedParts(
      page("Either way, the card is gone for good once you close it."),
      WHATS_NEW_PAGE_BEFORE
    ),
    []
  );
});

test("a retry's prompt names the heading the page gained", () => {
  const parts = addedParts(WHATS_NEW_PAGE, WHATS_NEW_PAGE_BEFORE);
  assert.deepEqual(
    referenceFor(WHATS_NEW_PAGE, WHATS_NEW_PAGE_BEFORE, MAIN, 40, parts).added,
    [PART]
  );
});

// Acquisity's "Why is my new campaign sending so few emails?" bullet before
// and after 1e82e28c5dda (ENG-25420), which Foreman#854 left out after a retry.
const CAPPED_BEFORE =
  "- **New contacts are capped.** Each day a campaign spends at most about 70% of its daily limit on new contacts and keeps the rest for follow-ups. New campaigns send due follow-ups first, unless you set new contacts to go first in the campaign's sending limits, so on a day when shared or ramping inboxes have little room, new contacts get what is left.";
const CAPPED_AFTER =
  "- **New contacts are capped.** Each day a campaign spends at most about 70% of its daily limit on new contacts and keeps the rest for follow-ups. New campaigns send due follow-ups first, unless you set new contacts to go first in the campaign's sending limits. Older campaigns made in Acquisity are being moved to the same order, and a copy keeps the order of the campaign it was made from. So on a day when shared or ramping inboxes have little room, new contacts get what is left.";
const sendingPage = (capped: string) =>
  [
    "Low volume in the first day or two of a brand-new campaign is expected.",
    "## Why the first days are lower",
    "- **Launch timing.** A campaign launched mid-day only uses what's left of that day.",
    capped,
    "## How to tell a healthy start from a real problem",
    "- **Healthy**: the daily count is small but increasing.",
  ].join("\n");
const SENDING_MAIN = [
  "### Why is my new campaign sending so few emails? {slug: few-emails}",
  "- Causes: mid-day launch, new contacts ~70%.",
  "- Rising is healthy.",
].join("\n");

test("a distill is shown the lines a page gained under a heading it had, not only that heading (ENG-25781)", () => {
  const before = sendingPage(CAPPED_BEFORE);
  const after = sendingPage(CAPPED_AFTER);
  const parts = addedParts(after, before);
  assert.deepEqual(
    parts.map((p) => p.heading),
    ['new lines under "Why the first days are lower"']
  );
  const note = previousNote(
    "few-emails",
    referenceFor(after, before, SENDING_MAIN, 10, parts),
    false
  );
  assert.ok(note.includes(CAPPED_AFTER), note);
  assert.ok(note.includes("Why the first days are lower"), note);
});

test("a retry is told what its last version left out (ENG-25781)", () => {
  const before = sendingPage(CAPPED_BEFORE);
  const after = sendingPage(CAPPED_AFTER);
  const missed = ['part: new lines under "Why the first days are lower"'];
  const note = previousNote(
    "few-emails",
    {
      ...referenceFor(
        after,
        before,
        SENDING_MAIN,
        10,
        addedParts(after, before)
      ),
      missed,
    },
    true
  );
  assert.ok(note.includes(`left out: "${missed[0]}"`), note);
  assert.ok(note.includes(CAPPED_AFTER), note);
  // A first distill has nothing it left out yet.
  assert.equal(
    previousNote(
      "few-emails",
      referenceFor(after, before, SENDING_MAIN, 10, addedParts(after, before)),
      false
    ).includes("left out"),
    false
  );
});

// Main's cancel section at 403f8eb4, and Foreman#859's, which leaves out that
// a domain another billing account still sends from keeps billing.
const CANCEL = "workspace-settings/cancel";
const CANCEL_MAIN = [
  `### Cancel your plan, domains or inboxes {slug: ${CANCEL}}`,
  "- Plan and domains cancel separately.",
  '- Ends at period end: campaigns stop, its domains cancel, warm-up lost; "Reactivate Subscription" before.',
  "- One inbox can't be cancelled; \"Pause\" doesn't stop billing.",
].join("\n");
const FOREMAN_859 = [
  `### Cancel your plan, domains or inboxes {slug: ${CANCEL}}`,
  "- Plan and domains cancel separately. Cancel both to stop all billing.",
  "- Plan (Owner only): ... It ends for every workspace it covers.",
  '- At period end, campaigns stop, billed domains and inboxes cancel, and warm-up is lost. Before then, click "Reactivate Subscription".',
  "- One inbox can't be cancelled. \"Pause\" doesn't stop billing.",
].join("\n");
const cancelDropped = (section: string) =>
  answerLosses(
    section,
    CANCEL_MAIN,
    new Map([[CANCEL, CANCEL_PAGE]]),
    new Map([[CANCEL, addedParts(CANCEL_PAGE, CANCEL_PAGE_BEFORE)]])
  )[0].dropped;
const STOPS = 'part: new lines under "What stops when your plan ends"';

test("a sentence a page gained in words it already used is a part (ENG-25802)", () => {
  const parts = addedParts(CANCEL_PAGE, CANCEL_PAGE_BEFORE);
  assert.deepEqual(
    parts.map((p) => p.heading),
    ['new lines under "What stops when your plan ends"']
  );
  // The sentence's words its heading didn't already use: "domain",
  // "billing" and "stop" were there, and "doesn't" is no word.
  assert.deepEqual(parts[0].words, []);
  assert.deepEqual(parts[0].sentences, [
    ["another", "account", "send", "running"],
  ]);
  assert.deepEqual(cancelDropped(FOREMAN_859), [STOPS]);
  assert.deepEqual(
    cancelDropped(
      `${FOREMAN_859}\n- A domain another billing account still sends from keeps running and billing; contact support to move it.`
    ),
    []
  );
});

test("unrelated lines holding the page's common words don't carry the sentence (ENG-25802)", () => {
  assert.deepEqual(
    cancelDropped(
      `${FOREMAN_859}\n- Contact support for help.\n- Whop billing: manage it in your Whop account.`
    ),
    [STOPS]
  );
});

test("each new sentence under a heading is checked on its own (ENG-25802)", () => {
  const line =
    "Their warm-up is lost, so new inboxes would start warming up from zero.";
  const archived = "Archived tallies remain viewable forever.";
  const domain =
    "A domain that a workspace on another billing account still sends from keeps running.";
  const ledgers = "Quarterly ledgers export instantly overnight.";
  for (const [second, words, carried] of [
    // Told in the page's words, so its words are those the heading hadn't used.
    [
      domain,
      ["another", "account", "send", "running"],
      "A domain another billing account sends from keeps running.",
    ],
    // Its own new words, which two of the first's mustn't stand for.
    [
      ledgers,
      ["quarterly", "ledger", "export", "instantly", "overnight"],
      "Quarterly ledgers export overnight.",
    ],
  ] as const) {
    const page = CANCEL_PAGE_BEFORE.replace(
      line,
      `${line} ${archived} ${second}`
    );
    const [part] = addedParts(page, CANCEL_PAGE_BEFORE);
    assert.deepEqual(part.sentences, [
      ["archived", "tallie", "remain", "viewable", "forever"],
      words,
    ]);
    const lost = (section: string) =>
      answerLosses(
        section,
        CANCEL_MAIN,
        new Map([[CANCEL, page]]),
        new Map([[CANCEL, [part]]])
      )[0].dropped;
    const first = `${FOREMAN_859}\n- Archived tallies remain viewable.`;
    assert.deepEqual(lost(first), [STOPS], second);
    assert.deepEqual(lost(`${first}\n- ${carried}`), [], second);
  }
});

test("a sentence reworded in the heading's own words is not a part (ENG-25802)", () => {
  // "You won't be charged again" became "... charged for the plan again".
  const page = CANCEL_PAGE.replace(
    CANCEL_PAGE.slice(
      CANCEL_PAGE.indexOf(" A domain that"),
      CANCEL_PAGE.indexOf(" Contact support") +
        " Contact support to move that billing.".length
    ),
    ""
  );
  assert.deepEqual(addedParts(page, CANCEL_PAGE_BEFORE), []);
});

test("the lines the generator writes around a gate, and link-only lines, are no new sentence (ENG-25802)", () => {
  const stops = "### What stops when your plan ends";
  const part = "workspace-settings/cancel@cold_email_engine";
  const note = "Only on workspaces with Cold Email Engine.";
  for (const wrapped of [
    `[GATED PART ${part}]\n- Your campaigns stop sending.\n[END GATED PART ${part}]`,
    `Note: ${note}\n- Your campaigns stop sending.\n(End of the part that is only on workspaces with Cold Email Engine.)`,
    "- Your campaigns stop sending.\n- [Cold Email Engine pricing tiers explained](/docs/cold-email-agent/concepts/engine-pricing-tiers)",
  ]) {
    const page = CANCEL_PAGE_BEFORE.replace(
      "- Your campaigns stop sending.\n",
      ""
    ).replace(stops, `${stops}\n\n${wrapped}`);
    assert.deepEqual(addedParts(page, CANCEL_PAGE_BEFORE), [], wrapped);
  }
});

test("a section must still hold the part's own words when a sentence is checked on its own (ENG-25802)", () => {
  const before = "## Plans\nOld line here.\n## Other\nMango sits here.";
  const after = before.replace(
    "Old line here.",
    "Old line here.\nAlpha bravo charlie mango. Echo foxtrot."
  );
  const parts = addedParts(after, before);
  assert.deepEqual(
    parts.map((p) => [p.words, p.sentences]),
    [
      [
        ["alpha", "bravo", "charlie", "echo", "foxtrot"],
        [["alpha", "bravo", "charlie", "mango"]],
      ],
    ]
  );
  const [loss] = answerLosses(
    "### P {slug: p}\n- Alpha mango.",
    "### P {slug: p}\n- Old.",
    new Map([["p", after]]),
    new Map([["p", parts]])
  );
  assert.deepEqual(loss.dropped, ['part: new lines under "Plans"']);
});
