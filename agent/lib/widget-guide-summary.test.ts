import assert from "node:assert/strict";
import { test } from "node:test";
import { previousSummary, splitGuideSections } from "./widget-guide-cache.js";
import {
  consecutiveBatches,
  gatedPartNote,
  pagesAndParts,
  SUMMARY_BATCH_WORDS,
  summariseInBatches,
  summaryBatches,
} from "./widget-guide-summary.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";

const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const WORDS = /\s+/u;
const PAGE_SLUG_NOTE = /citing the page's own slug/u;
const PART_SLUG_NOTE = /citing only the part/u;
const OUT_OF_ROOM =
  /role and limit summary 2\/2 b: Error: distill call ended with length/u;
const words = (text: string) => text.split(WORDS).filter(Boolean).length;

test("a summary rewrite of every article is split into calls that fit, in guide order", () => {
  // Widget-guide run 49984223822: once every section changed, one call had to
  // rewrite main's 20,000-word summary and stopped at its 16,000 tokens at
  // about 6,600 words on all three tries (ENG-24855).
  const sections = splitGuideSections(
    PRODUCT_GUIDE.slice(PRODUCT_GUIDE.indexOf("\n## Articles\n"))
  );
  const slugs = [...sections.keys()];
  const previous = previousSummary(PRODUCT_GUIDE, slugs, sections);
  const lines = (slug: string) => {
    const was = previous.limits.get(slug);
    return words([...(was?.who ?? []), ...(was?.cannot ?? [])].join(" "));
  };
  assert.ok(slugs.reduce((sum, slug) => sum + lines(slug), 0) > 15_000);
  const batches = summaryBatches(slugs, previous);
  assert.deepEqual(batches.flat(), slugs);
  for (const batch of batches.filter((b) => b.length > 1)) {
    const input = batch.reduce(
      (sum, slug) => sum + words(sections.get(slug) ?? ""),
      0
    );
    const main = batch.reduce((sum, slug) => sum + lines(slug), 0);
    assert.ok(main <= 3000, `${batch[0]}: ${main} words of main's lines`);
    assert.ok(input <= 9000, `${batch[0]}: ${input} words of sections`);
  }
});

test("articles with no summary lines yet are counted by their sections", () => {
  const section = (n: number) => Array.from({ length: n }, () => "w").join(" ");
  const previous = previousSummary(
    "",
    ["a", "b", "c"],
    new Map([
      ["a", section(SUMMARY_BATCH_WORDS * 2)],
      ["b", section(SUMMARY_BATCH_WORDS * 2)],
      ["c", section(30)],
    ])
  );
  assert.deepEqual(summaryBatches(["a", "b", "c"], previous), [
    ["a"],
    ["b", "c"],
  ]);
});

test("consecutive batches keep order, budget and group, and an oversized item goes alone", () => {
  const sizes = [4, 10, 1, 1, 3, 2];
  assert.deepEqual(
    consecutiveBatches(sizes, (n) => n, 6),
    [[4], [10], [1, 1, 3], [2]]
  );
  assert.deepEqual(
    consecutiveBatches(
      sizes,
      (n) => n,
      6,
      (first, n) => first % 2 === n % 2
    ),
    [[4], [10], [1, 1, 3], [2]]
  );
  assert.deepEqual(
    consecutiveBatches(
      [2, 2, 1, 2],
      (n) => n,
      9,
      (first, n) => first === n
    ),
    [[2, 2], [1], [2]]
  );
  assert.deepEqual(
    consecutiveBatches([], (n: number) => n, 6),
    []
  );
});

test("each batch is its own call, and the outcomes merge in batch order whichever finishes first", async () => {
  const previous = previousSummary("", ["a", "b", PERMISSIONS], new Map());
  const asked: string[][] = [];
  const texts = new Map([
    [
      "a",
      "## Who can do what\n\n- Only Owners bill {slug: a}.\n- Stray {slug: z}.",
    ],
    [
      "b",
      "## Who can do what\n\n## What Acquisity cannot do\n\n- No undo {slug: b}.",
    ],
    [PERMISSIONS, "## Who can do what\n\n## What Acquisity cannot do\n"],
  ]);
  const { fresh, outcome } = await summariseInBatches(
    [["a"], ["b"], [PERMISSIONS]],
    previous,
    1,
    (batch) => {
      asked.push([...batch]);
      return Promise.resolve({
        fresh: batch[0] !== "a",
        text: texts.get(batch[0]) ?? "",
      });
    },
    async (items, work) => {
      for (const index of [2, 1, 0]) {
        // biome-ignore lint/performance/noAwaitInLoops: finishes last batch first.
        await work(items[index], index);
      }
    }
  );
  assert.deepEqual(asked, [[PERMISSIONS], ["b"], ["a"]]);
  assert.equal(fresh, true);
  assert.deepEqual([...outcome.kept.keys()], ["a", "b", PERMISSIONS]);
  assert.deepEqual(outcome.kept.get("a"), {
    cannot: [],
    who: ["- Only Owners bill {slug: a}."],
  });
  assert.deepEqual(outcome.kept.get("b"), {
    cannot: ["- No undo {slug: b}."],
    who: [],
  });
  assert.equal(
    outcome.log[0],
    "  summary line cites no summarised article: - Stray {slug: z}."
  );
  assert.deepEqual([...outcome.short], [PERMISSIONS]);
  assert.ok(outcome.missing.length > 0);
  assert.ok(outcome.missing.every((m) => m.startsWith(PERMISSIONS)));
});

