// UI labels a page's Help Centre text shows only inside a gated part, so the
// page's own section, which every workspace sees, must never quote them
// (ENG-25512). Foreman#811 moved the cold_email_engine part's "What goes in
// your emails" settings ("Email sign-off", "Your guarantee") into the
// cold-email-agent/settings section, telling workspaces without Agent mode
// about a section they don't have.

import { splitGuideSections } from "./widget-guide-cache.js";

const PART = /\[GATED PART ([^\]\s]+)\]\n([\s\S]*?)\n?\[END GATED PART \1\]/gu;
const BOLD = /\*\*([^*\n]+?)\*\*/gu;
const ESCAPE = /[.*+?^${}()|[\]\\]/gu;

const phrase = (label: string) =>
  new RegExp(`(?<![\\w-])${label.replace(ESCAPE, "\\$&")}(?![\\w-])`, "iu");

/**
 * Each bold label of a page's gated parts that the page never names outside
 * them, in any form, with the first part holding it. `text` is the article's
 * text, its parts still between their markers (stripGuideMdx).
 */
export function partOnlyLabels(text: string): Map<string, string> {
  const outside = text.replace(PART, "");
  const labels = new Map<string, string>();
  for (const [, part, inner] of text.matchAll(PART)) {
    for (const [, bold] of inner.matchAll(BOLD)) {
      const label = bold.trim();
      if (!(labels.has(label) || phrase(label).test(outside))) {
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

/**
 * Why a distilled page's own section is refused: each part-only label it
 * quotes, with the part that holds it. Empty when it quotes none.
 */
export function leakedPartLabels(
  article: { slug: string; text: string },
  distilled: string
): string[] {
  const own = splitGuideSections(distilled).get(article.slug) ?? "";
  return [...partOnlyLabels(article.text)]
    .filter(([label]) => own.toLowerCase().includes(`"${label.toLowerCase()}"`))
    .map(
      ([label, part]) =>
        `${article.slug} quotes "${label}", which only ${part} has: put it in that part's section`
    );
}
