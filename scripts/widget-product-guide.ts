// Distill the Acquisity help center into the widget chat lane's product guide (ENG-14932).
//
//   pnpm widget:guide --repo <acquisity checkout> --ref <commit or branch> [--full]
//
// Reads apps/web/content/docs at <ref> with `git archive` (nothing in the
// checkout changes), has a model rewrite each group of articles as
// compact guide sections that keep exact UI labels and the source slug, then
// writes agent/lib/widget-product-guide.ts. Rerun it whenever the docs ship.
// Each section opens with a "Get here:" line built from the article and the
// sidebar in apps/web/lib/sidebar/catalog.ts at the same ref, so a step's path
// sits in the section it cites.
// Each article's section is stored in a separate JSON cache under a hash of the
// article and prompt, with where the navigation labels its "Get here:" line
// quotes sat, so a rerun calls the model only for articles that changed or
// whose cited navigation did; --full ignores those stored outputs.
// A run that changes nothing but the commit leaves the file as it was.
// Needs CLIPROXY_BASE_URL and CLIPROXY_API_KEY: every call is a Claude call
// through the CLI Proxy (ENG-15082, ENG-20629).
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { generateText } from "ai";
import { modelFor } from "../agent/lib/models.js";
import {
  articleWords,
  batchWords,
} from "../agent/lib/widget-guide-allowance.js";
import {
  assertGuideCallStopped,
  cachedGuideText,
  checkedGuideCall,
  countedGuideAttempt,
  type GuideLimits,
  guideArticleKey,
  guideArtifactsEqual,
  guideCallKey,
  guideLimitsCitations,
  joinGuideLimits,
  parseGuideCache,
  previousSummary,
  previousSummaryNote,
  reusedArticleSection,
  splitGuideSections,
  storedSection,
} from "../agent/lib/widget-guide-cache.js";
import {
  batchRefusals,
  correctionKeyInputs,
  correctionNotes,
  correctionPath,
  describeCheck,
  failedChecks,
  refusedSections,
  reusableSummary,
} from "../agent/lib/widget-guide-corrections.js";
import {
  foldParts,
  GATED_NOTE,
  gatedParts,
  markGatedParts,
  OPT_IN_NOTE,
  pageIsOptIn,
  partOf,
  spellOutOptInGates,
  versionFeatures,
  withFeaturesOff,
} from "../agent/lib/widget-guide-gates.js";
import {
  type MainReference,
  previousNote,
  referenceFor,
} from "../agent/lib/widget-guide-references.js";
import {
  fromFirstSidebarPage,
  getHereFor,
  labelsIn,
  parseGuideSidebar,
  parseSettingsMenu,
  retiredFor,
  startsAtSidebarPage,
  UNLABELLED,
  withoutHeadings,
  withoutRetiredStart,
  withRealGroups,
} from "../agent/lib/widget-guide-sidebar.js";
import { guideSourcePath } from "../agent/lib/widget-guide-source.js";
import {
  consecutiveBatches,
  summariseInBatches,
  summaryBatches,
} from "../agent/lib/widget-guide-summary.js";
import {
  answerLosses,
  answerWords,
  assertGuideSections,
  assertOwnAnswers,
  bulletedFacts,
  frontmatterField,
  lostGround,
  plainDashes,
  retryKeeps,
  shortAnswers,
} from "../agent/lib/widget-guide-validation.js";
import { PRODUCT_GUIDE as MAIN_GUIDE } from "../agent/lib/widget-product-guide.js";

const MODEL = "anthropic/claude-sonnet-5.5";
/**
 * The role and limit pass runs on the distill model with thinking off. On
 * Gemini Flash it invented limits, such as clients not seeing Meetings or a
 * "Record manual payment" button (ENG-20629). With thinking on, the full-guide
 * summary spent all 16,000 output tokens reasoning and never answered
 * (ENG-20607). With it off, the full guide took 6,700 tokens and 37s. Sonnet
 * 5.5 turns thinking off with "between_tools"; it rejects "disabled".
 */
const LIMITS_MODEL = MODEL;
const LIMITS_MAX_TOKENS = 16_000;
const NO_THINKING = {
  anthropic: { thinking: { type: "between_tools" } },
} as const;
const DOCS = "apps/web/content/docs";
const CATALOG = "apps/web/lib/sidebar/catalog.ts";
const FEATURES = "apps/web/lib/features.ts";
const SETTINGS_NAV = "apps/web/lib/new-design/settings-nav.ts";
const SETTINGS_MENU_ITEMS =
  "apps/web/components/organization/settings-menu-items.tsx";
const CRM_SETTINGS_ROUTES = "apps/web/lib/crm-v2/settings-routes.ts";
const MDX = /\.mdx$/u;
const FRONTMATTER = /^---\n([\s\S]*?)\n---\n?/u;
const INDEX_PAGE = /(^|\/)index$/u;
const WHITESPACE = /\s+/u;
const SHORTENED = /^\.\.\.\//u;
const OUT = "agent/lib/widget-product-guide.ts";
const CACHE_FILE = "scripts/widget-product-guide.cache.json";
const previousCache = readFileSync(CACHE_FILE, "utf8");
const productGuideCache = parseGuideCache(previousCache);
const CALL_TIMEOUT_MS = 240_000;
const GIT_TIMEOUT_MS = 60_000;
const CONCURRENCY = 6;
/** Distill tries per batch before the run fails, naming the batch. */
const BATCH_TRIES = 3;
/** Source characters per distill call. */
const BATCH_CHARS = 30_000;

/**
 * What a Client user opens, from client-portal/index.mdx, home-nav.ts and
 * organization-layout-shell.tsx on Acquisity main, checked 2026-12-12.
 */
