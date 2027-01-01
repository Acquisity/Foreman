import {
  type GuideLimits,
  uncited,
  wordShare,
  wordsOf,
} from "./widget-guide-cache.js";
import {
  type CorrectionsBySlug,
  factLines,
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
const BULLET = /^- /u;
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

/** Each summary line droppedRules reports, with the article or part it cites, its part of the summary and that article's lines. */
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
            (rule) => ({ ...rule, limits, page, part, slug })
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

/** Every sentence of a page, short ones too: "Client logins don't see My Day." */
const pageSentences = (page: string): string[] =>
  page
    .replaceAll("**", "")
    .split(SENTENCE_END)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

/** A line's sentence sharing this share of a page sentence's words came from it. */
const SOURCE_SHARE = 0.5;
const LINE_SENTENCE_END = /(?<=[.!?])\s+/u;

/**
 * Whether main's summary `line` for `slug` may go back into the guide word for
 * word: its page is unchanged since main's guide, or each sentence of the
 * line came from page sentences the page still has as they were. The page
 * sentences it came from are those sharing at least SOURCE_SHARE of its
 * words, the best match and every close one (MATCHED), compared without
 * negation, so a rule the page reversed ("can't connect" to "can connect",
 * "on by default" to "off") comes from a sentence the page no longer has.
 * A word match against the page as it is now carried those back (ENG-26424).
 */
export const mainLineStillStated =
  (pages: Pages, onMain: ReadonlyMap<string, string | undefined>) =>
  (slug: string, line: string): boolean => {
    const page = partOf(slug)?.page ?? slug;
    const after = pages.find((p) => p.slug === page)?.text;
    const before = onMain.get(page);
    if (!(after && before)) {
      return false;
    }
    if (before === after) {
      return true;
    }
    const was = pageSentences(before);
    const kept = new Set(pageSentences(after));
    return uncited(line)
      .replace(BULLET, "")
      .split(LINE_SENTENCE_END)
      .every((said) => {
        const words = ruleWords(said);
        if (!words.size) {
          return true;
        }
        const sources = was
          .map((sentence) => ({
            sentence,
            share: wordShare(words, ruleWords(sentence)),
          }))
          .filter(({ share }) => share >= SOURCE_SHARE)
          .sort((x, y) => y.share - x.share);
        return (
          sources.length > 0 &&
          sources
            .filter(({ share }, i) => i === 0 || share >= MATCHED)
            .every(({ sentence }) => kept.has(sentence))
        );
      });
  };

/** A dropped rule a correction forces the guide to keep. */
export interface ForcedRule extends DroppedRule {
  /** The correction's check the line satisfies, as `requireSummary.cannot /…/u`. */
  check: string;
  page: string;
}

/**
 * Lines any check passes on, such as one that a fact is said at most once or
 * that the section has a bullet: they require no fact a line could hold.
 */
const TRIVIAL = ["", "- ."];

/**
 * Whether `pattern`, read over `lines` as the correction's check reads them,
 * keeps `line`: the line states the fact itself, or the lines stop stating
 * it without the line, as a fact split over two lines does.
 */
const keeps = (pattern: RegExp, line: string, lines: readonly string[]) =>
  pattern.test(lines.join("\n")) &&
  ((pattern.test(line) && !TRIVIAL.some((text) => pattern.test(text))) ||
    !pattern.test(lines.filter((other) => other !== line).join("\n")));

/**
 * Each line droppedRules reports that a fact its page's correction requires
 * keeps (`keeps`): of a summary line (requiredSummaryFacts, gone parts'
 * facts included) or of the page's section with its parts (require). A
 * correction keeps the fact its page had when it was written, so a page that
 * drops or reverses it leaves the correction forcing a wrong line on every
 * rebuild: ENG-23028's "Keep going if I'm busy" rule and ENG-26245's
 * "defaults affect only new campaigns", which Foreman#917 kept though its PR
 * body already listed the line as dropped (ENG-26248). The checks are
 * written for guide wording, so they're read on the guide's lines, never the
 * page's. `corrections` defaults to the guide's own.
 */
export const forcedRules = (
  summaries: ReadonlyMap<string, GuideLimits>,
  sections: ReadonlyMap<string, string>,
  pages: Pages,
  onMain: ReadonlyMap<string, string | undefined>,
  corrections?: CorrectionsBySlug
): ForcedRule[] => {
  const fromSummary = droppedSummaryLines(summaries, pages, onMain).flatMap(
    ({ limits, line, page, part, sentence, slug }) =>
      requiredSummaryFacts(slug, sections, corrections)
        .filter((fact) => fact.part === part)
        .filter((fact) => {
          const lines = factLines(fact, limits);
          return lines.includes(line) && keeps(fact.pattern, line, lines);
        })
        .map((fact) => ({
          check: `${fact.check}.${part} ${fact.pattern}`,
          line,
          page,
          sentence,
        }))
  );
  const pagesWithSections = new Set(
    [...sections.keys()].map((slug) => partOf(slug)?.page ?? slug)
  );
  const fromSections = [...pagesWithSections].flatMap((page) => {
    const changed = changedPage(page, pages, onMain);
    const required = requiredSectionFacts(page, corrections);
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
    return droppedRules(lines, changed.before, changed.after).flatMap((rule) =>
      required
        .filter((pattern) => keeps(pattern, rule.line, lines))
        .map((pattern) => ({ ...rule, check: `require ${pattern}`, page }))
    );
  });
  return [...fromSummary, ...fromSections];
};

/** The guide log's line for a forced rule, which the PR body reads. */
export const forcedLine = ({ check, line, page, sentence }: ForcedRule) =>
  `forced: ${page}'s correction (\`${check}\`) keeps ${JSON.stringify(line)}, though the page dropped "${sentence}"`;

/**
 * The guide log's dropped and forced lines, and the forced rules as one
 * `forced=` record for the failure ticket. The workflow lists the forced
 * lines in the PR body as hard errors, then fails the run (ENG-26248).
 */
export function droppedRulesLog(
  summaries: ReadonlyMap<string, GuideLimits>,
  sections: ReadonlyMap<string, string>,
  pages: Pages,
  onMain: ReadonlyMap<string, string | undefined>,
  corrections?: CorrectionsBySlug
): string[] {
  const forced = forcedRules(summaries, sections, pages, onMain, corrections);
  return [
    ...droppedReport(summaries, pages, onMain),
    ...forced.map(forcedLine),
    ...(forced.length ? [`forced=${JSON.stringify(forced)}`] : []),
  ];
}
