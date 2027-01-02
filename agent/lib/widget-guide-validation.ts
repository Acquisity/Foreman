import { GATE_LINE } from "./widget-guide-gates.js";

const LONE_DASH =
  /(?<=[(["'\u201c\u2018])\u2014|\u2014(?=[)\]"'\u201d\u2019])/gu;
const DASH = /[ \t]*\u2014[ \t]*/gu;
const SECTION = /^### .+ \{slug: ([^}\n]+)\}$/u;
const HEADINGS = /^### .*$/gmu;

/** A generated guide must keep exactly one section for every source article. */
export function assertGuideSections(
  text: string,
  slugs: readonly string[]
): void {
  const expected = new Set(slugs);
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const [heading] of text.matchAll(HEADINGS)) {
    const slug = SECTION.exec(heading)?.[1];
    if (!slug) {
      problems.push(`invalid heading: ${heading}`);
    } else if (!expected.has(slug)) {
      problems.push(`unexpected slug: ${slug}`);
    } else if (seen.has(slug)) {
      problems.push(`duplicate slug: ${slug}`);
    } else {
      seen.add(slug);
    }
  }
  const missing = slugs.filter((slug) => !seen.has(slug));
  if (missing.length) {
    problems.push(`missing slugs: ${missing.join(", ")}`);
  }
  if (problems.length) {
    throw new Error(`Invalid product guide: ${problems.join("; ")}`);
  }
}

/** A fact line that answers with another article's slug instead of the answer. */
const POINTER_ANSWER =
  /^\s*(?:[-*] )?Same as:? (?:slug )?\{?(?:slug: )?[a-z0-9][a-z0-9/-]*\}?[.,;]?\s*$/u;

/**
 * Every section carries its own answer (ENG-20311): a "Same as <slug>" line in
 * place of the facts drops the answer from the guide.
 */
export function assertOwnAnswers(text: string): void {
  const pointers: string[] = [];
  let slug = "";
  for (const line of text.split("\n")) {
    slug = SECTION.exec(line)?.[1] ?? slug;
    if (POINTER_ANSWER.test(line)) {
      pointers.push(slug);
    }
  }
  if (pointers.length) {
    throw new Error(
      `sections answer with another article: ${[...new Set(pointers)].join(", ")}`
    );
  }
}

const WORD = /\S+/gu;
/** A list marker is not a word, so bulleting a line never changes its count. */
const LIST_MARKER = /^\s*(?:[-*]|\d+\.)\s+/gmu;
const factWords = (facts: string) =>
  facts.replace(LIST_MARKER, "").match(WORD)?.length ?? 0;
/** An article this long in the docs needs more than a one-liner (ENG-20575). */
export const LONG_ARTICLE_CHARS = 1500;
export const MIN_ANSWER_WORDS = 12;
/** A how-to with this many numbered steps needs room for them (ENG-20601). */
export const MANY_STEPS = 4;
export const MIN_STEPS_ANSWER_WORDS = 20;
const STEP = /^\s*\d+\. /gmu;

/** How many numbered steps a docs article has. */
export const numberedSteps = (text: string) => text.match(STEP)?.length ?? 0;

/** Each section's fact words, not counting its heading and "Get here:" line. */
export const answerWords = (text: string): Map<string, number> =>
  new Map(
    [...factLines(text)].map(([slug, facts]) => [slug, factWords(facts)])
  );

/**
 * The slugs whose section answers a long article in fewer than
 * MIN_ANSWER_WORDS words, or an article with MANY_STEPS numbered steps in
 * fewer than MIN_STEPS_ANSWER_WORDS.
 */
export function shortAnswers(
  text: string,
  articles: readonly { slug: string; text: string }[]
): string[] {
  const words = answerWords(text);
  return articles
    .filter((a) => {
      const said = words.get(a.slug) ?? 0;
      return (
        (a.text.length >= LONG_ARTICLE_CHARS && said < MIN_ANSWER_WORDS) ||
        (numberedSteps(a.text) >= MANY_STEPS && said < MIN_STEPS_ANSWER_WORDS)
      );
    })
    .map((a) => a.slug);
}

/** A regenerated section keeping less than this share of main's words has shrunk. */
export const SHRUNK_SHARE = 0.8;
const QUOTED = /"([^"\n]*)"/gu;
const QUOTE_END_PUNCTUATION = /[.,;:!?]+$/u;
/**
 * Quoted labels, without punctuation written inside the closing quote. A
 * `"..."` menu is not a label; matching it keeps the quotes after it paired
 * (ENG-25521).
 */
export const quotedLabels = (text: string) =>
  new Set(
    [...text.matchAll(QUOTED)]
      .map((m) => m[1].replace(QUOTE_END_PUNCTUATION, ""))
      .filter(Boolean)
  );
const ROLES = ["Owner", "Admin", "Member", "Client"] as const;
/** A role as the docs name one, capitalised, so "deal owner" is not a role. */
const roleNamed = (text: string, role: string, flags = "u") =>
  new RegExp(String.raw`\b${role}s?\b`, flags).test(text);

/**
 * Roles `before` and the article `source` both name that `after` lacks.
 * Summary lines pass `anyCase` for `before` and `after`, since they may write
 * "owners and admins"; the source must still name the role capitalised.
 */
export const droppedRoles = (
  before: string,
  source: string,
  after: string,
  anyCase = false
): string[] => {
  const flags = anyCase ? "iu" : "u";
  return ROLES.filter(
    (role) =>
      roleNamed(before, role, flags) &&
      roleNamed(source, role) &&
      !roleNamed(after, role, flags)
  );
};

const ROLE_NAMES = /\b(?:owner|admin|member|client)s?\b/giu;
const PLURAL = /s$/u;
/** Text without the role names, so a line is matched on what it says. */
export const withoutRoles = (text: string): string =>
  text.replace(ROLE_NAMES, "");

/** The roles `text` names, singular and lowercase. */
export const namedRoles = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().match(ROLE_NAMES) ?? []).map((role) =>
      role.replace(PLURAL, "")
    )
  );

