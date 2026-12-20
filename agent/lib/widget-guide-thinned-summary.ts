import {
  type GuideLimits,
  type PreviousSummary,
  wordsOf,
} from "./widget-guide-cache.js";
import { partOf } from "./widget-guide-gates.js";
import { withoutRoles } from "./widget-guide-validation.js";

/**
 * Main's summary lines whose rewrite lost words the article's section still
 * has, so the guide PR lists them for the reviewer. Foreman#768 rewrote
 * "The "Do not contact" status blocks emails, texts and calls from Acquisity,
 * including the "Send Email" and "Schedule Email" workflow steps, but it
 * can't stop a call..." as only its exception, while the section still said
 * what it blocks (ENG-25203). Roles are left to droppedSummaryRoles.
 */

/** Fewer lost words than this is a rewording, not a lost fact. */
const MIN_LOST = 3;
/** A rewritten line sharing this share of its own or a main line's words rewrites it. */
const REWRITE_SHARE = 0.5;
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
  "into",
  "it's",
  "just",
  "some",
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
const ENDING = /(?:ing|ed|es|s)$/u;
const FINAL_E = /e$/u;

/** A word without its ending, so "blocks" and "blocked" are one word. */
const stem = (word: string) => word.replace(ENDING, "").replace(FINAL_E, "");

/** Each fact word of `text` by its stem. */
const factWords = (text: string): Map<string, string> =>
  new Map(
    [...wordsOf(withoutRoles(text))]
      .filter((word) => !FILLER.has(word))
      .map((word) => [stem(word), word])
  );

const linesOf = ({ cannot, who }: GuideLimits) => [...who, ...cannot];

/**
 * Each main line not kept as it was that loses at least MIN_LOST words its
 * page's sections still have: words in none of its rewrites, the rewritten
 * lines of its page sharing at least REWRITE_SHARE of its words or of their own.
 * A line with no rewrite was dropped, so all its words count. A page is
 * judged with its gated parts, since a rewrite may cite either.
 */
export function thinnedSummaryLines(
  summarised: ReadonlyMap<string, GuideLimits>,
  previous: PreviousSummary
): string[] {
  const pages = new Map<string, string[]>();
  for (const slug of new Set([
    ...previous.limits.keys(),
    ...summarised.keys(),
  ])) {
    const page = partOf(slug)?.page ?? slug;
    pages.set(page, [...(pages.get(page) ?? []), slug]);
  }
  return [...pages.values()].flatMap((slugs) => {
    const lines = (from: ReadonlyMap<string, GuideLimits>) =>
      slugs.flatMap((slug) => {
        const limits = from.get(slug);
        return limits ? linesOf(limits) : [];
      });
    const was = lines(previous.limits);
    const now = lines(summarised);
    const rewritten = now.map(factWords);
    const section = factWords(
      slugs.map((slug) => previous.sections.get(slug) ?? "").join("\n")
    );
    return was
      .filter((line) => !now.includes(line))
      .flatMap((line) => {
        const words = factWords(line);
        const rewrites = rewritten.filter(
          (said) =>
            [...said.keys()].filter((key) => words.has(key)).length >=
            Math.min(said.size, words.size) * REWRITE_SHARE
        );
        const lost = [...words]
          .filter(
            ([key]) =>
              section.has(key) && !rewrites.some((said) => said.has(key))
          )
          .map(([, word]) => word);
        return lost.length >= MIN_LOST
          ? [`thinned: ${line} (rewrite lacks: ${lost.join(", ")})`]
          : [];
      });
  });
}
