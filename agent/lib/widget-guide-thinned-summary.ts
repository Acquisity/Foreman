import {
  type GuideLimits,
  type PreviousSummary,
  wordShare,
  wordsOf,
} from "./widget-guide-cache.js";
import { partOf } from "./widget-guide-gates.js";
import { namedRoles, withoutRoles } from "./widget-guide-validation.js";

/**
 * Main's summary lines whose rewrite lost words the article's section still
 * has: each summary call is asked again for them and carries them over
 * (summariseInBatches, ENG-26424), and the guide PR lists any still lost. Foreman#768 rewrote
 * "The "Do not contact" status blocks emails, texts and calls from Acquisity,
 * including the "Send Email" and "Schedule Email" workflow steps, but it
 * can't stop a call..." as only its exception, while the section still said
 * what it blocks (ENG-25203). Roles are left to droppedSummaryRoles.
 */

/** Fewer lost words than this is a rewording, not a lost fact. */
const MIN_LOST = 3;
/**
 * A rewritten line sharing this share of its own or a main line's words, and
 * at least MIN_SHARED of them, rewrites it: one shared word is chance.
 */
const REWRITE_SHARE = 0.5;
const MIN_SHARED = 2;
/** Words that carry no fact of their own. */
const FILLER = new Set([
  "about",
  "also",
  "been",
  "does",
  "each",
  "even",
  "from",
  "have",
  "including",
  "into",
  "it's",
  "just",
  "other",
  "some",
  "still",
  "such",
  "than",
  "that",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "what",
  "when",
  "where",
  "which",
  "while",
  "will",
  "with",
  "your",
]);
const ENDING = /(?:ing|ed|es|e|(?<!s)s)$/u;
/** Letters a stem keeps, so "thing" keeps its "ing". */
const MIN_STEM = 4;

/**
 * A word without its endings, so "blocks" and "blocked", "settings" and
 * "setting", "addresses" and "address" are one word.
 */
const stem = (word: string): string => {
  const shorter = word.replace(ENDING, "");
  return shorter === word || shorter.length < MIN_STEM ? word : stem(shorter);
};

/** Each fact word of `text` by its stem. */
const factWords = (text: string): Map<string, string> =>
  new Map(
    [...wordsOf(withoutRoles(text))]
      .filter((word) => !FILLER.has(word))
      .map((word) => [stem(word), word])
  );

const linesOf = ({ cannot, who }: GuideLimits) => [...who, ...cannot];

/** A main line a rewrite thinned, filed where main's summary had it. */
export interface ThinnedLine {
  line: string;
  /** Words of the line its page's sections still have and no rewrite does. */
  lost: string[];
  part: keyof GuideLimits;
  slug: string;
}

/**
 * Each main line not kept as it was that loses at least MIN_LOST words its
 * page's sections still have: words in none of its rewrites, the rewritten
 * lines of its page sharing at least REWRITE_SHARE of its words or of their
 * own, and at least MIN_SHARED words. A shorter line is lost when the
 * sections have all its words and no rewritten line has them and its roles.
 * A line with no rewrite was dropped, so all its words count. A page is
 * judged with its gated parts, since a rewrite may cite either.
 */
export function thinnedMainLines(
  summarised: ReadonlyMap<string, GuideLimits>,
  previous: PreviousSummary
): ThinnedLine[] {
  const pages = new Map<string, string[]>();
  for (const slug of new Set([
    ...previous.limits.keys(),
    ...summarised.keys(),
  ])) {
    const page = partOf(slug)?.page ?? slug;
    pages.set(page, [...(pages.get(page) ?? []), slug]);
  }
  return [...pages.values()].flatMap((slugs) => {
    const was = slugs.flatMap((slug) => {
      const limits = previous.limits.get(slug);
      return limits
        ? (["who", "cannot"] as const).flatMap((part) =>
            limits[part].map((line) => ({ line, part, slug }))
          )
        : [];
    });
    const now = slugs.flatMap((slug) => {
      const limits = summarised.get(slug);
      return limits ? linesOf(limits) : [];
    });
    const rewritten = now.map((line) => new Set(factWords(line).keys()));
    const rolesNow = now.map(namedRoles);
    const section = factWords(
      slugs.map((slug) => previous.sections.get(slug) ?? "").join("\n")
    );
    return was
      .filter(({ line }) => !now.includes(line))
      .flatMap((main) => {
        const words = factWords(main.line);
        const keys = new Set(words.keys());
        const rewrites = rewritten.filter(
          (said) =>
            [...said].filter((key) => keys.has(key)).length >= MIN_SHARED &&
            Math.max(wordShare(said, keys), wordShare(keys, said)) >=
              REWRITE_SHARE
        );
        const lost = [...words]
          .filter(
            ([key]) =>
              section.has(key) && !rewrites.some((said) => said.has(key))
          )
          .map(([, word]) => word);
        // A line of fewer than MIN_LOST fact words ("Client logins see My
        // Day too") is lost when no rewritten line holds them all and its
        // roles: main's Undo line holds "only" and "everything" too.
        const roles = namedRoles(main.line);
        const short =
          keys.size > 0 &&
          keys.size < MIN_LOST &&
          [...keys].every((key) => section.has(key)) &&
          !rewritten.some(
            (said, i) =>
              [...keys].every((key) => said.has(key)) &&
              [...roles].every((role) => rolesNow[i].has(role))
          );
        if (short) {
          return [{ ...main, lost: [...words.values()] }];
        }
        return lost.length >= MIN_LOST ? [{ ...main, lost }] : [];
      });
  });
}

/** thinnedMainLines as the guide PR lists them. */
export const thinnedSummaryLines = (
  summarised: ReadonlyMap<string, GuideLimits>,
  previous: PreviousSummary
): string[] =>
  thinnedMainLines(summarised, previous).map(
    ({ line, lost }) => `thinned: ${line} (rewrite lacks: ${lost.join(", ")})`
  );