/** Each section's fact lines, without its heading and "Get here:" line. */
function factLines(text: string): Map<string, string> {
  const facts = new Map<string, string[]>();
  let slug = "";
  for (const line of text.split("\n")) {
    const heading = SECTION.exec(line)?.[1];
    if (heading) {
      slug = heading;
      facts.set(slug, []);
    } else if (slug && !line.startsWith("Get here:")) {
      facts.get(slug)?.push(line);
    }
  }
  return new Map([...facts].map(([key, lines]) => [key, lines.join("\n")]));
}

/** A part a page gained since main's guide, with the words only it has. */
export interface AddedPart {
  /** The new heading, or `new lines under "<heading>"` for steps added under an old one. */
  heading: string;
  /** The lines added under a heading main's page has; empty for a new heading, since naming it is enough when all its lines are new. */
  lines: string[];
  /**
   * For lines under an old heading, the own words of each new sentence that
   * has PART_MIN_WORDS of them (ENG-25802). A section must hold PART_WORDS of
   * each.
   */
  sentences: string[][];
  /** Its lines' words found nowhere else on the page, when there are PART_MIN_WORDS of them. */
  words: string[];
}

const PAGE_HEADING = /^#{2,4} +(.+?)\s*$/u;
const LONG_WORDS = /[a-z]{4,}/gu;
/** A plural or verb "s", but not the end of "this", "status" or "access". */
const FINAL_S = /(?<![siu])s$/u;
/** Words too common to tell one part of a page from another. */
const COMMON = new Set(
  "about after again also before each every from have here into itself just more only other over same some still than that their them then there they this time until what when which will with your yourself acquisity".split(
    " "
  )
);
/** "doesn't" and the like, whose fragment ("doesn") says nothing on its own. */
const CONTRACTION = /\b[a-z]+n['’]t\b/gu;
/** A text's words of four letters or more but COMMON or a contraction, lowercased, without a final "s". */
const wordStems = (text: string) =>
  new Set(
    (text.toLowerCase().replace(CONTRACTION, " ").match(LONG_WORDS) ?? [])
      .filter((word) => !COMMON.has(word))
      .map((word) => word.replace(FINAL_S, ""))
  );

const TOP = "(top of page)";
/**
 * A part with fewer own words is a reworded line ("Direct asks for extra
 * fields, such as…"), not a new fact. Measured on main's last 37 guide runs,
 * 1 to 3 own words flagged only reworded lines (ENG-25142).
 */
const PART_MIN_WORDS = 4;
/** Own words a section must hold to count as carrying a part. */
const PART_WORDS = 2;

/** A page's blocks by heading (## to ####), the text above the first under TOP, without their heading lines. */
function headedBlocks(text: string): Map<string, string[]> {
  const blocks = new Map<string, string[]>([[TOP, []]]);
  let heading = TOP;
  for (const line of text.split("\n")) {
    const next = PAGE_HEADING.exec(line)?.[1];
    if (next) {
      heading = next;
      blocks.set(heading, blocks.get(heading) ?? []);
    } else if (line.trim()) {
      blocks.get(heading)?.push(line.trim());
    }
  }
  return blocks;
}

const SENTENCE_END = /(?<=[.!?])\s+/u;
/** A markdown link's target, whose path ("/docs/cold-email-agent/…") is no fact. */
const LINK_TARGET = /\]\([^)\s]*\)/gu;
/** A line that is only a link to another page, as under "Related". */
const LINK_LINE = /^(?:[-*] )?\[[^\]]*\]\([^)\s]*\)$/u;
/** Lines' sentences, without link-only lines, generator lines (GATE_LINE) or link targets. */
const sentences = (lines: readonly string[]) =>
  lines
    .filter((line) => !(GATE_LINE.test(line) || LINK_LINE.test(line)))
    .flatMap((line) => line.replace(LINK_TARGET, "]").split(SENTENCE_END));

