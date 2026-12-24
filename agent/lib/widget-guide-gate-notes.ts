// Feature conditions a page's guide section must keep (ENG-25686). A gate
// inside another gate, or a version feature's gate, stays in its page with a
// note naming its feature (markGates), and the guide states that condition on
// the facts it covers. Foreman#833's rebuild kept one of the four features the
// first-campaign chat on "onboarding" needs, so the widget could point a
// workspace with only Acquisity Agent at a chat it doesn't have.
//
// The guide writes a condition once for a group of facts, on a heading or a
// parent line, so the check asks only that each feature a note names still
// appears in the section. Measured at Acquisity 2ca5b06aecef: Foreman#833's
// guide drops 8 of the 83 features the notes name, main's 6.

import type { SectionCheck } from "./widget-guide-corrections.js";
import { escapeRegExp } from "./widget-guide-sidebar.js";

/** A spelled-out gate's note (gateNote), giving the feature's name. */
const NOTE =
  /^Note: Only on workspaces (?:with|without|where) (.+?)(?: has (?:not )?been turned on)?\.$/gmu;

/** The features an article's spelled-out gate notes name, in page order. */
export const gateNoteFeatures = (text: string): string[] => [
  ...new Set([...text.matchAll(NOTE)].map(([, feature]) => feature)),
];

/** The note an article with spelled-out gates adds to its distill prompt. */
export const gateNamesNote = (text: string): string => {
  const features = gateNoteFeatures(text);
  return features.length
    ? `\n\nFEATURE CONDITIONS: this article's notes put some of its text only on workspaces with or without ${features.map((f) => `"${f}"`).join(", ")}. Say each condition with the facts it covers, naming its feature as the note does. Text inside several notes needs every one of their features: name them all.`
    : "";
};

/**
 * The features a page's distilled section, with its parts', no longer names,
 * each as a missing fact: refused like a correction's require, and kept and
 * reported on the last try.
 */
export const droppedGateNotes = (
  article: { slug: string; text: string },
  section: string
): SectionCheck[] =>
  gateNoteFeatures(article.text)
    .map((feature) => new RegExp(escapeRegExp(feature), "iu"))
    .filter((pattern) => !pattern.test(section))
    .map((pattern) => ({ kind: "missing", pattern, slug: article.slug }));