const CLIENT_PAGES =
  'Client users see "Client Portal", "Dashboard" (team members have "Home" instead), the CRM pages unless the CRM is off, and their own Personal settings. They see campaigns and the inbox only when their white-label partner has turned those on for clients, and even then not the setup, new campaign or email accounts pages. On workspaces with the Acquisity Agent turned on they also get the Home/Chat toggle, where "Chat" opens a read-only Agent, or the AI Consultant on a white-label partner workspace whose partner has no Agent set up. They never see the other tools, workspace settings, "Members" or "Billing".';

/**
 * What the app shows depends on the workspace: most features can be switched
 * off per workspace and a few are opt-in (apps/web/lib/features.ts on Acquisity
 * main, checked 2026-11-24: Resources is retired and no feature is called
 * Network Researcher). These lines head the guide. Check the app before
 * changing them.
 */
const AVAILABILITY = [
  'The AI Website Builder ("Sites" in the sidebar) is not on every workspace: new workspaces may not get it (ENG-14707). Customers who see "Sites" can use it as described below. {slug: ai-website-builder}',
  "Most features can be turned off for a workspace, and some are on only where Acquisity has turned them on. When a customer does not see a feature in the sidebar or Settings, it is not available on their workspace or for their role.",
  `${CLIENT_PAGES} {slug: client-portal}`,
];

/**
 * Places the sidebar catalog does not list, checked on Acquisity main on
 * 2026-12-12 in organization-layout-shell.tsx, open-agent-chat.ts and the
 * switcher, account and bottom menus. The settings menu itself is read from
 * settings-nav.ts at the same ref (SETTINGS_MENU), and the AI Consultant line
 * is the ai-consultant article's own scope (ENG-14932 round 4).
 * Each line lists the labels a sidebar path may start from there (`starts`).
 */
const ENTRY_POINTS: { starts: string[]; text: string }[] = [
  {
    starts: ["Home", "Dashboard"],
    text: '"Home": the "Home" side of the Home/Chat toggle at the top of the left sidebar opens the workspace home page. Owners, Admins and Members always have it. Client users always have "Dashboard" in the sidebar, which opens the same page, and get the toggle too on workspaces with the Acquisity Agent turned on.',
  },
  {
    starts: ["Settings"],
    text: '"Settings": click "Settings" at the bottom of the sidebar, or click the workspace name in the top-left corner, then "Settings". Its left menu groups pages as the next line lists them.',
  },
  {
    starts: [],
    text: 'Settings menu, by group, as an owner sees it: SETTINGS_MENU. "Account" and "Your calendar" hold each person\'s own settings, which they change for themselves. A page shows only when the workspace has its feature and the role may use it.',
  },
  {
    starts: [],
    text: 'Workspace menu: click the workspace name in the top-left corner. It lists your workspaces, then "New workspace", "Settings" and "Sign out".',
  },
  {
    starts: [],
    text: 'Account menu: click your name at the bottom of the sidebar. It holds "What\'s New" (not on every workspace), "Feedback" (support chat, only where the support chat is on and not for Client users), "Light theme" or "Dark theme", "Edit sidebar" (not for Client users) and "Log out".',
  },
  {
    starts: ["Credits", "Add credits", "What's New", "Help Center"],
    text: 'Bottom of the sidebar, top to bottom: the "What\'s New" card, "Help Center" (not on white-label partner workspaces), "Settings", then the "Credits" card with "Add credits" (not for Client users).',
  },
  {
    starts: ["Chat"],
    text: 'Acquisity Agent (called "AI Agent" on white-label partner workspaces): on a workspace with the Acquisity Agent turned on, the "Chat" side of the Home/Chat toggle at the top of the left sidebar opens the Agent, which looks up your campaigns, leads, replies, CRM records and calls, and makes changes when you ask. A Client user gets a read-only Agent there: it answers about their campaigns and the results on their Home page, and can\'t change anything or look at the CRM. {slug: ai-consultant/acquisity-agent} AI Consultant: on a workspace without the Acquisity Agent, or a white-label partner workspace whose partner has no Agent set up, the "Chat" side of the Home/Chat toggle at the top of the left sidebar opens the AI Consultant. It gives strategy advice (pricing, positioning, offer structure, niche selection, go-to-market), feedback on campaign results or copy you paste in, help troubleshooting performance, and market research in its Market Researcher mode; its Jacob AI mode helps with ad copy, campaign angles and offer messaging. It does not see your campaigns, CRM or calls, so paste in what you want it to look at. {slug: ai-consultant}',
  },
];
const SIDEBAR_ENTRIES = new Set(ENTRY_POINTS.flatMap((entry) => entry.starts));

/**
 * Vendors behind the product and developer hosts; the chat speaks in
 * Acquisity's own terms, so they are replaced before the model sees the docs.
 */
const VENDORS: [RegExp, string][] = [
  [/\bInstantly(?:\.ai)?\b/gu, "the sending platform"],
  // "Resend" is also the invitation button; only the vendor's workflow step goes.
  [/\bResend email step\b/gu, "email step"],
  [/https?:\/\/(?:developer|api)\.acquisity\.ai\S*/gu, "the developer docs"],
  [/\b(?:developer|api)\.acquisity\.ai\b/gu, "the developer docs"],
];
const VENDOR_LEFT = /\bInstantly\b|(?:developer|api)\.acquisity\.ai/gu;
const scrub = (text: string) =>
  VENDORS.reduce((out, [pattern, word]) => out.replace(pattern, word), text);

const { values } = parseArgs({
  options: {
    full: { type: "boolean" },
    ref: { type: "string" },
    repo: { type: "string" },
  },
});
if (!(values.repo && values.ref)) {
  throw new Error("Usage: --repo <acquisity checkout> --ref <commit>");
}