/**
 * The parts `text` gained since `before`, main's copy of the page: a heading
 * main's lacks, with the lines under it, or the lines added under a heading
 * main's has. Each carries its own words: those of its lines found nowhere
 * else on the page, nor, for lines under a heading main's has, anywhere on
 * main's, so a reworded line and the heading itself count for nothing. A new
 * heading's lines may reuse main's words: a part that combines them
 * ("Changing Fields Through the API") is still new. A rewrite was checked
 * only against main's section, so a part the page gained could be left out
 * unnoticed, as Foreman#745 left out What's New's "Important updates that
 * open by themselves" (ENG-25142). A page main's commit didn't have gains no
 * parts: there is no section to compare with.
 *
 * Lines added under a heading main's has count only their sentences main's
 * page lacks, and each is checked on its own, so one with new words can't
 * stand for another. A sentence's words are those found nowhere else on the
 * page or, when it has fewer than PART_MIN_WORDS of those, those its
 * heading's block on main's page didn't use, so a new fact told in the
 * page's own words is still a part: cancel's "A domain that a workspace on
 * another billing account still sends from keeps running" went unseen
 * (ENG-25802).
 */
export function addedParts(
  text: string,
  before: string | undefined
): AddedPart[] {
  if (before === undefined) {
    return [];
  }
  const had = headedBlocks(before);
  const now = headedBlocks(text);
  const said = new Set(sentences([...had.values()].flat()));
  const ownWords = (part: readonly string[], other: readonly string[]) => {
    const elsewhere = wordStems(other.join("\n"));
    return [...wordStems(part.join("\n"))].filter((w) => !elsewhere.has(w));
  };
  return [...now].flatMap(([heading, lines]) => {
    const old = had.get(heading);
    const added = old ? lines.filter((line) => !old.includes(line)) : lines;
    const others = [...now.values()].flat().filter((l) => !added.includes(l));
    const elsewhere = [...others, ...(old ? [before] : [])];
    const fresh = old
      ? sentences(added).filter((sentence) => !said.has(sentence))
      : added;
    const onPage = ownWords(fresh, elsewhere);
    const words = onPage.length < PART_MIN_WORDS ? [] : onPage;
    const told = old
      ? fresh
          .map((s) => {
            const own = ownWords([s], elsewhere);
            return own.length >= PART_MIN_WORDS ? own : ownWords([s], old);
          })
          .filter((own) => own.length >= PART_MIN_WORDS)
      : [];
    if (words.length === 0 && told.length === 0) {
      return [];
    }
    return [
      old
        ? {
            heading: `new lines under "${heading}"`,
            lines: added,
            sentences: told,
            words,
          }
        : { heading, lines: [], sentences: [], words },
    ];
  });
}

