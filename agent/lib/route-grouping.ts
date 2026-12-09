import { FIXY_LABEL } from "./fixy-handoff.js";
import type { IssueNode, IssuesData } from "./linear-api.js";
import {
  BUG_LABEL,
  FALLBACK_OWNER,
  FEATURE_REQUEST_LABEL,
  SUPPORT_OWNER,
} from "./owner-map.js";

/** Where a repeat with no open master waits, open, for a person or Fixy's feature sweep. */
const DEFERRED_STATE = "Backlog";

import {
  type Gql,
  keptLabels,
  named,
  type RouteIssue,
  type RouteTicketInput,
  type RouteTicketResult,
  requireIssue,
} from "./route-ticket-shared.js";

/** Where a matched report goes, and what a route_ticket call may close, settled before any write. */

/**
 * What marks a master (ENG-16608): engineering-handoff writes every master
 * from its template, whose Regression seam section no customer report has; a
 * master made by hand is known by already parenting an issue, and a report
 * Fixy is working by its fixy label. No other label marks one: masters carry
 * no marker label, and a report on the unproven branch keeps no labels
 * either, so having none proves nothing.
 */
export const MASTER_MARKER = "## Regression seam";

/** The ticket's label names, lower-cased, once this call's label changes land: the kept labels the write saves, then the ones it adds. */
export const finalLabels = (
  issue: RouteIssue,
  input: RouteTicketInput
): Set<string> =>
  new Set(
    [
      ...keptLabels(issue, input).map((label) => label.name),
      ...(input.addLabels ?? []),
    ].map((name) => name.toLowerCase())
  );

/** Whether the ticket carries the Bug label once this call's label changes land. */
export const carriesBug = (
  issue: RouteIssue,
  input: RouteTicketInput
): boolean => finalLabels(issue, input).has(BUG_LABEL.toLowerCase());

/**
 * A feature request never closes in triage (ENG-15932): the decision code
 * parks it in Backlog, and this refuses a fallback or hand-written route that
 * would close it anyway. What marks one is this session's recorded triage
 * decision, never a label, so an engineer's own Feature ticket routes freely
 * (ENG-23988).
 */
function refuseFeatureClose(
  issue: RouteIssue,
  input: RouteTicketInput,
  featureDecided: boolean
): void {
  if (featureDecided && named(input.state, "duplicate", "canceled", "done")) {
    throw new Error(
      `${issue.identifier} is a Feature Request, which never closes in triage, so nothing was written. Route it to Backlog with ${FALLBACK_OWNER}, using relatedTo for its match: Fixy's feature sweep and #feature-requests decide it.`
    );
  }
}

/**
 * Whether this route is for a customer feature request: the session's
 * recorded decision says so, or this session triaged the ticket but Jev could
 * not decide (classification `null`) and the route itself adds the Feature
 * label. A ticket this session never triaged (`undefined`), such as an
 * engineer's own Feature ticket, is never held as a customer ask, whatever
 * labels the route carries (ENG-23988).
 */
export const routesFeatureRequest = (
  classification: string | null | undefined,
  input: Pick<RouteTicketInput, "addLabels">
): boolean =>
  classification === null
    ? (input.addLabels ?? []).some(
        (name) =>
          name.trim().toLowerCase() === FEATURE_REQUEST_LABEL.toLowerCase()
      )
    : classification === "Feature Request";

export interface DuplicateRouting {
  /** The latest recorded triage decision for this issue is a Feature Request. */
  featureDecided?: boolean;
  /** The master search cutoff for this session (`masterCreatedAfter`). */
  mastersCreatedAfter?: string | null;
}

/** One RelatedIssues read, the master search's own query, for at most one issue. */
export async function relatedOne(
  gql: Gql,
  filter: Record<string, unknown>
): Promise<IssueNode | undefined> {
  const { issues } = await gql<IssuesData>("RelatedIssues", {
    after: null,
    filter,
    first: 1,
    includeArchived: true,
  });
  return issues.nodes[0];
}

// Linear gives Duplicate its own terminal state type, apart from canceled.
const CLOSED_STATE_TYPES = new Set(["canceled", "completed", "duplicate"]);

