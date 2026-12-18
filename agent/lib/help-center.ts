import { z } from "zod";
import { type ProviderClient, requiredClient } from "./executor/operations.js";

/** Base for relative article links. The search backend is selected by the Executor binding. */
export const HELP_CENTER_BASE_URL =
  process.env.ACQUISITY_WEB_BASE_URL?.trim() || "https://app.acquisity.ai";

const MAX_ARTICLES = 5;

/**
 * The asking customer's Help Centre view, from Acquisity's context route:
 * `viewer` signs their gated docs features for the docs routes,
 * and `featuresOff` names each feature they lack with the pages it hides.
 */
export const helpCenterViewSchema = z.object({
  featuresOff: z
    .array(
      z.object({
        feature: z.string().min(1).max(100),
        pages: z.array(z.string().min(1).max(300)).max(1000),
        title: z.string().min(1).max(300),
      })
    )
    .max(200),
  viewer: z
    .string()
    .min(1)
    .max(4096)
    .regex(/^[A-Za-z0-9_.-]+$/u),
});

export type HelpCenterView = z.infer<typeof helpCenterViewSchema>;

/** Without a view the docs routes answer as a signed-out visitor. */
export const helpViewerHeaders = (
  view: HelpCenterView | undefined
): Record<string, string> => (view ? { "x-help-viewer": view.viewer } : {});

export const hiddenHelpPages = (view: HelpCenterView | undefined) =>
  new Set(view?.featuresOff.flatMap((feature) => feature.pages) ?? []);

/** The keys of the features the customer lacks, as the docs' gates name them. */
export const featuresOffKeys = (view: HelpCenterView | undefined) =>
  new Set(view?.featuresOff.map((feature) => feature.feature) ?? []);

/** No view is the signed-out Help Centre, never the view of a customer with nothing off. */
export const helpViewKey = (view: HelpCenterView | undefined) =>
  view
    ? `viewer:${view.featuresOff
        .map((feature) => feature.feature)
        .sort()
        .join(",")}`
    : "signed-out";

export const featuresOffNames = (view: HelpCenterView | undefined) =>
  view?.featuresOff.map((feature) => feature.title) ?? [];

/**
 * A feature that is off for the workspace is usually not ready, so the reply
 * never offers it or a way to get it (ENG-25036).
 */
export const FEATURES_OFF_RULE =
  "featuresOff, when given, names features this customer's workspace does not have. Never bring one up, explain how it works, say other workspaces have it, say it is off or not turned on for them, or say how to get it or who could turn it on. When the customer asks about one, or asks to have it, answer as for anything else the app does not do for them: say plainly it isn't available in their workspace, give no reason, then help with what their workspace does have for the same need, from the help center. Never quote the app's note.";
/** Applies to every reply, because an ungated Help Centre line may still say it (ENG-25036). */
export const NO_ENABLE_ASK =
  "never tell the customer that a feature is turned on per workspace or that other or some workspaces have it, and never tell them to ask support, Acquisity or a person to turn on or enable a feature, even when the help center says so";
const REQUEST_TIMEOUT_MS = 10_000;

/** One hit from fumadocs' `simple` search: `content` is the highlighted title. */
const hitSchema = z.looseObject({
  content: z.string(),
  id: z.string(),
  type: z.string().optional(),
  url: z.string(),
});

export const helpArticleSchema = z.object({
  /**
   * Likely repository path of the article source in `Acquisity/Acquisity`,
   * derived from the search hit id (which mirrors the public url path); the
   * search does not expose the real file, so a section page lives at
   * `<path without .mdx>/index.mdx` instead.
   */
  path: z.string(),
  title: z.string(),
  url: z.string(),
});

export const findHelpArticleResultSchema = z.object({
  articles: z.array(helpArticleSchema),
  error: z.string().optional(),
});

export type FindHelpArticleResult = z.infer<typeof findHelpArticleResultSchema>;

const MARK_TAG = /<\/?mark>/gu;
const DOCS_PREFIX = /^\/docs/u;
const stripMarks = (text: string) => text.replace(MARK_TAG, "");

/**
 * One GET against the web app's public `/api/search` route
 * (`apps/web/app/api/search/route.ts`, fumadocs simple search over the
 * help-center MDX). It strips stop words itself. Page hits only, capped at
 * {@link MAX_ARTICLES}; a failed request returns `error` rather than throwing.
 */
export async function findHelpArticles(
  query: string,
  opts?: { linkBaseUrl?: string; client?: ProviderClient; signal?: AbortSignal }
): Promise<FindHelpArticleResult> {
  const baseUrl = opts?.linkBaseUrl ?? HELP_CENTER_BASE_URL;
  try {
    const client = requiredClient(opts?.client);
    const articleBase = new URL(baseUrl);
    const response = await client(
      { input: { query }, operation: "help.search" },
      {
        signal: opts?.signal
          ? AbortSignal.any([
              opts.signal,
              AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            ])
          : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }
    );
    if (response.status < 200 || response.status >= 300) {
      return {
        articles: [],
        error: `Help-center search failed: HTTP ${response.status}.`,
      };
    }
    const hits = z.array(hitSchema).parse(response.data);
    return {
      articles: hits
        .filter((hit) => hit.type === undefined || hit.type === "page")
        .slice(0, MAX_ARTICLES)
        .map((hit) => ({
          path: `apps/web/content/docs${hit.id.replace(DOCS_PREFIX, "")}.mdx`,
          title: stripMarks(hit.content),
          url: new URL(hit.url, articleBase).toString(),
        })),
    };
  } catch (error) {
    return {
      articles: [],
      error:
        error instanceof Error ? error.message : "Help-center search failed.",
    };
  }
}

