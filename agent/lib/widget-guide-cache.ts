import { createHash } from "node:crypto";
import { z } from "zod";
import { partOf } from "./widget-guide-gates.js";
import { citedNavigation } from "./widget-guide-sidebar.js";

const GENERATED_FROM = /from Acquisity ([0-9a-f]{12})\./u;
const CACHE_KEY = /^[0-9a-f]{64}$/u;
const CACHE = z.record(z.string().regex(CACHE_KEY), z.string());

export const parseGuideCache = (source: string): Record<string, string> =>
  CACHE.parse(JSON.parse(source));

export const guideArtifactsEqual = (
  before: { guide: string; cache: string },
  after: { guide: string; cache: string }
): boolean => {
  const oldCache = parseGuideCache(before.cache);
  const newCache = parseGuideCache(after.cache);
  const oldSha = before.guide.match(GENERATED_FROM)?.[1];
  const newSha = after.guide.match(GENERATED_FROM)?.[1];
  const sameGuide =
    oldSha && newSha
      ? before.guide.replaceAll(oldSha, newSha) === after.guide
      : before.guide === after.guide;
  return (
    sameGuide &&
    Object.keys(oldCache).length === Object.keys(newCache).length &&
    Object.entries(oldCache).every(([key, text]) => newCache[key] === text)
  );
};

export const guideCallKey = (...inputs: string[]): string =>
  createHash("sha256").update(JSON.stringify(inputs)).digest("hex");

export const cachedGuideText = (
  cache: Readonly<Record<string, string>>,
  key: string,
  full: boolean
): string | undefined =>
  full || !Object.hasOwn(cache, key) ? undefined : cache[key];

/**
 * An article's section as stored: the model's output, and a hash of where the
 * navigation labels its "Get here:" line quotes sat when it was written.
 */
const STORED_SECTION = z.object({
  navigation: z.string(),
  section: z.string(),
});

const navigationHash = (section: string, navigation: string) =>
  guideCallKey(citedNavigation(section, navigation));

export const storedSection = (section: string, navigation: string): string =>
  JSON.stringify({ navigation: navigationHash(section, navigation), section });

/** One article's distill: the article and everything else its section depends on. */
export interface GuideArticleCall {
  article: { slug: string; text: string; title: string };
  corrections: readonly string[];
  model: string;
  /** Instructions only some articles get, such as how to write their gated parts. */
  notes?: readonly string[];
  prompt: string;
}

/**
 * An article's cache key. The navigation stays out of it: a page added, moved
 * or renamed elsewhere would otherwise redo every article (ENG-22818).
 */
const articleInputs = ({ article, corrections, notes }: GuideArticleCall) => [
  article.title,
  article.slug,
  article.text,
  ...corrections,
  ...(notes ?? []),
];

export const guideArticleKey = (call: GuideArticleCall): string =>
  guideCallKey(call.model, call.prompt, ...articleInputs(call));

/**
 * An article's key without its correction. The run stores under it the key
 * the article's section is stored under, so a new correction can find the
 * section its page had before (ENG-25707).
 */
export const guidePageKey = ({
  article,
  model,
  notes,
  prompt,
}: GuideArticleCall): string =>
  guideCallKey(
    "page",
    model,
    prompt,
    article.title,
    article.slug,
    article.text,
    ...(notes ?? [])
  );

/**
 * The cache entries a run writes for an article's section: the section under
 * its key, and that key under the article's key without its correction.
 */
export const articleCacheEntries = (
  call: GuideArticleCall,
  section: string,
  navigation: string
): [string, string][] => {
  const key = guideArticleKey(call);
  return [
    [key, storedSection(section, navigation)],
    [guidePageKey(call), key],
  ];
};

/** The section stored under `key`, when the navigation its "Get here:" line cites is the same. */
const storedAt = (
  cache: Readonly<Record<string, string>>,
  key: string,
  navigation: string,
  full: boolean
): string | undefined => {
  const stored = cachedGuideText(cache, key, full);
  if (stored === undefined) {
    return;
  }
  const entry = STORED_SECTION.parse(JSON.parse(stored));
  return entry.navigation === navigationHash(entry.section, navigation)
    ? entry.section
    : undefined;
};

/**
 * The section an unchanged article was stored with under an earlier
 * correction: same page, prompt, model and notes. Undefined when the
 * correction is the same, so a missing section isn't looked for twice.
 */