const git = (...args: string[]) =>
  execFileSync("git", ["-C", values.repo as string, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: GIT_TIMEOUT_MS,
  }).trim();

const sha = git("rev-parse", values.ref);
const dir = mkdtempSync(join(tmpdir(), "widget-guide-"));
execFileSync(
  "sh",
  [
    "-c",
    `git -C "$0" archive "$1" "$2" | tar -x -C "$3"`,
    values.repo,
    sha,
    DOCS,
    dir,
  ],
  { timeout: GIT_TIMEOUT_MS }
);
const root = join(dir, DOCS);

const GUIDE_SIDEBAR = parseGuideSidebar(
  git("show", `${sha}:${CATALOG}`),
  git("show", `${sha}:${FEATURES}`)
);
const SETTINGS_MENU = parseSettingsMenu(
  git("show", `${sha}:${SETTINGS_NAV}`),
  git("show", `${sha}:${SETTINGS_MENU_ITEMS}`),
  git("show", `${sha}:${CRM_SETTINGS_ROUTES}`),
  git("show", `${sha}:${FEATURES}`)
);

/**
 * The guide's navigation, each gated entry marked with the features it needs
 * so the chat drops it for a customer without them (ENG-25041). SIDEBAR is
 * the same text without the marks, as every model call and cache hash reads
 * it, so the marks change no stored section.
 */
const NAVIGATION = `Left sidebar, top to bottom (group headings can be collapsed; a customer clicks the page, not the heading). A page marked "(only where turned on)" is off until it is turned on for the workspace, so a new workspace doesn't have it. A page shows only when the workspace has the feature and the role may use it. ${CLIENT_PAGES} Only Client users have "Client Portal" in the sidebar; owners and admins can preview it at the workspace address followed by /client-portal, and invite a client from "Settings" > "Members". A customer can rearrange, hide and add pages with "Edit sidebar" in the account menu, so their sidebar may differ from this.
${GUIDE_SIDEBAR.lines}
${ENTRY_POINTS.map((entry) => `- ${entry.text.replace("SETTINGS_MENU", SETTINGS_MENU)}`).join("\n")}`;
const SIDEBAR = withFeaturesOff(NAVIGATION, new Set());
console.log(NAVIGATION);

interface Article {
  /** The page's path in the Acquisity repository. */
  file: string;
  /** The whole page is behind an opt-in feature (front matter `features:`). */
  optIn: boolean;
  /** Its gated parts' slugs, each distilled as its own section after the page's (ENG-25041). */
  parts: string[];
  section: string;
  slug: string;
  text: string;
  title: string;
}

/** The help-center sidebar order, from each folder's meta.json. */
const order = (path: string): string[] => {
  const directory = guideSourcePath(root, path);
  const entries = readdirSync(directory).map((name) => {
    guideSourcePath(root, join(directory, name));
    return name;
  });
  const meta = join(directory, "meta.json");
  const pages: string[] = existsSync(meta)
    ? (JSON.parse(readFileSync(meta, "utf8")).pages ?? [])
    : [];
  const names = [
    ...pages.filter((page) => !page.startsWith("---")),
    ...entries
      .map((name) => name.replace(MDX, ""))
      .filter((name) => name !== "meta.json"),
  ];
  return [...new Set(names)].flatMap((name) => {
    const full = join(directory, name);
    if (
      existsSync(full) &&
      statSync(guideSourcePath(root, full)).isDirectory()
    ) {
      return order(full);
    }
    return existsSync(`${full}.mdx`)
      ? [guideSourcePath(root, `${full}.mdx`)]
      : [];
  });
};

const pagePaths = order(root);
/** Gates on these stay in their page: the app never reports them off. */
const VERSION_FEATURES = versionFeatures(
  pagePaths.map((path) => readFileSync(path, "utf8"))
);

/**
 * MDX to plain markdown: components become text, navigation-only lists go. A
 * gate the app can report as off is marked as a part of the page, and any
 * other section behind an opt-in feature gate is spelled out
 * (widget-guide-gates).
 */
function stripMdx(
  source: string,
  slug: string
): {
  body: string;
  optIn: boolean;
  parts: string[];
  title: string;
} {
  const front = source.match(FRONTMATTER);
  const field = (name: string) => frontmatterField(front?.[1] ?? "", name);
  const stripped = spellOutOptInGates(
    markGatedParts(
      source
        .slice(front?.[0].length ?? 0)
        .replace(/<Accordion\s+title="([^"]*)"[^>]*>/gu, "\n#### $1\n"),
      slug,
      VERSION_FEATURES
    ),
    GUIDE_SIDEBAR.optInFeatures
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
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, "")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
  const { parts, text: body } = gatedParts(stripped);
  const description = field("description");
  return {
    body: description ? `${description}\n\n${body}` : body,
    optIn: pageIsOptIn(front?.[1] ?? "", GUIDE_SIDEBAR.optInFeatures),
    parts,
    title: field("title"),
  };
}

const articles: Article[] = pagePaths.map((path) => {
  const slug =
    relative(root, path).replace(MDX, "").replace(INDEX_PAGE, "") || "index";
  const { body, optIn, parts, title } = stripMdx(
    scrub(readFileSync(path, "utf8")),
    slug
  );
  return {
    file: join(DOCS, relative(root, path)),
    optIn,
    parts,
    section: slug.split("/")[0],
    slug,
    text: body,
    title: title || slug,
  };
});

const available = articles;
/** An article's own slug, then its gated parts'. */
const ownSlugs = (a: Article) => [a.slug, ...a.parts];
const articleBySlug = new Map(available.map((a) => [a.slug, a]));

