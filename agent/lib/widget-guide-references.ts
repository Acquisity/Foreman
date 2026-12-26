import { BOLD_LABEL } from "./widget-guide-allowance.js";
import { type AddedPart, FACT } from "./widget-guide-validation.js";

/** Main's section for an article, without its heading so the article is headed once. */
export interface MainReference {
  /**
   * Bold labels and headings the page gained since main's guide was
   * distilled.
   */
  added: string[];
  /** What a retry's last version dropped (AnswerLoss.dropped); its plain facts are named. */
  dropped?: string[];
  section: string;
  words: number;
}

/**
 * Main's section as a reference for distilling an article again. The words
 * asked for grow with the page since main's commit (`before`), and the labels
 * and headings it gained are named, so a part the page added (Dialling speed,
 * ENG-21319; What's New's pop-up updates, ENG-25142) is covered.
 */
export const referenceFor = (
  text: string,
  before: string | undefined,
  mainSection: string,
  was: number,
  parts: readonly AddedPart[]
): MainReference => {
  const labels = [...new Set(text.match(BOLD_LABEL))];
  return {
    added: before
      ? [
          ...labels
            .filter((l) => !before.includes(l))
            .map((l) => l.slice(2, -2)),
          ...parts.map((part) => part.heading),
        ]
      : [],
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
 * against it (ENG-21319), naming the plain facts it dropped (ENG-25782).
 */
export const previousNote = (
  slug: string,
  main: MainReference,
  retry: boolean
) => {
  const facts = (main.dropped ?? []).flatMap((d) =>
    d.startsWith(FACT) ? [d.slice(FACT.length)] : []
  );
  return `\n\nPREVIOUS SECTION for ${slug} (not part of the article; ${retry ? "your last version dropped facts this one kept" : "the guide's current section for it"}): keep every fact below that the article still states, with its conditions and exceptions, drop any it no longer states, and add what the article states that it lacks${main.added.length ? `, including what the article added since: "${main.added.join('", "')}"` : ""}${facts.length ? `. Your last version left out these facts of it: "${facts.join('", "')}"; keep each one the article still states` : ""}.\n${main.section}`;
};
