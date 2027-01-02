// The widget guide's sidebar, read from Acquisity's apps/web/lib/sidebar/catalog.ts,
// its settings menu, read from apps/web/lib/new-design/settings-nav.ts, and the
// check that a "Get here:" path starting in the sidebar starts at a page it
// shows (ENG-20311, ENG-20575).

import { featureMark, partOf } from "./widget-guide-gates.js";

const GROUP_IDS_BLOCK = /SIDEBAR_GROUP_IDS = \{([\s\S]*?)\}/u;
const GROUPS_BLOCK = /SIDEBAR_CATALOG_GROUPS[^=]*= \[([\s\S]*?)\n\];/u;
const CRM_BLOCK = /CRM_V2_PAGE_SPECS[^=]*= \[([\s\S]*?)\n\];/u;
/**
 * `SIDEBAR_CATALOG_PAGES` is either the pages array itself or, since
 * Acquisity 01a14215c8f, another array mapped to hide pages a particular
 * user may not open, which the guide's default sidebar ignores (ENG-26441).
 */
const MAPPED_PAGES_ARRAY = /SIDEBAR_CATALOG_PAGES[^=]*= (\w+)\.map\(/u;
const ARRAY_START = /^\s*(?:export\s+)?(?:const|let)\s+(\w+)\b[^=]*=\s*\[/gmu;
const ARRAY_BODY = /([\s\S]*?)\n\];/u;
const readPagesBlock = (source: string) => {
  const name = MAPPED_PAGES_ARRAY.exec(source)?.[1] ?? "SIDEBAR_CATALOG_PAGES";
  const start = [...source.matchAll(ARRAY_START)].find((m) => m[1] === name);
  return start
    ? (ARRAY_BODY.exec(source.slice(start.index + start[0].length))?.[1] ?? "")
    : "";
};
const GROUP_ID = /(\w+): '([^']+)'/gu;
const GROUP = /id: SIDEBAR_GROUP_IDS\.(\w+),\s*label: '([^']*)'/gu;
const CRM_LABEL = /label: '([^']+)'/u;
const CRM_ENTRY = /\n {2}\{/u;
const PAGE_KEY = /\bkey:\s*'([^']+)'/u;
const PAGE_KEYS = new RegExp(PAGE_KEY.source, "gu");
const HAS_KEY = /\bkey:/u;
const PAGE_LABEL = /\blabel:\s*'([^']+)'/u;
const PAGE_GROUP = /\bdefaultGroupId:\s*SIDEBAR_GROUP_IDS\.(\w+)/u;
const PAGE_AFTER = /\binsertAfter:\s*'([^']+)'/u;
/**
 * Home (Dashboard for Client users), whose label comes from home-nav.ts: the
 * guide describes it as an entry point (ENTRY_POINTS in
 * scripts/widget-product-guide.ts), not in a sidebar line.
 */
const ENTRY_POINT_KEYS = new Set(["dashboard"]);
/** A page kept only for saved layouts, such as the old "CRM" item. */
const NEVER_SHOWN = /isVisible: \(\) => false/u;
const OPT_IN_BLOCK = /OPT_IN_FEATURES[^=]*= \[([\s\S]*?)\];/u;
const FEATURES_BLOCK = /export const FEATURES = \{([\s\S]*?)\n\}/u;
const FEATURE_VALUE = /(\w+): '([a-z0-9_]+)'/gu;
const FEATURE_NAME = /FEATURES\.(\w+)/gu;
const DESCRIPTIONS_BLOCK = /FEATURE_DESCRIPTIONS[^=]*= \{([\s\S]*?)\n\};/u;
const FEATURE_TITLE = /\[FEATURES\.(\w+)\]:\s*(?:'([^'\n]*)'|"([^"\n]*)")/gu;
/**
 * Cold Email's Leads follows `canViewLeads`, which is `leadsEnabled` in
 * apps/web/lib/auth/organization-feature-access.ts: the BIG_DADDY_AGENT flag,
 * off for every workspace until Acquisity turns it on. It carries no feature
 * mark: `leadsEnabled` also holds without BIG_DADDY_AGENT on the house and
 * self_serve playbooks, so dropping it for that flag would hide a page some
 * workspaces have.
 */
