import assert from "node:assert/strict";
import { test } from "node:test";
import { articleCacheEntries } from "./widget-guide-cache.js";
import { section } from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  failedChecks,
  sectionUnderNewCorrection,
  storedArticleSection,
  summaryOutcome,
} from "./widget-guide-corrections.js";

// Foreman#839 redid 7 sections whose pages hadn't changed because Foreman#838
// edited their corrections, and dropped facts the pages still state (ENG-25707).

const ONBOARDING = "onboarding";

/** Main's onboarding section at f10529cb, from Acquisity c0658e3028c0. */
const MAIN_ONBOARDING = section(
  ONBOARDING,
  'Get here: "Settings" > "General" > "Reset onboarding" (owners, admins); unfinished onboarding opens on sign-in',
  "",
  `- About 3 min, progress saved. Screens: "Get started", website ("I don't have one yet"), workspace (workspace name, full name, job title; optional pictures), "What do you sell?", "Pick your plan", calendar and meeting link, "Ready".`,
  '- Scan fails: "Try again", "Edit website", "Continue without website".',
  `- "I don't know yet": your AI SDR asks when you create your first campaign. Some accounts see "Show me my leads", then "Continue".`,
  '- Answers are saved to "Settings" > "Acquisity Brain" on Cold Email Agent workspaces, for everyone except Clients.',
  '- "Base" is free, no card. Paid ("Pro"): checkout, then a setup page (keep open; "Check again" or "Try again"). "Annual": "Coming soon". "Add promotion code" at checkout.',
  '- "Connect Google"/"Connect Outlook"; "Connect Zoom" or "Use my own link"; "Skip for now", but no booking until both are set (add in "Settings"). Email access shows your last 90 days of emails with people in your CRM on their records.',
  '- Onboarding does not create a cold email campaign, CRM contacts or client workspace data. "Exit onboarding" deletes answers.',
  "- Activation fails: use the same activation button again, then ask in the support chat."
);

/** Foreman#839's workspace screen line, which dropped the optional pictures. */
const PR839_ONBOARDING = MAIN_ONBOARDING.replace("; optional pictures", "");

const onboarding = (corrections: readonly string[]) => ({
  article: {
    slug: ONBOARDING,
    text: "## What Happens During Onboarding",
    title: "Complete the Guided Setup",
  },
  corrections,
  model: "m",
  prompt: "p",
});

/** The cache a run writes after storing `text` under an earlier correction of the page. */
const storedUnderEarlierCorrection = (text: string) =>
  Object.fromEntries(
    articleCacheEntries(onboarding(["an earlier correction"]), text, "")
  );

test("onboarding keeps the workspace screen's optional pictures", () => {
  assert.deepEqual(
    failedChecks(ONBOARDING, PR839_ONBOARDING).map((c) => c.kind),
    ["missing"]
  );
  assert.deepEqual(failedChecks(ONBOARDING, MAIN_ONBOARDING), []);
  assert.deepEqual(
    failedChecks(
      ONBOARDING,
      PR839_ONBOARDING.replace(
        "job title)",
        "job title, with optional workspace and profile pictures)"
      )
    ),
    []
  );
});

test("an unchanged page's section is kept as it was when only its correction changed and it passes the new one", () => {
  const now = onboarding(correctionKeyInputs(ONBOARDING));
  assert.equal(
    sectionUnderNewCorrection(
      storedUnderEarlierCorrection(MAIN_ONBOARDING),
      now,
      "",
      false
    ),
    MAIN_ONBOARDING
  );
});

test("a section the new correction refuses, or any with --full, is distilled again", () => {
  const now = onboarding(correctionKeyInputs(ONBOARDING));
  assert.equal(
    sectionUnderNewCorrection(
      storedUnderEarlierCorrection(PR839_ONBOARDING),
      now,
      "",
      false
    ),
    undefined
  );
  assert.equal(
    sectionUnderNewCorrection(
      storedUnderEarlierCorrection(MAIN_ONBOARDING),
      now,
      "",
      true
    ),
    undefined
  );
});

test("a changed page, prompt or note gets no earlier section", () => {
  const now = onboarding(correctionKeyInputs(ONBOARDING));
  const cache = storedUnderEarlierCorrection(MAIN_ONBOARDING);
  for (const changed of [
    { ...now, article: { ...now.article, text: "A new step." } },
    { ...now, prompt: "a new prompt" },
    { ...now, notes: ["how to write its gated parts"] },
  ]) {
    assert.equal(
      sectionUnderNewCorrection(cache, changed, "", false),
      undefined
    );
  }
});

test("Home's summary keeps that Calls booked leaves out imported appointments", () => {
  const cannot839 = [
    '- On Home, "Open pipeline" ignores the chosen period. {dashboard}',
    '- On Home, the detail view is only for "Calls booked" and "Positive reply rate". {dashboard}',
  ];
  const missing = (cannot: string[]) =>
    summaryOutcome(
      ["## Who can do what", "## What Acquisity cannot do", ...cannot].join(
        "\n"
      ),
      ["dashboard"]
    ).missing;
  assert.equal(missing(cannot839).length, 1);
  // Main's guide at f10529cb.
  assert.deepEqual(
    missing([
      ...cannot839,
      '- On Home, "Calls booked" excludes imported appointments. {dashboard}',
    ]),
    []
  );
  assert.deepEqual(
    missing([
      ...cannot839,
      '- Imported appointments are left out of "Calls booked" on Home. {dashboard}',
    ]),
    []
  );
});

test("the generator's lookup tells a section reused under a new correction from one stored under its own", () => {
  const now = onboarding(correctionKeyInputs(ONBOARDING));
  assert.deepEqual(
    storedArticleSection(
      storedUnderEarlierCorrection(MAIN_ONBOARDING),
      now,
      "",
      false
    ),
    { text: MAIN_ONBOARDING, underNewCorrection: true }
  );
  assert.deepEqual(
    storedArticleSection(
      Object.fromEntries(articleCacheEntries(now, MAIN_ONBOARDING, "")),
      now,
      "",
      false
    ),
    { text: MAIN_ONBOARDING, underNewCorrection: false }
  );
  assert.equal(
    storedArticleSection(
      storedUnderEarlierCorrection(PR839_ONBOARDING),
      now,
      "",
      false
    ),
    undefined
  );
});
