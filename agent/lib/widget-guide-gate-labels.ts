// Feature conditions the guide must keep on the lines that quote a gated
// label (ENG-25702). ENG-25686 checks that a page's section still names each
// feature its gate notes name, somewhere. Foreman#833's crm/sequences section
// named CRM Payments on the two payment starts, then offered "When a payment
// link is sent" as an example start in a line every workspace reads. And its
// acquisity-brain@brain_sent_mail_style part said "Where turned on (Acquisity
// Agent)", the page's shorthand for another feature, on every line.

import { splitGuideSections } from "./widget-guide-cache.js";
import type { SectionCheck } from "./widget-guide-corrections.js";
import { gateNoteFeatures } from "./widget-guide-gate-notes.js";
import { GATED_PART, partOf } from "./widget-guide-gates.js";
import { escapeRegExp } from "./widget-guide-sidebar.js";
import { quotedLabels } from "./widget-guide-validation.js";

const NOTE_LINE = /^Note: (.+)$/u;
const END_LINE = /^\(End of the part that is (.+)\.\)$/u;
const BOLD = /\*\*([^*\n]+?)\*\*/gu;
const TRAILING_PUNCTUATION = /[\s.,;:!?]+$/u;

/** A spelled-out note's end line names it lowercased, without its full stop. */
const endOf = (note: string) =>
  `${note.charAt(0).toLowerCase()}${note.slice(1, -1)}`;

/**
 * Each bold label an article shows only inside spelled-out gates (markGates),
 * with the features every one of its places needs. A label the article also
 * shows outside them, or under different notes with no feature in common
 * (with and without a feature), needs none and is left out.
 */
/**
 * Opens or closes `open`'s note when `line` is a spelled-out gate's note or
 * end line; whether it was one. A note repeated under a heading inside its
 * gate stays open once.
 */
function markerLine(open: string[], line: string): boolean {
  const note = NOTE_LINE.exec(line)?.[1];
  if (note) {
    if (!open.includes(note)) {
      open.push(note);
    }
    return true;
  }
  const ended = END_LINE.exec(line)?.[1];
  if (ended) {
    const at = open.findIndex((n) => endOf(n) === ended);
    if (at >= 0) {
      open.splice(at, 1);
    }
  }
  return Boolean(ended);
}

/** A line's bold labels, lowercased, as the guide quotes them. */
const boldLabels = (line: string) =>
  [...line.matchAll(BOLD)]
    .map(([, bold]) =>
      bold.replace(TRAILING_PUNCTUATION, "").trim().toLowerCase()
    )
    .filter(Boolean);

/**
 * Each bold label an article shows only inside spelled-out gates (markGates),
 * with the features every one of its places needs. A label the article also
 * shows outside them, or under different notes with no feature in common
 * (with and without a feature), needs none and is left out.
 */
export function gateOnlyLabels(text: string): Map<string, string[]> {
  const notes = new Map<string, Set<string>>();
  const outside = new Set<string>();
  const open: string[] = [];
  for (const line of text.replace(GATED_PART, "$2").split("\n")) {
    if (markerLine(open, line)) {
      continue;
    }
    for (const label of boldLabels(line)) {
      const seen = notes.get(label);
      if (open.length === 0) {
        outside.add(label);
      } else {
        notes.set(
          label,
          new Set(seen ? open.filter((n) => seen.has(n)) : open)
        );
      }
    }
  }
  const labels = new Map<string, string[]>();
  for (const [label, held] of notes) {
    const features = gateNoteFeatures(
      [...held].map((note) => `Note: ${note}`).join("\n")
    );
    if (!outside.has(label) && features.length) {
      labels.set(label, features);
    }
  }
  return labels;
}

const GROUP = /^(?:#{1,6} |\*\*[^*\n]+\*\*$)/u;

/**
 * What a section line is read with: its group, from the heading or bold group
 * title above it down to the line. The guide writes a condition once for the
 * facts after it, on a parent line or a line leading numbered steps.
 */
function lineContexts(section: string): { context: string; line: string }[] {
  let group: string[] = [];
  return section.split("\n").map((line) => {
    group = GROUP.test(line) ? [line] : [...group, line];
    return { context: group.join("\n"), line };
  });
}

/**
 * "Where turned on", the guide's shorthand for the feature a page's section
 * defines it as (the Acquisity Agent on acquisity-brain).
 */
export const WHERE_TURNED_ON = /\bwhere turned on\b/iu;
/** The line defining the shorthand, which a line using it is read with. */
const SHORTHAND = /^[-*\s]*"Where turned on"[^\n]*\bmeans\b[^\n]*$/imu;

const names = (text: string, feature: string) =>
  new RegExp(`(?<![\\w-])${escapeRegExp(feature)}(?![\\w-])`, "iu").test(text);

/**
 * Each gate-only label a page's section, with its parts', quotes on a line
 * whose context doesn't name every feature the label needs: offered to
 * workspaces that may not have it.
 */
export const unconditionedGateLabels = (
  article: { slug: string; text: string },
  section: string
): SectionCheck[] => {
  const labels = gateOnlyLabels(article.text);
  if (labels.size === 0) {
    return [];
  }
  const shorthand = SHORTHAND.exec(section)?.[0] ?? "";
  const found = new Map<string, RegExp>();
  for (const { context, line } of lineContexts(section)) {
    if (line.startsWith("Get here:") || GROUP.test(line)) {
      continue;
    }
    const read = WHERE_TURNED_ON.test(context)
      ? `${context}\n${shorthand}`
      : context;
    for (const quoted of quotedLabels(line)) {
      const label = quoted.toLowerCase();
      const features = labels.get(label);
      if (features?.some((feature) => !names(read, feature))) {
        found.set(
          label,
          new RegExp(
            `"${escapeRegExp(quoted)}" without ${features.map(escapeRegExp).join(" and ")}`,
            "iu"
          )
        );
      }
    }
  }
  return [...found.values()].map((pattern) => ({
    kind: "claim",
    pattern,
    slug: article.slug,
  }));
};

/**
 * A gated part's section that writes WHERE_TURNED_ON: the part's own
 * condition is the note under its heading, so the shorthand reads as the
 * page's feature instead. By the part's slug.
 */
export const partShorthand = (
  article: { slug: string },
  section: string
): SectionCheck[] =>
  [...splitGuideSections(section)]
    .filter(
      ([slug, text]) =>
        partOf(slug)?.page === article.slug && WHERE_TURNED_ON.test(text)
    )
    .map(([slug]) => ({ kind: "claim", pattern: WHERE_TURNED_ON, slug }));