const CONTEXT_OPT_IN = /ctx\.canViewLeads\b/u;
const CALL = /\b(\w+)\(/gu;
/** A CRM page gated by one of `resolveCrmNavAccess`'s switches. */
const CRM_SWITCH = /crmV2Access\(ctx\)\.(\w+)/u;
const NAV_ACCESS_RETURN =
  /function resolveCrmNavAccess\b([\s\S]*?)\n {2}return \{\n([\s\S]*?)\n {2}\};/u;
const LOCAL_CONST = /\bconst (\w+) = ([^;]+);/gu;
const LINE_COMMENT = /\s*\/\/.*$/gmu;
const NAV_PROPERTY = /^(\w+)(?::\s*([\s\S]+))?$/u;
const OPTIONAL_CHAIN = /\?\./gu;
/** A switch this reader can't read as "needs every feature it names". */
const NAV_NOT_ALL_REQUIRED =
  /\|\||\?|===\s*false|!(?!\s*isOrganizationClient\b)/u;
/** A name a switch reads, other than a property or a call. */
const NAV_NAME = /(?<![.\w])([A-Za-z_]\w*)\b(?!\s*\()/gu;
/** Names a switch may read that need no feature: `resolveCrmNavAccess`'s inputs. */
const NAV_INPUTS = new Set([
  "FEATURES",
  "allowedFeatures",
  "isOrganizationClient",
  "memberRole",
  "true",
]);
/**
 * Calls a switch may make: a feature check, and `isCrmV2ToolAllowed`
 * (crm-v2/flag.ts), the CRM itself, which is on unless switched off, so a page
 * behind it shows wherever the CRM group does. Any other call, such as
 * `isMeetingRecordingsFeatureOn`'s any-of check, is unread.
 */
const NAV_CALLS = new Set([
  "Boolean",
  "isCrmV2ToolAllowed",
  "isFeatureAllowed",
]);

/**
 * The bracket depth at each character of `text`: outside the bracket for an
 * opening or closing one, so both brackets of a top-level pair are at 0.
 */
function bracketDepths(text: string) {
  const depths: number[] = [];
  let depth = 0;
  for (const char of text.split("")) {
    depth -= ")]}".includes(char) ? 1 : 0;
    depths.push(depth);
    depth += "([{".includes(char) ? 1 : 0;
  }
  return depths;
}

/** `body` split at its top-level commas. */
function topLevelParts(body: string) {
  const depths = bracketDepths(body);
  const parts: string[] = [];
  let start = 0;
  depths.forEach((depth, at) => {
    if (body[at] === "," && depth === 0) {
      parts.push(body.slice(start, at));
      start = at + 1;
    }
  });
  return [...parts, body.slice(start)]
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * The feature names a switch needs, or undefined when it can't be read. Each
 * other name it reads, an earlier switch or a local constant, adds the
 * features `named` gives it, and a name `named` can't read makes the switch
 * unread. Unlike `requiredFeatureNames`, which reads a catalog or settings
 * gate as needing no feature when unsure (many have an "or"), this reads only
 * what it can be sure of, because a CRM page behind an unread switch stops the
 * run.
 */
function navGateFeatures(
  expression: string,
  named: (name: string) => string[] | undefined
): string[] | undefined {
  const plain = expression.replace(OPTIONAL_CHAIN, ".");
  if (
    NAV_NOT_ALL_REQUIRED.test(plain) ||
    [...plain.matchAll(CALL)].some(([, name]) => !NAV_CALLS.has(name))
  ) {
    return;
  }
  const features = [...plain.matchAll(FEATURE_NAME)].map((m) => m[1]);
  for (const [, name] of plain.matchAll(NAV_NAME)) {
    const needs = NAV_INPUTS.has(name) ? [] : named(name);
    if (!needs) {
      return;
    }
    features.push(...needs);
  }
  return [...new Set(features)];
}

/**
 * Each switch `resolveCrmNavAccess` returns in apps/web/lib/crm/nav-access.ts,
 * with the feature names it needs, or undefined for one this reader can't
 * read. A switch reading a local constant or an earlier switch, as
 * `conversations: myDay`, needs what that one needs too.
 */
function parseCrmNavAccess(navAccess: string) {
  const [, head = "", body] = NAV_ACCESS_RETURN.exec(navAccess) ?? [];
  if (!body) {
    throw new Error("CRM nav access parse found no resolveCrmNavAccess return");
  }
  const locals = new Map(
    [...head.matchAll(LOCAL_CONST)].map(([, name, value]) => [name, value])
  );
  const gates = new Map<string, string[] | undefined>();
  const named = (name: string): string[] | undefined => {
    if (gates.has(name)) {
      return gates.get(name);
    }
    const local = locals.get(name);
    return local === undefined ? undefined : navGateFeatures(local, named);
  };
  for (const part of topLevelParts(body.replace(LINE_COMMENT, ""))) {
    const [, key, value = key] = NAV_PROPERTY.exec(part) ?? [];
    if (!key) {
      throw new Error(`CRM nav access parse could not read ${part}`);
    }
    gates.set(key, navGateFeatures(value, named));
  }
  return gates;
}

const OPT_IN_NOTE = " (only where turned on)";
const CATALOG_SOURCE = "apps/web/lib/sidebar/catalog.ts";
const FEATURES_SOURCE = "apps/web/lib/features.ts";
const NAV_ACCESS_SOURCE = "apps/web/lib/crm/nav-access.ts";
const UNDER_GROUP = /"([^"]+)" \(under (the )?"([^"]+)"( group)?\)/gu;

export interface GuideSidebar {
  /** The heading each page sits under, or "" for a page under none. */
  groupOf: ReadonlyMap<string, string>;
  /** Group headings, which a customer never clicks to reach a page. */
  headings: ReadonlySet<string>;
  /** One line per group, top to bottom. */
  lines: string;
  /** Feature keys (such as `local_business_leads`) that are off until turned on. */
  optInFeatures: ReadonlySet<string>;
  /** Every page label the sidebar can show. */
  pages: ReadonlySet<string>;
}

/**
 * The opt-in features in features.ts: their constant names (as the catalog
 * writes them) and their keys (as docs pages write them). A key set through
 * an imported constant (CRM_PAYMENTS) is taken as the lowercased name, which is
 * how every literal key is spelled.
 */
function parseOptIn(features: string) {
  const names = new Set(
    [...(features.match(OPT_IN_BLOCK)?.[1] ?? "").matchAll(FEATURE_NAME)].map(
      (m) => m[1]
    )
  );
  // Without the opt-in list every page would read as on for a new workspace.
  if (names.size === 0) {
    throw new Error("features parse found no OPT_IN_FEATURES");
  }
  const keyOf = featureKeyOf(features);
  return { keyOf, keys: new Set([...names].map(keyOf)), names };
}

/**
 * A feature's key from its constant name in features.ts. A key set through
 * an imported constant (CRM_PAYMENTS) is taken as the lowercased name.
 */
function featureKeyOf(features: string) {
  const keys = new Map(
    [
      ...(features.match(FEATURES_BLOCK)?.[1] ?? "").matchAll(FEATURE_VALUE),
    ].map((m) => [m[1], m[2]])
  );
  // Without the key map an opt-in key spelled unlike its name would be missed.
  if (keys.size === 0) {
    throw new Error("features parse found no FEATURES block");
  }
  return (name: string) => keys.get(name) ?? name.toLowerCase();
}

/**
 * Each feature's name as the app shows it, by key, from features.ts's
 * `FEATURE_DESCRIPTIONS`: what the guide calls a gated feature (ENG-25087).
 */
export function parseFeatureTitles(features: string): Map<string, string> {
  const keyOf = featureKeyOf(features);
  const titles = new Map(
    [
      ...(features.match(DESCRIPTIONS_BLOCK)?.[1] ?? "").matchAll(
        FEATURE_TITLE
      ),
    ].map((m) => [keyOf(m[1]), m[2] ?? m[3]])
  );
  if (titles.size === 0) {
    throw new Error("features parse found no FEATURE_DESCRIPTIONS");
  }
  return titles;
}

/** An entry's `isVisible` expression, up to its next property or the entry's end. */
const VISIBLE = /isVisible:([\s\S]*?)(?:,\s*[a-zA-Z]+:|,?\s*\})/u;
const REQUIRED_FEATURE =
  /(?<!!)\b(?:feature|isFeatureAllowed)\(\s*\w+,\s*FEATURES\.(\w+)\s*\)/gu;
/** A gate this reader can't read as "needs every feature it names". */
const NOT_ALL_REQUIRED =
  /\|\||\?|!\s*(?:feature|isFeatureAllowed)\b|isAnyFeatureAllowed/u;
/** A bracketed role check, such as `(isOrganizationOwner || isOrganizationAdmin)`, that names no feature. */
const FEATURELESS_GROUP = /\((?:(?!FEATURES)[^()])*\)/gu;
/**
 * A function whose whole body is one feature check, such as
 * `canSeeIntegrationsSettings` in settings-menu-items.tsx (ENG-25069). The
 * match stays inside one function: it never crosses a function's closing
 * line or another `function`.
 */
const ONE_FEATURE_HELPER =
  /\bfunction (\w+)\((?:(?!\bfunction\b|\n\}\s*\n)[\s\S])*?\{\s*return (?:feature|isFeatureAllowed)\(\s*[\w.]+,\s*FEATURES\.(\w+)\s*\);\s*\}/gu;

/**
 * Acquisity feature lists whose any-of check opens a docs-only gate, with that
 * gate's name: `withDerivedDocsGates` in feature-gates.ts opens
 * `integrations_page` with any of `INTEGRATIONS_SETTINGS_FEATURES`, and
 * `featuresOffFor` reports it off (ENG-25108). A name lowercases to its key.
 */
const ANY_FEATURE_GATES: ReadonlyMap<string, string> = new Map([
  ["INTEGRATIONS_SETTINGS_FEATURES", "INTEGRATIONS_PAGE"],
]);
/** A function whose whole body is one any-of check over a feature list. */
const ANY_FEATURE_HELPER =
  /\bfunction (\w+)\((?:(?!\bfunction\b|\n\}\s*\n)[\s\S])*?\{\s*return isAnyFeatureAllowed\(\s*[\w.]+,\s*(\w+),?\s*\);\s*\}/gu;

/**
 * Each helper in `source` that needs one feature, by name, with that feature:
 * a one-feature check, or an any-of check that opens a docs-only gate. An
 * any-of list with no docs gate stops the parse, so a renamed or new list in
 * Acquisity can't quietly leave its menu entry unmarked (ENG-25108).
 */
const featureGateHelpers = (source: string): ReadonlyMap<string, string> =>
  new Map([
    ...[...source.matchAll(ONE_FEATURE_HELPER)].map(
      ([, name, feature]): [string, string] => [name, feature]
    ),
    ...[...source.matchAll(ANY_FEATURE_HELPER)].map(
      ([, name, list]): [string, string] => {
        const gate = ANY_FEATURE_GATES.get(list);
        if (!gate) {
          throw new Error(
            `settings menu helper ${name} checks any of ${list}, which opens no known docs gate`
          );
        }
        return [name, gate];
      }
    ),
  ]);

/**
 * The feature names an entry's `isVisible` needs, all of them; none when the
 * gate is an "or", a negation or a call this reader doesn't follow, so a page
 * is never dropped for a feature it may not need. A call to one of `helpers`
 * reads as its feature check, and its own brackets stay as a group that names
 * no feature.
 */
function requiredFeatureNames(
  entry: string,
  helpers: ReadonlyMap<string, string> = new Map()
): string[] {
  const visible = (VISIBLE.exec(entry)?.[1] ?? "").replace(
    CALL,
    (call, name: string) =>
      helpers.has(name)
        ? `isFeatureAllowed(_, FEATURES.${helpers.get(name)}) && (`
        : call
  );
  if (NOT_ALL_REQUIRED.test(visible.replace(FEATURELESS_GROUP, ""))) {
    return [];
  }
  return [...new Set([...visible.matchAll(REQUIRED_FEATURE)].map((m) => m[1]))];
}

interface SidebarGroup {
  id: string | undefined;
  label: string;
  pages: string[];
}

/** Each top-level `{ ... }` in the pages array, however it is laid out. */
function topLevelEntries(block: string) {
  const depths = bracketDepths(block);
  const entries: string[] = [];
  let start = 0;
  depths.forEach((depth, at) => {
    if (depth !== 0) {
      return;
    }
    if (block[at] === "{") {
      start = at;
    } else if (block[at] === "}") {
      entries.push(block.slice(start, at + 1));
    }
  });
  return entries;
}

/**
 * One catalog page's key, label and group, or nothing for a page the sidebar
 * never lists. A new entry shape must fail here, not drop its page from the
 * guide.
 */
function readPage(
  entry: string,
  groups: SidebarGroup[],
  groupIds: Record<string, string>
) {
  const key = PAGE_KEY.exec(entry)?.[1];
  if (!key) {
    if (HAS_KEY.test(entry)) {
      throw new Error(
        `sidebar parse could not read the key of an entry: ${entry.slice(0, 80)}`
      );
    }
    return;
  }
  if (ENTRY_POINT_KEYS.has(key) || NEVER_SHOWN.test(entry)) {
    return;
  }
  const label = PAGE_LABEL.exec(entry)?.[1];
  const group = groups.find(
    (g) => g.id === groupIds[PAGE_GROUP.exec(entry)?.[1] ?? ""]
  );
  if (!(label && group)) {
    throw new Error(
      `sidebar parse could not read the label or group of ${key}`
    );
  }
  return { group, key, label };
}

/**
 * Every key in the pages array, found apart from the entry reader, is the key
 * of an entry it reads, so a page in a layout the reader misses fails here.
 */
function checkEveryKeyRead(block: string, entries: readonly string[]) {
  const read = new Set(entries.map((entry) => PAGE_KEY.exec(entry)?.[1]));
  for (const [, key] of block.matchAll(PAGE_KEYS)) {
    if (!read.has(key)) {
      throw new Error(`sidebar parse could not read the catalog page ${key}`);
    }
  }
}

/** A line goes right after its `insertAfter` page, as the app places it (resolve.ts). */
function placeAfter(lines: string[], after: string | undefined, line: string) {
  const at = after ? lines.findIndex((l) => l.startsWith(`"${after}"`)) : -1;
  lines.splice(at >= 0 ? at + 1 : lines.length, 0, line);
}

/**
 * The sidebar's groups and pages, in order, from the catalog source. A page
 * whose gate is an opt-in feature in apps/web/lib/features.ts is marked, since
 * a new workspace doesn't have it, including a CRM page gated by a
 * `crmV2Access` switch, read from apps/web/lib/crm/nav-access.ts. A page behind
 * a switch this reader can't read stops the run rather than going unmarked
 * (ENG-25232).
 */
export function parseGuideSidebar(
  source: string,
  features: string,
  navAccess: string
): GuideSidebar {
  const optIn = parseOptIn(features);
  const crmGates = parseCrmNavAccess(navAccess);
  const crmFeatures = (label: string, entry: string) => {
    const name = CRM_SWITCH.exec(entry)?.[1];
    if (!name) {
      return [];
    }
    const gate = crmGates.get(name);
    if (!gate) {
      throw new Error(
        `sidebar parse could not read the CRM gate ${name} of ${label}`
      );
    }
    return gate;
  };
  const entryLine = (label: string, entry: string) => {
    const needs = [
      ...new Set([
        ...requiredFeatureNames(entry),
        ...crmFeatures(label, entry),
      ]),
    ];
    const onlyWhereOn =
      CONTEXT_OPT_IN.test(entry) ||
      [...[...entry.matchAll(FEATURE_NAME)].map((m) => m[1]), ...needs].some(
        (name) => optIn.names.has(name)
      );
    return `"${label}"${onlyWhereOn ? OPT_IN_NOTE : ""}${featureMark(needs.map(optIn.keyOf))}`;
  };
  const groupIds = Object.fromEntries(
    [...(source.match(GROUP_IDS_BLOCK)?.[1] ?? "").matchAll(GROUP_ID)].map(
      (m) => [m[1], m[2]]
    )
  );
  const groups = [
    ...(source.match(GROUPS_BLOCK)?.[1] ?? "").matchAll(GROUP),
  ].map((m): SidebarGroup => ({ id: groupIds[m[1]], label: m[2], pages: [] }));
  const pages = new Set<string>();
  const groupOf = new Map<string, string>();
  const crmGroup = groups.find((g) => g.id === "crm");
  const crmEntries = (source.match(CRM_BLOCK)?.[1] ?? "").split(CRM_ENTRY);
  for (const entry of crmEntries) {
    const label = CRM_LABEL.exec(entry)?.[1];
    if (label) {
      pages.add(label);
      groupOf.set(label, crmGroup?.label ?? "");
      crmGroup?.pages.push(entryLine(label, entry));
    }
  }
  const labelOfKey = new Map<string, string>();
  const pagesBlock = readPagesBlock(source);
  const entries = topLevelEntries(pagesBlock);
  checkEveryKeyRead(pagesBlock, entries);
  for (const entry of entries) {
    const page = readPage(entry, groups, groupIds);
    if (!page) {
      continue;
    }
    const { group, key, label } = page;
    pages.add(label);
    groupOf.set(label, group.label);
    labelOfKey.set(key, label);
    placeAfter(
      group.pages,
      labelOfKey.get(PAGE_AFTER.exec(entry)?.[1] ?? ""),
      entryLine(label, entry)
    );
  }
  // A reshaped catalog must fail here, not ship a guide without a sidebar.
  if (groups.length < 4 || pages.size < 15) {
    throw new Error(
      `sidebar parse found ${groups.length} groups, ${pages.size} pages`
    );
  }
  return {
    groupOf,
    headings: new Set(groups.map((g) => g.label).filter(Boolean)),
    lines: groups
      .filter((g) => g.pages.length)
      .map(
        (g) =>
          `- ${g.label ? `Under the "${g.label}" heading` : "At the top"}: ${g.pages.join(", ")}`
      )
      .join("\n"),
    optInFeatures: optIn.keys,
    pages,
  };
}

/** The guide's sidebar from Acquisity at one ref, `show` reading a file there. */
export const readGuideSidebar = (show: (path: string) => string) =>
  parseGuideSidebar(
    show(CATALOG_SOURCE),
    show(FEATURES_SOURCE),
    show(NAV_ACCESS_SOURCE)
  );

const IN_SIDEBAR = /\bsidebar\b|\bleft menu\b/iu;
export const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const headings = (sidebar: GuideSidebar) =>
  [...sidebar.headings].map(escapeRegExp).join("|");

/**
 * A path with a sidebar heading taken out where it is written as a click on
 * the way to one of the sidebar's pages: before " > ", before ", then " at the
 * start of the path or right after "click" or "open", or between "click" or
 * "open" and " and click" or " and open". Labels match case, so the "Cold
 * email" tab in Settings is not the "Cold Email" heading, and a heading
 * followed by anything but a sidebar page stays. A heading after "under" says
 * where a page sits and stays too.
 */
export const withoutHeadings = (sidebar: GuideSidebar, path: string) => {
  if (!sidebar.headings.size) {
    return path;
  }
  const heading = `"(?:${headings(sidebar)})"`;
  const toPage = (match: string, lead: string, page: string) =>
    sidebar.pages.has(page) ? `${lead}"${page}"` : match;
  return path
    .replace(new RegExp(`(?<!\\bunder )()${heading} > "([^"]+)"`, "gu"), toPage)
    .replace(
      new RegExp(
        `(^|\\b[Cc]lick |\\b[Oo]pen )${heading}, then "([^"]+)"`,
        "gu"
      ),
      toPage
    )
    .replace(
      new RegExp(
        `(\\b[Cc]lick |\\b[Oo]pen )${heading} and (?:click|open) "([^"]+)"`,
        "gu"
      ),
      toPage
    );
};

/**
 * Every line of a guide text with its heading clicks taken out (ENG-25271):
 * fact and step lines copy the article's paths, which often start at a heading.
 */
export const withoutHeadingClicks = (sidebar: GuideSidebar, text: string) =>
  text
    .split("\n")
    .map((line) => withoutHeadings(sidebar, line))
    .join("\n");

/**
 * False only for a path that says it starts in the sidebar and whose first
 * label, past any heading, is neither a page the sidebar shows nor one of the
 * entry points the guide describes: a retired label such as "Website Builder"
 * is refused even when the article's own words contain it ("AI Website
 * Builder").
 */
export const startsAtSidebarPage = (
  sidebar: GuideSidebar,
  entries: ReadonlySet<string>,
  path: string,
  labels: readonly string[]
) => {
  if (!IN_SIDEBAR.test(path)) {
    return true;
  }
  const first = labels.find((label) => !sidebar.headings.has(label));
  return (
    first !== undefined && (sidebar.pages.has(first) || entries.has(first))
  );
};

const QUOTED = /"([^"]+)"/gu;
const LABEL_EDGE = /^[\s,.;:]+|[\s,.;:]+$/gu;
/** The two entry points that have no label to quote. */
export const UNLABELLED = /\bworkspace name\b|\byour name\b/iu;
const LEFT_SIDEBAR = /\bsidebar\b/iu;