/** Whether `facts` hold PART_WORDS of the part's words, and of each new sentence's. */
const carries = (facts: string, part: AddedPart) => {
  const held = wordStems(facts);
  return [...(part.words.length ? [part.words] : []), ...part.sentences].every(
    (words) => words.filter((word) => held.has(word)).length >= PART_WORDS
  );
};

const CLAUSE_BREAK = /;|\.\s/u;
/** How a dropped fact is listed in AnswerLoss.dropped. */
const FACT = "fact: ";
/** Own words a clause of main's section needs to count as a fact. */
const FACT_WORDS = 2;

/**
 * Clauses of main's section (`before`, each line split on ";" and ". ") with
 * FACT_WORDS words, by wordStems, none of which but role names `after` holds,
 * so "Clients never get this" counts in a section naming Clients elsewhere,
 * while the page still states them: `source` holds at least one of the
 * clause's words, and no fewer than `page`, main's copy of the page, did. A rewrite told to keep every
 * fact (ENG-23810) can still drop one no label, role or word count measures, as
 * Foreman#854 dropped "Rising is healthy" from the sending section (ENG-25782).
 * A fact whose words the page lost since main's commit is the page's change,
 * not a drop. A clause quoting a label, or naming only roles, is left to the
 * label and role checks.
 */
export const droppedFacts = (
  before: string,
  source: string,
  page: string | undefined,
  after: string
): string[] => {
  const kept = wordStems(after);
  const now = wordStems(source);
  const had = page === undefined ? undefined : wordStems(page);
  return before
    .replace(LIST_MARKER, "")
    .split("\n")
    .flatMap((line) => line.split(CLAUSE_BREAK))
    .map((clause) => clause.trim().replace(QUOTE_END_PUNCTUATION, ""))
    .filter((clause) => {
      if (quotedLabels(clause).size) {
        return false;
      }
      const words = [...wordStems(clause)];
      const own = [...wordStems(withoutRoles(clause))];
      const stated = words.filter((w) => now.has(w)).length;
      return (
        words.length >= FACT_WORDS &&
        own.length > 0 &&
        !own.some((w) => kept.has(w)) &&
        stated >= Math.max(1, had ? words.filter((w) => had.has(w)).length : 0)
      );
    });
};

export interface AnswerLoss {
  /**
   * Labels main's section quotes, roles it names ("role: Client"), that the
   * article still has and this one lacks, parts the page gained since main's
   * guide that this one leaves out ("part: …", addedParts), and plain facts
   * of main's the page still states ("fact: …", droppedFacts).
   */
  dropped: string[];
  now: number;
  slug: string;
  was: number;
}

/**
 * Each section of `text` measured against the same article's section in
 * `previous`, the guide on main: its fact words, main's, and the UI labels and
 * roles it dropped. A model that keeps to a long article's word allowance can
 * drop half its facts (ENG-21319), or keep its length and drop who can use a
 * feature, as the Acquisity Agent section lost its Clients line (ENG-22458). A label or role counts as dropped only while the article in
 * `sources` still names it. A part in `added` (addedParts) counts as dropped
 * while the section holds too few of its own words, and a fact of main's
 * while it holds none of the fact's words (droppedFacts, against `pages`,
 * main's copies of the pages). Articles main doesn't have are left out.
 */
export function answerLosses(
  text: string,
  previous: string,
  sources: ReadonlyMap<string, string>,
  added: ReadonlyMap<string, readonly AddedPart[]> = new Map(),
  pages: ReadonlyMap<string, string | undefined> = new Map()
): AnswerLoss[] {
  const before = factLines(previous);
  return [...factLines(text)].flatMap(([slug, facts]) => {
    const main = before.get(slug);
    if (main === undefined) {
      return [];
    }
    const source = sources.get(slug) ?? "";
    const kept = quotedLabels(facts);
    const dropped = [
      ...[...quotedLabels(main)].filter(
        (label) => source.includes(label) && !kept.has(label)
      ),
      ...droppedRoles(main, source, facts).map((role) => `role: ${role}`),
      ...(added.get(slug) ?? [])
        .filter((part) => !carries(facts, part))
        .map((part) => `part: ${part.heading}`),
      ...droppedFacts(main, source, pages.get(slug), facts).map(
        (fact) => `${FACT}${fact}`
      ),
    ];
    return [
      {
        dropped,
        now: factWords(facts),
        slug,
        was: factWords(main),
      },
    ];
  });
}