export function earlierCorrectionSection(
  cache: Readonly<Record<string, string>>,
  call: GuideArticleCall,
  navigation: string,
  full: boolean
): string | undefined {
  const key = cachedGuideText(cache, guidePageKey(call), full);
  return key === undefined || key === guideArticleKey(call)
    ? undefined
    : storedAt(cache, key, navigation, full);
}

/**
 * An article's stored section, when the navigation its "Get here:" line cites
 * hasn't changed since it was written. `mainNavigation` is the navigation
 * main's guide shows: before ENG-22818 a section was keyed with the navigation
 * it was distilled under, and main's sections are still stored that way. Drop
 * it once a guide generated with the new keys has merged.
 */
export function reusedArticleSection(
  cache: Readonly<Record<string, string>>,
  call: GuideArticleCall,
  navigation: string,
  full: boolean,
  mainNavigation?: string
): string | undefined {
  const key = guideArticleKey(call);
  if (cachedGuideText(cache, key, full) !== undefined) {
    return storedAt(cache, key, navigation, full);
  }
  if (mainNavigation === undefined) {
    return;
  }
  const old = cachedGuideText(
    cache,
    guideCallKey(
      call.model,
      call.prompt,
      mainNavigation,
      ...articleInputs(call)
    ),
    full
  );
  return old !== undefined &&
    navigationHash(old, mainNavigation) === navigationHash(old, navigation)
    ? old
    : undefined;
}

export interface GuideCallStats {
  attempts: number;
  successfulCalls: number;
}

export const countedGuideAttempt = async <T>(
  stats: GuideCallStats,
  generate: () => Promise<T>
): Promise<T> => {
  stats.attempts += 1;
  const result = await generate();
  stats.successfulCalls += 1;
  return result;
};

export const assertGuideCallStopped = (finishReason: string): void => {
  if (finishReason !== "stop") {
    throw new Error(`distill call ended with ${finishReason}`);
  }
};

export async function checkedGuideCall<
  T extends { fresh: boolean; text: string },
>(
  label: string,
  tries: number,
  /** `last` is true on the final try. */
  distill: (last: boolean) => Promise<T>,
  /** `last` is true on the final try, when a throw stops the run. */
  check: (text: string, last: boolean) => string
): Promise<T> {
  for (let left = tries; ; left -= 1) {
    let out: T | undefined;
    try {
      // biome-ignore lint/performance/noAwaitInLoops: each try depends on the last.
      out = await distill(left <= 1);
      return { ...out, text: check(out.text, left <= 1) };
    } catch (error) {
      if (out?.fresh === false || left <= 1) {
        throw new Error(`${label}: ${String(error)}`, { cause: error });
      }
      console.log(`  retry ${label} after ${String(error).slice(0, 160)}`);
    }
  }
}

const SECTION_HEAD = /^### .+ \{slug: ([^}\n]+)\}$/u;

/** A distilled batch split into each article's own section, by its heading. */
export function splitGuideSections(text: string): Map<string, string> {
  const sections = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of text.split("\n")) {
    const slug = SECTION_HEAD.exec(line)?.[1];
    if (slug) {
      current = [];
      sections.set(slug, current);
    }
    current?.push(line);
  }
  return new Map(
    [...sections].map(([slug, lines]) => [slug, lines.join("\n").trim()])
  );
}

const WHO = "## Who can do what";
const CANNOT = "## What Acquisity cannot do";
export const GUIDE_CITATION = /\{(?:slug: )?([^}\n]+)\}/gu;

export interface GuideLimits {
  cannot: string[];
  who: string[];
}

/** Text without its citations, such as {workspace-settings/members}. */
export const uncited = (text: string) => text.replace(GUIDE_CITATION, "");

/** The share of `of`'s words that `within` holds. */
export const wordShare = (of: Set<string>, within: Set<string>) =>
  [...of].filter((word) => within.has(word)).length / of.size;