const CONTENT_TIMEOUT_MS = 10_000;
const MAX_CONTENT_CHARS = 60_000;
const DOCS_SLUG = /^\/docs\/([A-Za-z0-9][A-Za-z0-9/_-]*)$/u;

/** The docs slug of a same-origin `/docs/<slug>` url, or null for anything else. */
export function helpArticleSlug(
  articleUrl: string,
  base: string = HELP_CENTER_BASE_URL
): string | null {
  try {
    const target = new URL(articleUrl, base);
    return target.host === new URL(base).host
      ? (DOCS_SLUG.exec(target.pathname)?.[1] ?? null)
      : null;
  } catch {
    return null;
  }
}

export const helpArticleContentSchema = z.object({
  content: z.string(),
  title: z.string().optional(),
  url: z.string(),
});

export type HelpArticleContent =
  | { content: string; title?: string; url: string }
  | { error: string; url: string };

type FetchLike = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Fetch one help-center article's full markdown by the url the help search
 * returned, for a search -> read -> answer chat flow. The help center is public,
 * so this goes straight to the docs app rather than through the per-tenant
 * executor. Same-origin `/docs/<slug>` urls only; a failure returns `{ error }`
 * rather than throwing.
 */
export async function getHelpArticleContent(
  articleUrl: string,
  opts?: {
    baseUrl?: string;
    fetch?: FetchLike;
    signal?: AbortSignal;
    view?: HelpCenterView;
  }
): Promise<HelpArticleContent> {
  const base = opts?.baseUrl ?? HELP_CENTER_BASE_URL;
  const doFetch = (opts?.fetch ?? fetch) as unknown as FetchLike;
  const slug = helpArticleSlug(articleUrl, base);
  if (!slug) {
    return {
      error: "Not an Acquisity help-center article url.",
      url: articleUrl,
    };
  }
  try {
    const signal = opts?.signal
      ? AbortSignal.any([opts.signal, AbortSignal.timeout(CONTENT_TIMEOUT_MS)])
      : AbortSignal.timeout(CONTENT_TIMEOUT_MS);
    const response = await doFetch(
      `${base}/api/docs-content?id=${encodeURIComponent(slug)}`,
      {
        headers: {
          accept: "application/json",
          ...helpViewerHeaders(opts?.view),
        },
        signal,
      }
    );
    if (response.status === 404) {
      return { error: "Article not found.", url: articleUrl };
    }
    if (!response.ok) {
      return {
        error: `Help-center content failed: HTTP ${response.status}.`,
        url: articleUrl,
      };
    }
    const data = helpArticleContentSchema.parse(await response.json());
    return {
      content: data.content.slice(0, MAX_CONTENT_CHARS),
      ...(data.title ? { title: data.title } : {}),
      url: articleUrl,
    };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Help-center content failed.",
      url: articleUrl,
    };
  }
}

const INDEX_TIMEOUT_MS = 5000;
const INDEX_CACHE_MS = 10 * 60_000;
const SEARCH_TIMEOUT_MS = 5000;

// description and keywords are optional so an older web deploy still parses.
const helpIndexSchema = z.array(
  z.object({
    description: z.string().optional(),
    id: z.string().min(1).max(300),
    keywords: z.array(z.string()).optional(),
    title: z.string().min(1),
  })
);
export type HelpIndex = z.infer<typeof helpIndexSchema>;

const indexCache = new Map<string, { at: number; value: HelpIndex }>();

/**
 * Every article's id, title, description and keywords as the view sees them,
 * or null where the web app has no index route. The list changes only when
 * docs ship, so one warm instance fetches it rarely.
 */
export async function readHelpIndex(
  signal: AbortSignal,
  view?: HelpCenterView
): Promise<HelpIndex | null> {
  const key = helpViewKey(view);
  const cached = indexCache.get(key);
  if (cached && Date.now() - cached.at < INDEX_CACHE_MS) {
    return cached.value;
  }
  const response = await fetch(`${HELP_CENTER_BASE_URL}/api/docs-index`, {
    headers: { accept: "application/json", ...helpViewerHeaders(view) },
    signal: AbortSignal.any([signal, AbortSignal.timeout(INDEX_TIMEOUT_MS)]),
  });
  if (!response.ok) {
    return null;
  }
  const value = helpIndexSchema.parse(await response.json());
  indexCache.set(key, { at: Date.now(), value });
  return value;
}

/**
 * Page hits from the web app's keyword search as the view sees them. The
 * search is a public route, so this calls it directly rather than through the
 * per-tenant executor {@link findHelpArticles} uses.
 */
export async function searchHelpPages(
  question: string,
  signal: AbortSignal,
  view: HelpCenterView | undefined,
  limit: number
): Promise<{ title: string; url: string }[]> {
  const response = await fetch(
    `${HELP_CENTER_BASE_URL}/api/search?query=${encodeURIComponent(question)}`,
    {
      headers: { accept: "application/json", ...helpViewerHeaders(view) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(SEARCH_TIMEOUT_MS)]),
    }
  );
  if (!response.ok) {
    return [];
  }
  return z
    .array(hitSchema)
    .parse(await response.json())
    .filter((hit) => hit.type === undefined || hit.type === "page")
    .slice(0, limit)
    .map((hit) => ({
      title: stripMarks(hit.content),
      url: new URL(hit.url, HELP_CENTER_BASE_URL).toString(),
    }));
}
