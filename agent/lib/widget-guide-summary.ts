import {
  checkedGuideCall,
  type GuideLimits,
  joinGuideLimits,
  type PreviousSummary,
  uncited,
  wordShare,
  wordsOf,
} from "./widget-guide-cache.js";
import {
  checkSummary,
  featureRuleOnPage,
  type SummaryOutcome,
  SummaryRefused,
  summaryOutcome,
  withoutRefusedLines,
  withoutRuleBehindGate,
} from "./widget-guide-corrections.js";
import { partOf } from "./widget-guide-gates.js";
import {
  type ThinnedLine,
  thinnedMainLines,
} from "./widget-guide-thinned-summary.js";

/**
 * Main's summary words per summary call. One call rewriting main's 20,000-word
 * summary stopped at its 16,000 tokens at about 6,600 words (ENG-24855).
 */
export const SUMMARY_BATCH_WORDS = 3000;
/**
 * Summary words an article's section can come to: main's lines run at about
 * 0.29 words per section word, so an article with no lines yet counts this
 * share of its section (ENG-24855).
 */
const SECTION_SHARE = 1 / 3;
const WORDS = /\s+/u;

const words = (text: string) => text.split(WORDS).filter(Boolean).length;

/**
 * Consecutive groups of `items` whose costs stay within `budget`; an item over
 * the budget goes alone, and a group only takes items `together` with its first.
 */
export function consecutiveBatches<T>(
  items: readonly T[],
  cost: (item: T) => number,
  budget: number,
  together: (first: T, item: T) => boolean = () => true
): T[][] {
  const batches: T[][] = [];
  let batch: T[] = [];
  let size = 0;
  for (const item of items) {
    const itemCost = cost(item);
    if (
      batch.length &&
      (size + itemCost > budget || !together(batch[0], item))
    ) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(item);
    size += itemCost;
  }
  if (batch.length) {
    batches.push(batch);
  }
  return batches;
}

/** An article's summary words: main's lines, or a share of its section. */
export const summaryCost = (slug: string, previous: PreviousSummary) => {
  const was: GuideLimits = previous.limits.get(slug) ?? { cannot: [], who: [] };
  return Math.max(
    words([...was.who, ...was.cannot].join(" ")),
    Math.ceil(words(previous.sections.get(slug) ?? "") * SECTION_SHARE)
  );
};

const pageOf = (slug: string) => partOf(slug)?.page ?? slug;

/**
 * The articles whose summary lines are written again, a call's worth each. A
 * page and its gated parts share a call, so a fact the part's lines can't
 * hold can go on the page's (ENG-25412).
 */
export const summaryBatches = (
  stale: readonly string[],
  previous: PreviousSummary
): string[][] =>
  consecutiveBatches(
    consecutiveBatches(
      stale,
      () => 0,
      0,
      (first, slug) => pageOf(slug) === pageOf(first)
    ),
    (page) => page.reduce((sum, slug) => sum + summaryCost(slug, previous), 0),
    SUMMARY_BATCH_WORDS
  ).map((batch) => batch.flat());

/**
 * The pages of `stale`'s gated parts, and the gated parts of its pages, that
 * `summarised` holds, taken out of it: each is written again with the other,
 * so a rule for workspaces without the part's feature has an ungated line to
 * go on (ENG-25412), and a rule only the part states has a gated one
 * (ENG-25434).
 */
export function pagesAndParts(
  stale: readonly string[],
  summarised: Map<string, unknown>
): string[] {
  const pages = new Set(stale.map(pageOf));
  return [...summarised.keys()].filter(
    (slug) => pages.has(pageOf(slug)) && summarised.delete(slug)
  );
}

/**
 * Added to a summary call whose articles include a gated part: the chat shows
 * a line citing only the part to workspaces with its feature alone, and a line
 * citing its page to every workspace (ENG-25412, ENG-25434).
 */
export const gatedPartNote = (batch: readonly string[]) =>
  batch.some((slug) => partOf(slug))
    ? "\n\nGATED PARTS (not part of the guide): a slug with \"@\", such as {page@feature}, is a part of its page that only workspaces with that feature see, and so is every line citing only it. A fact about workspaces without the part's feature (\"Without Agent mode, ...\") goes on its own line citing the page's own slug, never on a line citing only the part. A fact only the part's section states goes on a line citing only the part, never joined to a line citing the page. A fact the page's own section states goes on a line citing the page, never on a line citing only the part, even when the part repeats it. When one statement holds both, split it into a page line and a part line."
    : "";

