import {
  earlierCorrectionSection,
  GUIDE_CITATION,
  type GuideLimits,
  type PartNames,
  type PreviousSummary,
  partHolding,
  reusedArticleSection,
  saysWithoutPart,
  splitGuideLimits,
  splitGuideSections,
  uncited,
  wordShare,
  wordsOf,
} from "./widget-guide-cache.js";
import { NOT } from "./widget-guide-clause.js";
import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";
import { DFY_USABLE_WHILE_WARMING } from "./widget-guide-dfy-corrections.js";
import {
  lineContexts,
  partShorthand,
  unconditionedGateLabels,
} from "./widget-guide-gate-labels.js";
import { droppedGateNotes } from "./widget-guide-gate-notes.js";
import { foldParts, partOf } from "./widget-guide-gates.js";
import { OWNER_COUNT_NARROWED } from "./widget-guide-narrowed-corrections.js";
import {
  COLD_EMAIL_TAB_PATH,
  COLD_EMAIL_TABS_UNSCOPED,
  RENAMED_AGENT_SETTINGS,
  SCOPED_TO,
} from "./widget-guide-part-gate-checks.js";
import {
  leakedLabels,
  leakedPartLabels,
  leakProblem,
} from "./widget-guide-part-labels.js";
import { droppedPrices } from "./widget-guide-prices.js";
import { escapeRegExp, labelsIn } from "./widget-guide-sidebar.js";
import { droppedRoles, withoutRoles } from "./widget-guide-validation.js";

const bySlug = new Map(
  GUIDE_CORRECTIONS.flatMap((c) => c.slugs.map((slug) => [slug, c] as const))
);

/**
 * A page's correction, for the page or one of its gated parts (ENG-25041): a
 * part's summary lines are written from the page's text, so the page's note,
 * keys and refusals reach them too.
 */
const pageCorrection = (slug: string) => bySlug.get(partOf(slug)?.page ?? slug);

const REFERENCE = String.raw`(?:(?:ENG|SAN)-\d[\d_]*|(?:Acquisity|Foreman)#\d+)`;

/**
 * Words no article's section or summary line may hold (ENG-25105): an
 * internal ticket or PR reference, which the model copied out of a review
 * note into a customer answer, the company name misspelt "Acquisition", and
 * a workspace limited to one Owner (ENG-25334), and a done-for-you inbox
 * said not to be usable while it shows "Warming up" (ENG-25964), and the
 * agent settings menus, tabs and sections the app renamed (ENG-26088).
 */
const GUIDE_WIDE_REJECT = [
  new RegExp(String.raw`\b${REFERENCE}`, "u"),
  /\bAcquisition\b/u,
  OWNER_COUNT_NARROWED,
  ...DFY_USABLE_WHILE_WARMING,
  ...RENAMED_AGENT_SETTINGS,
];

/**
 * A note's references: bracketed, such as " (ENG-24353, Foreman#442)", or
 * closing a longer bracket, such as "(… its lessons, ENG-25104)".
 */
const NOTE_REFERENCES = new RegExp(
  String.raw` ?\(${REFERENCE}(?:, ${REFERENCE})*\)|(?:, ${REFERENCE})+(?=\))`,
  "gu"
);

/**
 * The note the model gets with the article, as a list empty when it has
 * none, without its ticket references: the model copied "(ENG-24353)" into
 * the billing answer (ENG-25105). The cache keys keep the whole note.
 */
export const correctionNotes = (slug: string): string[] => {
  const note = pageCorrection(slug)?.note;
  return note ? [note.replace(NOTE_REFERENCES, "")] : [];
};

/**
 * What goes into the article's cache keys: the note and every check, so
 * editing either redoes the article. Empty for an article with no note or
 * check, so its keys stay as they were.
 */
export const correctionKeyInputs = (slug: string): string[] => {
  const c = pageCorrection(slug);
  if (
    !(
      c?.keepWords ||
      c?.note ||
      c?.onlyInPart ||
      c?.reject ||
      c?.rejectSummary ||
      c?.require ||
      c?.requireSummary ||
      c?.requireSummaryInPart ||
      c?.partConditions
    )
  ) {
    return [];
  }
  return [
    JSON.stringify({
      ...(c.keepWords && { keepWords: c.keepWords }),
      note: c.note ?? "",
      ...(c.onlyInPart && {
        onlyInPart: Object.entries(c.onlyInPart).map(([part, patterns]) => [
          part,
          patterns.map(String),
        ]),
      }),
      reject: (c.reject ?? []).map(String),
      require: (c.require ?? []).map(String),
      ...(c.rejectSummary && {
        rejectSummary: c.rejectSummary.map(String),
      }),
      ...(c.requireSummary && {
        requireSummary: Object.entries(c.requireSummary).map(
          ([part, patterns]) => [part, patterns.map(String)]
        ),
      }),
      ...(c.requireSummaryInPart && {
        requireSummaryInPart: Object.entries(c.requireSummaryInPart).map(
          ([feature, parts]) => [
            feature,
            Object.entries(parts).map(([part, patterns]) => [
              part,
              patterns.map(String),
            ]),
          ]
        ),
      }),
      ...(c.partConditions && {
        partConditions: Object.entries(c.partConditions).map(
          ([feature, { checks, says }]) => [feature, says, checks.map(String)]
        ),
      }),
    }),
  ];
};

