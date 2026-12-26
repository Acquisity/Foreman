import type { GuideLimits } from "./widget-guide-cache.js";

/**
 * Lines a guide regeneration got wrong that the Help Centre gets right
 * (ENG-21059). Each output is cached under a hash of its inputs, so a wrong
 * line stays until something changes them: a correction's note and checks go
 * into its articles' inputs, which redoes those articles and their summary
 * lines only, and the note tells the model what a past run misread. An
 * article whose page didn't change keeps its stored section when that already
 * passes the new checks (ENG-25707), so a note meant to change a section's
 * wording needs a check that refuses the old wording. The checks
 * then refuse the wrong line if it comes back: a section that fails is
 * distilled again, and a summary line that fails is dropped, since its article
 * section keeps the fact. A correction's `requireSummary` asks the summary
 * call again when the kept lines lack a fact; the last try is kept and its gaps
 * are reported in the PR body. A correction with a `path` sets the articles'
 * "Get here:" line outright, with no model call. Add one when a guide review
 * finds a line the article contradicts and the article is already clear.
 * A section refused on every try stops the whole regeneration, so a new check
 * refuses the wrong claim only: test it against the article's own text and the
 * last good generated section, and dispatch the widget-guide workflow once it
 * merges (ENG-21344, where a too-strict check stopped three runs).
 */
export interface GuideCorrection {
  /**
   * Words added to the article's allowance for the facts the note asks it to
   * keep, so it keeps them as well as the page's others (ENG-22623).
   */
  keepWords?: number;
  /** What a past run got wrong, in the article's own terms. */
  note?: string;
  /**
   * Facts the Help Centre gives only inside one feature's gate, by feature
   * key: the page's own section, its other parts and a summary line citing
   * either may not match them (ENG-25104).
   */
  onlyInPart?: Record<string, RegExp[]>;
  /**
   * For a gated part on each feature: the condition its feature makes true,
   * and the checks that read the part's lines as stating it (ENG-25107).
   */
  partConditions?: Record<string, { checks: RegExp[]; says: string }>;
  /**
   * A gated part's own "Get here:" path, by feature key, for a part reached
   * from somewhere its page's text doesn't name (ENG-25703).
   */
  partPaths?: Record<string, string>;
  /**
   * The "Get here:" path these articles always get. Their gated parts get it
   * too, unless partPaths gives one.
   */
  path?: string;
  /** Neither the article's section nor a summary line citing it may match these. */
  reject?: RegExp[];
  /**
   * A summary line citing the article may not match these. A summary line
   * stands alone, so it must carry a rule the section can split over lines.
   */
  rejectSummary?: RegExp[];
  /** The article's section, and only the section, must match each of these. */
  require?: RegExp[];
  /**
   * The article's kept summary lines in each part, taken together, must match
   * each of these: "who" is the role summary the widget repeats to non-owners.
   */
  requireSummary?: Partial<Record<keyof GuideLimits, RegExp[]>>;
  /** requireSummary for each gated part's lines, by feature key (ENG-25104). */
  requireSummaryInPart?: Record<
    string,
    Partial<Record<keyof GuideLimits, RegExp[]>>
  >;
  slugs: string[];
}
