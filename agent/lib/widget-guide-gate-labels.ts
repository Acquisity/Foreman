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
import { GATED_PART, gateEndLine, partOf } from "./widget-guide-gates.js";
import {
  AGENT_SETTINGS_PATH,
  AGENT_SETTINGS_TAB_FEATURES,
} from "./widget-guide-part-gate-checks.js";
import { escapeRegExp } from "./widget-guide-sidebar.js";
import { quotedLabels } from "./widget-guide-validation.js";

const NOTE_LINE = /^Note: (.+)$/u;
const BOLD = /\*\*([^*\n]+?)\*\*/gu;
const TRAILING_PUNCTUATION = /[\s.,;:!?]+$/u;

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
  const at = open.findIndex((n) => gateEndLine(n) === line);
  if (at >= 0) {
    open.splice(at, 1);
  }
  return at >= 0;
}

/** A line's bold labels, lowercased, as the guide quotes them. */
const boldLabels = (line: string) =>
  [...line.matchAll(BOLD)]
    .map(([, bold]) =>
      bold.replace(TRAILING_PUNCTUATION, "").trim().toLowerCase()
    )
    .filter(Boolean);

/** A feature a gate-only label needs on, or off for a `not` gate. */
export interface GateNeed {
  feature: string;
  not: boolean;
}

/** A note for text shown only without its feature (gateNote). */
const NOT_NOTE = /\bwithout\b|\bhas not been\b/u;

/**
 * Each bold label an article shows only inside spelled-out gates (markGates),
 * with the features every one of its places needs, on or off. A label the article also
 * shows outside them, or under different notes with no feature in common
 * (with and without a feature), needs none and is left out.
 */
export function gateOnlyLabels(text: string): Map<string, GateNeed[]> {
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
  const labels = new Map<string, GateNeed[]>();
  for (const [label, held] of notes) {
    const needs = [...held].flatMap((note) =>
      gateNoteFeatures(`Note: ${note}`).map((feature) => ({
        feature,
        not: NOT_NOTE.test(note),
      }))
    );
    if (!outside.has(label) && needs.length) {
      labels.set(label, needs);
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
export function lineContexts(
  section: string
): { context: string; line: string }[] {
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

/**
 * A line listing the agent settings page's tabs: the app gates each tab by
 * its own feature (Acquisity's apps/web/lib/agent-settings/tabs.ts), not by
 * the gate a page names it in. permissions.mdx names "Cold email" only in its
 * cold_email_engine gate, and AGENT_SETTINGS_NOTE asks for the list
 * (ENG-26195) and for each tab's own condition (ENG-26198). A list is two or
 * more tabs with the page, by path or name, and the word "tabs"; all four
 * tabs, however the page is worded (run 52684055514 wrote `The "Acquisity
 * Agent" settings page has … tabs`); or tabs said with their own features.
 * Only a list: a line naming one tab says something about it.
 */
const AGENT_SETTINGS_PAGE = new RegExp(
  String.raw`${AGENT_SETTINGS_PATH}|\bAcquisity Agent"? settings page\b`,
  "iu"
);
const TABS_WORD = /\btabs\b/iu;
const TAB_FEATURE = new Map(
  AGENT_SETTINGS_TAB_FEATURES.flatMap(({ feature, tabs }) =>
    tabs.map((tab) => [tab.toLowerCase(), feature] as const)
  )
);
const tabList = (line: string, labels: Set<string>) => {
  const features = [...labels]
    .map((label) => TAB_FEATURE.get(label.toLowerCase()))
    .filter((feature) => feature !== undefined);
  if (features.length < 2) {
    return false;
  }
  return (
    features.length === TAB_FEATURE.size ||
    (AGENT_SETTINGS_PAGE.test(line) && TABS_WORD.test(line)) ||
    features.every((feature) => states(line, { feature, not: false }))
  );
};

/**
 * Whether `text` states the need: the feature named, and for a feature the
 * label needs on, not only as "without it" or "it has not been turned on". A
 * label a `not` gate shows passes on any mention of its feature: a line such
 * as "Acquisity Brain, with Cold Email Agent, takes the place of "Your Niche
 * & Offer"" names its condition by contrast.
 */
const states = (text: string, { feature, not }: GateNeed) => {
  const name = `(?<![\\w-])${escapeRegExp(feature)}(?![\\w-])`;
  return new RegExp(
    not
      ? name
      : String.raw`(?<!\b(?:without|no) (?:the )?)${name}(?! (?:has|is) not\b)`,
    "iu"
  ).test(text);
};

const describeNeed = ({ feature, not }: GateNeed) =>
  `${not ? "without" : "with"} ${feature}`;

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
    const quotes = quotedLabels(line);
    const listed = tabList(line, quotes);
    for (const quoted of quotes) {
      const label = quoted.toLowerCase();
      if (listed && TAB_FEATURE.has(label)) {
        continue;
      }
      const needs = labels.get(label);
      if (needs?.some((need) => !states(read, need))) {
        found.set(
          label,
          new RegExp(
            `"${escapeRegExp(quoted)}" needs ${escapeRegExp(needs.map(describeNeed).join(" and "))}`,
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