const LACKS = /^(\S+) summary \("(who|cannot)"\) lacks /u;
const BULLET = /^- /u;

/**
 * Added to a summary call's retry: what the last try's lines lacked, so the
 * retry isn't the same call again (ENG-25714). A missing pattern becomes the
 * article's review note to follow, since a regex means nothing to the model.
 * The lines a check refused are quoted, so the retry doesn't write them
 * again: told only what was lacking, Foreman#845's retries wrote the refused
 * line again (ENG-25718).
 */
export const refusedNote = (
  missing: readonly string[],
  dropped: readonly string[] = []
): string => {
  const lines = [
    ...new Set([
      ...missing.map((m) => {
        const lack = LACKS.exec(m);
        return lack
          ? `- The "${lack[2] === "who" ? "Who can do what" : "What Acquisity cannot do"}" lines for {${lack[1]}} lacked a fact its REVIEW NOTE asks for there: write every fact the note asks that section to say.`
          : `- ${m}`;
      }),
      ...dropped.map(
        (line) =>
          `- This line was refused by a check and dropped, so don't write it again as it is: ${line.replace(BULLET, "")}`
      ),
    ]),
  ];
  return lines.length
    ? `\n\nLAST TRY REFUSED (not part of the guide): fix these, and keep everything else:\n${lines.join("\n")}`
    : "";
};

/**
 * Main's lines for `batch` that its rewrite `kept` thinned while the batch's
 * sections still state them, leaving out any line a correction now refuses.
 */
const thinnedInBatch = (
  batch: readonly string[],
  kept: ReadonlyMap<string, GuideLimits>,
  previous: PreviousSummary
): ThinnedLine[] =>
  thinnedMainLines(kept, {
    ...previous,
    limits: withoutRefusedLines(
      new Map(
        batch.flatMap((slug) => {
          const was = previous.limits.get(slug);
          return was ? [[slug, was]] : [];
        })
      )
    ),
  });

const thinnedNote = ({ line }: ThinnedLine) =>
  `This PREVIOUS LINE lost facts the article above still states: keep each of them, as PREVIOUS LINES asks, unless the article now says otherwise: ${line.replace(BULLET, "")}`;

const NUMBER = /\d+(?:[.,]\d+)*/gu;

/** Whether every number `line` gives is in `sections`: word matches drop numbers, so "5 accounts" matches a page now saying 10. */
const numbersStated = (line: string, sections: string) =>
  (uncited(line).match(NUMBER) ?? []).every((n) =>
    new RegExp(
      `(?<![\\d.,])${n.replace(/[.,]/gu, "\\$&")}(?![\\d]|[.,]\\d)`,
      "u"
    ).test(sections)
  );