test("a summary call that still runs out of room stops the run, naming its batch", async () => {
  await assert.rejects(
    summariseInBatches(
      [["a"], ["b"]],
      previousSummary("", ["a", "b"], new Map()),
      2,
      (batch) =>
        batch[0] === "b"
          ? Promise.reject(new Error("distill call ended with length"))
          : Promise.resolve({ fresh: true, text: "## Who can do what\n" }),
      async (items, work) => {
        await Promise.all(items.map((item, index) => work(item, index)));
      }
    ),
    OUT_OF_ROOM
  );
});

test("a page and its gated parts are summarised in one call", () => {
  const section = (n: number) => Array.from({ length: n }, () => "w").join(" ");
  const slugs = ["a", "p", "p@one", "p@two", "z"];
  const previous = previousSummary(
    "",
    slugs,
    new Map(slugs.map((slug) => [slug, section(SUMMARY_BATCH_WORDS * 1.2)]))
  );
  // Each article is 1,200 summary words: by budget alone p@two would start a call.
  assert.deepEqual(summaryBatches(slugs, previous), [
    ["a"],
    ["p", "p@one", "p@two"],
    ["z"],
  ]);
});

test("a stale part's page is summarised again with it, and its call is told where rules without it go", () => {
  const summarised = new Map<string, unknown>([
    ["p", {}],
    ["q", {}],
  ]);
  assert.deepEqual(pagesAndParts(["p@one", "p@two", "r@one"], summarised), [
    "p",
  ]);
  assert.deepEqual([...summarised.keys()], ["q"]);
  assert.match(gatedPartNote(["p", "p@one"]), PAGE_SLUG_NOTE);
  assert.equal(gatedPartNote(["p", "q"]), "");
});

test("a stale page's gated parts are summarised again with it, and its call is told where their rules go", () => {
  const summarised = new Map<string, unknown>([
    ["p@one", {}],
    ["p@two", {}],
    ["q", {}],
    ["q@one", {}],
  ]);
  assert.deepEqual(pagesAndParts(["p"], summarised), ["p@one", "p@two"]);
  assert.deepEqual([...summarised.keys()], ["q", "q@one"]);
  assert.match(gatedPartNote(["p", "p@one"]), PART_SLUG_NOTE);
});

// Foreman#937 rewrote account-settings for a Zoom change and lost these
// lines, though the section still said them (ENG-26424).
const ACCOUNT = "account-settings";
const DISCONNECT = `- Disconnecting a connected account removes it from all your workspaces, not just the current one. {${ACCOUNT}}`;
const OUTLOOK = `- Outlook accounts show their email sync status without a switch. {${ACCOUNT}}`;
const ZOOM = `- Recording to Zoom's cloud needs a paid Zoom plan. {${ACCOUNT}}`;
const ACCOUNT_SECTION = `### Manage your personal account {slug: ${ACCOUNT}}
- Disconnecting a connected account removes it from all your workspaces, not just the current one.
- Outlook accounts show their email sync status; there is no switch for it.
- Recording to Zoom's cloud needs a paid Zoom plan.`;
const summaryOf = (...lines: string[]) =>
  `## Who can do what\n\n## What Acquisity cannot do\n\n${lines.join("\n")}`;
const accountPrevious = (section = ACCOUNT_SECTION) =>
  previousSummary(
    summaryOf(DISCONNECT, OUTLOOK, ZOOM),
    [ACCOUNT],
    new Map([[ACCOUNT, section]])
  );
const inOrder: Parameters<typeof summariseInBatches>[4] = async (
  items,
  work
) => {
  for (const [index, item] of items.entries()) {
    // biome-ignore lint/performance/noAwaitInLoops: one batch at a time.
    await work(item, index);
  }
};

test("a rewrite that drops a main line its section still states is asked again with the line", async () => {
  const notes: (readonly string[])[] = [];
  const { outcome } = await summariseInBatches(
    [[ACCOUNT]],
    accountPrevious(),
    2,
    (_batch, lacked) => {
      notes.push(lacked);
      return Promise.resolve({
        fresh: true,
        text:
          notes.length === 1
            ? summaryOf(ZOOM)
            : summaryOf(DISCONNECT, OUTLOOK, ZOOM),
      });
    },
    inOrder
  );
  assert.equal(notes.length, 2);
  assert.deepEqual(notes[0], []);
  assert.ok(notes[1].some((note) => note.endsWith(DISCONNECT.slice(2))));
  assert.ok(notes[1].some((note) => note.endsWith(OUTLOOK.slice(2))));
  assert.deepEqual(outcome.kept.get(ACCOUNT)?.cannot, [
    DISCONNECT,
    OUTLOOK,
    ZOOM,
  ]);
  assert.deepEqual(outcome.missing, []);
});

test("a last try that still drops a main line its section states carries the line over word for word", async () => {
  const { outcome } = await summariseInBatches(
    [[ACCOUNT]],
    accountPrevious(),
    1,
    () => Promise.resolve({ fresh: true, text: summaryOf(ZOOM) }),
    inOrder
  );
  assert.deepEqual(outcome.kept.get(ACCOUNT)?.cannot, [
    ZOOM,
    DISCONNECT,
    OUTLOOK,
  ]);
  assert.ok(
    outcome.log.some((line) => line.includes(`from main: ${DISCONNECT}`))
  );
  assert.deepEqual(outcome.missing, []);
  assert.deepEqual([...outcome.short], []);
});

test("a main line whose facts the section dropped is not carried over", async () => {
  const section = ACCOUNT_SECTION.split("\n")
    .filter((line) => !line.startsWith("- Outlook"))
    .join("\n");
  const { outcome } = await summariseInBatches(
    [[ACCOUNT]],
    accountPrevious(section),
    1,
    () => Promise.resolve({ fresh: true, text: summaryOf(DISCONNECT, ZOOM) }),
    inOrder
  );
  assert.deepEqual(outcome.kept.get(ACCOUNT)?.cannot, [DISCONNECT, ZOOM]);
});
