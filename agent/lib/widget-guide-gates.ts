// Help Centre feature gates the widget guide must keep (ENG-20607): a page or
// section behind an opt-in feature is off until it is turned on for the
// workspace, so the guide says so instead of dropping the condition.

/** Said of a page or section behind an opt-in feature. */
export const OPT_IN_NOTE = "Only on workspaces where it has been turned on.";
/** Said of a gated part whose feature is on by default (ENG-25041). */
export const GATED_NOTE = "Only on workspaces that have this feature.";

const GATE_TAG =
  /<FeatureGate\s+(feature|tool)="([^"]+)"(\s+not)?\s*>|<\/FeatureGate>/gu;
/** `features: [a, b]`, or `features:` with an indented `- a` line per key (ENG-25113). */
const PAGE_FEATURES =
  /^features:[ \t]*(?:\[([^\]]*)\]|((?:\n[ \t]+-[^\n]*)+))/mu;
const FEATURE_KEY = /[a-z0-9_]+/gu;
const HEADING = /^ {0,3}#{1,6}[ \t].*$/mu;
const HEADINGS = new RegExp(HEADING.source, "gmu");

/** One `<FeatureGate>` block, closed at its own closing tag. */
interface Gate {
  end: number;
  inner: string;
  /** The feature key, or nothing for a `tool` gate. */
  key?: string;
  not: boolean;
  start: number;
}

/**
 * The outermost gates in `mdx`, each closed at its own matching tag, so a
 * gate inside a gate never closes the outer one (ENG-25087). An opening tag
 * never closed, and a closing tag never opened, are left as text.
 */
function outerGates(mdx: string): Gate[] {
  const gates: Gate[] = [];
  const open: {
    attribute: string;
    key: string;
    not: boolean;
    start: number;
    innerStart: number;
  }[] = [];
  for (const tag of mdx.matchAll(GATE_TAG)) {
    const [text, attribute, key, not] = tag;
    if (attribute) {
      open.push({
        attribute,
        innerStart: tag.index + text.length,
        key,
        not: Boolean(not),
        start: tag.index,
      });
      continue;
    }
    const opened = open.pop();
    if (opened && open.length === 0) {
      gates.push({
        end: tag.index + text.length,
        inner: mdx.slice(opened.innerStart, tag.index),
        key: opened.attribute === "feature" ? opened.key : undefined,
        not: opened.not,
        start: opened.start,
      });
    }
  }
  return gates;
}

/** `mdx` with each outermost gate replaced by what `render` makes of it. */
const replaceGates = (mdx: string, render: (gate: Gate) => string) => {
  let out = "";
  let at = 0;
  for (const gate of outerGates(mdx)) {
    out += mdx.slice(at, gate.start) + render(gate);
    at = gate.end;
  }
  return out + mdx.slice(at);
};

/** Every gate in `mdx`, nested ones included. */
const allGates = (mdx: string): Gate[] =>
  outerGates(mdx).flatMap((gate) => [gate, ...allGates(gate.inner)]);

/** What the generator knows about the features the docs gate on. */
export interface GuideGates {
  /** Features that are off until turned on for a workspace. */
  optIn: ReadonlySet<string>;
  /** Each feature's name as a customer knows it, by key. */
  titles: ReadonlyMap<string, string>;
  /** Features the app never reports off (versionFeatures). */
  version: ReadonlySet<string>;
}

/**
 * The note on text a gate shows only with, or only without, its feature. An
 * opt-in feature is off until it is turned on, so its note says so.
 */
export const gateNote = (title: string, not: boolean, optIn: boolean) => {
  if (optIn) {
    return `Only on workspaces where ${title} has ${not ? "not " : ""}been turned on.`;
  }
  return `Only on workspaces ${not ? "without" : "with"} ${title}.`;
};

const titleOf = (key: string, gates: GuideGates) => {
  const title = gates.titles.get(key);
  // An unnamed note is what let the model guess the feature (ENG-25087).
  if (!title) {
    throw new Error(`no name for the docs feature gate "${key}"`);
  }
  return title;
};

/**
 * A line this file writes into a page, not the docs: a gated part's
 * markers, or a spelled-out gate's note or end line. Gate notes have their
 * own check (widget-guide-gate-notes.ts), so a new one isn't a new fact.
 */