/** Each quoted label in a path, without edge punctuation, with where it starts. */
export const labelsIn = (path: string) =>
  [...path.matchAll(QUOTED)].map((m) => ({
    at: m.index,
    label: m[1].replace(LABEL_EDGE, ""),
  }));

/**
 * A path that says it starts in the left sidebar but opens at a label the
 * sidebar doesn't show, such as `click "Cold Email Agent", then
 * "Deliverability"`, starts again at its first label that is a sidebar page.
 * A path through the account or workspace menu, or through Settings, is a
 * different route and stays as it was, as does any path with no sidebar page
 * in it.
 */
export const fromFirstSidebarPage = (
  sidebar: GuideSidebar,
  entries: ReadonlySet<string>,
  path: string
) => {
  const labels = labelsIn(path);
  if (
    !LEFT_SIDEBAR.test(path) ||
    UNLABELLED.test(path) ||
    labels.some((l) => l.label === "Settings") ||
    startsAtSidebarPage(
      sidebar,
      entries,
      path,
      labels.map((l) => l.label)
    )
  ) {
    return path;
  }
  const page = labels.find((l) => sidebar.pages.has(l.label));
  return page === undefined
    ? path
    : `In the left sidebar, click ${path.slice(page.at)}`;
};

const ROUTE_START = "segment: '";
const ROUTE_SEGMENT = /^([^']+)'/u;
const ROUTE_GROUP = /group: '([^']+)'/u;
const ROUTE_LABEL = /label: '([^']+)'/u;
const ROUTE_ALTS = /altSegments: \[([^\]]*)\]/u;
const QUOTED_SEGMENT = /'([^']+)'/gu;
const FALLBACK = /FALLBACK_GROUP = '([^']+)'/u;
const MENU_ITEM =
  /label: '([^']+)',\s*href: `\$\{settingsBasePath\}\/([a-z0-9-]+)`/gu;
