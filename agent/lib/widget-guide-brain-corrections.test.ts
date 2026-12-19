import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionKeyInputs,
  correctionNotes,
  refuseSummaryLines,
  summaryOutcome,
} from "./widget-guide-corrections.js";

const BRAIN = "workspace-settings/acquisity-brain";

const NOTE_FACTS = [
  /Where turned on/u,
  /finished the older cold email setup/u,
  /Teach Acquisity about your business/u,
  /connected AI saves/iu,
  /knowledge base/iu,
  /tells an agent what to do/u,
];

const line = (text: string) => `- ${text} {${BRAIN}}`;

// Wrong lines are Foreman#518's at 654ae7c3 (ENG-23163) and the ones its
// earlier heads drew Cubic and CodeRabbit findings on. On the Help Centre page
// (Acquisity bc0388d28c28) the tabs, "Waiting for you", "Let your own AI fill
// this in", the connected AI, the AI SDR's questions, mailbox drafts and the
// older-setup draft sit in the acquisity_agent gate, which is off for most
// workspaces; there Members open the Brain and save changes.
const WRONG = [
  'Owners and Admins change the shared "Your business" memories; everyone on the team sees them, and Members can read them.',
  'Owners and Admins add and edit "Your business" memories; Members can read them.',
  'Owners and Admins see everything under "Waiting for you"; Members see only suggestions that are just for them.',
  'Owners and Admins see "Let your own AI fill this in" at the top of the page until 3 answers are accepted.',
  "A connected AI, or the Acquisity Agent in a chat, can list, edit, replace, delete and restore memories and accept or dismiss suggestions, under the same rules as the page: only Owners and Admins can change them.",
  "Owners and Admins also see the questions the AI SDR couldn't answer when they ask the Acquisity Agent what Acquisity Brain is missing, and can answer one in the chat.",
  'Anyone can add "Just for you" memories on "Just you"; only the Acquisity Agent uses them when it works for you.',
  "When the Acquisity Agent drafts from a connected Google or Outlook mailbox, Members get drafts for their own writing style; Owners and Admins also get drafts for the workspace.",
  "When the Brain is empty after the older cold email setup, the Acquisity Agent drafts it from that setup the first time an Owner or Admin opens the Brain page.",
  "Everyone in the workspace sees and edits the same Acquisity Brain, except the booking link and how it books calls, which are each person's own.",
  'Memories in the Brain are knowledge, not rules, even when one says "never".',
  "What your own AI writes never goes straight into use; it waits as suggestions.",
  'Members can save their name and links on the "Details" tab.',
].map(line);

// Main's lines at 37e81f4e that keep "Where turned on", #518's lines that are
// true on every workspace, and the wrong lines rewritten to the page.
const RIGHT = [
  "Owners, Admins and Members can open Acquisity Brain and save changes; Client users don't see it.",
  'Where turned on, Owners and Admins add and edit "Your business" memories; Members can read them.',
  'Where turned on, in "Your business" everyone on the team sees the answers, but Owners and Admins change them.',
  'Where turned on, in "Waiting for you", Owners and Admins see everything; Members see only suggestions that are just for them.',
  'Where turned on, Owners and Admins see "Let your own AI fill this in" at the top of the page until 3 answers are accepted.',
  'Where turned on, "Just for you" memories on "Just you" can be added by anyone, and only the Acquisity Agent uses them when it works for you.',
  "Where turned on, Owners and Admins also see the questions the AI SDR couldn't answer and can answer one in the chat.",
  "Where turned on, the Acquisity Agent drafts the Brain from the older cold email setup the first time an Owner or Admin opens the Brain page, if the workspace finished that setup but its Brain is still empty.",
  "Where turned on, after you connect a Google or Outlook business mailbox, Members get drafts for their own writing style; Owners and Admins also get drafts for the workspace.",
  "Without the Acquisity Agent layout, everyone in the workspace sees and edits the same Acquisity Brain, except the booking link and how it books calls.",
  'Your booking link and "How it books calls" are your own: each person who opens Acquisity Brain sees and saves their own.',
  '"Job title" is your own title and is the same as "Job title" in "Settings" > "Profile"; each teammate sets their own.',
  'The AI SDR\'s knowledge-base parts in Brain are knowledge, not rules, even when one says "never".',
  "Owners, Admins and Members can describe your business in the Brain and save it.",
  "Members can tell the Acquisity Agent about your business in a chat.",
  'On workspaces with the Acquisity Agent layout, Owners and Admins edit "Your business"; Members can read them.',
  'With the Acquisity Agent, Members can read "Your business" but only Owners and Admins change it.',
  'Where turned on, Members save their name and links on the "Details" tab.',
].map(line);

test("Brain role lines about the Acquisity Agent layout without its condition are dropped", () => {
  const { refused } = refuseSummaryLines({ cannot: [], who: WRONG });
  assert.deepEqual(refused, WRONG);
});

test("Brain lines that keep the condition, or are true everywhere, are kept", () => {
  const { refused } = refuseSummaryLines({ cannot: RIGHT, who: RIGHT });
  assert.deepEqual(refused, []);
});

test("the role summary is asked again until Members' Your business limit keeps its condition", () => {
  const whoMissing = (lines: string[]) =>
    summaryOutcome(["## Who can do what", ...lines].join("\n"), [
      BRAIN,
    ]).missing.filter((gap) => gap.includes('("who")'));
  assert.equal(whoMissing(WRONG).length, 1);
  assert.deepEqual(whoMissing(RIGHT), []);
});