/** Words the article's correction adds to its allowance; 0 for most. */
export const correctionWords = (slug: string): number =>
  bySlug.get(slug)?.keepWords ?? 0;

/**
 * The "Get here:" path a correction sets for the article, or for the page a
 * gated part is on, if any: a part is reached the same way as its page, and
 * the model garbled the Numbers path on a part (ENG-25111), unless the
 * page's correction gives the part its own (ENG-25703).
 */
export const correctionPath = (slug: string): string | undefined => {
  const c = pageCorrection(slug);
  const feature = partOf(slug)?.feature;
  return (feature && c?.partPaths?.[feature]) || c?.path;
};

const SETTINGS_PATH_START = '"Settings" > ';

/**
 * Each correction whose pinned "Get here:" path opens a Settings page the
 * app's settings menu no longer has, or names a tab or section further along
 * that its Help Centre page no longer names. A pinned path is set with no
 * model call, so a renamed page stays in the guide until someone spots it:
 * the app renamed "Cold Email Agent" to "Acquisity Agent" and only the guide
 * review caught it (ENG-26088).
 */
export const staleSettingsPaths = (
  menu: string,
  pages: readonly { slug: string; text: string }[],
  corrections: readonly GuideCorrection[] = GUIDE_CORRECTIONS
): string[] => {
  const menuPages = new Set(labelsIn(menu).map(({ label }) => label));
  const textOf = new Map(pages.map((p) => [p.slug, p.text.toLowerCase()]));
  return corrections.flatMap((c) =>
    [c.path, ...Object.values(c.partPaths ?? {})].flatMap((path) => {
      if (!path?.startsWith(SETTINGS_PATH_START)) {
        return [];
      }
      const [, page, ...further] = labelsIn(path).map(({ label }) => label);
      const pinned = `the correction for ${c.slugs.join(", ")} pins ${path}`;
      if (!menuPages.has(page)) {
        return [`${pinned}, but the settings menu has no "${page}"`];
      }
      const texts = c.slugs.flatMap((slug) => textOf.get(slug) ?? []);
      return texts.length
        ? further
            .filter(
              (label) => !texts.some((t) => t.includes(label.toLowerCase()))
            )
            .map(
              (label) =>
                `${pinned}, but its Help Centre page never names "${label}"`
            )
        : [];
    })
  );
};

/** Stops the run on any stale pinned Settings path, naming its correction. */
export const checkSettingsPaths = (
  ...args: Parameters<typeof staleSettingsPaths>
) => {
  const stale = staleSettingsPaths(...args);
  if (stale.length) {
    throw new Error(`Stale correction paths: ${stale.join("; ")}`);
  }
};

/**
 * Each Help Centre page outside the Cold Email section, whose sidebar gate
 * already holds the condition, that names the agent settings' "Cold email" or
 * "Blocklist" tab while no correction refuses that tab without its Cold Email
 * Agent condition. Three such pages went unchecked after ENG-26198 covered the
 * rest (ENG-26201).
 */
export const uncheckedColdEmailTabPages = (
  pages: readonly { slug: string; text: string }[],
  corrections: readonly GuideCorrection[] = GUIDE_CORRECTIONS
): string[] => {
  const checked = new Set(
    corrections
      .filter((c) => c.reject?.includes(COLD_EMAIL_TABS_UNSCOPED))
      .flatMap((c) => c.slugs)
  );
  return pages
    .filter(
      ({ slug, text }) =>
        !(slug.startsWith("cold-email-agent/") || checked.has(slug)) &&
        COLD_EMAIL_TAB_PATH.test(text)
    )
    .map(({ slug }) => slug);
};

/** Stops the run on any page uncheckedColdEmailTabPages finds, naming it. */
export const checkColdEmailTabPages = (
  pages: readonly { slug: string; text: string }[]
) => {
  const unchecked = uncheckedColdEmailTabPages(pages);
  if (unchecked.length) {
    throw new Error(
      `Pages naming the "Cold email" or "Blocklist" tab with no correction rejecting COLD_EMAIL_TABS_UNSCOPED: ${unchecked.join(", ")}`
    );
  }
};