const DISTILL_PROMPT = `You turn Acquisity help-center articles into sections of a compact product guide. A support chatbot will answer customers from this guide alone, so it must keep every fact a customer could need and drop everything else.

Cover every article in the batch, in order. For each article write a heading line exactly like this, using the article's own title and slug as given:
### <title> {slug: <slug>}
then one line "Get here: <path>" giving how a customer reaches, inside the Acquisity app, the page or feature the article is about, then the article's facts as short lines or bullets. Every article gets this line, FAQ and overview pages included. The path is a path only: it stops at the page, and the steps go below it. It is never the help center's own sections or page titles ("Getting Started", "FAQ"). Write the path the way the article does when it gives one ("In the left sidebar, click "Email accounts""); when it gives none, build it from the sidebar and entry points below, which are the product's real navigation, starting from the sidebar page or entry point. Never put a sidebar heading in a path as something to click. Use only labels the article or the sidebar list gives, each in double quotes; never a slug, an article title or "see" another section. When neither places the feature, write exactly "Get here: not stated" with nothing after it. Every article keeps its own answer: never write "Same as", "see" or another slug in place of a fact, even when another article says the same thing. A question article's first line answers its question.

Keep, in this order of importance:
1. Where things are: every navigation path, page, tab, menu, button, field, toggle and setting name. Copy each UI label exactly as the article writes it, with its capitalisation, in double quotes, and write paths as "Settings" > "Members". Never paraphrase or invent a label. On a page that lists settings, modes or options, keep each one by name with its choices and what it does, before any explanation.
2. Steps: every click in order, compressed to one line each, with every warning or lasting consequence (data deleted for good, inboxes warming up for 14 days). Keep every screen and choice the article names along the way, such as an offer or a second confirmation. Copy a step's path from the article; never build it from the sidebar list or another article.
3. What each feature does, who can use it (roles such as Owner, Admin, Member, Client; plans; credits) and what it costs.
4. Common problems and their fixes.
5. Limits: what the product cannot do, does not support, or only does in some cases. State these plainly.
6. Numbers: prices, quotas, durations, limits.

Never name the outside services behind the product or developer web addresses; the docs already call them "the sending platform" and "the developer docs".

Advice ("we recommend", "best", "avoid", "keep it short") stays advice: never turn it into a rule or a limit. A limit on one way of doing something (dragging on the board) is stated with that way, never as a limit on the action, which another way (a table action) may still allow. Never write that something can't be done unless the article says so.

Keep every condition a fact depends on ("only when", "only for", "unless", "sometimes") and the exact scope it applies to. Never widen a fact to cases the article does not name, never narrow it by adding "only", never turn "can sometimes" into "cannot", and copy every count exactly.

Drop marketing language, motivation, generic advice that is not about Acquisity, repeated explanations, and examples that add no fact. Never add a fact the articles do not state. Plain markdown, no tables, no em dashes. Each article's header gives its word allowance: write about that many words for it, and stay under WORDS words for this batch in total. Shorten wording and merge facts an article repeats rather than drop an article or its answer; never reduce an article with steps, conditions or limits to one line.

SIDEBAR_BLOCK`;

const LIMITS_PROMPT = `You are given a product guide for Acquisity, distilled from its help center, with each article's slug in braces. Write two short sections to sit at the top of the guide.

## Who can do what
Every role limit the guide states: which roles (Owner, Admin, Member, Client) can or cannot see or do an action or page, one line each with its slug in braces. Name the roles exactly as the guide does.

## What Acquisity cannot do
Every explicit limit and unsupported thing the guide states, one line each with its slug in braces.

Only what the guide states; never generalise one line to other features or roles. Each line restates one statement from one article: never combine two statements into one, and never turn an exception ("not for link payments") into a rule about everything else. Keep the condition and scope each line has in the guide ("only for CRM payments", "only where Acquisity bills directly", "except when no domain was provisioned", "support can sometimes"): a limit without its condition is wrong. Start with the line "## Who can do what". Plain markdown, no tables, no em dashes. About 2,000 words in total.`;

/** CLI Proxy calls report no cost, so the run counts them instead. */
let unpriced = 0;
const stats = { attempts: 0, successfulCalls: 0 };
/** This run's outputs by key, in guide order: the next run's cache. */
const cache = new Map<string, string>();
const call = async (
  system: string,
  prompt: string,
  maxOutputTokens: number,
  model = MODEL,
  think = true
): Promise<{ fresh: boolean; key: string; text: string }> => {
  const key = guideCallKey(model, String(maxOutputTokens), system, prompt);
  const reused = cachedGuideText(productGuideCache, key, values.full ?? false);
  if (reused !== undefined) {
    return { fresh: false, key, text: reused };
  }
  const result = await countedGuideAttempt(stats, () =>
    Promise.race([
      generateText({
        abortSignal: AbortSignal.timeout(CALL_TIMEOUT_MS),
        maxOutputTokens,
        maxRetries: 0,
        model: modelFor(model),
        prompt,
        providerOptions: think ? {} : NO_THINKING,
        system,
      }),
      sleep(CALL_TIMEOUT_MS + 5000).then(() => {
        throw new Error("deadline");
      }),
    ])
  );
  unpriced += 1;
  console.log(
    `  out=${result.usage.outputTokens} reasoning=${result.usage.outputTokenDetails?.reasoningTokens ?? 0} words=${result.text.split(WHITESPACE).length}`
  );
  // A cut-off section silently drops every article after it.
  assertGuideCallStopped(result.finishReason);
  return { fresh: true, key, text: result.text.trim() };
};

/**
 * The model sometimes shortens a slug to ".../tail"; a tail that names exactly
 * one article is restored. Each batch must then head every one of its own
 * articles, or that batch is distilled again.
 */
