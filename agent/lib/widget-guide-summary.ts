import {
  checkedGuideCall,
  type GuideLimits,
  type PreviousSummary,
} from "./widget-guide-cache.js";
import {
  checkSummary,
  type SummaryOutcome,
} from "./widget-guide-corrections.js";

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

/** The articles whose summary lines are written again, a call's worth each. */
export const summaryBatches = (
  stale: readonly string[],
  previous: PreviousSummary
): string[][] =>
  consecutiveBatches(
    stale,
    (slug) => summaryCost(slug, previous),
    SUMMARY_BATCH_WORDS
  );

/**
 * Writes each batch's summary lines with `ask` on `pool`, checked as one call
 * was, and merges the outcomes in batch order, so the run's report reads the
 * same whichever call finishes first.
 */
export async function summariseInBatches(
  batches: readonly string[][],
  previous: PreviousSummary,
  tries: number,
  ask: (batch: readonly string[]) => Promise<{ fresh: boolean; text: string }>,
  pool: (
    items: readonly string[][],
    work: (batch: string[], index: number) => Promise<void>
  ) => Promise<void>
): Promise<{ fresh: boolean; outcome: SummaryOutcome }> {
  const outcomes: SummaryOutcome[] = [];
  const fresh: boolean[] = [];
  await pool(batches, async (batch, index) => {
    const out = await checkedGuideCall(
      `role and limit summary ${index + 1}/${batches.length} ${batch[0]}`,
      tries,
      () => ask(batch),
      (text, last) => {
        outcomes[index] = checkSummary(text, batch, last, previous);
        return text;
      }
    );
    fresh[index] = out.fresh;
  });
  const merged: SummaryOutcome = {
    kept: new Map(),
    log: [],
    missing: [],
    short: new Set(),
  };
  for (const outcome of outcomes) {
    for (const [slug, kept] of outcome.kept) {
      merged.kept.set(slug, kept);
    }
    merged.log.push(...outcome.log);
    merged.missing.push(...outcome.missing);
    for (const slug of outcome.short) {
      merged.short.add(slug);
    }
  }
  return { fresh: fresh.includes(true), outcome: merged };
}