const DOCS_PAGE = /^apps\/web\/content\/docs\/(.+)\.mdx$/u;
const INDEX_PAGE = /(^|\/)index$/u;

/**
 * The corrected pages among these changed Help Centre files, by slug. A
 * correction states the page's facts as they read when it was written, and
 * nothing ties it to that version, so the guide PR lists these for its
 * reviewer to check each note against the page (ENG-25144, where a correction
 * kept workflow-trigger rules the page had dropped).
 */
export const correctionsToRecheck = (changedFiles: readonly string[]) =>
  changedFiles.flatMap((file) => {
    const page = DOCS_PAGE.exec(file)?.[1];
    const slug = page?.replace(INDEX_PAGE, "") || "index";
    return page && bySlug.has(slug) ? [slug] : [];
  });

/** One check an article's section failed. */
export interface SectionCheck {
  /** "claim": it matches a reject; "missing": it lacks a require. */
  kind: "claim" | "missing";
  pattern: RegExp;
  slug: string;
}

/** A line saying a gated part's condition, its feature key read as words. */
const saysPartCondition = (feature: string) =>
  new RegExp(SCOPED_TO(`(?:both )?"?${feature.replaceAll("_", " ")}`), "iu");

/**
 * The onlyInPart patterns `text` matches, written under the page or part
 * `slug`, on lines whose group doesn't say the part's condition: a version
 * feature's gate stays in its page with its condition, so it has no part
 * (ENG-25711).
 */
const misplaced = (
  c: GuideCorrection | undefined,
  slug: string,
  text: string
): RegExp[] =>
  Object.entries(c?.onlyInPart ?? {})
    .filter(([part]) => partOf(slug)?.feature !== part)
    .flatMap(([part, patterns]) => {
      const unnamed = unscopedLines(part, text);
      return patterns.filter((pattern) => pattern.test(unnamed));
    });

/** The lines of `text` that don't name `part`'s feature as their condition, as misplaced reads them. */
const unscopedLines = (part: string, text: string) => {
  const scoped = saysPartCondition(part);
  return lineContexts(text)
    .filter(({ context }) => !scoped.test(context))
    .map(({ line }) => line)
    .join("\n");
};

/**
 * Each page's section with its gated parts' sections after it, by the page's
 * slug, as failedChecks takes them.
 */
export const pageSections = (text: string): Map<string, string> =>
  groupPages(splitGuideSections(text));

/** Each page's section with its parts', from a batch split by section. */
function groupPages(split: ReadonlyMap<string, string>): Map<string, string> {
  const pages = new Map<string, string[]>();
  for (const [slug, section] of split) {
    const part = partOf(slug);
    const page = part?.page ?? slug;
    const sections = pages.get(page) ?? [];
    pages.set(page, part ? [...sections, section] : [section, ...sections]);
  }
  return new Map(
    [...pages].map(([page, sections]) => [page, sections.join("\n\n")])
  );
}

