import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertGuideCallStopped,
  cachedGuideText,
  checkedGuideCall,
  citeParts,
  countedGuideAttempt,
  guideArticleKey,
  guideArtifactsEqual,
  guideCallKey,
  guideLimitsCitations,
  joinGuideLimits,
  parseGuideCache,
  partHolding,
  previousSummary,
  previousSummaryNote,
  reusedArticleSection,
  splitGuideLimits,
  splitGuideSections,
  storedSection,
} from "./widget-guide-cache.js";

const FAILED_BATCH =
  /batch 7: Error: (transport|distill call ended with length)/u;
const BAD_BATCH = /batch 3: Error: bad slug/u;

test("only a batch whose prompt, model or articles changed calls the model again", () => {
  const key = (model: string, system: string, articles: string) =>
    guideCallKey(model, "32000", system, articles);
  const before = [key("m", "prompt", "a1"), key("m", "prompt", "b1")];
  const cache = { [before[0]]: "section a", [before[1]]: "section b" };

  const after = [key("m", "prompt", "a1"), key("m", "prompt", "b2")];
  assert.deepEqual(
    after.map((k) => cachedGuideText(cache, k, false)),
    ["section a", undefined]
  );
  assert.equal(
    cachedGuideText(cache, key("m", "new prompt", "a1"), false),
    undefined
  );
  assert.equal(
    cachedGuideText(cache, key("other", "prompt", "a1"), false),
    undefined
  );
  assert.equal(cachedGuideText(cache, before[0], true), undefined);
  // Joined inputs cannot collide: ("ab", "c") is not ("a", "bc").
  assert.notEqual(guideCallKey("ab", "c"), guideCallKey("a", "bc"));
});

test("a batch that fails its check is distilled again, alone and at most the given times", async () => {
  const check = (text: string) => {
    if (text.startsWith("bad")) {
      throw new Error("bad slug");
    }
    return text.toUpperCase();
  };
  const replies = (texts: string[], fresh = true) => {
    let calls = 0;
    const distill = () => {
      calls += 1;
      return Promise.resolve({ fresh, text: texts[calls - 1] ?? "bad" });
    };
    return { calls: () => calls, distill };
  };

  const recovers = replies(["bad", "good"]);
  assert.deepEqual(
    await checkedGuideCall("batch 3", 3, recovers.distill, check),
    { fresh: true, text: "GOOD" }
  );
  assert.equal(recovers.calls(), 2);

  const fails = replies([]);
  await assert.rejects(
    checkedGuideCall("batch 3", 3, fails.distill, check),
    BAD_BATCH
  );
  assert.equal(fails.calls(), 3);

  const cached = replies([], false);
  await assert.rejects(
    checkedGuideCall("batch 3", 3, cached.distill, check),
    BAD_BATCH
  );
  assert.equal(cached.calls(), 1);
});

test("guide cache accepts only hash-to-text data and compares pending artifacts", () => {
  const key = guideCallKey("batch");
  const source = JSON.stringify({ [key]: "text" });
  assert.deepEqual(parseGuideCache(source), { [key]: "text" });
  for (const invalid of [
    "[]",
    "null",
    '{"not-a-hash":"text"}',
    JSON.stringify({ [key]: 42 }),
  ]) {
    assert.throws(() => parseGuideCache(invalid));
  }
  const before = { cache: source, guide: "guide" };
  assert.equal(
    guideArtifactsEqual(before, {
      cache: JSON.stringify({ [key]: "text" }, null, 2),
      guide: "guide",
    }),
    true
  );
  assert.equal(
    guideArtifactsEqual(before, { cache: source, guide: "changed" }),
    false
  );
  assert.equal(
    guideArtifactsEqual(before, { cache: "{}", guide: "guide" }),
    false
  );
  assert.equal(
    guideArtifactsEqual(
      {
        cache: source,
        guide: "// from Acquisity aaaaaaaaaaaa.\nGuide at aaaaaaaaaaaa",
      },
      {
        cache: source,
        guide: "// from Acquisity bbbbbbbbbbbb.\nGuide at bbbbbbbbbbbb",
      }
    ),
    true
  );
});

