import { BOLD_LABEL } from "./widget-guide-allowance.js";
import type { AddedPart } from "./widget-guide-validation.js";

/** Main's section for an article, without its heading so the article is headed once. */
export interface MainReference {
  /**
   * Bold labels and headings the page gained since main's guide was
   * distilled.
   */
  added: string[];
  /** What the last version left out (AnswerLoss.dropped), for a retry. */
  missed: string[];
  /** Lines the page gained under headings it already had, each block headed by where they sit. */
  newLines: string[];
  section: string;
  words: number;
}

/**
 * Main's section as a reference for distilling an article again. The words
 * asked for grow with the page since main's commit (`before`), and the labels
 * and headings it gained are named, so a part the page added (Dialling speed,
 * ENG-21319; What's New's pop-up updates, ENG-25142) is covered. Lines added
 * under a heading the page already had are quoted, because naming that
 * heading doesn't say which of its lines are new: Foreman#854's retry left out
 * the new line under "Why the first days are lower" again (ENG-25781).
 */
export const referenceFor = (
  text: string,
  before: string | undefined,
  mainSection: string,
  was: number,
  parts: readonly AddedPart[],
  missed: readonly string[] = []
): MainReference => {
  const labels = [...new Set(text.match(BOLD_LABEL))];
  return {
    added: before
      ? [
          ...labels
            .filter((l) => !before.includes(l))
            .map((l) => l.slice(2, -2)),
          ...parts
            .filter((part) => part.lines.length === 0)
            .map((part) => part.heading),
        ]
      : [],
    missed: [...missed],
    newLines: parts
      .filter((part) => part.lines.length > 0)
      .map((part) => `${part.heading}:\n${part.lines.join("\n")}`),
    section: mainSection.split("\n").slice(1).join("\n"),
    words: Math.round(
      was * Math.max(1, before ? text.length / before.length : 1)
    ),
  };
};

/**
 * Main's section goes with every article distilled again, so a rewrite keeps
 * the cautions, conditions and exceptions the page still states, which no
 * label or word count measures (ENG-23810), and with a retry for losing ground
 * against it (ENG-21319).
 */
export const previousNote = (
  slug: string,
  main: MainReference,
  retry: boolean
) =>
  `\n\nPREVIOUS SECTION for ${slug} (not part of the article; the guide's current section for it${retry ? `; your last version ${main.missed.length ? `left out: "${main.missed.join('", "')}"` : "said much less than this one"}` : ""}): keep every fact below that the article still states, with its conditions and exceptions, drop any it no longer states, and add what the article states that it lacks${main.added.length ? `, including what the article added since: "${main.added.join('", "')}"` : ""}${main.newLines.length ? ", and every fact in the NEW LINES after it" : ""}.\n${main.section}${main.newLines.length ? `\n\nNEW LINES the article added since that section (state every fact in them, with its conditions):\n${main.newLines.join("\n\n")}` : ""}`;
