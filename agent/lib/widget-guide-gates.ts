// Help Centre feature gates the widget guide must keep (ENG-20607): a page or
// section behind an opt-in feature is off until it is turned on for the
// workspace, so the guide says so instead of dropping the condition.

/** Said of a page or section behind an opt-in feature. */
export const OPT_IN_NOTE = "Only on workspaces where it has been turned on.";
/** Said of a gated part whose feature is on by default (ENG-25041). */
export const GATED_NOTE = "Only on workspaces that have this feature.";
const OPT_OUT_NOTE = "Only on workspaces where it has not been turned on.";

const FEATURE_GATE =
  /<FeatureGate\s+feature="([^"]+)"(\s+not)?\s*>([\s\S]*?)<\/FeatureGate>/gu;
const PAGE_FEATURES = /^features:\s*\[([^\]]*)\]/mu;
const FEATURE_KEY = /[a-z0-9_]+/gu;
const HEADING = /^ {0,3}#{1,6}[ \t].*$/mu;
const HEADINGS = new RegExp(HEADING.source, "gmu");

/**
 * MDX with each opt-in `<FeatureGate>` section spelled out: its text is opened
 * with OPT_IN_NOTE and closed with an end marker, so the condition stays with
 * exactly that text. The note goes under every heading in the text, not above
 * the first, or it reads as the end of the section before and misses the
 * sections after (ENG-24517). A `not` gate shows its text only where the feature is
 * off, and says so. Any other gate is left for the MDX strip.
 */
export const spellOutOptInGates = (
  mdx: string,
  optIn: ReadonlySet<string>
): string =>
  mdx.replace(
    FEATURE_GATE,
    (gate, key: string, not: string | undefined, inner: string) => {
      if (!optIn.has(key)) {
        return gate;
      }
      const note = not ? OPT_OUT_NOTE : OPT_IN_NOTE;
      const text = inner
        .trim()
        .replace(HEADINGS, (heading) => `${heading.trim()}\nNote: ${note}`);
      const opening = text.search(HEADING) === 0 ? "" : `Note: ${note}\n`;
      return `\n${opening}${text}\n(End of the part that is ${note.charAt(0).toLowerCase()}${note.slice(1, -1)}.)\n`;
    }
  );

/** Whether a page's front matter (`features: [...]`) puts it behind an opt-in feature. */
export const pageIsOptIn = (
  frontMatter: string,
  optIn: ReadonlySet<string>
): boolean =>
  (frontMatter.match(PAGE_FEATURES)?.[1].match(FEATURE_KEY) ?? []).some((key) =>
    optIn.has(key)
  );

// Gated parts (ENG-25041): a `<FeatureGate>` block the app can report as off
// becomes its own guide section, `<page>@<feature>`, so the chat drops it for
// a customer whose workspace lacks the feature, as it drops a whole page.

/** What follows a page's slug in a gated part's: "@" and the feature key. */
export const PART_SUFFIX = "@[a-z0-9_]+";
/** A gated part's slug; its suffix is PART_SUFFIX, written out for lint's types. */
const PART_SLUG = /^([^@\s]+)@([a-z0-9_]+)$/u;
/** A whole part, or a marker left without its pair once the MDX was stripped. */
const PART_OR_STRAY =
  /\[GATED PART ([^\]\s]+)\]\n([\s\S]*?)\n?\[END GATED PART \1\]|^\[(?:END )?GATED PART [^\]\n]+\]\n?/gmu;

const partSlug = (page: string, feature: string) => `${page}@${feature}`;

/** The page and feature of a gated part's slug, or nothing for a page's own slug. */
export const partOf = (
  slug: string
): { feature: string; page: string } | undefined => {
  const match = PART_SLUG.exec(slug);
  return match ? { feature: match[2], page: match[1] } : undefined;
};

/**
 * Features with a `not` gate anywhere in the docs. Acquisity's `featuresOffFor`
 * never names these (`versionFlags` in apps/web/lib/docs/feature-gates.ts):
 * the docs show one version where it is on and another where it is off, so
 * their gates stay in the page with their notes.
 */
export const versionFeatures = (pages: readonly string[]): Set<string> =>
  new Set(
    pages.flatMap((mdx) =>
      [...mdx.matchAll(FEATURE_GATE)].flatMap(([, key, not]) =>
        not ? [key] : []
      )
    )
  );

/**
 * MDX with each gate on a feature the app can report as off marked as a part
 * of `page`, between `[GATED PART <slug>]` and `[END GATED PART <slug>]`
 * lines, which survive the MDX strip. Version features' gates are left as
 * they were.
 */
export const markGatedParts = (
  mdx: string,
  page: string,
  version: ReadonlySet<string>
): string =>
  mdx.replace(
    FEATURE_GATE,
    (gate, key: string, not: string | undefined, inner: string) => {
      if (not || version.has(key)) {
        return gate;
      }
      const slug = partSlug(page, key);
      return `\n[GATED PART ${slug}]\n${inner.trim()}\n[END GATED PART ${slug}]\n`;
    }
  );

const PART_HEADING = /^#{1,6}[ \t]+(.+?)[ \t]*$/u;

/**
 * The parts still holding text once the MDX is stripped, in page order; the
 * markers of a part left empty go, as does a marker whose pair was stripped.
 * A part that is one block opening with a heading gets that heading as its
 * title (sectionTitle heads it with that on an "Overview" page, ENG-25073).
 */
export function gatedParts(text: string): {
  parts: string[];
  text: string;
  titles: Record<string, string>;
} {
  const parts: string[] = [];
  const headings = new Map<string, (string | undefined)[]>();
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
      return block;
    }
  );
  const titles: Record<string, string> = {};
  for (const [slug, [heading, ...more]] of headings) {
    if (heading && more.length === 0) {
      titles[slug] = heading;
    }
  }
  return { parts, text: kept, titles };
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
