import assert from "node:assert/strict";
import { test } from "node:test";
import { partsNote, stripGuideMdx } from "./widget-guide-articles.js";
import { splitGuideSections } from "./widget-guide-cache.js";
import { refuseBatch } from "./widget-guide-corrections.js";
import {
  leakedPartLabels,
  partOnlyLabels,
} from "./widget-guide-part-labels.js";

const SLUG = "cold-email-agent/settings";
const PART = `${SLUG}@cold_email_engine`;
const REFUSED =
  /quotes "Email sign-off", which only cold-email-agent\/settings@cold_email_engine has/u;

// Shaped like cold-email-agent/settings/index.mdx at Acquisity 67e85972dd75.
const SETTINGS = [
  "---",
  "title: Overview",
  "---",
  "",
  "**Agent automation** holds the **AI campaign management** switch.",
  "",
  '<FeatureGate feature="cold_email_engine">',
  "",
  "## Agent mode",
  "",
  "Your page shows **Agent mode** instead of **Agent automation**.",
  "",
  "### What goes in your emails",
  "",
  "It sits under **What it knows about you**.",
  "",
  "- **Email sign-off**: how every email ends.",
  "- **Guarantee and other customers**: **Your guarantee** and **Other customers you can name**.",
  "",
  "</FeatureGate>",
  "",
  "## If something's not right",
  "",
  "If you changed anything in **What goes in your emails**, click **Save changes**.",
].join("\n");

const page = stripGuideMdx(SETTINGS, SLUG, new Set(), {
  optIn: new Set(),
  titles: new Map([["cold_email_engine", "Agent mode"]]),
  version: new Set(),
});
const article = {
  file: `apps/web/content/docs/${SLUG}/index.mdx`,
  optIn: page.optIn,
  partNames: page.partNames,
  parts: page.parts,
  partTitles: page.partTitles,
  section: "cold-email-agent",
  slug: SLUG,
  text: page.body,
  title: page.title,
};

const own = (text: string) => splitGuideSections(text).get(SLUG) ?? "";

/** Foreman#811's page section, which every workspace sees. */
const LEAKED = `### Overview {slug: ${SLUG}}
Get here: "Settings" > "Acquisity Agent" > "Cold email"
- "Agent automation": "AI campaign management" is the master switch.

**"What goes in your emails"**
- It sits under "What it knows about you".
- "Email sign-off": how every email ends.
- "Guarantee and other customers": "Your guarantee" and "Other customers you can name".

### Agent mode {slug: ${PART}}
Get here: "Settings" > "Acquisity Agent" > "Cold email"
- The page shows "Agent mode" instead of "Agent automation".`;

/** The same facts with the part's labels in the part's section, as main's guide has them. */
const KEPT = `### Overview {slug: ${SLUG}}
Get here: "Settings" > "Acquisity Agent" > "Cold email"
- "Agent automation": "AI campaign management" is the master switch.
- Without Agent mode, the page shows "Agent automation".
- If you changed anything in "What goes in your emails", click "Save changes".

### Agent mode {slug: ${PART}}
Get here: "Settings" > "Acquisity Agent" > "Cold email"
- The page shows "Agent mode" instead of "Agent automation".
- "What goes in your emails" sits under "What it knows about you".
- "Email sign-off": how every email ends.
- "Guarantee and other customers": "Your guarantee" and "Other customers you can name".`;

test("a page's part-only labels are the bold ones it never names outside its parts", () => {
  assert.deepEqual(
    [...partOnlyLabels(article.text)],
    [
      ["Agent mode", PART],
      ["What it knows about you", PART],
      ["Email sign-off", PART],
      ["Guarantee and other customers", PART],
      ["Your guarantee", PART],
      ["Other customers you can name", PART],
    ]
  );
});

test("a page section quoting a part-only label is refused, on every try", () => {
  assert.deepEqual(leakedPartLabels(article, own(LEAKED)), [
    `${SLUG} quotes "What it knows about you", which only ${PART} has: put it in that part's section`,
    `${SLUG} quotes "Email sign-off", which only ${PART} has: put it in that part's section`,
    `${SLUG} quotes "Guarantee and other customers", which only ${PART} has: put it in that part's section`,
    `${SLUG} quotes "Your guarantee", which only ${PART} has: put it in that part's section`,
    `${SLUG} quotes "Other customers you can name", which only ${PART} has: put it in that part's section`,
  ]);
  assert.throws(() => refuseBatch([article], LEAKED, true), REFUSED);
});

test("a leak's refusal record quotes the page's lines that quote the label (ENG-25712)", () => {
  const lines: string[] = [];
  const { log } = console;
  console.log = (line: string) => lines.push(line);
  try {
    assert.throws(() => refuseBatch([article], LEAKED, true), REFUSED);
  } finally {
    console.log = log;
  }
  const record = lines.find((line) => line.startsWith("refused="));
  const refusals = JSON.parse(record?.slice("refused=".length) ?? "[]") as {
    lines: string[];
    rule: string;
  }[];
  assert.deepEqual(
    refusals.find((refusal) => refusal.rule.includes('"Email sign-off"'))
      ?.lines,
    ['- "Email sign-off": how every email ends.']
  );
});

test("the part-only labels in the part's own section, and a label the page names too, pass", () => {
  assert.deepEqual(leakedPartLabels(article, own(KEPT)), []);
  // The last try keeps a section short of a fact the page's correction requires.
  assert.doesNotThrow(() => refuseBatch([article], KEPT, true));
});

test("the parts note names each part's part-only labels", () => {
  assert.ok(
    partsNote(article).includes(
      `These labels are only in ${PART}, so only its section may quote them: "Agent mode", "What it knows about you", "Email sign-off", "Guarantee and other customers", "Your guarantee", "Other customers you can name".`
    )
  );
});

const CALLS = "crm/calls";
const UK_REFUSED =
  /quotes "UK numbers", which only crm\/calls@phone_calling has/u;

test("punctuation after a label, in the Help Centre or inside the guide's closing quote, or a \"...\" menu before it, doesn't hide it", () => {
  const calls = {
    slug: CALLS,
    text: `Calls.\n\n[GATED PART ${CALLS}@phone_calling]\n**UK numbers:** need an address.\n[END GATED PART ${CALLS}@phone_calling]`,
  };
  for (const line of [
    '- "UK numbers" need an address.',
    '- Add the address under "uk numbers."',
    '- Open "..." and select "UK numbers".',
  ]) {
    assert.throws(
      () =>
        refuseBatch(
          [calls],
          `### Calls {slug: ${CALLS}}\nGet here: "Calls"\n${line}`,
          true
        ),
      UK_REFUSED
    );
  }
});