const slugs = available.flatMap(ownSlugs);
const relink = (text: string) =>
  text.replace(/\{slug: ([^}]+)\}/gu, (marker, slug: string) => {
    const tail = slug.trim().replace(SHORTENED, "/");
    const matches = slugs.filter((known) => `/${known}`.endsWith(tail));
    return slugs.includes(slug.trim()) || matches.length !== 1
      ? marker
      : `{slug: ${matches[0]}}`;
  });

/**
 * A correction's note goes with its article to the model, and its note and
 * checks into the cache keys, so a new correction redoes only its own articles
 * (widget-guide-corrections).
 */
const reviewNote = (slug: string) =>
  correctionNotes(slug).map(
    (note) =>
      `\n\nREVIEW NOTE for ${slug} (not part of the article; a past version got this wrong, so follow the article): ${note}`
  );

/**
 * How an article with gated parts is written: the parts' facts in their own
 * sections after the article's, so the chat can leave a part out for a
 * customer without its feature (ENG-25041). It goes into the article's key,
 * so only articles with parts are distilled again for it.
 */
const partsNote = (a: Article) =>
  a.parts.length
    ? `\n\nGATED PARTS of ${a.slug} (not part of the article): each "[GATED PART <slug>]" block, up to its "[END GATED PART <slug>]" line, shows only on workspaces that have one feature. After this article's own section, write one section for each of these slugs, in this order: ${a.parts.join(", ")}. Head each exactly "### ${a.title} {slug: <that slug>}", give it its own "Get here:" line, and put in it every fact from its blocks. Those facts go only in their part's section, never in the article's own section, even when a previous section below has them there; the article's own section must read as complete without them. A fact the article also states outside the blocks stays in its own section too. Never write the block markers.`
    : "";

/**
 * Each article's section is stored under a key of its own inputs, so a rerun
 * distills only the articles that changed and leaves every other section as
 * it was, word for word, unless a label its "Get here:" line cites moved or
 * went (ENG-22818).
 */
const articleCall = (a: Article) => ({
  article: a,
  corrections: correctionKeyInputs(a.slug),
  model: MODEL,
  notes: a.parts.length ? [partsNote(a)] : [],
  prompt: DISTILL_PROMPT,
});
/** The navigation main's guide was distilled under, as its guide shows it. */
const mainNavigationMarked = MAIN_GUIDE.match(
  /\n## Navigation\n([\s\S]*?)\nEach article below opens/u
)?.[1];
const MAIN_NAVIGATION =
  mainNavigationMarked && withFeaturesOff(mainNavigationMarked, new Set());
const distilled = new Map<string, string>();
const rewritten: string[] = [];
const pending = available.filter((a) => {
  const text = reusedArticleSection(
    productGuideCache,
    articleCall(a),
    SIDEBAR,
    values.full ?? false,
    MAIN_NAVIGATION
  );
  if (text !== undefined) {
    const section = bulletedFacts(text);
    for (const [slug, part] of splitGuideSections(section)) {
      distilled.set(slug, part);
    }
    rewritten.push(...(section === text ? [] : [a.slug]));
  }
  return text === undefined;
});

/** Consecutive pending articles of one section, up to BATCH_CHARS each. */
const batches = consecutiveBatches(
  pending,
  (a) => a.text.length,
  BATCH_CHARS,
  (first, a) => first.section === a.section
);

/** Main's sections as distilled: the opt-in and gated notes are added after this step. */
const mainSections = MAIN_GUIDE.replaceAll(`\n- ${OPT_IN_NOTE}`, "").replaceAll(
  `\n- ${GATED_NOTE}`,
  ""
);
/** An article's section with its parts', as distilled so far. */
const withParts = (a: Article) =>
  ownSlugs(a)
    .map((slug) => distilled.get(slug) ?? "")
    .join("\n\n");
const mainBySlug = splitGuideSections(mainSections);
/** Main's section for each article with its parts', the reference a distill keeps to. */
const mainWithParts = splitGuideSections(foldParts(mainSections));
/** Retries a run makes model calls for, worst first; stored ones don't count. */
const RETRY_LIMIT = 12;
const sourceText = new Map(available.map((a) => [a.slug, a.text]));

const MAIN_SHA = MAIN_GUIDE.match(/content\/docs at ([0-9a-f]{12})\)/u)?.[1];

/** Main's page text at the commit its guide was distilled from, if it had the page. */
const mainPageText = (a: Article): string | undefined => {
  try {
    return MAIN_SHA
      ? stripMdx(scrub(git("show", `${MAIN_SHA}:${a.file}`)), a.slug).body
      : undefined;
  } catch {
    // The page is new since main's commit, or that commit isn't fetched.
  }
};

const mainReference = (a: Article, was: number): MainReference =>
  referenceFor(a.text, mainPageText(a), mainWithParts.get(a.slug) ?? "", was);

/** Main's section for each article it has, as the first distill's reference. */
const firstReferences = (batch: Article[]) =>
  new Map(
    batch.flatMap((a) => {
      const was = answerWords(mainWithParts.get(a.slug) ?? "").get(a.slug);
      return was === undefined
        ? []
        : [[a.slug, mainReference(a, was)] as const];
    })
  );

const DISTILL_MAX_TOKENS = 32_000;
/** A retry passes its one article's reference; a first distill uses main's for each. */
const distillPrompts = (batch: Article[], retry?: MainReference) => {
  const references = retry
    ? new Map([[batch[0].slug, retry]])
    : firstReferences(batch);
  return {
    prompt: batch
      .map((a) => {
        const main = references.get(a.slug);
        return `ARTICLE title: ${a.title}\nslug: ${a.slug}\nwords: ${articleWords(a, main?.words)}\n\n${a.text}${reviewNote(a.slug).join("")}${main ? previousNote(a.slug, main, Boolean(retry)) : ""}${partsNote(a)}`;
      })
      .join("\n\n=====\n\n"),
    system: DISTILL_PROMPT.replace(
      "WORDS",
      String(batchWords(batch, (slug) => references.get(slug)?.words))
    ).replace("SIDEBAR_BLOCK", SIDEBAR),
  };
};