/**
 * The agent page's label, which the app writes as a constant in the nav row
 * and as `agentName(...)` in the menu item (Acquisity#13345). Both give
 * ACQUISITY_AGENT_NAME from lib/partner/agent-name.ts outside white-label
 * partner workspaces, which the widget doesn't serve.
 */
const AGENT_LABEL = /label: (?:ACQUISITY_AGENT_NAME|agentName\([^)]*\))/gu;
const AGENT_NAME = /ACQUISITY_AGENT_NAME = '([^']+)'/u;
/** The kit leaves Calendly out of the menu (settings-menu-items.tsx). */
const NOT_IN_MENU = new Set(["calendly"]);
const LEGACY_BLOCK = /LEGACY_CRM_SETTINGS_TARGETS = \{([\s\S]*?)\n\}/u;
const LEGACY_KEY = /^ {2}'?([a-z0-9-]+)'?:/gmu;

/**
 * The features each settings page needs, by route segment, from its menu
 * items' gates: a segment whose items disagree, or one of which needs none,
 * needs none.
 */
function segmentFeatures(menu: string, keyOf: (name: string) => string) {
  const seen = new Map<string, string[][]>();
  const helpers = featureGateHelpers(menu);
  const items = [...menu.matchAll(MENU_ITEM)];
  items.forEach((item, at) => {
    const end = items[at + 1]?.index ?? menu.length;
    const features = requiredFeatureNames(menu.slice(item.index, end), helpers)
      .map(keyOf)
      .sort((a, b) => a.localeCompare(b));
    seen.set(item[2], [...(seen.get(item[2]) ?? []), features]);
  });
  return new Map(
    [...seen].map(([segment, lists]) => [
      segment,
      lists.every((list) => list.join() === lists[0].join()) ? lists[0] : [],
    ])
  );
}