const NEGATED = /\b(?:not|never|no|cannot|\w+n['’]t)\b/iu;
const SENTENCE = /(?<=[.;:!?])\s+|\n+/u;
/** Share of a line's sentence's words one section sentence must hold to state it. */
const STATED_SHARE = 0.6;
/** Fewer words than this are a label or a fragment, which any section holds. */
const SENTENCE_WORDS = 3;

const sentencesOf = (text: string) =>
  uncited(text)
    .replace(/^- /gmu, "")
    .split(SENTENCE)
    .filter((sentence) => wordsOf(sentence).size >= SENTENCE_WORDS);

/**
 * Whether one of `sections`' sentences states each sentence of `line`: most
 * of its words, and negated alike. The word test alone carried "EU Zoom
 * accounts can't connect" back after a page said they can.
 */
const statedIn = (line: string, sections: string) => {
  const page = sentencesOf(sections);
  return sentencesOf(line).every((said) => {
    const saidWords = wordsOf(said);
    return page.some(
      (sentence) =>
        NEGATED.test(sentence) === NEGATED.test(said) &&
        wordShare(saidWords, wordsOf(sentence)) >= STATED_SHARE
    );
  });
};

/**
 * `outcome` with each thinned main line put back word for word, when the
 * line's numbers are all in its page's sections and a section sentence
 * states each of its sentences, its page didn't drop the sentence it states
 * (`stillStated`), and it crosses no gate. Checked again
 * as a whole, so what the carried lines give is no longer reported missing.
 */
function carriedOver(
  outcome: SummaryOutcome,
  thinned: readonly ThinnedLine[],
  batch: readonly string[],
  previous: PreviousSummary,
  stillStated: (slug: string, line: string) => boolean
): SummaryOutcome {
  const sectionsOf = (slug: string) =>
    batch
      .filter((other) => pageOf(other) === pageOf(slug))
      .map((other) => previous.sections.get(other) ?? "")
      .join("\n");
  const carried = thinned.filter(
    ({ line, slug }) =>
      numbersStated(line, sectionsOf(slug)) &&
      statedIn(line, sectionsOf(slug)) &&
      stillStated(slug, line) &&
      !withoutRuleBehindGate(line, previous.sections, previous.names) &&
      !featureRuleOnPage(line, previous.sections, previous.names)
  );
  if (!carried.length) {
    return outcome;
  }
  const withCarried = (slug: string, part: keyof GuideLimits) => [
    ...(outcome.kept.get(slug)?.[part] ?? []),
    ...carried
      .filter((c) => c.slug === slug && c.part === part)
      .map((c) => c.line),
  ];
  const checked = summaryOutcome(
    joinGuideLimits(
      batch.map((slug) => ({
        cannot: withCarried(slug, "cannot"),
        who: withCarried(slug, "who"),
      }))
    ),
    batch,
    previous
  );
  return {
    ...checked,
    log: [
      ...outcome.log,
      ...carried.map(
        ({ line, lost }) =>
          `  summary line carried over from main: ${line} (rewrite lacked: ${lost.join(", ")})`
      ),
    ],
    refused: outcome.refused,
  };
}

/**
 * Writes each batch's summary lines with `ask` on `pool`, checked as one call
 * was, and merges the outcomes in batch order, so the run's report reads the
 * same whichever call finishes first. A retry gets what the last try lacked.
 * A passing summary that thinned main's lines while the page still states
 * them is asked once more with those lines quoted, the better of the two is
 * kept, and a line still thinned goes back word for word (carriedOver):
 * listing them only let each guide PR merge thinner, and Foreman#937 lost four
 * account-settings lines to a Zoom change (ENG-26424). The extra call can't
 * fail the run.
 */
export async function summariseInBatches(
  batches: readonly string[][],
  previous: PreviousSummary,
  tries: number,
  ask: (
    batch: readonly string[],
    lacked: readonly string[],
    dropped: readonly string[]
  ) => Promise<{ fresh: boolean; text: string }>,
  pool: (
    items: readonly string[][],
    work: (batch: string[], index: number) => Promise<void>
  ) => Promise<void>,
  stillStated: (slug: string, line: string) => boolean = () => true
): Promise<{ fresh: boolean; outcome: SummaryOutcome }> {
  const outcomes: SummaryOutcome[] = [];
  const fresh: boolean[] = [];
  await pool(batches, async (batch, index) => {
    const label = `role and limit summary ${index + 1}/${batches.length} ${batch[0]}`;
    let lacked: readonly string[] = [];
    let dropped: readonly string[] = [];
    let outcome: SummaryOutcome | undefined;
    const out = await checkedGuideCall(
      label,
      tries,
      () => ask(batch, lacked, dropped),
      (text, last) => {
        try {
          outcome = checkSummary(text, batch, last, previous);
        } catch (error) {
          if (error instanceof SummaryRefused) {
            lacked = error.missing;
            dropped = error.refused;
          }
          throw error;
        }
        return text;
      }
    );
    fresh[index] = out.fresh;
    if (!outcome) {
      return;
    }
    let thinned = thinnedInBatch(batch, outcome.kept, previous);
    if (thinned.length) {
      try {
        const again = await ask(
          batch,
          [...outcome.missing, ...thinned.map(thinnedNote)],
          outcome.refused
        );
        const retried = checkSummary(again.text, batch, true, previous);
        const still = thinnedInBatch(batch, retried.kept, previous);
        if (
          retried.missing.length <= outcome.missing.length &&
          still.length < thinned.length
        ) {
          outcome = retried;
          thinned = still;
        }
      } catch (error) {
        console.log(
          `  thinned-line retry of ${label} failed: ${String(error).slice(0, 160)}`
        );
      }
      outcome = carriedOver(outcome, thinned, batch, previous, stillStated);
    }
    outcomes[index] = outcome;
  });
  const merged: SummaryOutcome = {
    kept: new Map(),
    log: [],
    missing: [],
    refused: [],
    short: new Set(),
  };
  for (const outcome of outcomes) {
    for (const [slug, kept] of outcome.kept) {
      merged.kept.set(slug, kept);
    }
    merged.log.push(...outcome.log);
    merged.missing.push(...outcome.missing);
    merged.refused.push(...outcome.refused);
    for (const slug of outcome.short) {
      merged.short.add(slug);
    }
  }
  return { fresh: fresh.includes(true), outcome: merged };
}