/** Whether this distill call's output is stored, so making it costs nothing. */
const distillStored = (batch: Article[], main?: MainReference) => {
  const { prompt, system } = distillPrompts(batch, main);
  return (
    cachedGuideText(
      productGuideCache,
      guideCallKey(MODEL, String(DISTILL_MAX_TOKENS), system, prompt),
      values.full ?? false
    ) !== undefined
  );
};

const distillBatch = (batch: Article[], label: string, main?: MainReference) =>
  checkedGuideCall(
    label,
    BATCH_TRIES,
    // The last try thinks less: a batch can spend every output token thinking
    // and write nothing (run 48161826652), as the summary did (ENG-20607).
    (last) => {
      const { prompt, system } = distillPrompts(batch, main);
      return call(system, prompt, DISTILL_MAX_TOKENS, MODEL, !last);
    },
    (text, last) => {
      const repaired = bulletedFacts(relink(text));
      assertGuideSections(repaired, batch.flatMap(ownSlugs));
      assertOwnAnswers(repaired);
      const batchSlugs = batch.map((a) => a.slug);
      const sections = splitGuideSections(foldParts(repaired));
      const refuse = batchRefusals(batchSlugs, sections, last);
      if (refuse.length) {
        console.log(refusedSections(batchSlugs, sections));
        throw new Error(`corrections refused: ${refuse.join("; ")}`);
      }
      return repaired;
    }
  );

/** Runs `work` over `items` on CONCURRENCY workers. */
const inPool = async <T>(
  items: readonly T[],
  work: (item: T, index: number) => Promise<void>
) => {
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        // biome-ignore lint/performance/noAwaitInLoops: a fixed pool of workers.
        await work(items[index], index);
      }
    })
  );
};

const startedAt = Date.now();
await inPool(batches, async (batch, index) => {
  const out = await distillBatch(
    batch,
    `batch ${index + 1}/${batches.length} ${batch[0].slug}`
  );
  for (const [slug, section] of splitGuideSections(out.text)) {
    distilled.set(slug, section);
  }
  if (out.fresh) {
    rewritten.push(...batch.map((a) => a.slug));
    console.log(`batch ${index + 1}/${batches.length} ${batch[0].slug}`);
  }
});

/**
 * A long article a batch answered in a line or two is distilled once more on
 * its own (ENG-20575), and so is any section, stored ones included, that lost
 * ground against main's: it dropped a UI label main's section quotes and the
 * page still names, or most of main's words. That retry is asked for at least
 * main's length, with main's section as a reference (ENG-21319), and at most
 * RETRY_LIMIT of them run, worst first, so a run that rewrites every section
 * stays inside the workflow's time limit. A retry's section replaces the
 * earlier one when it drops fewer of main's labels, or drops none the earlier
 * one kept in more words (retryKeeps). While the section stays behind main its
 * retry output is stored under its own call and reused without counting toward
 * RETRY_LIMIT, so a rerun with the same docs makes no call for it and leaves
 * its section as it was, and past the limit the next run takes the next worst. A new article whose retry call fails
 * keeps its batch section but stays out of the cache, so the next run tries it
 * again; a stored one keeps its entry. A failed call never stops this run.
 */
const retryFailed = new Set<string>();
const retryOutputs = new Map<string, { key: string; text: string }>();
const distilledText = () =>
  slugs.map((slug) => distilled.get(slug)).join("\n\n");
const losses = (text: string) =>
  answerLosses(
    plainDashes(foldParts(text)),
    foldParts(mainSections),
    sourceText
  );
const lost = losses(distilledText())
  .filter(lostGround)
  .sort(
    (a, b) =>
      b.dropped.length - a.dropped.length || a.now / a.was - b.now / b.was
  );
let uncached = 0;
const retries = lost.flatMap(({ slug, was }) => {
  const article = articleBySlug.get(slug);
  if (!article) {
    return [];
  }
  const main = mainReference(article, was);
  if (!distillStored([article], main)) {
    if (uncached >= RETRY_LIMIT) {
      return [];
    }
    uncached += 1;
  }
  return [{ article, main }];
});
const references = new Map(retries.map((r) => [r.article.slug, r.main]));
const shortened = [
  ...retries.map((r) => r.article),
  ...pending.filter(
    (a) =>
      !references.has(a.slug) &&
      shortAnswers(foldParts(withParts(a)), [a]).length > 0
  ),
];
const standing = (slug: string, section: string) =>
  losses(section)[0] ?? {
    dropped: [],
    now: answerWords(foldParts(section)).get(slug) ?? 0,
  };