/**
 * The settings menu as an owner sees it, one line per
 * group, such as `"Workspace": "General", "Members"`. It follows the app's
 * `buildKitSettingsGroups` (settings-nav.ts): each grouped route row holds its
 * page, a page that can fill a row's slot (`altSegments`) is named with it, and
 * every other menu item (settings-menu-items.tsx) goes under the fallback
 * group with its own label. With the CRM on, the app drops the legacy pages
 * its CRM pages replace (LEGACY_CRM_SETTINGS_TARGETS in
 * crm-v2/settings-routes.ts), so those are left out. Which of them a
 * workspace with the CRM off sees depends on other gates, so the menu does not
 * list that case; each page's own article says how to reach it.
 */
export function parseSettingsMenu(
  navSource: string,
  menuSource: string,
  crmRoutes: string,
  features: string,
  agentNames: string
): string {
  const agentName = AGENT_NAME.exec(agentNames)?.[1];
  if (!agentName) {
    throw new Error("agent-name.ts has no ACQUISITY_AGENT_NAME to read");
  }
  const named = `label: '${agentName}'`;
  const nav = navSource.replace(AGENT_LABEL, named);
  const menu = menuSource.replace(AGENT_LABEL, named);
  const needs = segmentFeatures(menu, parseOptIn(features).keyOf);
  const marked = (segment: string) => featureMark(needs.get(segment) ?? []);
  const legacy = new Set(
    [...(crmRoutes.match(LEGACY_BLOCK)?.[1] ?? "").matchAll(LEGACY_KEY)].map(
      (m) => m[1]
    )
  );
  const routes = nav
    .split(ROUTE_START)
    .slice(1)
    .map((row) => ({
      alts: [...(ROUTE_ALTS.exec(row)?.[1] ?? "").matchAll(QUOTED_SEGMENT)].map(
        (m) => m[1]
      ),
      group: ROUTE_GROUP.exec(row)?.[1],
      label: ROUTE_LABEL.exec(row)?.[1],
      segment: ROUTE_SEGMENT.exec(row)?.[1] ?? "",
    }));
  const menuLabels = new Map<string, string>();
  for (const [, label, segment] of menu.matchAll(MENU_ITEM)) {
    if (!menuLabels.has(segment)) {
      menuLabels.set(segment, label);
    }
  }
  const labelOf = (segment: string) =>
    routes.find((r) => r.segment === segment)?.label ?? menuLabels.get(segment);
  const groups = new Map<string, string[]>();
  const add = (group: string, entry: string) =>
    groups.set(group, [...(groups.get(group) ?? []), entry]);
  const claimed = new Set<string>();
  for (const route of routes) {
    if (!route.group) {
      continue;
    }
    // A label the parse can't read would drop the page from the menu, as
    // the agent page's constant did (ENG-26088).
    if (!route.label) {
      throw new Error(`settings nav row ${route.segment} has no label to read`);
    }
    claimed.add(route.segment);
    const alternatives = route.alts.flatMap((alt) => {
      claimed.add(alt);
      const label = labelOf(alt);
      return label ? [`"${label}"`] : [];
    });
    add(
      route.group,
      alternatives.length
        ? `"${route.label}" (or ${alternatives.join(", ")} where turned on)`
        : `"${route.label}"${marked(route.segment)}`
    );
  }
  const fallback = FALLBACK.exec(nav)?.[1] ?? "Workspace";
  for (const [segment, label] of menuLabels) {
    if (
      !(claimed.has(segment) || legacy.has(segment) || NOT_IN_MENU.has(segment))
    ) {
      add(fallback, `"${label}"${marked(segment)}`);
    }
  }
  const pages = [...groups.values()].flat().length;
  // A reshaped settings table must fail here, not ship a stale menu.
  if (groups.size < 4 || pages < 15) {
    throw new Error(
      `settings menu parse found ${groups.size} groups, ${pages} pages`
    );
  }
  return [...groups]
    .map(([group, labels]) => `"${group}": ${labels.join(", ")}`)
    .join("; ");
}

