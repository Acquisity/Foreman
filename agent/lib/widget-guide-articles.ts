// A Help Centre page as the widget guide generator reads it: its MDX as plain
// markdown, with the gated parts the guide writes as their own sections
// (ENG-25041).

import { gateNamesNote } from "./widget-guide-gate-notes.js";
import {
  GATED_NOTE,
  type GuideGates,
  gatedParts,
  markGates,
  OPT_IN_NOTE,
  pageIsOptIn,
  partOf,
} from "./widget-guide-gates.js";
import { partLabelsNote } from "./widget-guide-part-labels.js";
import { pricesNote } from "./widget-guide-prices.js";
import { frontmatterField } from "./widget-guide-validation.js";

export interface GuideArticle {
  /** The page's path in the Acquisity repository. */
  file: string;
  /** The whole page is behind an opt-in feature (front matter `features:`). */
  optIn: boolean;
  /** Each gated part's names: the headings in its blocks and its feature's name (ENG-25667). */
  partNames: Record<string, string[]>;
  /** Its gated parts' slugs, each distilled as its own section after the page's. */
  parts: string[];
  /** A part's own heading, for a part that is one headed block (gatedParts). */
  partTitles: Record<string, string>;
  section: string;
  slug: string;
  text: string;
  title: string;
}

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n?/u;

/**
 * MDX to plain markdown: components become text, navigation-only lists go. A
 * gate the app can report as off is marked as a part of the page, and every
 * other feature gate is spelled out with its feature named (markGates).
 */
export function stripGuideMdx(
  source: string,
  slug: string,
  optIn: ReadonlySet<string>,
  gates: GuideGates
): Pick<
  GuideArticle,
  "optIn" | "partNames" | "parts" | "partTitles" | "title"
> & {
  body: string;
} {
  const front = source.match(FRONTMATTER);
  const field = (name: string) => frontmatterField(front?.[1] ?? "", name);
  const stripped = markGates(
    source
      .slice(front?.[0].length ?? 0)
      .replace(/<Accordion\s+title="([^"]*)"[^>]*>/gu, "\n#### $1\n"),
    slug,
    gates
  )
    .replace(/^(import|export) .*$/gmu, "")
    .replace(/<QuestionList[\s\S]*?<\/QuestionList>/gu, "")
    .replace(/<InlineSearchBar[^>]*\/>/gu, "")
    .replace(/<GlossaryList\s*\/>/gu, "")
    .replace(
      /<Card\s+title="([^"]*)"\s+href="([^"]*)"(?:\s+description="([^"]*)")?\s*\/>/gu,
      (_, title, href, summary) =>
        `- ${title} (${href})${summary ? `: ${summary}` : ""}`
    )
    .replace(/<Tab\s+value="([^"]*)"[^>]*>/gu, "\n$1:\n")
    .replace(/<Callout(?:\s+[^>]*)?>/gu, "\nNote: ")
    .replace(/<\/?[A-Z][A-Za-z.]*[^>]*>/gu, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, "");
  const { names, parts, text, titles } = gatedParts(stripped);
  const body = text.replace(/\n{3,}/gu, "\n\n").trim();
  const description = field("description");
  return {
    body: description ? `${description}\n\n${body}` : body,
    optIn: pageIsOptIn(front?.[1] ?? "", optIn),
    partNames: Object.fromEntries(
      parts.map((part) => {
        const feature = gates.titles.get(partOf(part)?.feature ?? "");
        const own = names[part] ?? [];
        return [
          part,
          feature && !own.includes(feature) ? [...own, feature] : own,
        ];
      })
    ),
    parts,
    partTitles: titles,
    title: field("title"),
  };
}

/** An article's own slug, then its gated parts'. */
export const ownSlugs = (a: GuideArticle) => [a.slug, ...a.parts];

/** A page title that names nothing on its own, as a section's index page has. */
const GENERIC_TITLE = "Overview";

/**
 * The heading a section of the article, or of one of its parts, is written
 * under: the page's title, or a part's own heading when the page's title is
 * generic, since "Overview" says nothing about the part (ENG-25073).
 */
export const sectionTitle = (a: GuideArticle, slug: string) =>
  (a.title === GENERIC_TITLE && a.partTitles[slug]) || a.title;

/**
 * How an article with gated parts is written: the parts' facts in their own
 * sections after the article's, so the chat can leave a part out for a
 * customer without its feature. Each part's heading gets its condition from
 * the generator (guideNotes), so the section never states it again
 * (ENG-25073). It names the labels only a part has, which the article's own
 * section must not quote (ENG-25512). It goes into the article's cache key,
 * so only articles with parts are distilled again for it.
 */
export const partsNote = (a: GuideArticle) =>
  a.parts.length
    ? `\n\nGATED PARTS of ${a.slug} (not part of the article): each "[GATED PART <slug>]" block, up to its "[END GATED PART <slug>]" line, shows only on workspaces that have one feature. After this article's own section, write one section for each of these slugs, in this order, with exactly these headings: ${a.parts.map((part) => `"### ${sectionTitle(a, part)} {slug: ${part}}"`).join(", ")}. Give each its own "Get here:" line, and put in it every fact from its blocks. Those facts go only in their part's section, never in the article's own section, even when a previous section below has them there; the article's own section must read as complete without them. A fact the article also states outside the blocks stays in its own section too. A line saying which workspaces have the part is added under its heading for you, so never write that condition in the part's section ("only on workspaces where it is turned on", "for workspaces that have calling"); keep every other condition a fact has. Never write the block markers.${partLabelsNote(a.text)}`
    : "";

/** The notes an article's distill prompt and cache key carry: its parts', table prices' and gate features'. */
export const articleNotes = (a: GuideArticle): string[] =>
  [partsNote(a), pricesNote(a.text), gateNamesNote(a.text)].filter(Boolean);

/** The note each opt-in page and each gated part carries under its heading. */
export const guideNotes = (
  articles: readonly GuideArticle[],
  optIn: ReadonlySet<string>
): Map<string, string> =>
  new Map([
    ...articles
      .filter((a) => a.optIn)
      .map((a) => [a.slug, OPT_IN_NOTE] as const),
    ...articles.flatMap((a) =>
      a.parts.map(
        (part) =>
          [
            part,
            optIn.has(partOf(part)?.feature ?? "") ? OPT_IN_NOTE : GATED_NOTE,
          ] as const
      )
    ),
  ]);
