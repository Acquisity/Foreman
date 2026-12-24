// UI labels a page's Help Centre text shows only inside a gated part, so the
// page's own section, which every workspace sees, must never quote them
// (ENG-25512). Foreman#811 moved the cold_email_engine part's "What goes in
// your emails" settings ("Email sign-off", "Your guarantee") into the
// cold-email-agent/settings section, telling workspaces without Agent mode
// about a section they don't have.

import { GATED_PART } from "./widget-guide-gates.js";
import { escapeRegExp } from "./widget-guide-sidebar.js";
import { quotedLabels } from "./widget-guide-validation.js";

const BOLD = /\*\*([^*\n]+?)\*\*/gu;
/** Punctuation the Help Centre writes inside a bold label, as in "**UK numbers:**". */
const TRAILING_PUNCTUATION = /[\s.,;:!?]+$/u;

const phrase = (label: string) =>
  new RegExp(`(?<![\\w-])${escapeRegExp(label)}(?![\\w-])`, "iu");

/**
 * Each bold label of a page's gated parts that the page never names outside
 * them, in any form, with the first part holding it. `text` is the article's
 * text, its parts still between their markers (stripGuideMdx).
 */
export function partOnlyLabels(text: string): Map<string, string> {
  const outside = text.replace(GATED_PART, "");
  const labels = new Map<string, string>();
  for (const [, part, inner] of text.matchAll(GATED_PART)) {
    for (const [, bold] of inner.matchAll(BOLD)) {
      const label = bold.replace(TRAILING_PUNCTUATION, "").trim();
      if (label && !(labels.has(label) || phrase(label).test(outside))) {
        labels.set(label, part);
      }
    }
  }
  return labels;
}

/** The note naming a page's part-only labels, added to its parts note. */
export const partLabelsNote = (text: string): string => {
  const byPart = new Map<string, string[]>();
  for (const [label, part] of partOnlyLabels(text)) {
    byPart.set(part, [...(byPart.get(part) ?? []), `"${label}"`]);
  }
  return [...byPart]
    .map(
      ([part, labels]) =>
        ` These labels are only in ${part}, so only its section may quote them: ${labels.join(", ")}.`
    )
    .join("");
};

/** Each part-only label a page's own distilled section quotes, with the part that holds it. */
export function leakedLabels(
  article: { slug: string; text: string },
  section: string
): [label: string, part: string][] {
  const quoted = new Set(
    [...quotedLabels(section)].map((label) => label.toLowerCase())
  );
  return [...partOnlyLabels(article.text)].filter(([label]) =>
    quoted.has(label.toLowerCase())
  );
}

export const leakProblem = (slug: string, label: string, part: string) =>
  `${slug} quotes "${label}", which only ${part} has: put it in that part's section`;

/**
 * Why a page's own distilled section is refused: each part-only label it
 * quotes, with the part that holds it. Empty when it quotes none.
 */
export const leakedPartLabels = (
  article: { slug: string; text: string },
  section: string
): string[] =>
  leakedLabels(article, section).map(([label, part]) =>
    leakProblem(article.slug, label, part)
  );
