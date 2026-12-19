import { uncited } from "./widget-guide-cache.js";

/**
 * Summary lines that still state a sentence their Help Centre page dropped.
 * A rewritten summary starts from main's lines (ENG-23810), so a rule the
 * page reversed or removed can outlive the change: Foreman#746 kept "CRM
 * workflow steps and lead forms don't start Custom Field Changed" after
 * Acquisity 3a127620b88c said they do (ENG-25146).
 */

const STOP_WORDS = new Set(
  "the and for are but not you your can its it's with from that this they them their then than when what which who will was were has have had into only also each just any all our out who's don't doesn't isn't aren't won't can't".split(
    " "
  )
);
const MIN_WORDS = 5;
const MATCHED = 0.8;
const WORD = /[a-z0-9][a-z0-9'-]*/gu;
const TAG = /<[^>\n]+>/gu;
const LINK_TARGET = /\]\([^)\n]*\)/gu;
const SENTENCE_END = /(?<=[.!?])\s+|\n+/u;

const words = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().replaceAll("’", "'").match(WORD) ?? []).filter(
      (word) => word.length > 2 && !STOP_WORDS.has(word)
    )
  );

/** A page's sentences, without MDX tags, bold marks or link targets. */
const sentences = (page: string): string[] =>
  page
    .replace(TAG, " ")
    .replace(LINK_TARGET, "]")
    .replaceAll("**", "")
    .split(SENTENCE_END)
    .map((sentence) => sentence.trim())
    .filter((sentence) => words(sentence).size >= MIN_WORDS);

/** The share of the sentence's words the line has. */
const coverage = (line: Set<string>, sentence: string): number => {
  const said = words(sentence);
  return [...said].filter((word) => line.has(word)).length / said.size;
};

export interface DroppedRule {
  line: string;
  sentence: string;
}

/**
 * Each line that holds most of a sentence the page had before and no longer
 * has, and holds more of it than of any sentence the page has now.
 */
export function droppedRules(
  lines: readonly string[],
  before: string,
  after: string
): DroppedRule[] {
  const now = sentences(after);
  const kept = new Set(now);
  const onPage = words(after);
  const dropped = sentences(before).filter((sentence) => !kept.has(sentence));
  return lines.flatMap((line) => {
    const said = words(uncited(line));
    const best = (from: string[]) =>
      from.reduce(
        (top, sentence) => {
          const share = coverage(said, sentence);
          return share > top.share ? { sentence, share } : top;
        },
        { sentence: "", share: 0 }
      );
    const old = best(dropped);
    const gone = [...words(old.sentence)].some(
      (word) => said.has(word) && !onPage.has(word)
    );
    return old.share >= MATCHED &&
      old.share > best(now).share &&
      (gone || old.share === 1)
      ? [{ line, sentence: old.sentence }]
      : [];
  });
}