test("transport rejection and truncation retry within one labelled batch budget", async () => {
  for (const failure of ["transport", "length"]) {
    let calls = 0;
    const distill = () => {
      calls += 1;
      if (failure === "transport") {
        return Promise.reject(new Error("transport"));
      }
      assertGuideCallStopped(failure);
      return Promise.resolve({ fresh: true, text: "truncated" });
    };
    // biome-ignore lint/performance/noAwaitInLoops: exercise each independent failure case.
    await assert.rejects(
      checkedGuideCall("batch 7", 3, distill, (text) => text),
      FAILED_BATCH
    );
    assert.equal(calls, 3);
  }
  let calls = 0;
  const result = await checkedGuideCall(
    "batch 8",
    3,
    () => {
      calls += 1;
      if (calls === 1) {
        return Promise.reject(new Error("transport"));
      }
      assertGuideCallStopped("stop");
      return Promise.resolve({ fresh: true, text: "recovered" });
    },
    (text) => text
  );
  assert.equal(result.text, "recovered");
  assert.equal(calls, 2);
});

test("model attempt counts include failures and successful calls count resolved responses", async () => {
  const stats = { attempts: 0, successfulCalls: 0 };
  let attempts = 0;
  await checkedGuideCall(
    "batch 9",
    3,
    () =>
      countedGuideAttempt(stats, () => {
        attempts += 1;
        if (attempts < 3) {
          return Promise.reject(new Error("transport"));
        }
        return Promise.resolve({ fresh: true, text: "success" });
      }),
    (text) => text
  );
  assert.deepEqual(stats, { attempts: 3, successfulCalls: 1 });
});

test("a distilled batch splits into one section per article heading", () => {
  const sections = splitGuideSections(
    "preamble\n### A {slug: a}\nGet here: x\n- one\n\n### B {slug: b/c}\n- two\n"
  );
  assert.deepEqual(
    [...sections],
    [
      ["a", "### A {slug: a}\nGet here: x\n- one"],
      ["b/c", "### B {slug: b/c}\n- two"],
    ]
  );
});

test("summary lines go to the first article they cite, so a rerun keeps the others", () => {
  const text = [
    "## Who can do what",
    "",
    "- Only owners bill {slug: b} {slug: a}.",
    "- Members view settings {a}.",
    "- Nobody here {z}.",
    "",
    "## What Acquisity cannot do",
    "",
    "- No undo {slug: a}.",
  ].join("\n");
  const { dropped, limits } = splitGuideLimits(text, ["a", "b"]);
  assert.deepEqual(dropped, ["- Nobody here {z}."]);
  assert.deepEqual(limits.get("a"), {
    cannot: ["- No undo {slug: a}."],
    who: ["- Members view settings {a}."],
  });
  assert.deepEqual(limits.get("b"), {
    cannot: [],
    who: ["- Only owners bill {slug: b} {slug: a}."],
  });
  assert.equal(
    joinGuideLimits(
      [limits.get("a"), limits.get("b")].filter((l) => l !== undefined)
    ),
    "## Who can do what\n\n- Members view settings {a}.\n- Only owners bill {slug: b} {slug: a}.\n\n## What Acquisity cannot do\n\n- No undo {slug: a}."
  );
});

test("a stored summary lists every article its lines cite", () => {
  assert.deepEqual(
    guideLimitsCitations({
      cannot: ["- No undo {a}."],
      who: ["- Only owners bill {slug: b} {slug: a}."],
    }),
    ["b", "a", "a"]
  );
});