/** A fact line: not a heading or a "Get here:" line, after its bullet if any. */
const FACT_START = /^(?!#|Get here:)(\s*(?:[-*]|\d+\.)?\s*)(?=\S)/gmu;

/**
 * The page with its parts folded in, as `pattern` reads it: a part shows only
 * where its feature is on, so for a check its correction lists under that
 * feature each of the part's lines opens with the condition it leaves unsaid
 * (ENG-25107).
 */
const checkedPage = (
  c: GuideCorrection | undefined,
  section: string,
  sections: Map<string, string>,
  pattern: RegExp
) => {
  const says = (slug: string) => {
    const condition = c?.partConditions?.[partOf(slug)?.feature ?? ""];
    return condition?.checks.includes(pattern) ? condition.says : undefined;
  };
  if (![...sections.keys()].some(says)) {
    return foldParts(section);
  }
  return foldParts(
    [...sections]
      .map(([slug, text]) => {
        const condition = says(slug);
        return condition ? text.replace(FACT_START, `$1${condition}, `) : text;
      })
      .join("\n\n")
  );
};

/** The page's sections by slug, or the whole text under the page's slug when it has no headings. */
const ownSections = (slug: string, section: string) => {
  const own = splitGuideSections(section);
  return own.size ? own : new Map([[slug, section]]);
};

/**
 * The checks an article's distilled section fails; empty when it passes.
 * `section` is the page's with its parts' sections, headings and all: the
 * rejects and requires read them as one page, and an onlyInPart fact is
 * looked for in every section but its own part's.
 */
export function failedChecks(slug: string, section: string): SectionCheck[] {
  const c = bySlug.get(slug);
  const sections = ownSections(slug, section);
  const reads = (pattern: RegExp) =>
    pattern.test(checkedPage(c, section, sections, pattern));
  const claims = new Set([
    ...[...GUIDE_WIDE_REJECT, ...(c?.reject ?? [])].filter(reads),
    ...[...sections].flatMap(([s, text]) => misplaced(c, s, text)),
  ]);
  return [
    ...[...claims].map((pattern) => ({
      kind: "claim" as const,
      pattern,
      slug,
    })),
    ...(c?.require ?? [])
      .filter((pattern) => !reads(pattern))
      .map((pattern) => ({ kind: "missing" as const, pattern, slug })),
  ];
}

/** The gate conditions a page's section, with its parts', loses on a line (ENG-25702). */
const ungatedLines = (
  article: { slug: string; text: string },
  section: string
): SectionCheck[] => [
  ...unconditionedGateLabels(article, section),
  ...partShorthand(article, section),
];

/**
 * The checks asked again before the last try and reported after it: the
 * table prices (ENG-25633) and gate features (ENG-25686) a page's section
 * drops, and the gate conditions its lines lose.
 */
const askedAgain = (
  article: { slug: string; text: string },
  section: string
): SectionCheck[] => [
  ...droppedPrices(article, section),
  ...droppedGateNotes(article, section),
  ...ungatedLines(article, section),
];

/** failedChecks, and the checks asked again (askedAgain). */
export const articleChecks = (
  article: { slug: string; text: string },
  section: string
): SectionCheck[] => [
  ...failedChecks(article.slug, section),
  ...askedAgain(article, section),
];

const checkRule = ({ kind, pattern }: SectionCheck) =>
  `${kind === "claim" ? "matches" : "lacks"} ${pattern}`;

export const describeCheck = (check: SectionCheck) =>
  `${check.slug} ${checkRule(check)}`;

/** Why an article's distilled section is refused; empty when it passes. */
export const sectionProblems = (slug: string, section: string): string[] =>
  failedChecks(slug, section).map(describeCheck);

/** Why a batch's sections are refused; empty when every one passes. */
export const batchProblems = (
  slugs: readonly string[],
  sections: Map<string, string>
): string[] =>
  slugs.flatMap((slug) => sectionProblems(slug, sections.get(slug) ?? ""));

/**
 * Why a batch's sections are refused. On the last try a section that only
 * lacks a required fact is kept, as a summary is, and the run reports it: a
 * require no try met stopped three whole regenerations (ENG-21344). A wrong
 * claim refuses it on every try.
 */
export const batchRefusals = (
  slugs: readonly string[],
  sections: Map<string, string>,
  last: boolean
): string[] => refusedChecks(slugs, sections, last).map(describeCheck);

const refusedChecks = (
  slugs: readonly string[],
  sections: Map<string, string>,
  last: boolean
): SectionCheck[] =>
  slugs
    .flatMap((slug) => failedChecks(slug, sections.get(slug) ?? ""))
    .filter((check) => !(last && check.kind === "missing"));

/**
 * Each refused section's text, for the log of a refused distillation:
 * those a check refuses, and those in `refused`.
 */
export const refusedSections = (
  slugs: readonly string[],
  sections: Map<string, string>,
  refused: ReadonlySet<string> = new Set()
): string =>
  slugs
    .filter(
      (slug) =>
        refused.has(slug) ||
        sectionProblems(slug, sections.get(slug) ?? "").length
    )
    .map(
      (slug) =>
        `  refused section ${slug}:\n${sections.get(slug) ?? "(missing)"}`
    )
    .join("\n");

/** Each line of `text` a match of `pattern` touches, trimmed, in order. */
export const matchedLines = (pattern: RegExp, text: string): string[] => {
  const lines = text.split("\n");
  const lineAt = (index: number) => text.slice(0, index).split("\n").length - 1;
  const flags = pattern.flags.includes("g")
    ? pattern.flags
    : `${pattern.flags}g`;
  const touched = new Set<number>();
  for (const match of text.matchAll(new RegExp(pattern.source, flags))) {
    const last = lineAt(match.index + Math.max(match[0].length - 1, 0));
    for (let line = lineAt(match.index); line <= last; line += 1) {
      touched.add(line);
    }
  }
  return [...touched]
    .sort((a, b) => a - b)
    .map((line) => lines[line].trim())
    .filter(Boolean);
};

/**
 * The lines a claim refused, read where failedChecks read it: the parts it
 * may not appear in for an onlyInPart pattern, otherwise the page as the
 * check reads it, a part's lines opening with their condition.
 */
const claimLines = (slug: string, section: string, pattern: RegExp) => {
  const c = bySlug.get(slug);
  const sections = ownSections(slug, section);
  const part = Object.entries(c?.onlyInPart ?? {}).find(([, patterns]) =>
    patterns.includes(pattern)
  )?.[0];
  const leaked = [...sections].filter(([s, text]) =>
    misplaced(c, s, text).includes(pattern)
  );
  return part && leaked.length
    ? leaked.flatMap(([, text]) =>
        matchedLines(pattern, unscopedLines(part, text))
      )
    : matchedLines(pattern, checkedPage(c, section, sections, pattern));
};

/** One rule that refused a page, for the failure ticket (ENG-25712). */
export interface PageRefusal {
  /** The lines the rule matched; empty for a missing fact, or a claim no single line makes. */
  lines: string[];
  rule: string;
  slug: string;
}

/**
 * A distilled batch's check: throws, logging each refused page with its
 * parts, when batchRefusals refuses any of `articles`, a page's own
 * section quotes a label only its gated parts have (ENG-25512), or, before
 * the last try, a page fails a check askedAgain makes.
 */
export function refuseBatch(
  articles: readonly { slug: string; text: string }[],
  text: string,
  last: boolean
): void {
  const slugs = articles.map((a) => a.slug);
  const split = splitGuideSections(text);
  const sections = groupPages(split);
  const leaks = articles.flatMap((a) =>
    leakedLabels(a, split.get(a.slug) ?? "").map(([label, part]) => ({
      label,
      problem: leakProblem(a.slug, label, part),
      slug: a.slug,
    }))
  );
  const dropped = last
    ? []
    : articles.flatMap((a) => askedAgain(a, sections.get(a.slug) ?? ""));
  const checks = [...refusedChecks(slugs, sections, last), ...dropped];
  const refuse = [
    ...checks.map(describeCheck),
    ...leaks.map(({ problem }) => problem),
  ];
  if (refuse.length) {
    // Every refused try logs one record: a stored batch's first refusal stops
    // the run, so the last try isn't always reached. The workflow's failure
    // step reads the records for the pages the run's error names.
    const refusals: PageRefusal[] = [
      ...checks.map((check) => ({
        lines:
          check.kind === "claim"
            ? claimLines(
                check.slug,
                sections.get(check.slug) ?? "",
                check.pattern
              )
            : [],
        rule: checkRule(check),
        slug: check.slug,
      })),
      ...leaks.map(({ label, problem, slug }) => ({
        lines: matchedLines(
          new RegExp(`"${escapeRegExp(label)}[.,;:!?]*"`, "iu"),
          split.get(slug) ?? ""
        ),
        rule: problem,
        slug,
      })),
    ];
    console.log(`refused=${JSON.stringify(refusals)}`);
    console.log(
      refusedSections(
        slugs,
        sections,
        new Set([
          ...dropped.map((d) => d.slug),
          ...leaks.map(({ slug }) => slug),
        ])
      )
    );
    throw new Error(`corrections refused: ${refuse.join("; ")}`);
  }
}

/**
 * A summary line that cites the guide itself, which a customer can't open,
 * rather than restating its article (Foreman#518, ENG-22655), such as "the
 * only places the guide names for these totals" (ENG-24397).
 */
const CITES_THE_GUIDE =
  /\bthe guide(?:['’]s\b|\s+(?:says|states|advises|recommends|suggests|notes|names|lists|mentions|gives|does(?:n['’]t| not) (?:say|state|name|list|mention|specify))\b)/iu;