await inPool(shortened, async (article) => {
  const label = `alone ${article.slug}`;
  try {
    const out = await distillBatch(
      [article],
      label,
      references.get(article.slug)
    );
    retryOutputs.set(article.slug, { key: out.key, text: out.text });
    const sections = splitGuideSections(out.text);
    const section = ownSlugs(article)
      .map((slug) => sections.get(slug) ?? "")
      .join("\n\n");
    const before = withParts(article);
    if (
      sections.has(article.slug) &&
      retryKeeps(
        standing(article.slug, before),
        standing(article.slug, section)
      )
    ) {
      for (const slug of ownSlugs(article)) {
        distilled.set(slug, sections.get(slug) ?? "");
      }
      // A stored retry that a changed keep rule now takes changes the section
      // with no fresh call, and the PR body must still name it (ENG-21597).
      if (section !== before && !rewritten.includes(article.slug)) {
        rewritten.push(article.slug);
      }
    }
  } catch (error) {
    if (pending.includes(article)) {
      retryFailed.add(article.slug);
    }
    console.log(`  ${label} failed: ${String(error).slice(0, 160)}`);
  }
  if (shortAnswers(foldParts(withParts(article)), [article]).length) {
    console.log(`  still short ${article.slug}`);
  }
});
const stillBehind = losses(distilledText()).filter(lostGround);
const lostReport = stillBehind.map(
  (loss) =>
    `${loss.slug} (${loss.now} words, ${loss.was} on main${loss.dropped.length ? `; dropped "${loss.dropped.join('", "')}"` : ""})`
);
// Kept on a last try short of a required fact: reported, and asked again next run.
const shortOfFacts = available.flatMap((a) =>
  failedChecks(a.slug, foldParts(withParts(a)))
);
lostReport.push(...shortOfFacts.map(describeCheck));
const unsettled = new Set(shortOfFacts.map((check) => check.slug));

const linked = distilledText();
/**
 * Each section keeps its own "Get here:" line when it is a usable path: it
 * quotes at least one label, every quoted label appears in the article or the
 * navigation above, and it names no help-center section. A section that gave
 * no line takes its nearest parent article's; one whose line was refused, or
 * that sits below a refused parent, takes none (getHereFor). A path that starts in the
 * sidebar must start at a page the sidebar shows or one of its entry points,
 * so a retired label such as "Website Builder" is refused even when the
 * article's own words contain it ("AI Website Builder"). A sidebar heading
 * written as a click is dropped from the path.
 */
const SECTION_HEAD = /^### .*\{slug: ([^}]+)\}$/u;
const GET_HERE = /^Get here: (.*)$/u;
const MAIN_GET_HERE = /^Get here: (.*)$/mu;
const HELP_CENTER_PATH =
  /\bnot stated\b|\bFAQ\b|\bhelp center\b|"Getting Started"|\bsee (?:the )?\S+ section\b/iu;
/** The note each opt-in page and each gated part carries under its heading. */
const notes = new Map([
  ...available
    .filter((a) => a.optIn)
    .map((a) => [a.slug, OPT_IN_NOTE] as const),
  ...available.flatMap((a) =>
    a.parts.map(
      (part) =>
        [
          part,
          GUIDE_SIDEBAR.optInFeatures.has(partOf(part)?.feature ?? "")
            ? OPT_IN_NOTE
            : GATED_NOTE,
        ] as const
    )
  ),
]);
const usablePath = (slug: string, path: string): boolean => {
  const labels = labelsIn(path).map((l) => l.label);
  const source = `${sourceText.get(partOf(slug)?.page ?? slug) ?? ""}\n${SIDEBAR}`;
  return (
    (labels.length > 0 || UNLABELLED.test(path)) &&
    !HELP_CENTER_PATH.test(path) &&
    labels.every((label) => source.includes(label)) &&
    (UNLABELLED.test(path) ||
      startsAtSidebarPage(GUIDE_SIDEBAR, SIDEBAR_ENTRIES, path, labels))
  );
};
const lines = linked.split("\n");
const paths = new Map<string, string>();
let current = "";
let dropped = 0;
/** Sections whose own path was refused: a parent's path would be a guess. */
const refused = new Set<string>();
for (const line of lines) {
  current = line.match(SECTION_HEAD)?.[1] ?? current;
  const found = line.match(GET_HERE)?.[1];
  // The group check runs last: a retired start such as "Cold Email Agent"
  // (under "Outreach") only becomes a real page, Campaigns, in the rewrite.
  const stripped =
    found &&
    withRealGroups(
      GUIDE_SIDEBAR,
      withoutRetiredStart(
        retiredFor(current),
        withoutHeadings(GUIDE_SIDEBAR, found)
      )
    );
  const path =
    stripped && fromFirstSidebarPage(GUIDE_SIDEBAR, SIDEBAR_ENTRIES, stripped);
  if (path && usablePath(current, path)) {
    paths.set(current, path);
  } else if (path) {
    dropped += 1;
    refused.add(current);
    console.log(`  rejected ${current}: ${path}`);
  }
}
for (const slug of slugs) {
  const path = correctionPath(slug);
  if (path) {
    paths.set(slug, path);
    refused.delete(slug);
  }
}
// A section with no "Get here:" line keeps main's usable one before a parent's (ENG-22037).
const mainPaths = new Map(
  slugs.flatMap((slug) => {
    const path = mainBySlug.get(slug)?.match(MAIN_GET_HERE)?.[1];
    return path && usablePath(slug, path) ? [[slug, path] as const] : [];
  })
);
const body = lines
  .flatMap((line) => {
    if (GET_HERE.test(line)) {
      return [];
    }
    const slug = line.match(SECTION_HEAD)?.[1];
    if (!slug) {
      return [line];
    }
    const path = getHereFor(slug, paths, refused, mainPaths);
    return [
      line,
      ...(path ? [`Get here: ${path}`] : []),
      ...(notes.has(slug) ? [`- ${notes.get(slug)}`] : []),
    ];
  })
  .join("\n");