/**
 * Sidebar labels the app no longer shows, and the pages that took each one's
 * place, the first being where it led. Campaigns and Email accounts replace
 * "cold-email-agent" and AI Inbox replaces "ai-sdr-inbox" in catalog.ts
 * (`replaces`); Sites took over the "Website Builder" item, checked on
 * Acquisity main 2026-11-25 (ENG-20601).
 */
export const RETIRED_LABELS: ReadonlyMap<string, readonly string[]> = new Map([
  ["Cold Email Agent", ["Campaigns", "Email accounts", "Deliverability"]],
  ["AI SDR Inbox", ["AI Inbox"]],
  ["Website Builder", ["Sites"]],
]);
/** "Dashboard" is only Client users' name for Home (home-nav.ts). */
const RETIRED_FOR_TEAM: ReadonlyMap<string, readonly string[]> = new Map([
  ...RETIRED_LABELS,
  ["Dashboard", ["Home"]],
]);
/** The retired labels for an article: Client Portal articles keep "Dashboard". */
export const retiredFor = (slug: string) =>
  slug.startsWith("client-portal") ? RETIRED_LABELS : RETIRED_FOR_TEAM;

const MENTIONS_SETTINGS = /\bsettings\b/iu;
const CLAUSE_END = /[.;:](?:\s|$)/u;