interface MasterFacts {
  createdAt: string;
  open: boolean;
}

/**
 * The master's creation time and whether it is still open, or null when the
 * issue is no master. A master carries the master marker (engineering-handoff
 * writes it), or was made by hand and already parents an issue, as reused
 * masters do, or carries the fixy label: Fixy is already working it, so a
 * second report of the same failure joins it instead of starting another
 * run (ENG-21101). A lone report has none of these.
 */
export async function masterFacts(
  gql: Gql,
  identifier: string,
  id: string
): Promise<MasterFacts | null> {
  const marked = await relatedOne(gql, {
    description: { contains: MASTER_MARKER },
    id: { eq: id },
  });
  const node = marked ?? (await relatedOne(gql, { id: { eq: id } }));
  const fixyOwned = node?.labels.nodes.some(
    (label) => label.name.toLowerCase() === FIXY_LABEL
  );
  const child =
    marked || fixyOwned
      ? undefined
      : await relatedOne(gql, { parent: { id: { eq: id } } });
  if (!(marked || fixyOwned || child)) {
    return null;
  }
  if (!node) {
    throw new Error(
      `Could not read when ${identifier} was created, so nothing was written.`
    );
  }
  return {
    createdAt: node.createdAt,
    // An untyped state (a replay of a custom workflow state) fails closed.
    open:
      !CLOSED_STATE_TYPES.has(node.state.type) && node.state.type !== "unknown",
  };
}

/** How far up a report's parents the master search climbs. */
const MASTER_DEPTH = 4;

/**
 * The first open master on the match's chain: the match itself, then its
 * parent, then that parent's parent, so a closed master that
 * engineering-handoff moved under a new open master hands its reports up.
 * With no open one, the nearest closed master is returned so the caller can
 * say why nothing took the report.
 */
async function masterOf(
  gql: Gql,
  match: RouteIssue
): Promise<(MasterFacts & { identifier: string }) | null> {
  let nearest: (MasterFacts & { identifier: string }) | null = null;
  let current: RouteIssue | null = match;
  for (let depth = 0; current && depth < MASTER_DEPTH; depth += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each parent is read from the one before it.
    const facts = await masterFacts(gql, current.identifier, current.id);
    if (facts?.open) {
      return { ...facts, identifier: current.identifier };
    }
    nearest =
      nearest ?? (facts && { ...facts, identifier: current.identifier });
    const parent: string | undefined = current.parent?.identifier;
    current = parent ? await requireIssue(gql, parent) : null;
  }
  return nearest;
}

export const beforeCutoff = (createdAt: string, cutoff: string | null) =>
  cutoff !== null && Date.parse(createdAt) < Date.parse(cutoff);

/**
 * The exact retry for a master past the cutoff: a new master, the match moved
 * under it, then this call again with the new master as parent and owner
 * source, which also holds when the match is itself the stale master.
 */
const staleMaster = (
  identifier: string,
  cutoff: string | null,
  match: string,
  refused = true
) =>
  new Error(
    `${identifier} was created before ${cutoff}, so it cannot take new reports${refused ? " and nothing was written" : ""}. Create a new master through the triage skill's engineering-handoff reference from this investigation (aggregate evidence only: no organization id, email or customer rows), relate ${identifier} for history, call route_ticket with issue ${match} and parent set to the new master, then call this again with duplicateOf ${match}, parent the new master and inheritAssigneeFrom the new master.`
  );

/**
 * A parent passed in for a match with no eligible master: an open master the
 * match is already under, inside the session's cutoff, so both reports join
 * it and neither is left detached.
 */
