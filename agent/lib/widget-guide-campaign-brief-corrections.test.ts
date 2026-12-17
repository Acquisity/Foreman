import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionKeyInputs,
  correctionNotes,
  correctionWords,
  sectionProblems,
} from "./widget-guide-corrections.js";

const BRIEF = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
const HEAD = `### Campaign brief {slug: ${BRIEF}}\nGet here: In the left sidebar, click "Campaigns", open the campaign, then click the "Campaign brief" tab.`;

// Foreman#518's section at Acquisity f06427295d01, word for word: it keeps the
// standard answers but leaves out what the page says about checking lines,
// the price fallback and each card's contents (ENG-21934).
const THIN = `${HEAD}
- Tells the AI SDR how to answer this campaign's replies. Client users don't see it.
- No brief: "Fill it in from my setup" (no credits) or "Write it myself".
- Podcast, interview and direct campaigns have standard answers marked "Default, edit if different". "Only you can answer these": podcast show name, link (optional) and host; interview who runs it, what it's for, what people get, whether it's free. Direct has no card.
- "Is it free to be a guest?" is "Free" by default. It reads "Free, from your AI SDR settings" when "Guests never pay" is on, or "Set by your emails". "Change" picks "Free" or "There's a fee".
- "Don't use this line" turns off a standard answer. "Use it again" restores it.
- Prices, guarantees and "never promise" lines wait under "Waiting for your check". They stay unused until you click "Looks right", "Edit" then "Save and use", or "Remove".
- Cards: "What it knows", "Rules for this campaign", "When they say yes", "On phone calls" (only with AI phone calls).`;

// The Help Centre's own facts at Acquisity f06427295d01, one line each.
const FACTS = {
  cards: [
    '- "What it knows": "What we offer", "Who they are and how to talk to them" and "Proof they can mention".',
    '- "Rules for this campaign": "Promises the emails made", "Never say" and "Questions we can\'t answer".',
    '- "When they say yes": the next step, then it books a call or sends a link.',
  ],
  checkedLines: [
    '- A checked price or guarantee goes into "What we offer", and a checked "never promise" line into "Never say".',
  ],
  phone: [
    '- "On phone calls": only if your workspace has AI phone calls; what to ask or stress on a call. Email replies don\'t read it.',
  ],
  price: [
    "- Until you check a price, the AI SDR answers price questions from your Knowledge Base, or passes the thread to you if the answer isn't there.",
  ],
  save: [
    "- If you changed the brief and haven't saved it, the check buttons wait. Save the brief, then check the lines.",
  ],
  workspace: [
    "- The AI SDR still uses your workspace knowledge; the brief adds what's true for this campaign only.",
  ],
};

const STANDARD = [
  "- Every workspace has the tab unless campaign briefs or the AI SDR are turned off.",
  '- Podcast, interview and direct campaigns have standard answers marked "Default, edit if different". "Only you can answer these": podcast show name, link (optional) and host; interview who runs it, what it\'s for, what people get, whether it\'s free. Direct has no card.',
  '- "Is it free to be a guest?" is "Free" by default.',
  '- "Don\'t use this line" turns off a standard answer. "Use it again" restores it.',
  '- Prices, guarantees and "never promise" lines wait under "Waiting for your check". They stay unused until you click "Looks right", "Edit" then "Save and use", or "Remove".',
  '- Google reviews check: when the report ends on a call, set "Booking on the page" in the "Publish Report" step to "Show open times".',
];

const withFacts = (facts: typeof FACTS) =>
  [HEAD, ...STANDARD, ...Object.values(facts).flat()].join("\n");

test("Foreman#518's thin Campaign brief section is refused", () => {
  assert.notDeepEqual(sectionProblems(BRIEF, THIN), []);
});

test("a Campaign brief section with the Help Centre's facts passes", () => {
  assert.deepEqual(sectionProblems(BRIEF, withFacts(FACTS)), []);
});

test("dropping any one of the facts is refused", () => {
  for (const [fact, lines] of Object.entries(FACTS)) {
    for (const line of lines) {
      const section = withFacts({
        ...FACTS,
        [fact]: lines.filter((l) => l !== line),
      });
      assert.notDeepEqual(sectionProblems(BRIEF, section), [], line);
    }
  }
});

