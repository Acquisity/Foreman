import { type GuideLimits, wordShare, wordsOf } from "./widget-guide-cache.js";
import {
  requiredSectionFacts,
  requiredSummaryFacts,
} from "./widget-guide-corrections.js";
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

type Pages = readonly { slug: string; text: string }[];

/** A page's text now and at main's guide commit, when it changed since. */
const changedPage = (
  page: string,
  pages: Pages,
  onMain: ReadonlyMap<string, string | undefined>
) => {
  const after = pages.find((p) => p.slug === page)?.text;
  const before = onMain.get(page);
  return after && before && before !== after ? { after, before } : undefined;
};

/** Each summary line droppedRules reports, by the article or part it cites and its part of the summary. */
const droppedSummaryLines = (
  summaries: ReadonlyMap<string, GuideLimits>,
  pages: Pages,
  onMain: ReadonlyMap<string, string | undefined>
) =>
  [...summaries].flatMap(([slug, limits]) => {
    const page = partOf(slug)?.page ?? slug;
    const changed = changedPage(page, pages, onMain);
    return changed
      ? (["who", "cannot"] as const).flatMap((part) =>
          droppedRules(limits[part], changed.before, changed.after).map(
            (rule) => ({ ...rule, page, part, slug })
          )
        )
      : [];
  });

/**
 * The report for every summarised article or gated part whose page changed
 * since main's guide, stored or rewritten this run, so a rerun keeps it.
 */
export const droppedReport = (
  summaries: ReadonlyMap<string, GuideLimits>,
  pages: Pages,
  onMain: ReadonlyMap<string, string | undefined>
): string[] =>
  droppedSummaryLines(summaries, pages, onMain).map(
    ({ line, sentence }) => `dropped: ${line} (page dropped: "${sentence}")`
  );

/** A dropped rule a correction forces the guide to keep. */
export interface ForcedRule extends DroppedRule {
  /** The correction's check the line satisfies, as `requireSummary.cannot /…/u`. */
  check: string;
  page: string;
}

/**
 * Each line droppedRules reports that also satisfies a fact its page's
 * correction requires, of a summary line (requireSummary, or
 * requireSummaryInPart for a gated part) or of the page's section with its
 * parts (require). A correction keeps the fact its page had when it was
 * written, so a page that drops or reverses it leaves the correction forcing
 * a wrong line on every rebuild: ENG-23028's "Keep going if I'm busy" rule
 * and ENG-26245's "defaults affect only new campaigns", which Foreman#917
 * kept though its PR body already listed the line as dropped (ENG-26248).
 * The checks are written for guide wording, so they're matched against the
 * guide's lines, never the page's.
 */
export const forcedRules = (
  summaries: ReadonlyMap<string, GuideLimits>,
  sections: ReadonlyMap<string, string>,
  pages: Pages,
  onMain: ReadonlyMap<string, string | undefined>
): ForcedRule[] => {
  const fromSummary = droppedSummaryLines(summaries, pages, onMain).flatMap(
    ({ line, page, part, sentence, slug }) => {
      const feature = partOf(slug)?.feature;
      const key = feature
        ? `requireSummaryInPart.${feature}`
        : "requireSummary";
      return (requiredSummaryFacts(slug)[part] ?? [])
        .filter((pattern) => pattern.test(line))
        .map((pattern) => ({
          check: `${key}.${part} ${pattern}`,
          line,
          page,
          sentence,
        }));
    }
  );
  const pagesWithSections = new Set(
    [...sections.keys()].map((slug) => partOf(slug)?.page ?? slug)
  );
  const fromSections = [...pagesWithSections].flatMap((page) => {
    const changed = changedPage(page, pages, onMain);
    const required = requiredSectionFacts(page);
    if (!(changed && required.length)) {
      return [];
    }
    // A part's section can repeat its page's line.
    const lines = [
      ...new Set(
        [...sections]
          .filter(([slug]) => (partOf(slug)?.page ?? slug) === page)
          .flatMap(([, text]) => text.split("\n"))
      ),
    ];
    return required.flatMap((pattern) =>
      droppedRules(
        lines.filter((line) => pattern.test(line)),
        changed.before,
        changed.after
      ).map((rule) => ({ ...rule, check: `require ${pattern}`, page }))
    );
  });
  return [...fromSummary, ...fromSections];
};

/** The guide log's line for a forced rule, which the PR body and the failure ticket read. */
export const forcedLine = ({ check, line, page, sentence }: ForcedRule) =>
  `forced: ${page}'s correction (\`${check}\`) keeps ${JSON.stringify(line)}, though the page dropped "${sentence}"`;
