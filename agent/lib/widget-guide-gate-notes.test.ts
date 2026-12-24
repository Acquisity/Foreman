import assert from "node:assert/strict";
import { test } from "node:test";
import { articleNotes, stripGuideMdx } from "./widget-guide-articles.js";
import { articleChecks, refuseBatch } from "./widget-guide-corrections.js";
import {
  droppedGateNotes,
  gateNoteFeatures,
} from "./widget-guide-gate-notes.js";

// onboarding/index.mdx at Acquisity 2ca5b06aecef: the first-campaign chat sits
// inside four gates. Acquisity Agent is a version feature, so all four are
// spelled out as notes. The slug is made up, so only this check reads it.
const SLUG = "help/first-campaign-chat";
const ASKED_AGAIN = /first-campaign-chat lacks \/Big Daddy Agent\/iu/u;
const ONBOARDING = [
  "---",
  "title: Complete the Guided Setup",
  "---",
  "",
  "Onboarding does not create a cold email campaign.",
  "",
  '<FeatureGate feature="acquisity_agent">',
  '<FeatureGate feature="cold_email_agent">',
  '<FeatureGate feature="cold_email_engine">',
  '<FeatureGate feature="big_daddy_agent">',
  "",
  "After setup finishes, workspace owners and admins can open the guided first-campaign chat from **Home** or **Chat**.",
  "",
  "</FeatureGate>",
  "</FeatureGate>",
  "</FeatureGate>",
  "</FeatureGate>",
].join("\n");
const GATES = {
  optIn: new Set<string>(),
  titles: new Map([
    ["acquisity_agent", "Acquisity Agent"],
    ["big_daddy_agent", "Big Daddy Agent"],
    ["cold_email_agent", "Cold Email Agent"],
    ["cold_email_engine", "Cold Email Engine"],
  ]),
  version: new Set(["acquisity_agent"]),
};
const page = stripGuideMdx(ONBOARDING, SLUG, new Set(), GATES);
const article = {
  file: "apps/web/content/docs/onboarding/index.mdx",
  optIn: false,
  partNames: page.partNames,
  parts: page.parts,
  partTitles: page.partTitles,
  section: "help",
  slug: SLUG,
  text: page.body,
  title: page.title,
};
const section = (line: string) =>
  [
    `### Complete the Guided Setup {slug: ${SLUG}}`,
    '- "I don\'t know yet": saved to "Settings" > "Acquisity Brain" (Cold Email Agent workspaces, not Clients).',
    "- Creates no campaign, CRM contacts or client workspace data.",
    line,
  ].join("\n");
// Foreman#833's line, and main's at Acquisity 66af67b58989.
const DROPPED = section(
  '- With Acquisity Agent on, owners/admins: first-campaign chat from "Home" or "Chat".'
);
const KEPT = section(
  '- With Acquisity Agent, Cold Email Agent, Cold Email Engine and Big Daddy Agent on, owners/admins: first-campaign chat from "Home" or "Chat".'
);

test("a page's nested gate notes name each feature the section must keep", () => {
  assert.deepEqual(gateNoteFeatures(article.text), [
    "Acquisity Agent",
    "Cold Email Agent",
    "Cold Email Engine",
    "Big Daddy Agent",
  ]);
  assert.deepEqual(
    droppedGateNotes(article, DROPPED).map(({ kind, pattern }) => [
      kind,
      String(pattern),
    ]),
    [
      ["missing", "/Cold Email Engine/iu"],
      ["missing", "/Big Daddy Agent/iu"],
    ]
  );
  assert.deepEqual(droppedGateNotes(article, KEPT), []);
  // The two dropped features, and "Home" and "Chat" quoted without them (ENG-25702).
  assert.equal(articleChecks(article, DROPPED).length, 4);
});

test("a section dropping a gate's feature is asked again, and kept on the last try", () => {
  assert.throws(() => refuseBatch([article], DROPPED, false), ASKED_AGAIN);
  assert.doesNotThrow(() => refuseBatch([article], DROPPED, true));
  assert.doesNotThrow(() => refuseBatch([article], KEPT, false));
});

test("only an article with spelled-out gates gets the feature conditions note", () => {
  const [note] = articleNotes(article);
  assert.ok(note.startsWith("\n\nFEATURE CONDITIONS:"), note);
  assert.ok(note.includes('"Big Daddy Agent"'), note);
  assert.deepEqual(
    articleNotes({
      ...article,
      text: "Onboarding does not create a cold email campaign.",
    }),
    []
  );
});
