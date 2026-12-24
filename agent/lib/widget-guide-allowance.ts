import { correctionWords } from "./widget-guide-corrections.js";
import { tablePrices } from "./widget-guide-prices.js";
import { numberedSteps } from "./widget-guide-validation.js";

/** Words asked for even the shortest article, so no answer is squeezed out. */
const MIN_ARTICLE_WORDS = 15;
const MIN_BATCH_WORDS = 60;
const WORDS_PER_STEP = 4;
const WORDS_PER_LABEL = 2;
/** Words for each table price, its row and column (ENG-25633). */
const WORDS_PER_PRICE = 10;
export const BOLD_LABEL = /\*\*[^*\n]{2,60}\*\*/gu;
/**
 * Words asked for per source character. The model writes about twice what it
 * is asked for, so 1.09M source characters come out near 45k tokens.
 */
const RATIO = 0.06 / 6;

interface AllowanceArticle {
  slug: string;
  text: string;
}

/**
 * Words asked for one article: its share of the ratio, never below a floor,
 * and enough for every numbered step and every bold UI label it names, so a
 * how-to or settings page keeps its steps and settings (ENG-20601), and never
 * less than main's section when it is distilled again for losing ground
 * against it (ENG-21319), plus the words its correction keeps (ENG-22623)
 * and its table prices need (ENG-25633).
 */
export const articleWords = (a: AllowanceArticle, mainWords = 0) =>
  Math.max(
    MIN_ARTICLE_WORDS,
    Math.round(a.text.length * RATIO),
    numberedSteps(a.text) * WORDS_PER_STEP,
    new Set(a.text.match(BOLD_LABEL)).size * WORDS_PER_LABEL,
    mainWords
  ) +
  correctionWords(a.slug) +
  tablePrices(a.text).length * WORDS_PER_PRICE;

/** `mainWords` gives each article's floor from main's section. */
export const batchWords = (
  batch: AllowanceArticle[],
  mainWords: (slug: string) => number | undefined = () => 0
) =>
  Math.max(
    MIN_BATCH_WORDS,
    batch.reduce((sum, a) => sum + articleWords(a, mainWords(a.slug)), 0)
  );