export const GATE_LINE =
  /^(?:\[(?:END )?GATED PART |Note: Only on workspaces |\(End of the part that is only on workspaces )/u;

/** The line closing a spelled-out gate's text: its note, lowercased, without its full stop. */
export const gateEndLine = (note: string) =>
  `(End of the part that is ${note.charAt(0).toLowerCase()}${note.slice(1, -1)}.)`;

/**
 * A gate's text, opened with its note and closed with an end marker, so the
 * condition stays with exactly that text. The note goes under every heading
 * in the text, not above the first, or it reads as the end of the section
 * before and misses the sections after (ENG-24517).
 */
const spelledOut = (inner: string, note: string) => {
  const text = inner
    .trim()
    .replace(HEADINGS, (heading) => `${heading.trim()}\nNote: ${note}`);
  const opening = text.search(HEADING) === 0 ? "" : `Note: ${note}\n`;
  return `\n${opening}${text}\n${gateEndLine(note)}\n`;
};

/** Whether a page's front matter (`features:`) puts it behind an opt-in feature. */
export const pageIsOptIn = (
  frontMatter: string,
  optIn: ReadonlySet<string>
): boolean => {
  const features = frontMatter.match(PAGE_FEATURES);
  return ((features?.[1] ?? features?.[2])?.match(FEATURE_KEY) ?? []).some(
    (key) => optIn.has(key)
  );
};

// Gated parts (ENG-25041): a `<FeatureGate>` block the app can report as off
// becomes its own guide section, `<page>@<feature>`, so the chat drops it for
// a customer whose workspace lacks the feature, as it drops a whole page.

/** What follows a page's slug in a gated part's: "@" and the feature key. */
export const PART_SUFFIX = "@[a-z0-9_]+";
/** A gated part's slug; its suffix is PART_SUFFIX, written out for lint's types. */
const PART_SLUG = /^([^@\s]+)@([a-z0-9_]+)$/u;
/** A whole part between its markers: its slug, then its text. */
export const GATED_PART =
  /\[GATED PART ([^\]\s]+)\]\n([\s\S]*?)\n?\[END GATED PART \1\]/gu;
/** A whole part, or a marker left without its pair once the MDX was stripped. */
const PART_OR_STRAY = new RegExp(
  `${GATED_PART.source}|^\\[(?:END )?GATED PART [^\\]\\n]+\\]\\n?`,
  "gmu"
);

const partSlug = (page: string, feature: string) => `${page}@${feature}`;

/** The page and feature of a gated part's slug, or nothing for a page's own slug. */
export const partOf = (
  slug: string
): { feature: string; page: string } | undefined => {
  const match = PART_SLUG.exec(slug);
  return match ? { feature: match[2], page: match[1] } : undefined;
};

/**
 * Features with a `not` gate anywhere in the docs, nested ones included.
 * Acquisity's `featuresOffFor` never names these (`versionFlags` in
 * apps/web/lib/docs/feature-gates.ts): the docs show one version where it is
 * on and another where it is off, so their gates stay in the page with notes
 * naming them.
 */
export const versionFeatures = (pages: readonly string[]): Set<string> =>
  new Set(
    pages.flatMap((mdx) =>
      allGates(mdx).flatMap(({ key, not }) => (key && not ? [key] : []))
    )
  );

const writeGates = (
  mdx: string,
  page: string,
  gates: GuideGates,
  nested: boolean
): string =>
  replaceGates(mdx, ({ inner, key, not }) => {
    const text = writeGates(inner, page, gates, true);
    if (!key) {
      return text;
    }
    const title = titleOf(key, gates);
    if (nested || not || gates.version.has(key)) {
      return spelledOut(text, gateNote(title, not, gates.optIn.has(key)));
    }
    const slug = partSlug(page, key);
    return `\n[GATED PART ${slug}]\n${text.trim()}\n[END GATED PART ${slug}]\n`;
  });

/**
 * MDX with its feature gates written out for the model. A top-level gate on
 * a feature the app can report as off becomes a part of `page`, between
 * `[GATED PART <slug>]` and `[END GATED PART <slug>]` lines, which survive the
 * MDX strip. Every other gate, a version feature's or one inside another
 * gate, is spelled out in place with a note naming its feature, so the model
 * never has to guess which feature a fact needs (ENG-25087). Every feature
 * gate needs a name in `gates.titles`, or the run stops. A `tool` gate keeps
 * its text with no note, as before.
 */
export const markGates = (mdx: string, page: string, gates: GuideGates) =>
  writeGates(mdx, page, gates, false);

const PART_HEADING = /^#{1,6}[ \t]+(.+?)[ \t]*$/u;
const PART_HEADINGS = new RegExp(PART_HEADING.source, "gmu");
/** A heading's `{#id}` anchor and inline markup, which a summary line never writes. */
const HEADING_MARKUP = /\s*\{#[^}]*\}|[*_`]/gu;

/**
 * The parts still holding text once the MDX is stripped, in page order; the
 * markers of a part left empty go, as does a marker whose pair was stripped.
 * A part with one block opening with a heading gets that heading as its
 * title, whatever unheaded notes it has elsewhere on the page (sectionTitle
 * heads it with that on an "Overview" page, ENG-25073, ENG-25660). Every
 * heading in a part's blocks is one of its names, which a rule for
 * workspaces without it uses (ENG-25667).
 */
export function gatedParts(text: string): {
  names: Record<string, string[]>;
  parts: string[];
  text: string;
  titles: Record<string, string>;
} {
  const parts: string[] = [];
  const headings = new Map<string, (string | undefined)[]>();
  const names: Record<string, string[]> = {};
  const kept = text.replace(
    PART_OR_STRAY,
    (block, slug: string | undefined, inner: string | undefined) => {
      if (!(slug && inner?.trim())) {
        return "";
      }
      if (!parts.includes(slug)) {
        parts.push(slug);
      }
      headings.set(slug, [
        ...(headings.get(slug) ?? []),
        PART_HEADING.exec(inner.trim().split("\n")[0])?.[1],
      ]);
      names[slug] = [
        ...new Set([
          ...(names[slug] ?? []),
          ...[...inner.matchAll(PART_HEADINGS)].map(([, heading]) =>
            heading.replace(HEADING_MARKUP, "")
          ),
        ]),
      ];
      return block;
    }
  );
  const titles: Record<string, string> = {};
  for (const [slug, opening] of headings) {
    const [heading, ...more] = opening.filter(Boolean);
    if (heading && more.length === 0) {
      titles[slug] = heading;
    }
  }
  return { names, parts, text: kept, titles };
}

const PART_HEAD = new RegExp(
  `^### .+ \\{slug: [^}\\n]+${PART_SUFFIX}\\}\\n`,
  "gmu"
);

/** Guide text with each gated part's heading taken out, so its facts count as its page's. */
export const foldParts = (text: string) => text.replace(PART_HEAD, "");

/**
 * A navigation entry's marker naming the features it needs, such as
 * `"Teams" [feature: workspace_rbac]`. Only the generated guide carries it:
 * every reader of the guide drops the entry or the marker first
 * (withFeaturesOff).
 */
export const featureMark = (features: readonly string[]) =>
  features.length ? ` [feature: ${features.join(", ")}]` : "";

/** A quoted entry, with its bracketed qualifier and its marker when it has them. */
const ENTRY =
  /"[^"\n]+"(?: \((?:[^()\n]|\([^()\n]*\))*\))?(?: \[feature: [a-z0-9_, ]+\])?/gu;
const ENTRY_LIST = new RegExp(`${ENTRY.source}(?:, ${ENTRY.source})*`, "gu");
const MARK = / \[feature: ([a-z0-9_, ]+)\]/u;
const EMPTY_SIDEBAR_LINE =
  /^- (?:Under the "[^"\n]+" heading|At the top): *\n/gmu;
const EMPTY_GROUP_FIRST = /"[^"\n]+": ; /gu;
const EMPTY_GROUP_LAST = /; "[^"\n]+": (?=\. )/gu;

const needsOff = (entry: string, off: ReadonlySet<string>) =>
  MARK.exec(entry)?.[1]
    .split(", ")
    .some((feature) => off.has(feature)) ?? false;

/**
 * Navigation without the entries whose features are in `off`, and with every
 * other entry's marker taken out. Each list is split into its entries and
 * joined again, and a sidebar heading or Settings group left with no entry
 * goes too.
 */
export const withFeaturesOff = (
  text: string,
  off: ReadonlySet<string>
): string =>
  text
    .replace(ENTRY_LIST, (list) =>
      list.includes(" [feature: ")
        ? (list.match(ENTRY) ?? [])
            .filter((entry) => !needsOff(entry, off))
            .map((entry) => entry.replace(MARK, ""))
            .join(", ")
        : list
    )
    .replace(EMPTY_SIDEBAR_LINE, "")
    .replace(EMPTY_GROUP_FIRST, "")
    .replace(EMPTY_GROUP_LAST, "");