async function checkedParent(
  gql: Gql,
  match: RouteIssue,
  parent: string,
  cutoff: string | null
): Promise<string> {
  const { id } = await requireIssue(gql, parent);
  const facts = await masterFacts(gql, parent, id);
  if (facts === null) {
    throw new Error(
      `${parent} is not a master, so nothing was written. Pass the master as parent, or create one through the triage skill's engineering-handoff reference first.`
    );
  }
  if (match.parent?.identifier !== parent) {
    throw new Error(
      `${match.identifier} is not under ${parent}, so nothing was written. Call route_ticket with issue ${match.identifier} and parent ${parent} first, so both reports join that master, then call this again.`
    );
  }
  if (beforeCutoff(facts.createdAt, cutoff)) {
    throw staleMaster(parent, cutoff, match.identifier);
  }
  if (!facts.open) {
    throw new Error(
      `${parent} is closed, so it cannot take new reports and nothing was written.`
    );
  }
  return parent;
}

type Grouping = { parent: string } | { reason: string };

/**
 * Where a matched report goes (ENG-16608, ENG-17138): under the match when it
 * is an open master, else under the match's parent when that is one. A master
 * created before the session's master-search cutoff, or one already closed,
 * is not eligible. With no eligible master, the report is not closed: it is
 * related to the match, whatever its classification, so a repeat is never
 * closed on a lone or closed ticket.
 */
async function groupingOf(
  gql: Gql,
  feature: boolean,
  match: RouteIssue,
  input: RouteTicketInput,
  cutoff: string | null
): Promise<Grouping> {
  if (feature) {
    return {
      reason:
        "a feature request joins its feature through Fixy's feature sweep, never a master",
    };
  }
  const master = await masterOf(gql, match);
  const stale = master ? beforeCutoff(master.createdAt, cutoff) : false;
  if (master && !stale && master.open) {
    if (input.parent !== undefined && input.parent !== master.identifier) {
      throw new Error(
        `${match.identifier} belongs under its master ${master.identifier}, not ${input.parent}, so nothing was written. Drop parent or pass ${master.identifier}.`
      );
    }
    return { parent: master.identifier };
  }
  if (input.parent !== undefined) {
    return { parent: await checkedParent(gql, match, input.parent, cutoff) };
  }
  if (master && stale) {
    return {
      reason: staleMaster(master.identifier, cutoff, match.identifier, false)
        .message,
    };
  }
  return {
    reason: master
      ? `its master ${master.identifier} is already closed`
      : `${match.identifier} is not a master and is not under one`,
  };
}

/** Without a match, Duplicate needs an open master passed as parent, as on a retry after the relation landed. */
async function requireOpenMasterParent(
  gql: Gql,
  parent: string | undefined,
  cutoff: string | null
): Promise<void> {
  const facts = parent
    ? await masterFacts(gql, parent, (await requireIssue(gql, parent)).id)
    : null;
  if (!facts?.open) {
    throw new Error(
      "A ticket moves to Duplicate only under an open master, so nothing was written. Pass duplicateOf with the match, or parent with the open master it already joined."
    );
  }
  if (beforeCutoff(facts.createdAt, cutoff)) {
    throw new Error(
      `${parent} was created before ${cutoff}, so it cannot take new reports and nothing was written.`
    );
  }
}

/** What the matched report does: close under its master, or stay open beside it. */
export interface MatchPlan {
  /** The master the report joins, when there is an eligible one. */
  parent?: string;
  /** Why no master took it; the report stays open, related to the match. */
  unjoined?: string;
}

const TRAILING_STOP = /\.$/u;