/** A summary line's share of words a gated part's section must hold for it to cite the part. */
const PART_SHARE = 0.9;
/** Words of four letters or more: shorter ones sit in every section and would hide the difference. */
const LINE_WORD = /[a-z0-9']{4,}/gu;
export const wordsOf = (text: string) =>
  new Set(uncited(text).toLowerCase().match(LINE_WORD));

const PART_TITLE = /^### (.+?) \{slug: /u;

/** Each gated part's names besides its guide heading, by slug (GuideArticle.partNames). */
export type PartNames = ReadonlyMap<string, readonly string[]>;

const NO_NAMES: PartNames = new Map();

/**
 * Whether `line` states a rule for workspaces without the gated part whose
 * section is `section` ("Without Agent mode, ..."), naming the part by its
 * heading (ENG-25412) or one of `names`: a part of several blocks is headed
 * with its page's title, such as "Overview", which names nothing (ENG-25667).
 */
export const saysWithoutPart = (
  line: string,
  section: string,
  names: readonly string[] = []
) => {
  const text = uncited(line).toLowerCase();
  return [PART_TITLE.exec(section)?.[1] ?? [], ...names]
    .flat()
    .map((name) => name.toLowerCase())
    .some(
      (name) =>
        text.includes(`without ${name}`) || text.includes(`without the ${name}`)
    );
};

/** The gated part holding a text's words, by the page it cites, for one guide's sections. */
export type PartHolding = (text: string, page: string) => string | undefined;

const holdings = new WeakMap<
  ReadonlyMap<string, string>,
  { holding: PartHolding; names: PartNames }
>();

/**
 * The part of `page` whose section holds at least PART_SHARE of the text's
 * words, the most if several do, when the page's own section holds fewer. A
 * text stating a rule for workspaces without a part never matches it, or they
 * would lose the rule (ENG-25412). Shared by citeParts and the summary check
 * for a part's rule on a page line (ENG-25434).
 */
export function partHolding(
  sections: ReadonlyMap<string, string>,
  names: PartNames = NO_NAMES
): PartHolding {
  const known = holdings.get(sections);
  if (known?.names === names) {
    return known.holding;
  }
  const parts = new Map<string, string[]>();
  for (const slug of sections.keys()) {
    const page = partOf(slug)?.page;
    if (page) {
      parts.set(page, [...(parts.get(page) ?? []), slug]);
    }
  }
  const sectionWords = new Map(
    [...sections].map(([slug, section]) => [slug, wordsOf(section)])
  );
  const holding: PartHolding = (text, page) => {
    const words = wordsOf(text);
    if (!words.size) {
      return;
    }
    const share = (slug: string) =>
      wordShare(words, sectionWords.get(slug) ?? new Set());
    const own = share(page);
    const [best] = (parts.get(page) ?? [])
      .map((part) => ({ part, share: share(part) }))
      .filter(
        (p) =>
          p.share >= PART_SHARE &&
          p.share > own &&
          !saysWithoutPart(text, sections.get(p.part) ?? "", names.get(p.part))
      )
      .sort((a, b) => b.share - a.share);
    return best?.part;
  };
  holdings.set(sections, { holding, names });
  return holding;
}

/**
 * Summary lines with each citation of a page that has gated parts moved to
 * the part holding the line's words (partHolding), so the chat drops the line
 * with the part (ENG-25073). Main's summary predates the parts, and its lines
 * for a part's facts, kept as told, still cited the page.
 */
export function citeParts(
  text: string,
  sections: ReadonlyMap<string, string>,
  names: PartNames = NO_NAMES
): string {
  const holding = partHolding(sections, names);
  return text
    .split("\n")
    .map((line) =>
      line.startsWith("- ")
        ? line.replace(GUIDE_CITATION, (citation, cited: string) => {
            const part = holding(line, cited.trim());
            return part ? citation.replace(cited, part) : citation;
          })
        : line
    )
    .join("\n");
}

/**
 * The role and limit summary split by article: each line goes to the first
 * article it cites among `slugs`, so a rerun only rewrites the lines of the
 * articles that changed. A line citing none of them is returned in `dropped`.
 */
export function splitGuideLimits(
  text: string,
  slugs: readonly string[]
): { dropped: string[]; limits: Map<string, GuideLimits> } {
  const known = new Set(slugs);
  const limits = new Map(
    slugs.map((slug) => [slug, { cannot: [], who: [] } as GuideLimits])
  );
  const dropped: string[] = [];
  let part: keyof GuideLimits | undefined;
  for (const line of text.split("\n")) {
    if (line.trim() === WHO) {
      part = "who";
    } else if (line.trim() === CANNOT) {
      part = "cannot";
    } else if (part && line.startsWith("- ")) {
      const slug = [...line.matchAll(GUIDE_CITATION)]
        .map((m) => m[1].trim())
        .find((cited) => known.has(cited));
      if (slug) {
        limits.get(slug)?.[part].push(line);
      } else {
        dropped.push(line);
      }
    }
  }
  return { dropped, limits };
}

/** Every article an article's summary lines cite, its own included. */
export const guideLimitsCitations = (limits: GuideLimits): string[] =>
  [...limits.who, ...limits.cannot].flatMap((line) =>
    [...line.matchAll(GUIDE_CITATION)].map((m) => m[1].trim())
  );

/** The summary's two sections, lines in article order. */
export const joinGuideLimits = (limits: readonly GuideLimits[]): string =>
  `${WHO}\n\n${limits.flatMap((l) => l.who).join("\n")}\n\n${CANNOT}\n\n${limits.flatMap((l) => l.cannot).join("\n")}`;

/**
 * The guide's role and limit summary from each article's lines, in article
 * order, each line citing the gated part that holds its facts: a stored line
 * still cites its page until it is written again (citeParts).
 */
export const finishedSummary = (
  slugs: readonly string[],
  summarised: ReadonlyMap<string, GuideLimits>,
  sections: ReadonlyMap<string, string>,
  names: PartNames = NO_NAMES
) =>
  citeParts(
    joinGuideLimits(
      slugs.map((slug) => summarised.get(slug) ?? { cannot: [], who: [] })
    ),
    sections,
    names
  );

/** Main's summary lines and this run's finished sections, by article. */
export interface PreviousSummary {
  limits: ReadonlyMap<string, GuideLimits>;
  names?: PartNames;
  sections: ReadonlyMap<string, string>;
}

/**
 * A summary line citing a gated part this run doesn't have, cited to its page
 * instead and opened with the part's condition, which its page now spells out
 * (a version feature's gates stay in their page): splitGuideLimits would
 * drop it otherwise, and the rewrite would never see its facts (ENG-25714).
 */
const foldGonePart = (
  line: string,
  known: ReadonlySet<string>,
  condition: (feature: string) => string | undefined
): string => {
  let said: string | undefined;
  const cited = line.replace(GUIDE_CITATION, (citation, slug: string) => {
    const part = partOf(slug.trim());
    if (!part || known.has(slug.trim()) || !known.has(part.page)) {
      return citation;
    }
    said ??= condition(part.feature);
    return `{${part.page}}`;
  });
  return said ? `- ${said.slice(0, -1)}: ${cited.slice(2)}` : cited;
};

/**
 * Main's summary lines by article (only its summary, since article bullets
 * below it can cite a slug too), each filed under the gated part that holds
 * its facts (citeParts), with this run's finished sections. A line citing a
 * part this run doesn't have goes to its page, opened with `condition` of
 * the part's feature (foldGonePart).
 */
export function previousSummary(
  mainGuide: string,
  slugs: readonly string[],
  sections: ReadonlyMap<string, string>,
  names: PartNames = NO_NAMES,
  condition: (feature: string) => string | undefined = () => undefined
): PreviousSummary {
  const end = mainGuide.indexOf("\n## Articles\n");
  const known = new Set(slugs);
  const summary = mainGuide
    .slice(Math.max(0, mainGuide.indexOf(WHO)), end < 0 ? undefined : end)
    .split("\n")
    .map((line) =>
      line.startsWith("- ") ? foldGonePart(line, known, condition) : line
    )
    .join("\n");
  return {
    limits: splitGuideLimits(citeParts(summary, sections, names), slugs).limits,
    names,
    sections,
  };
}

/**
 * The summary lines main's guide has for the articles being summarised again,
 * so a rewrite keeps each fact, exception and condition they carried
 * (ENG-23810, ENG-25203). A line `shownPart` names a gated part for is marked
 * to be split, or the note to keep its facts would rejoin them (ENG-25434).
 * Empty when main has none for them.
 */
export function previousSummaryNote(
  limits: ReadonlyMap<string, GuideLimits>,
  stale: readonly string[],
  shownPart: (line: string) => string | undefined = () => undefined
): string {
  const lines = stale.flatMap((slug) => {
    const was = limits.get(slug);
    return (was ? [...was.who, ...was.cannot] : []).map((line) => {
      const part = shownPart(line);
      return part
        ? `${line} (SPLIT THIS LINE: a sentence here is only {${part}}'s, so give it its own line citing only {${part}})`
        : line;
    });
  });
  return lines.length
    ? `\n\nPREVIOUS LINES for these articles (not part of the guide; the summary's last version): keep each line while the guide above still states it, with every fact it gives (what it allows, blocks or changes, and for which channels, steps or fields) as well as every exception and condition, and drop or correct one it no longer states. Never shorten a line to its exception alone.\n${lines.join("\n")}`
    : "";
}
