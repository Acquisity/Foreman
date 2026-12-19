import { type GuideLimits, wordShare, wordsOf } from "./widget-guide-cache.js";
import { partOf } from "./widget-guide-gates.js";

/**
 * Summary lines that still state a sentence their Help Centre page dropped.
 * A rewritten summary starts from main's lines (ENG-23810), so a rule the
 * page reversed or removed can outlive the change: Foreman#746 kept "CRM
 * workflow steps and lead forms don't start Custom Field Changed" after
 * Acquisity 3a127620b88c said they do (ENG-25146).
 */

const MIN_WORDS = 4;
const MATCHED = 0.8;
const SENTENCE_END = /(?<=[.!?])\s+|\n+/u;
/** A reversed rule flips its negation, so the words compared leave it out. */
const NEGATION = /^(?:never|cannot|\w+n't)$/u;

const ruleWords = (text: string) =>
  new Set([...wordsOf(text)].filter((word) => !NEGATION.test(word)));

const sentences = (page: string): string[] =>
  page
    .replaceAll("**", "")
    .split(SENTENCE_END)
    .map((sentence) => sentence.trim())
    .filter((sentence) => ruleWords(sentence).size >= MIN_WORDS);

export interface DroppedRule {
  line: string;
  sentence: string;
}

/**
 * Each line that holds most of a sentence the page had before and no longer
 * has, and more of it than of any sentence the page has now. It must also
 * hold all of that sentence, or a word the page no longer uses anywhere, so
 * a line that only follows a reworded sentence isn't reported.
 */
export function droppedRules(
  lines: readonly string[],
  before: string,
  after: string
): DroppedRule[] {
  const now = sentences(after);
  const kept = new Set(now);
  const onPage = ruleWords(after);
  const dropped = sentences(before).filter((sentence) => !kept.has(sentence));
  return lines.flatMap((line) => {
    const said = ruleWords(line);
    const best = (from: string[]) =>
      from.reduce(
        (top, sentence) => {
          const share = wordShare(ruleWords(sentence), said);
          return share > top.share ? { sentence, share } : top;
        },
        { sentence: "", share: 0 }
      );
    const old = best(dropped);
    const gone = [...ruleWords(old.sentence)].some(
      (word) => said.has(word) && !onPage.has(word)
    );
    return old.share >= MATCHED &&
      old.share > best(now).share &&
      (gone || old.share === 1)
      ? [{ line, sentence: old.sentence }]
      : [];
  });
}

/**
 * The report for every summarised article or gated part whose page changed
 * since main's guide, stored or rewritten this run, so a rerun keeps it.
 */
export const droppedReport = (
  summaries: ReadonlyMap<string, GuideLimits>,
  pages: readonly { slug: string; text: string }[],
  onMain: ReadonlyMap<string, string | undefined>
): string[] =>
  [...summaries].flatMap(([slug, { cannot, who }]) => {
    const page = partOf(slug)?.page ?? slug;
    const after = pages.find((p) => p.slug === page)?.text;
    const before = onMain.get(page);
    return after && before && before !== after
      ? droppedRules([...who, ...cannot], before, after).map(
          ({ line, sentence }) =>
            `dropped: ${line} (page dropped: "${sentence}")`
        )
      : [];
  });
