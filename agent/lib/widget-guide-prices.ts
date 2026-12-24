// Prices a Help Centre page gives in a table, which its guide section must
// keep (ENG-25633). The distill prompt asks for no tables, and a short page's
// word allowance left room for one line, so "How much do inboxes cost?" kept
// only "exact prices show at checkout" and the support chat couldn't quote the
// $6 done-for-you inbox. "Buying inboxes" and "Billing & Credits" lost their
// table prices the same way.

import type { SectionCheck } from "./widget-guide-corrections.js";
import { escapeRegExp } from "./widget-guide-sidebar.js";

const TABLE_ROW = /^\s*\|.*\|\s*$/gmu;
/**
 * An amount billed each month or year, as one table cell says it: "$8 per
 * inbox a month", "$99 a month". An example in a cell ("$5,000 to start",
 * "$1M-$10M") isn't billed, so it isn't one.
 */
const RECURRING_PRICE =
  /\$\d[\d,]*(?:\.\d+)?(?=[^|$\n]*?\b(?:a|per|each)\s+(?:month|year)\b)[^|$\n]*?\b(?:a|per|each)\s+(?:month|year)\b/giu;
const AMOUNT = /^\$\d[\d,]*(?:\.\d+)?/u;

/** Each recurring price in the page's tables, as its cell words it. */
export const tablePrices = (text: string): string[] => [
  ...new Set(
    (text.match(TABLE_ROW) ?? []).flatMap(
      (row) => row.match(RECURRING_PRICE) ?? []
    )
  ),
];

/** The note listing a page's table prices, added to its distill prompt. */
export const pricesNote = (text: string): string => {
  const prices = tablePrices(text);
  return prices.length
    ? `\n\nPRICES: this article's table gives ${prices.map((p) => `"${p}"`).join(", ")}. Keep every one in its section, each on a plain line that names its row and column, never a table.`
    : "";
};

/**
 * The table prices a page's distilled section, with its parts', doesn't
 * state, each as a missing fact: refused like a correction's require, and
 * kept and reported on the last try.
 */
export const droppedPrices = (
  article: { slug: string; text: string },
  section: string
): SectionCheck[] =>
  [
    ...new Set(
      tablePrices(article.text).map((price) => price.match(AMOUNT)?.[0] ?? "")
    ),
  ]
    .map(
      (amount) => new RegExp(`${escapeRegExp(amount)}(?![\\d,]|\\.\\d)`, "u")
    )
    .filter((pattern) => !pattern.test(section))
    .map((pattern) => ({ kind: "missing", pattern, slug: article.slug }));