test("the Brain note names the Acquisity Agent layout's condition and the page's other conditions", () => {
  const [note] = correctionNotes(BRAIN);
  for (const fact of NOTE_FACTS) {
    assert.match(note, fact);
  }
});

// Foreman#681's limits at 15f72fc9 and lines ENG-23163 kept (ENG-24974): on
// the Help Centre page (Acquisity 354776ec0ad1) "Generate with Acquisity",
// every Brain draft, "Show and episode links", what you paste from your own
// AI, the mailbox read and the duplicate check sit in the acquisity_agent gate,
// so a limit about them keeps its condition.
const GATED_REQUIREMENT = /Generate with Acquisity|never include/u;

const GATED_WRONG = [
  '"Generate with Acquisity" skips "Show and episode links" (you add those yourself) and doesn\'t fill your setup answers, such as your website and what you sell.',
  "Drafts never include bank, card, tax or registration numbers, passwords or keys.",
  "A draft is skipped when its source says the opposite, such as a different price, or excludes where the draft says includes; if that check can't run, the drafts still wait for your review.",
  "Draft campaigns never include bank, card, tax or registration numbers.",
  'The Cold Email Agent never uses "Show and episode links" when it writes your emails or campaign brief; campaigns still launch without them.',
  "When the Acquisity Agent reads your last 90 days of emails after you connect a business mailbox, it never saves the emails themselves.",
  "A memory added through the API isn't held for review and isn't checked for duplicates.",
  "If the duplicate check can't run, a new memory is saved as new.",
  "Only one nightly campaign suggestion of each kind waits at a time, and one you dismiss never comes back.",
  'A "Use when" line makes a memory a rule only when it tells an agent what to do.',
  "A suggestion that disagrees with one of the Brain's parts doesn't show \"Replaces:\".",
  'Your "Just for you" memories are never compared with the workspace\'s when checking for duplicates or disagreements.',
  "What you paste from your own AI never goes straight into use; it waits as suggestions.",
  'Nothing waiting under "Waiting for you" is used until you accept it.',
  "Output pasted from your own AI never goes straight into use; it waits as suggestions.",
  "When you connect a Google or Outlook business mailbox, the Acquisity Agent skips a conversation when everyone else in it uses a personal address such as Gmail or Outlook.",
].map(line);

const GATED_RIGHT = [
  'Where turned on, "Generate with Acquisity" skips "Show and episode links" (you add those yourself) and doesn\'t fill your setup answers, such as your website and what you sell.',
  "Where turned on, drafts never include bank, card, tax or registration numbers, passwords or keys.",
  'Where turned on, the Cold Email Agent never uses "Show and episode links"; campaigns still launch without them.',
  "Where turned on, what you paste from your own AI never goes straight into use; it waits as suggestions.",
  'Where turned on, nothing in "Waiting for you" is used until you accept it.',
  "Your booking link and how it books calls are your own: each person who opens the Brain sees and saves their own.",
  "Where turned on, only one nightly campaign suggestion of each kind waits at a time.",
  "Saving an answer in the notification's answer box doesn't email the lead.",
  "The grey example text inside an empty Brain field isn't saved and no agent uses it.",
  "A draft campaign made through the public API needs only who you sell to and what you sell, not your job title.",
].map(line);

test("Brain limits about a layout-only part without the layout's condition are dropped", () => {
  const { refused } = refuseSummaryLines({ cannot: GATED_WRONG, who: [] });
  assert.deepEqual(refused, GATED_WRONG);
});

test("Brain layout-only limits that keep the condition, or are true everywhere, are kept", () => {
  const { refused } = refuseSummaryLines({ cannot: GATED_RIGHT, who: [] });
  assert.deepEqual(refused, []);
});

test("the limits summary is asked again until Generate with Acquisity and the drafts limit keep their condition", () => {
  const cannotMissing = (lines: string[]) =>
    summaryOutcome(["## What Acquisity cannot do", ...lines].join("\n"), [
      BRAIN,
    ]).missing.filter((gap) => GATED_REQUIREMENT.test(gap));
  assert.equal(cannotMissing(GATED_WRONG).length, 2);
  assert.deepEqual(cannotMissing(GATED_RIGHT), []);
});

test("a Brain gated part's summary lines get the Brain page's corrections", () => {
  // ENG-25041: the generator writes workspace-settings/acquisity-brain's
  // calendly_integration block as its own section, cited by its own slug.
  const part = `${BRAIN}@calendly_integration`;
  const fromPart = GATED_WRONG.map((wrong) =>
    wrong.replace(`{${BRAIN}}`, `{${part}}`)
  );
  assert.deepEqual(
    refuseSummaryLines({ cannot: fromPart, who: [] }).refused,
    fromPart
  );
  assert.deepEqual(correctionNotes(part), correctionNotes(BRAIN));
  assert.deepEqual(correctionKeyInputs(part), correctionKeyInputs(BRAIN));
  assert.notDeepEqual(correctionKeyInputs(part), []);
});

test("the Brain is never said to be off for an account", () => {
  // Foreman#746 at 9b19be8a; the Help Centre dropped this at Acquisity 3a127620b88c (ENG-25146).
  const wrong = [
    line(
      `If you don't see Acquisity Brain in "Settings", it isn't turned on for your account yet.`
    ),
  ];
  const right = [
    line(
      "Every workspace with the Cold Email Agent has Acquisity Brain; there is nothing to turn on. Client users don't see it."
    ),
    line(
      'Where turned on, nothing in "Waiting for you" is used until you accept it.'
    ),
  ];
  assert.deepEqual(
    refuseSummaryLines({ cannot: [...wrong, ...right], who: [] }).refused,
    wrong
  );
});