/** Shaped like the guide's navigation block (scripts/widget-product-guide.ts SIDEBAR). */
const NAVIGATION = [
  'Left sidebar, top to bottom. Invite a client from "Settings" > "Members".',
  '- Under the "CRM" heading: "Deals", "People", "Sequences", "Calling now" (only where turned on)',
  '- Under the "Cold Email" heading: "Campaigns", "Email accounts"',
  '- "Settings": click "Settings" at the bottom of the sidebar. Its left menu groups pages as the next line lists them.',
  '- Settings menu, by group, as an owner sees it on a workspace with every feature on: "Account": "Profile", "Notifications"; "Workspace": "General", "Members"; "CRM": "Phone", "Sequences", "Meetings"; "Partners": "Payouts", "Earnings". "Account" and "Your calendar" hold each person\'s own settings.',
  '- Workspace menu: click the workspace name in the top-left corner. It lists your workspaces, then "New Workspace", "Settings" and "Sign Out".',
].join("\n");

const section = (slug: string, getHere: string) =>
  `### ${slug} {slug: ${slug}}\nGet here: ${getHere}\n- A fact.`;
const SECTIONS = {
  // Mixed routes as the guide writes them (widget-product-guide.ts).
  "campaign-settings": section(
    "campaign-settings",
    'In the left sidebar, click "Campaigns", open the campaign, click the "Settings" tab.'
  ),
  campaigns: section("campaigns", 'In the left sidebar, click "Campaigns"'),
  "inbox-agent": section(
    "inbox-agent",
    '"Settings" > "Members", or in the left sidebar, click "Email accounts"'
  ),
  members: section("members", '"Settings" > "Members"'),
  phone: section("phone", '"Settings" > "Phone"'),
  profile: section("profile", '"Settings" > "Account" > "Profile"'),
  "sequence-settings": section(
    "sequence-settings",
    '"Settings" > "CRM" > "Sequences"'
  ),
  sequences: section("sequences", 'In the left sidebar, click "Sequences"'),
};
type Slug = keyof typeof SECTIONS;

const call = (slug: string) => ({
  article: { slug, text: `The ${slug} page.`, title: slug },
  corrections: [],
  model: "m",
  prompt: "p",
});

/** Each article's section as this run stores it, under the navigation given. */
const storedUnder = (navigation: string) =>
  Object.fromEntries(
    Object.entries(SECTIONS).map(([slug, text]) => [
      guideArticleKey(call(slug)),
      storedSection(text, navigation),
    ])
  );

/** The articles a run at `navigation` would send back to the model. */
const redone = (navigation: string) => {
  const cache = storedUnder(NAVIGATION);
  return (Object.keys(SECTIONS) as Slug[]).filter(
    (slug) =>
      reusedArticleSection(cache, call(slug), navigation, false) !==
      SECTIONS[slug]
  );
};

test("a settings menu or sidebar change alone sends no unchanged article back to the model", () => {
  assert.deepEqual(redone(NAVIGATION), []);
  // ENG-22818: Acquisity cb401a7c added a Settings page; a sidebar page joins too.
  assert.deepEqual(
    redone(
      NAVIGATION.replace('"Meetings"', '"Meetings", "Skills"').replace(
        '"People", ',
        '"People", "Tasks", '
      )
    ),
    []
  );
  // A page after the last settings item, before the sentence that follows it.
  assert.deepEqual(
    redone(NAVIGATION.replace('"Earnings"', '"Earnings", "Partner reports"')),
    []
  );
  assert.deepEqual(
    redone(NAVIGATION.replace('"Settings" and', '"Settings", "Billing" and')),
    []
  );
  assert.deepEqual(
    redone(NAVIGATION.replace('"Calling now" (only', '"Calling now" (always')),
    []
  );
});