test("the card list without what each card holds is refused", () => {
  const section = withFacts({
    ...FACTS,
    cards: [
      '- Cards: "What it knows", "Rules for this campaign", "When they say yes".',
    ],
  });
  assert.notDeepEqual(sectionProblems(BRIEF, section), []);
});

test("lines that only look like a fact don't stand in for it", () => {
  const lookalikes: [keyof typeof FACTS, string[]][] = [
    ["save", ["- Unsaved brief edits can be saved or discarded."]],
    [
      "workspace",
      [
        "- Until you answer the interview cost question, the AI SDR only names a fee your brief, workspace knowledge or sent emails state.",
      ],
    ],
    [
      "cards",
      [
        ...FACTS.cards.filter((line) => !line.includes("When they say yes")),
        '- Google reviews check: in "When they say yes" pick "Make something for them"; if times can\'t be shown, the page falls back to the call link.',
      ],
    ],
  ];
  for (const [fact, lines] of lookalikes) {
    const problems = sectionProblems(
      BRIEF,
      withFacts({ ...FACTS, [fact]: lines })
    );
    assert.equal(problems.length, 1, lines.join("\n"));
  }
});

test("each half of a two-fact line is required on its own", () => {
  for (const [fact, half] of [
    [
      "checkedLines",
      '- A checked price or guarantee goes into "What we offer".',
    ],
    ["checkedLines", '- A checked "never promise" line goes into "Never say".'],
    ["phone", '- "On phone calls": only if your workspace has AI phone calls.'],
    ["phone", '- "On phone calls": what to ask or stress on a call.'],
    [
      "price",
      "- Until you check a price, the AI SDR answers price questions from your Knowledge Base.",
    ],
    [
      "price",
      "- If you haven't checked a price, the AI SDR answers from the Knowledge Base or passes the thread to you.",
    ],
  ] as const) {
    const section = withFacts({ ...FACTS, [fact]: [half] });
    assert.notDeepEqual(sectionProblems(BRIEF, section), [], half);
  }
});

test("the price fallback passes however the hand-over is worded", () => {
  for (const line of [
    "- Until you check a price, the AI SDR answers price questions from your Knowledge Base; if it isn't there, the thread goes to you.",
    "- Before a price is checked, price questions are answered from the Knowledge Base, or the conversation is handed to you when it has no answer.",
    "- Until you check a price, the AI SDR passes price questions to you only if the Knowledge Base does not have the answer.",
  ]) {
    assert.deepEqual(
      sectionProblems(BRIEF, withFacts({ ...FACTS, price: [line] })),
      [],
      line
    );
  }
});

test("rewordings of the facts pass", () => {
  const reworded = {
    cards: [
      '- Cards: "What it knows" (offer, who they are, proof); "Rules for this campaign" (promises the emails made, "Never say", questions we can\'t answer); "When they say yes" (next step: resource, call or link, with "Pricing guidance").',
    ],
    checkedLines: [
      '- Checked prices and guarantees go into "What we offer"; checked "never promise" lines go into "Never say".',
    ],
    phone: [
      '- "On phone calls" (shown only with AI phone calls) says what to ask or stress on calls; email replies ignore it.',
    ],
    price: [
      "- Before a price is checked, price questions are answered from the Knowledge Base, or the AI SDR hands the thread to you if it lacks one.",
    ],
    save: [
      "- Save unsaved brief changes first; the check buttons wait until you do.",
    ],
    workspace: [
      "- It doesn't replace workspace knowledge: the brief adds this campaign's facts on top of it.",
    ],
  };
  assert.deepEqual(sectionProblems(BRIEF, withFacts(reworded)), []);
});

test("the Campaign brief article is redistilled with room for these facts", () => {
  assert.equal(correctionKeyInputs(BRIEF).length, 1);
  assert.ok(correctionWords(BRIEF) >= 150);
  const [note] = correctionNotes(BRIEF);
  for (const fact of [
    "workspace knowledge",
    "haven't saved",
    '"What we offer"',
    '"Never say"',
    "Knowledge Base",
    '"On phone calls"',
  ]) {
    assert.ok(note?.includes(fact), fact);
  }
});