const headed = new Set(
  [...body.matchAll(/^#{2,4} .*\{slug: ([^}]+)\}/gmu)].map((m) => m[1])
);
assertGuideSections(body, slugs);
/**
 * The role and limit summary is stored per article as well, under that
 * article's finished section, so only the lines of changed sections are
 * written again, a few thousand words of main's lines per call (a first run
 * or --full writes every article's).
 */
const finished = splitGuideSections(body);
const limitsKey = (slug: string) =>
  guideCallKey(
    LIMITS_MODEL,
    LIMITS_PROMPT,
    finished.get(slug) ?? "",
    ...correctionKeyInputs(slug)
  );
const summarised = new Map<string, GuideLimits>();
const onMain = previousSummary(MAIN_GUIDE, slugs, finished);
const stale = slugs.filter((slug) => {
  const text = cachedGuideText(
    productGuideCache,
    limitsKey(slug),
    values.full ?? false
  );
  const stored: GuideLimits | undefined = text && JSON.parse(text);
  if (stored && reusableSummary(slug, stored, onMain)) {
    summarised.set(slug, stored);
    return false;
  }
  return true;
});
// A stored line that also cites a changed article is written again with it.
const changedSlugs = new Set(stale);
for (const [slug, summary] of summarised) {
  if (guideLimitsCitations(summary).some((cited) => changedSlugs.has(cited))) {
    summarised.delete(slug);
    stale.push(slug);
  }
}
stale.sort((a, b) => slugs.indexOf(a) - slugs.indexOf(b));
const { fresh: limitsFresh, outcome } = await summariseInBatches(
  summaryBatches(stale, onMain),
  onMain,
  BATCH_TRIES,
  (batch) =>
    call(
      LIMITS_PROMPT.replace(
        "About 2,000 words in total.",
        "Write nothing for an article that states no role limit or unsupported thing."
      ),
      `${batch.map((slug) => finished.get(slug)).join("\n\n")}${batch.flatMap(reviewNote).join("")}${previousSummaryNote(onMain.limits, batch)}`,
      LIMITS_MAX_TOKENS,
      LIMITS_MODEL,
      false
    ),
  inPool
);
for (const line of outcome.log) {
  console.log(line);
}
lostReport.push(...outcome.missing);
for (const [slug, kept] of outcome.kept) {
  summarised.set(slug, kept);
}
const limits = joinGuideLimits(
  slugs.map((slug) => summarised.get(slug) ?? { cannot: [], who: [] })
);
for (const article of available) {
  if (!(retryFailed.has(article.slug) || unsettled.has(article.slug))) {
    cache.set(
      guideArticleKey(articleCall(article)),
      storedSection(withParts(article), SIDEBAR)
    );
  }
}
// A summary kept short of a required fact is asked for again next run.
for (const slug of slugs.filter((s) => !outcome.short.has(s))) {
  cache.set(limitsKey(slug), JSON.stringify(summarised.get(slug)));
}
// Only a section still behind main is retried next run, with this same call.
for (const { slug } of stillBehind) {
  const retry = retryOutputs.get(slug);
  if (retry) {
    cache.set(retry.key, retry.text);
  }
}
const regenerated = [
  ...rewritten,
  ...(limitsFresh
    ? [`(role and limit summary, ${stale.length} articles)`]
    : []),
];
const availability = AVAILABILITY.map((line) => `- ${line}`).join("\n");
const guide = `# Acquisity product guide

Distilled from the Acquisity help center (apps/web/content/docs at ${sha.slice(0, 12)}). Each article heading carries its slug in braces; the article lives at https://app.acquisity.ai/docs/<slug>.

## What every workspace may not have
${availability}

## Navigation
${NAVIGATION}
Each article below opens with "Get here:", the path to the page it describes.

${limits}

## Articles

${body}
`;
rmSync(dir, { force: true, recursive: true });
const plain = plainDashes(guide);
const vendors = plain.match(VENDOR_LEFT) ?? [];
if (vendors.length) {
  throw new Error(`vendor names left in the guide: ${vendors.join(", ")}`);
}

assertGuideSections(plain, slugs);

const escaped = plain
  .replace(/\\/gu, "\\\\")
  .replace(/`/gu, "\\`")
  .replace(/\$\{/gu, "\\${");
const short = sha.slice(0, 12);
const generated = `// Generated by scripts/widget-product-guide.ts from Acquisity ${short}. Do not edit by hand; rerun the script.\n\n/** Every distilled article's slug and title: the slugs the guide may cite. */\nexport const PRODUCT_GUIDE_ARTICLES: Record<string, string> = ${JSON.stringify(Object.fromEntries(available.flatMap((a) => ownSlugs(a).map((slug) => [slug, a.title]))))};\n\nexport const PRODUCT_GUIDE = \`${escaped}\`;\n`;
// Written as `biome check --write` leaves it (formatted, article keys sorted as
// lint requires), so validate passes and an unchanged rerun is byte-identical.
const formatted = execFileSync(
  "pnpm",
  ["exec", "biome", "check", "--write", `--stdin-file-path=${OUT}`],
  { encoding: "utf8", input: generated, maxBuffer: 64 * 1024 * 1024 }
);
const previous = readFileSync(OUT, "utf8");
const cacheJson = `${JSON.stringify(Object.fromEntries(cache), null, 2)}\n`;
if (
  guideArtifactsEqual(
    { cache: previousCache, guide: previous },
    { cache: cacheJson, guide: formatted }
  )
) {
  console.log("guide unchanged: only the commit differs, file left as it was");
} else {
  writeFileSync(OUT, formatted);
  writeFileSync(CACHE_FILE, cacheJson);
}
const tokens = Math.round(plain.length / 4);
const getHere = (body.match(/^Get here:/gmu) ?? []).length;
console.log(`regenerated=${regenerated.join(",") || "none"}`);
console.log(`lost=${lostReport.join("; ")}`);
console.log(
  `successful_calls=${stats.successfulCalls} attempts=${stats.attempts} get_here=${getHere} rejected=${dropped} headed=${slugs.filter((slug) => headed.has(slug)).length} articles=${articles.length} distilled=${available.length} batches=${batches.length} source_chars=${available.reduce((s, a) => s + a.text.length, 0)} guide_chars=${plain.length} ~tokens=${tokens} unpriced_calls=${unpriced} s=${Math.round((Date.now() - startedAt) / 1000)}`
);