/**
 * A path that opens at a retired sidebar label, such as `"Cold Email Agent" >
 * "Email Accounts"`, opens instead at the later label when it is one of the
 * pages that replaced the retired one (in the sidebar's own spelling), or at
 * the first of those pages. A later label is never promoted otherwise, so a
 * campaign's "Sequences" tab never becomes the CRM's "Sequences" page.
 * "Cold Email Agent" was also a Settings page and a section of a campaign's
 * Settings tab, so a path that names Settings before the retired label, or in
 * the same clause, stays as it was, unless it says it starts in the sidebar.
 */
export const withoutRetiredStart = (
  retired: ReadonlyMap<string, readonly string[]>,
  path: string
) => {
  const [first, ...rest] = labelsIn(path);
  const successors =
    first &&
    [...retired].find(
      ([label]) => label.toLowerCase() === first.label.toLowerCase()
    )?.[1];
  if (!successors?.length) {
    return path;
  }
  const before = path.slice(0, first.at);
  const [clause] = path.slice(first.at).split(CLAUSE_END);
  if (!LEFT_SIDEBAR.test(before) && MENTIONS_SETTINGS.test(before + clause)) {
    return path;
  }
  for (const later of rest) {
    const page = successors.find(
      (name) => name.toLowerCase() === later.label.toLowerCase()
    );
    if (page) {
      const end = path.indexOf('"', later.at + 1);
      return `${path.slice(0, first.at)}"${page}"${path.slice(end + 1)}`;
    }
  }
  return `${path.slice(0, first.at)}"${successors[0]}"${path.slice(path.indexOf('"', first.at + 1) + 1)}`;
};