/**
 * Worst first: most labels, roles and parts dropped, then most facts, then the
 * smallest share of main's words, so plain facts (ENG-25782) never push a lost
 * label past the retry limit.
 */
export const lossOrder = (a: AnswerLoss, b: AnswerLoss): number => {
  const facts = (l: AnswerLoss) =>
    l.dropped.filter((d) => d.startsWith(FACT)).length;
  return (
    b.dropped.length - facts(b) - (a.dropped.length - facts(a)) ||
    facts(b) - facts(a) ||
    a.now / a.was - b.now / b.was
  );
};

/** A section still behind main's, as the guide PR lists it. */
export const describeLoss = (loss: AnswerLoss): string =>
  `${loss.slug} (${loss.now} words, ${loss.was} on main${loss.dropped.length ? `; dropped "${loss.dropped.join('", "')}"` : ""})`;

/** A section that dropped one of main's labels, roles, parts or facts, or most of main's words. */
export const lostGround = (loss: AnswerLoss): boolean =>
  loss.dropped.length > 0 || loss.now < loss.was * SHRUNK_SHARE;

/**
 * A retry's section replaces the earlier one when it drops fewer of main's
 * labels, roles, parts or facts, even some the earlier one kept (ENG-21597), or
 * drops none the earlier one kept in more words, so an even swap of one for
 * another never wins.
 */
export const retryKeeps = (
  before: Pick<AnswerLoss, "dropped" | "now">,
  after: Pick<AnswerLoss, "dropped" | "now">
): boolean =>
  after.dropped.length < before.dropped.length ||
  (after.dropped.every((label) => before.dropped.includes(label)) &&
    after.now > before.now);

const BLOCK_SCALAR = /^[>|][+-]?$/u;
const INDENTED = /^[ \t]/u;

/** One front matter value, including a folded or literal block scalar (`title: >-`). */
export function frontmatterField(front: string, name: string): string {
  const lines = front.split("\n");
  const at = lines.findIndex((line) => line.startsWith(`${name}:`));
  if (at < 0) {
    return "";
  }
  const head = lines[at].slice(name.length + 1).trim();
  let value = head;
  if (BLOCK_SCALAR.test(head)) {
    const block: string[] = [];
    for (const line of lines.slice(at + 1)) {
      // The block runs until the next top-level key; blank lines stay inside it.
      if (line.trim() && !INDENTED.test(line)) {
        break;
      }
      block.push(line.trim());
    }
    value = block.filter(Boolean).join(" ");
  }
  return value.replace(/^["']|["']$/gu, "").trim();
}

/**
 * Agent-facing text carries no em dashes. One standing alone as a symbol, as
 * in "(—)", becomes "-"; one between words becomes a comma.
 */
export const plainDashes = (text: string): string =>
  text.replace(LONE_DASH, "-").replace(DASH, ", ");

/** A list item, a heading, a "Get here:" line or a bold subheading such as "**Overview**". */
const MARKED = /^\s*(?:[-*] |\d+\. |#|Get here:|\*\*[^*]+\*\*:?\s*$)/u;

/** A markdown horizontal rule, bulleted or not: "---", "- ---", "* * *". */
const RULE = /^\s*(?:[-*]\s+)?(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/u;

/**
 * Every fact line made a bullet, so the widget reads each fact as its own
 * point: the model sometimes writes a section as plain lines (ENG-24702). A
 * horizontal rule says nothing and goes: Foreman#827 bulleted one (ENG-25660).
 */
export const bulletedFacts = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !RULE.test(line))
    .map((line) =>
      line.trim() && !MARKED.test(line) ? `- ${line.trim()}` : line
    )
    .join("\n");