test("an article is redone when a page its Get here cites is renamed, moved or turned off by default", () => {
  // ENG-22880: "Phone" became "Phone & dialling".
  assert.deepEqual(
    redone(NAVIGATION.replace('"Phone"', '"Phone & dialling"')),
    ["phone"]
  );
  assert.deepEqual(
    redone(
      NAVIGATION.replace(', "Members"', "").replace(
        '"Earnings"',
        '"Earnings", "Members"'
      )
    ),
    ["inbox-agent", "members"]
  );
  assert.deepEqual(
    redone(
      NAVIGATION.replace(', "Campaigns"', "").replace(
        '"Deals"',
        '"Deals", "Campaigns"'
      )
    ),
    ["campaign-settings", "campaigns"]
  );
  assert.deepEqual(
    redone(
      NAVIGATION.replace('"Campaigns"', '"Campaigns" (only where turned on)')
    ),
    ["campaign-settings", "campaigns"]
  );
});

test("a page of the same name in the other menu doesn't redo a section", () => {
  assert.deepEqual(
    redone(NAVIGATION.replace('"Sequences", "Meetings"', '"Meetings"')),
    ["sequence-settings"]
  );
  assert.deepEqual(
    redone(NAVIGATION.replace('"Sequences", "Calling', '"Calling')),
    ["sequences"]
  );
});

test("a path that mixes the sidebar and Settings keeps both its pages", () => {
  assert.deepEqual(
    redone(
      NAVIGATION.replace(', "Campaigns"', "").replace(
        '"Deals"',
        '"Deals", "Campaigns"'
      )
    ),
    ["campaign-settings", "campaigns"]
  );
  assert.deepEqual(
    redone(
      NAVIGATION.replace(
        '"Email accounts"',
        '"Email accounts" (only where turned on)'
      )
    ),
    ["inbox-agent"]
  );
  assert.deepEqual(
    redone(NAVIGATION.replace('"Meetings"', '"Meetings", "Skills"')),
    []
  );
});

test("--full reuses nothing", () => {
  const cache = storedUnder(NAVIGATION);
  assert.equal(
    reusedArticleSection(cache, call("phone"), NAVIGATION, true),
    undefined
  );
});

test("main's sections stored under the key before ENG-22818 are reused while the navigation they cite is the same", () => {
  const phone = call("phone");
  const cache = {
    [guideCallKey(
      "m",
      "p",
      NAVIGATION,
      phone.article.title,
      phone.article.slug,
      phone.article.text
    )]: SECTIONS.phone,
  };
  const newPage = NAVIGATION.replace('"Meetings"', '"Meetings", "Skills"');
  const renamed = NAVIGATION.replace('"Phone"', '"Phone & dialling"');
  assert.equal(
    reusedArticleSection(cache, phone, newPage, false, NAVIGATION),
    SECTIONS.phone
  );
  assert.equal(
    reusedArticleSection(cache, phone, renamed, false, NAVIGATION),
    undefined
  );
  assert.equal(
    reusedArticleSection(cache, phone, newPage, true, NAVIGATION),
    undefined
  );
  assert.equal(reusedArticleSection(cache, phone, newPage, false), undefined);
});

test("a stale article's summary call carries its lines from main, with their exceptions", () => {
  const main = `## Who can do what

- Only owners bill {slug: b}.

## What Acquisity cannot do

- A draft whose numbers aren't in its source isn't saved, except a "Tone of voice" draft {slug: a}.
- No undo {slug: c}.

## Articles

### A {slug: a}
- An article bullet citing {a}.`;
  const sections = new Map([["a", "### A {slug: a}"]]);
  const previous = previousSummary(main, ["a", "b", "c"], sections);
  assert.equal(previous.sections, sections);
  const note = previousSummaryNote(previous.limits, ["a", "b"]);
  assert.ok(note.includes("- Only owners bill {slug: b}."));
  assert.ok(note.includes('except a "Tone of voice" draft {slug: a}.'));
  assert.ok(!note.includes("No undo"));
  assert.ok(!note.includes("An article bullet"));
  assert.equal(
    previousSummaryNote(
      previousSummary(main, ["a", "b", "c", "d"], sections).limits,
      ["d"]
    ),
    ""
  );
  const marked = previousSummaryNote(previous.limits, ["b"], (line) =>
    line.includes("owners bill") ? "b@billing" : undefined
  );
  assert.ok(
    marked.includes(
      "- Only owners bill {slug: b}. (SPLIT THIS LINE: a sentence here is only {b@billing}'s"
    ),
    marked
  );
});

