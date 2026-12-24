// Prices a Help Centre page gives in a table, which its guide section must
// keep on their row (ENG-25633). The distill prompt asks for no tables, and a
// short page's word allowance left room for one line, so "How much do inboxes
// cost?" kept only "exact prices show at checkout" and the support chat
// couldn't quote the $6 done-for-you inbox. "Buying inboxes" and "Billing &
// Credits" lost their table prices the same way.

import type { SectionCheck } from "./widget-guide-corrections.js";
import { escapeRegExp } from "./widget-guide-sidebar.js";

const TABLE = /(?:^[ \t]*\|.*\|[ \t]*$\n?)+/gmu;
const SEPARATOR = /^[\s|:-]+$/u;
/**
 * An amount billed each month or year, as one table cell says it: "$8 per
 * inbox a month", "$99 a month", "$18/year each". An example in a cell
 * ("$5,000 to start", "$3k/month", "$1M-$10M") isn't billed, so it isn't one.
 */
const RECURRING_PRICE =
  /\$\d[\d,]*(?:\.\d+)?(?![\d.,kKmM])(?:\s*\/\s*(?:month|year)\b|[^|$\n]*?\b(?:a|per|each)\s+(?:month|year)\b)/giu;
const AMOUNT = /^\$[\d,.]+/u;
const WORD = /[a-z][a-z-]+/gu;
const PLURAL = /(?<=..)(?:es|s)$/u;
/** Words a row or column label shares with every price, so they tell none apart. */
const GENERIC = new Set(["cost", "each", "item", "kind", "plan", "price"]);
const SAME_WORD: Record<string, string> = {
  dfy: "done-for-you",
  "done-for-you": "dfy",
};

export interface TablePrice {
  amount: string;
  /** The column's first label word; absent for a generic column ("Cost"). */
  column?: string;
  /** The row label's words, any of which names the row. */
  row: string[];
  /** The price as its cell words it. */
  text: string;
}

const cellsOf = (line: string) => line.trim().slice(1, -1).split("|");

const labelWords = (label: string) =>
  (label.toLowerCase().match(WORD) ?? [])
    .map((word) => word.replace(PLURAL, ""))
    .filter((word) => !GENERIC.has(word));

/** Each recurring price in the page's tables, with the row and column it is on. */
export const tablePrices = (text: string): TablePrice[] =>
  (text.match(TABLE) ?? []).flatMap((table) => {
    const [header = "", ...rows] = table
      .trim()
      .split("\n")
      .filter((line) => !SEPARATOR.test(line));
    const columns = cellsOf(header);
    return rows.flatMap((line) => {
      const [label = "", ...cells] = cellsOf(line);
      return cells.flatMap((cell, i) =>
        (cell.match(RECURRING_PRICE) ?? []).map((price) => ({
          amount: price.match(AMOUNT)?.[0] ?? price,
          column: labelWords(columns[i + 1] ?? "")[0],
          row: labelWords(label),
          text: price,
        }))
      );
    });
  });

/** The note listing a page's table prices, added to its distill prompt. */
export const pricesNote = (text: string): string => {
  const prices = [...new Set(tablePrices(text).map((p) => `"${p.text}"`))];
  return prices.length
    ? `\n\nPRICES: this article's table gives ${prices.join(", ")}. Keep every one in its section, each on a plain line that names its row and column, never a table.`
    : "";
};

const names = (word: string) => {
  const same = SAME_WORD[word];
  return `\\b(?:${escapeRegExp(word)}${same ? `|${escapeRegExp(same)}` : ""})(?:e?s)?\\b`;
};

/** A line giving the price with a word of its row and its column. */
const priceLine = (price: TablePrice) =>
  new RegExp(
    `^(?=[^\\n]*${escapeRegExp(price.amount)}(?![\\d,]|\\.\\d))` +
      (price.row.length
        ? `(?=[^\\n]*(?:${price.row.map(names).join("|")}))`
        : "") +
      (price.column ? `(?=[^\\n]*${names(price.column)})` : ""),
    "imu"
  );

/**
 * The table prices a page's distilled section, with its parts', doesn't
 * give on a line naming their row and column, each as a missing fact:
 * refused like a correction's require, and kept and reported on the last try.
 */
export const droppedPrices = (
  article: { slug: string; text: string },
  section: string
): SectionCheck[] =>
  tablePrices(article.text)
    .map(priceLine)
    .filter((pattern) => !pattern.test(section))
    .map((pattern) => ({ kind: "missing", pattern, slug: article.slug }));
