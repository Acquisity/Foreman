import { createHash } from "node:crypto";
import { z } from "zod";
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

/**
 * An article's stored section, when the navigation its "Get here:" line cites
 * hasn't changed since it was written: the article's key leaves the rest of
 * the navigation out, so a new or moved page elsewhere re-distils nothing
 * (ENG-22818). `legacy` is the key before ENG-22818, which held the whole
 * navigation, with the navigation main's guide was distilled under.
 */
export function reusedSection(
  cache: Readonly<Record<string, string>>,
  key: string,
  navigation: string,
  full: boolean,
  legacy?: { key: string; navigation: string }
): string | undefined {
  const stored = cachedGuideText(cache, key, full);
  if (stored !== undefined) {
    const entry = STORED_SECTION.parse(JSON.parse(stored));
    return entry.navigation === navigationHash(entry.section, navigation)
      ? entry.section
      : undefined;
  }
  if (!legacy) {
    return;
  }
  const old = cachedGuideText(cache, legacy.key, full);
  return old !== undefined &&
    navigationHash(old, legacy.navigation) === navigationHash(old, navigation)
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
  distill: () => Promise<T>,
  /** `last` is true on the final try, when a throw stops the run. */
  check: (text: string, last: boolean) => string
): Promise<T> {
  for (let left = tries; ; left -= 1) {
    let out: T | undefined;
    try {
      // biome-ignore lint/performance/noAwaitInLoops: each try depends on the last.
      out = await distill();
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