/**
 * A summary line that asks a question: the model's own deliberation ("...the
 * Blocklist? The guide states...", Foreman#384) or an FAQ title glued to its
 * answer (ENG-21427). A "?" closing a quoted label or title is kept.
 */
const ASKS_A_QUESTION = /\?(?!["'”’)])/u;

/**
 * A "What Acquisity cannot do" line that only says what a quoted label means,
 * as Foreman#781 listed the Campaigns row notes as limits (ENG-25315). A line
 * whose meaning limits something (a negation, "only", "until", "unless", "up
 * to", a number) is a limit and stays. Role lines are left alone, since
 * '"Pipelines": Owners, Admins and Members' is a role limit.
 */
const DESCRIBES_A_LABEL = new RegExp(
  String.raw`^- "[^"\n]+"(?: (?:or|and|/) "[^"\n]+")*: (?![^\n{]*(?:${NOT}|\b(?:only|until|unless|up to|at most|max(?:imum)?|minimum|at least)\b|\d))`,
  "iu"
);

const lineRefused = (line: string) =>
  CITES_THE_GUIDE.test(line) ||
  GUIDE_WIDE_REJECT.some((pattern) => pattern.test(line)) ||
  ASKS_A_QUESTION.test(line) ||
  [...line.matchAll(GUIDE_CITATION)].some((m) => {
    const cited = m[1].trim();
    const c = pageCorrection(cited);
    return (
      [...(c?.reject ?? []), ...(c?.rejectSummary ?? [])].some((pattern) =>
        pattern.test(line)
      ) || misplaced(c, cited, line).length > 0
    );
  });

/**
 * Summary lines split into those kept and those refused: a line is refused
 * when it matches a reject of any article it cites.
 */
export function refuseSummaryLines(limits: GuideLimits): {
  kept: GuideLimits;
  refused: string[];
} {
  const refused = [
    ...limits.who.filter(lineRefused),
    ...limits.cannot.filter(
      (line) => lineRefused(line) || DESCRIBES_A_LABEL.test(line)
    ),
  ];
  const keep = (lines: string[]) => lines.filter((l) => !refused.includes(l));
  return {
    kept: { cannot: keep(limits.cannot), who: keep(limits.who) },
    refused,
  };
}

/**
 * Main's summary lines without those a correction now refuses, for the note
 * asking a rewrite to keep main's lines: main's "Calling now" line gating
 * live calls on My Day went back to the model as one to keep (ENG-25718).
 */
export const withoutRefusedLines = (
  limits: ReadonlyMap<string, GuideLimits>
): Map<string, GuideLimits> =>
  new Map(
    [...limits].map(([slug, lines]) => [slug, refuseSummaryLines(lines).kept])
  );

export interface SummaryOutcome {
  /** Each article's summary lines, without the refused ones. */
  kept: Map<string, GuideLimits>;
  /** The refused lines and those citing no summarised article, for the run log. */
  log: string[];
  /** What the kept lines lack that an article's correction requires. */
  missing: string[];
  /** The refused lines, quoted to a retry (ENG-25718). */
  refused: string[];
  /** Articles whose kept lines lack a required fact: not stored, so the next run asks again. */
  short: Set<string>;
}

const WORDS = /[a-z0-9]+/gu;
/** A line's words other than role names; a citation names no role. */
const summaryWords = (line: string) =>
  new Set(withoutRoles(uncited(line)).toLowerCase().match(WORDS) ?? []);

/** Lines sharing at least this share of each other's words are one line. */
const SAME_LINE_SHARE = 0.75;

/**
 * The line among `lines` sharing the most of `line`'s words both ways, if it
 * shares at least SAME_LINE_SHARE.
 */
function rewriteOf(line: string, lines: readonly string[]): string | undefined {
  const words = summaryWords(line);
  let rewrite: string | undefined;
  let best = SAME_LINE_SHARE;
  for (const candidate of lines) {
    const kept = summaryWords(candidate);
    const score = Math.min(wordShare(words, kept), wordShare(kept, words));
    if (score >= best) {
      rewrite = candidate;
      best = score;
    }
  }
  return rewrite;
}

/**
 * Roles a main summary line names that its rewrite drops while the article's
 * section still names them, as "All agents" lost "or you're a Member"
 * (ENG-24548). A line's rewrite is the article's kept line sharing the most
 * of its words other than role names, at least three quarters both ways; a
 * line with none was rewritten or removed, and isn't judged. A role a new
 * line names, one that rewrites none of main's lines, counts as kept, since
 * that is where a split line puts it; another rewrite naming it doesn't.
 */
export function droppedSummaryRoles(
  slug: string,
  now: GuideLimits,
  previous: PreviousSummary
): string[] {
  const main = previous.limits.get(slug);
  const was = main ? [...main.who, ...main.cannot] : [];
  const section = previous.sections.get(slug) ?? "";
  const lines = [...now.who, ...now.cannot];
  const rewrites = was.map((line) => rewriteOf(line, lines));
  const added = lines.filter((line) => !rewrites.includes(line));
  const kept = (rewrite: string) => uncited([rewrite, ...added].join("\n"));
  return was.flatMap((line, i) => {
    const rewrite = rewrites[i];
    return rewrite === undefined
      ? []
      : droppedRoles(uncited(line), section, kept(rewrite), true).map(
          (role) => `${slug} summary line dropped role: ${role} (main: ${line})`
        );
  });
}

/**
 * A line citing only gated parts that states a rule for workspaces without
 * one of them: the chat shows that line only to workspaces with the feature,
 * so the customers the rule is about never see it (ENG-25412).
 */
export function withoutRuleBehindGate(
  line: string,
  sections: ReadonlyMap<string, string>,
  names?: PartNames
): boolean {
  const cited = [...line.matchAll(GUIDE_CITATION)].map(([, slug]) =>
    slug.trim()
  );
  return (
    cited.length > 0 &&
    cited.every((slug) => partOf(slug)) &&
    cited.some((slug) =>
      saysWithoutPart(line, sections.get(slug) ?? "", names?.get(slug))
    )
  );
}

const gatedRules = (limits: GuideLimits, previous: PreviousSummary) =>
  [...limits.who, ...limits.cannot].filter((line) =>
    withoutRuleBehindGate(line, previous.sections, previous.names)
  );

/** A sentence's end: ".", ";" or ":" before a capital or a quoted label. */
const SENTENCE_END = /(?<=[.;:])\s+(?=[A-Z"])/u;
const BULLET = /^- /u;
/** Fewer words than this are a label or a fragment, which any section holds. */
const RULE_WORDS = 3;

/**
 * The gated part whose rule a line every workspace sees states: a sentence of
 * the line that a part of a page it cites holds (partHolding). Foreman#798
 * joined the Agent mode 8% bounce rule to the page's "Without Agent mode"
 * line, so workspaces without Agent mode read it too (ENG-25434).
 */
export function featureRuleOnPage(
  line: string,
  sections: ReadonlyMap<string, string>,
  names?: PartNames
): string | undefined {
  const holding = partHolding(sections, names);
  const pages = [...line.matchAll(GUIDE_CITATION)]
    .map(([, slug]) => slug.trim())
    .filter((slug) => !partOf(slug));
  for (const sentence of uncited(line)
    .replace(BULLET, "")
    .split(SENTENCE_END)) {
    if (wordsOf(sentence).size < RULE_WORDS) {
      continue;
    }
    for (const page of pages) {
      const part = holding(sentence, page);
      if (part) {
        return part;
      }
    }
  }
}

const shownRules = (limits: GuideLimits, previous: PreviousSummary) =>
  [...limits.who, ...limits.cannot].flatMap((line) => {
    const part = featureRuleOnPage(line, previous.sections, previous.names);
    return part ? [[line, part] as const] : [];
  });

/** What an article's kept lines lose from main's, hide behind a gate, or show past one. */
const summaryLosses = (
  slug: string,
  kept: GuideLimits,
  previous?: PreviousSummary
): string[] =>
  previous
    ? [
        ...droppedSummaryRoles(slug, kept, previous),
        ...gatedRules(kept, previous).map(
          (line) =>
            `${slug} summary line puts a rule for workspaces without the feature behind its gate: ${line}`
        ),
        ...shownRules(kept, previous).map(
          ([line, part]) =>
            `${slug} summary line puts a rule only ${part} states on a line every workspace sees; give it its own line citing only {${part}}: ${line}`
        ),
      ]
    : [];

/**
 * An article's stored section, unless a guide-wide check refuses it or a
 * line loses a gate condition (ungatedLines, ENG-25702): those checks are in
 * no article's cache key, so a section stored before one existed is
 * distilled again (ENG-25105).
 */
export const reusableSection = (
  ...args: Parameters<typeof reusedArticleSection>
): string | undefined => {
  const stored = reusedArticleSection(...args);
  return stored === undefined ||
    GUIDE_WIDE_REJECT.some((pattern) => pattern.test(stored)) ||
    ungatedLines(args[1].article, stored).length
    ? undefined
    : stored;
};

/**
 * The section an unchanged page had under its earlier correction, when it
 * passes every check of the new one: a correction written to keep one fact
 * otherwise redoes the whole section, and the rewrite drops others the page
 * still states (Foreman#839, ENG-25707).
 */
export const sectionUnderNewCorrection = (
  ...args: Parameters<typeof earlierCorrectionSection>
): string | undefined => {
  const stored = earlierCorrectionSection(...args);
  const { article } = args[1];
  return stored === undefined ||
    articleChecks(article, stored).length ||
    leakedPartLabels(
      article,
      splitGuideSections(stored).get(article.slug) ?? ""
    ).length
    ? undefined
    : stored;
};

/**
 * An article's stored section: under its own key, or under its earlier
 * correction when it passes the new one (`underNewCorrection`, which the
 * guide PR lists).
 */
export function storedArticleSection(
  ...args: Parameters<typeof reusableSection>
): { text: string; underNewCorrection: boolean } | undefined {
  const reused = reusableSection(...args);
  if (reused !== undefined) {
    return { text: reused, underNewCorrection: false };
  }
  const [cache, call, navigation, full] = args;
  const kept = sectionUnderNewCorrection(cache, call, navigation, full);
  return kept === undefined
    ? undefined
    : { text: kept, underNewCorrection: true };
}

/**
 * Whether a stored summary can be reused: a newer check refuses none of its
 * lines, it drops no role main's lines name, it puts no rule for workspaces
 * without a feature behind that feature's gate, and no gated part's rule on a
 * line every workspace sees.
 */
export const reusableSummary = (
  slug: string,
  stored: GuideLimits,
  previous: PreviousSummary
): boolean =>
  !(
    refuseSummaryLines(stored).refused.length ||
    droppedSummaryRoles(slug, stored, previous).length ||
    gatedRules(stored, previous).length ||
    shownRules(stored, previous).length
  );

/**
 * A role and limit summary split by article, its lines refused by a
 * correction dropped, and checked for the facts a correction requires and
 * the roles main's lines name. The generator asks again while `missing` has
 * any, and keeps the last try.
 */
export function summaryOutcome(
  text: string,
  slugs: readonly string[],
  previous?: PreviousSummary
): SummaryOutcome {
  const { dropped, limits } = splitGuideLimits(text, slugs);
  const outcome: SummaryOutcome = {
    kept: new Map(),
    log: dropped.map(
      (line) => `  summary line cites no summarised article: ${line}`
    ),
    missing: [],
    refused: [],
    short: new Set(),
  };
  for (const [slug, summary] of limits) {
    const { kept, refused } = refuseSummaryLines(summary);
    outcome.kept.set(slug, kept);
    outcome.refused.push(...refused);
    outcome.log.push(
      ...refused.map(
        (line) => `  summary line refused by a correction: ${line}`
      )
    );
    const losses = summaryLosses(slug, kept, previous);
    outcome.missing.push(...losses);
    if (losses.length) {
      outcome.short.add(slug);
    }
    const gated = partOf(slug);
    const wanted =
      (gated
        ? pageCorrection(slug)?.requireSummaryInPart?.[gated.feature]
        : bySlug.get(slug)?.requireSummary) ?? {};
    const lacking = [
      { lines: kept, wanted },
      ...(gated || !previous ? [] : goneParts(slug, previous.sections, kept)),
    ].flatMap((check) => lackedFacts(slug, check.lines, check.wanted));
    outcome.missing.push(...lacking);
    if (lacking.length) {
      outcome.short.add(slug);
    }
  }
  return outcome;
}

/** Each of `wanted`'s facts `lines` lack, as summaryOutcome reports it. */
const lackedFacts = (
  slug: string,
  lines: GuideLimits,
  wanted: Partial<Record<keyof GuideLimits, RegExp[]>>
): string[] =>
  (["who", "cannot"] as const).flatMap((part) =>
    (wanted[part] ?? [])
      .filter((pattern) => !pattern.test(lines[part].join("\n")))
      .map((pattern) => `${slug} summary ("${part}") lacks ${pattern}`)
  );

/**
 * The requireSummaryInPart facts of each part this run's finished `sections`
 * give `page` none of, asked of the page's lines that say the part's
 * condition: a version feature's gates stay in their page, so its facts go on
 * the page's lines (ENG-25714).
 */
const goneParts = (
  page: string,
  sections: ReadonlyMap<string, string>,
  kept: GuideLimits
): {
  lines: GuideLimits;
  wanted: Partial<Record<keyof GuideLimits, RegExp[]>>;
}[] =>
  Object.entries(bySlug.get(page)?.requireSummaryInPart ?? {})
    .filter(
      ([feature]) => sections.has(page) && !sections.has(`${page}@${feature}`)
    )
    .map(([feature, wanted]) => {
      const scoped = saysPartCondition(feature);
      const said = (lines: string[]) => lines.filter((l) => scoped.test(l));
      return {
        lines: { cannot: said(kept.cannot), who: said(kept.who) },
        wanted,
      };
    });

/**
 * A summary refused for what its lines lack, each as summaryOutcome reports
 * it, with the lines a correction refused.
 */
export class SummaryRefused extends Error {
  readonly missing: readonly string[];
  readonly refused: readonly string[];
  constructor(missing: readonly string[], refused: readonly string[]) {
    super(`summary refused: ${missing.join("; ")}`);
    this.missing = missing;
    this.refused = refused;
  }
}

/**
 * The role and limit summary call's check: a summary that lacks a required
 * fact is refused while tries are left, and the last try is kept.
 */
export function checkSummary(
  text: string,
  slugs: readonly string[],
  last: boolean,
  previous?: PreviousSummary
): SummaryOutcome {
  if (!text.startsWith("## Who can do what")) {
    throw new Error('summary does not start with "## Who can do what"');
  }
  const outcome = summaryOutcome(text, slugs, previous);
  if (outcome.missing.length && !last) {
    throw new SummaryRefused(outcome.missing, outcome.refused);
  }
  return outcome;
}