/**
 * A section's Get here path: its own usable one, or, when it gave none, its
 * nearest parent article's, a gated part's being its page. A section whose own path was refused gets none,
 * and so does one below a refused parent, since a borrowed path would be a
 * guess (ENG-20607).
 */
export const getHereFor = (
  slug: string,
  paths: ReadonlyMap<string, string>,
  refused: ReadonlySet<string>,
  previous: ReadonlyMap<string, string> = new Map()
): string | undefined => {
  if (paths.has(slug) || refused.has(slug)) {
    return paths.get(slug);
  }
  if (previous.has(slug)) {
    return previous.get(slug);
  }
  const page = partOf(slug)?.page;
  if (page && (paths.has(page) || refused.has(page))) {
    return paths.get(page);
  }
  for (let parent = page ?? slug; parent.includes("/"); ) {
    parent = parent.slice(0, parent.lastIndexOf("/"));
    if (paths.has(parent) || refused.has(parent)) {
      return paths.get(parent);
    }
  }
};

/**
 * A path that places a sidebar page under the wrong heading, such as
 * `"Campaigns" (under "Outreach")` after the sidebar moved it to Cold Email,
 * names the heading the page is really under (ENG-20629). A label the sidebar
 * doesn't group is left as it was, and so is a page reached through Settings
 * (Settings named before it), whose menu has its own groups: Sales Call
 * Analyzer is under "Outreach" there.
 */
export const withRealGroups = (sidebar: GuideSidebar, path: string) =>
  path.replace(
    UNDER_GROUP,
    (
      whole,
      page: string,
      the: string | undefined,
      heading: string,
      group: string | undefined,
      at: number
    ) => {
      const real = sidebar.groupOf.get(page);
      return real &&
        real !== heading &&
        !MENTIONS_SETTINGS.test(path.slice(0, at))
        ? `"${page}" (under ${the ?? ""}"${real}"${group ?? ""})`
        : whole;
    }
  );

const GET_HERE_LINE = /^Get here: (.*)$/gmu;
const SIDEBAR_LINE = /^- (?:Under the "[^"]+" heading|At the top): /u;
const SETTINGS_LINE = /^- Settings menu\b/u;
const QUALIFIER = /^ \((?:[^()]|\([^()]*\))*\)/u;

type Menu = "other" | "settings" | "sidebar";

const menuOf = (line: string): Menu => {
  if (SIDEBAR_LINE.test(line)) {
    return "sidebar";
  }
  return SETTINGS_LINE.test(line) ? "settings" : "other";
};

/** Each place `quoted` is quoted in `navigation`, by the menu it is in. */
function placesOf(quoted: string, navigation: string) {
  const places: { menu: Menu; place: string }[] = [];
  for (const line of navigation.split("\n")) {
    const menu = menuOf(line);
    for (const part of line.split("; ")) {
      for (
        let at = part.indexOf(quoted);
        at >= 0;
        at = part.indexOf(quoted, at + 1)
      ) {
        const before = part.slice(0, at);
        const head = before.slice(0, Math.max(before.lastIndexOf(": "), 0));
        const after = QUALIFIER.exec(part.slice(at + quoted.length))?.[0];
        places.push({ menu, place: `${quoted} ${head}${after ?? ""}` });
      }
    }
  }
  return places;
}

/**
 * Where each label a section's "Get here:" line quotes sits in `navigation`,
 * the guide's sidebar block: wherever the label is quoted, the text before the
 * nearest ": " ahead of it in its line or `; ` part (its sidebar heading or
 * settings group) and what follows it in brackets, such as "(only where turned
 * on)". A label from "Settings" on is read in the settings menu and one before
 * it in the sidebar, falling back to the other menu when it isn't there, so a
 * page of the same name in the other menu doesn't count. A stored section is
 * reused while this stays the same: a page added, moved or renamed elsewhere
 * leaves it alone, and one moved or renamed in its own path sends it back
 * (ENG-22818).
 */
export function citedNavigation(section: string, navigation: string): string {
  const places = new Set<string>();
  for (const [, path] of section.matchAll(GET_HERE_LINE)) {
    let menu: Menu = "sidebar";
    for (const { label } of labelsIn(path)) {
      if (label === "Settings") {
        menu = "settings";
      }
      const found = placesOf(`"${label}"`, navigation);
      const kept = found.some((p) => p.menu === menu)
        ? found.filter((p) => p.menu === menu || p.menu === "other")
        : found;
      for (const { place } of kept) {
        places.add(place);
      }
    }
  }
  return [...places].sort().join("\n");
}