test("a line goes to the gated part holding most of its words", () => {
  const sections = new Map([
    ["p", "### P {slug: p}\n- Nothing here."],
    ["p@one", "### One {slug: p@one}\n- Alpha bravo charlie delta."],
    ["p@two", "### Two {slug: p@two}\n- Alpha bravo charlie delta echo."],
  ]);
  const holding = partHolding(sections);
  assert.equal(holding("Alpha bravo charlie delta echo", "p"), "p@two");
  assert.equal(holding("Alpha bravo charlie delta", "p"), "p@one");
  assert.equal(partHolding(sections), holding);
});

// Shaped like Foreman#713 at 0dd3cfc2: main's summary predates gated parts,
// so its Power Dialer lines cite the page and were kept citing it (ENG-25073).
const CALLING = "crm/calling-and-texting";
const DIALER = `${CALLING}@power_dialer`;
const PART_SECTIONS = new Map([
  [
    CALLING,
    `### Calling and Texting {slug: ${CALLING}}\n- Owners and admins see one "Phone & dialling" entry in "Settings". Until you complete A2P registration, texts from your numbers may be blocked.`,
  ],
  [
    DIALER,
    `### Calling and Texting {slug: ${DIALER}}\n- Owners and admins choose how many people the Power Dialer calls at once, on the "Team calls" tab under "How many people at once".\n- The setup check never shows how much money is in your phone funds.`,
  ],
]);

test("a summary line whose words sit only in a gated part cites the part", () => {
  const moved = `- Owners and admins choose how many people the Power Dialer calls at once, on the "Team calls" tab under "How many people at once". {${CALLING}}`;
  const page = `- Until you complete A2P registration, texts from your numbers may be blocked. {${CALLING}}`;
  const shared = `- Owners and admins see one "Phone & dialling" entry in "Settings". {slug: ${CALLING}}`;
  const other = "- No undo {slug: c}.";
  assert.equal(
    citeParts(
      ["## Who can do what", "", moved, page, shared, other].join("\n"),
      PART_SECTIONS
    ),
    [
      "## Who can do what",
      "",
      moved.replace(`{${CALLING}}`, `{${DIALER}}`),
      page,
      shared,
      other,
    ].join("\n")
  );
});

test("main's lines for a gated part's facts are filed under the part, not its page", () => {
  const main = `## Who can do what

- Owners and admins choose how many people the Power Dialer calls at once, on the "Team calls" tab under "How many people at once". {${CALLING}}

## What Acquisity cannot do

- Until you complete A2P registration, texts from your numbers may be blocked. {${CALLING}}

## Articles
`;
  const { limits } = previousSummary(main, [CALLING, DIALER], PART_SECTIONS);
  assert.deepEqual(limits.get(CALLING)?.who, []);
  assert.equal(limits.get(CALLING)?.cannot.length, 1);
  assert.deepEqual(limits.get(DIALER)?.who, [
    `- Owners and admins choose how many people the Power Dialer calls at once, on the "Team calls" tab under "How many people at once". {${DIALER}}`,
  ]);
});

test("each try is told whether it is the last, so the last can think less", async () => {
  // Widget-guide run 48161826652: a batch spent all 32,000 tokens thinking on
  // every try and wrote one word, which stopped the regeneration (ENG-23810).
  const lasts: boolean[] = [];
  const out = await checkedGuideCall(
    "batch 4",
    3,
    (last) => {
      lasts.push(last);
      return last
        ? Promise.resolve({ fresh: true, text: "answer" })
        : Promise.reject(new Error("distill call ended with length"));
    },
    (text) => text
  );
  assert.deepEqual(lasts, [false, false, true]);
  assert.equal(out.text, "answer");
});