const groupingWarning = (
  issue: RouteIssue,
  match: string,
  why: string,
  flags: { bug: boolean; deferred: boolean; feature: boolean }
) =>
  `${issue.identifier} is not closed on ${match} because ${why.replace(TRAILING_STOP, "")}. It is related to ${match}${flags.deferred ? ", and its closing state became Backlog" : ""}, so it stays open${flags.feature ? " until Fixy's feature sweep closes it as a duplicate of its feature's ticket" : " for a person"}.${
    flags.bug
      ? ` To close it now as a Bug duplicate, create the master through the triage skill's engineering-handoff reference (aggregate evidence only), call route_ticket with issue ${match} and parent set to the new master, then call this again.`
      : ""
  }`;

/** The route a call resolves to before any write: the match, its master, and what it may close. */
export interface RoutePlan {
  closes: boolean;
  keepsState: boolean;
  match: RouteIssue | null;
  owned: RouteTicketInput;
  parent: string | undefined;
  plan: MatchPlan;
  warnings: string[];
}

function refuseMatchMisuse(input: RouteTicketInput): void {
  if (input.duplicateOf !== undefined && input.relatedTo !== undefined) {
    throw new Error(
      "Pass duplicateOf to close on a match or relatedTo to stay open beside it, not both. Nothing was written."
    );
  }
  if (input.relatedTo !== undefined && named(input.state, "duplicate")) {
    throw new Error(
      "relatedTo keeps the report open, so it cannot move to Duplicate. Nothing was written."
    );
  }
  if (input.relatedTo !== undefined && named(input.state, "canceled", "done")) {
    throw new Error(
      `relatedTo keeps the report open, so it cannot move to ${input.state}. Nothing was written.`
    );
  }
}

async function matchPlanOf(
  gql: Gql,
  match: RouteIssue | null,
  input: RouteTicketInput,
  opts: DuplicateRouting
): Promise<MatchPlan> {
  if (!match) {
    if (named(input.state, "duplicate")) {
      await requireOpenMasterParent(
        gql,
        input.parent,
        opts.mastersCreatedAfter ?? null
      );
    }
    return {};
  }
  const grouping = await groupingOf(
    gql,
    opts.featureDecided === true,
    match,
    input,
    opts.mastersCreatedAfter ?? null
  );
  return "parent" in grouping
    ? { parent: grouping.parent }
    : { unjoined: grouping.reason };
}

/** Resolves the match and its master and settles what this call may close, before any write. */
export async function planRoute(
  gql: Gql,
  issue: RouteIssue,
  input: RouteTicketInput,
  opts: DuplicateRouting
): Promise<RoutePlan> {
  refuseMatchMisuse(input);
  const feature = opts.featureDecided === true;
  if (input.parent !== undefined && feature) {
    throw new Error(
      `${issue.identifier} is a Feature Request, which never joins a master: Fixy's feature sweep closes it as a duplicate of its feature's ticket. Drop parent. Nothing was written.`
    );
  }
  refuseFeatureClose(issue, input, feature);
  // Resolve the match before the first write, so a bad identifier fails the
  // whole call rather than leaving a routed ticket with no relation.
  const matchId = input.duplicateOf ?? input.relatedTo;
  const match = matchId === undefined ? null : await requireIssue(gql, matchId);
  const plan = await matchPlanOf(gql, match, input, opts);
  // A closing route with no open master is deferred: it leaves Triage for
  // Backlog with a person who sees it, not the match's owner.
  const deferred =
    plan.unjoined !== undefined &&
    named(input.state, "canceled", "done", "duplicate");
  const warnings: string[] = [];
  if (match && plan.unjoined !== undefined) {
    warnings.push(
      groupingWarning(issue, match.identifier, plan.unjoined, {
        bug: carriesBug(issue, input),
        deferred,
        feature,
      })
    );
  }
  const keepsState = !deferred;
  const parent = match ? plan.parent : input.parent;
  // A matched report takes its owner from the master it is parented under,
  // so the report and its master keep one owner even when the match is held
  // by someone else; the area owner stays the fallback.
  const inherit =
    match && parent !== undefined && input.inheritAssigneeFrom !== undefined;
  return {
    // A duplicate relation only for a report that joins its master; every
    // other match is related, so it never closes the report.
    closes: input.duplicateOf !== undefined && plan.parent !== undefined,
    keepsState,
    match,
    owned: {
      ...input,
      ...(inherit ? { inheritAssigneeFrom: parent } : {}),
      state: keepsState ? input.state : undefined,
      ...(deferred
        ? {
            // refuseFeatureClose already refused a closing feature route.
            assignee: SUPPORT_OWNER,
            inheritAssigneeFrom: undefined,
            state: DEFERRED_STATE,
          }
        : {}),
    },
    parent,
    plan,
    warnings,
  };
}

export const groupingOutcome = (
  routed: RoutePlan
): RouteTicketResult["grouping"] => {
  if (!routed.match) {
    return null;
  }
  return routed.plan.parent ? "joined" : "needs-grouping";
};
