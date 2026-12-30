// Files a fixy ticket when a generator workflow fails, or comments on the open one for the same page or step
// (ENG-25712). A failed run used to fail silently in GitHub Actions: the guide stayed on its last good build and
// nobody heard until someone read the Actions log by hand, five times in December 2026.
// The ticket follows the linear-issue skill's Bug template: Todo, the Foreman project's lead, Bug and fixy, and a
// priority in the create call, then read back.
import {
  createIssue,
  FIXY_LABEL,
  fixDroppedFields,
  type LinearRequest,
  MEDIUM_PRIORITY,
  TEAM_KEY,
  teamLabel,
} from "./generated-pr-ticket.js";
import type { IssueFields } from "./linear-issue-fields.js";
import { SUPPORT_OWNER } from "./owner-map.js";
import type { PageRefusal } from "./widget-guide-corrections.js";
import type { ForcedRule } from "./widget-guide-dropped-rules.js";

const TYPE_LABEL = "Bug";
/** The Foreman project, whose code the fix goes in; its lead gets the ticket. */
const FOREMAN_PROJECT_ID = "81ad1d9c-7568-4479-9f9f-ee5fba106efc";
const HIGH_PRIORITY = 2;

export const FAILING_WORKFLOWS = {
  guide: {
    background:
      "The support widget answers customers from a guide built from the Help Centre. Each Help Centre change starts a rebuild on Acquisity/Foreman (the `widget-guide` workflow), which opens a PR with the new guide. Foreman's correction rules refuse guide lines they think are wrong, and after three refused tries on one page the whole rebuild fails.",
    hits: "Every support widget customer. The guide stays on its last good build, so this Help Centre change and every later one don't reach customers until this is fixed.",
    priority: HIGH_PRIORITY,
    should:
      "The rebuild passes and opens or updates its guide PR, so the widget answers from the Help Centre's latest facts.",
    stopped: "The support widget guide stopped updating",
    subject: "its rebuild",
  },
  skill: {
    background:
      "Foreman files every Linear ticket from its copy of Acquisity's ticket guide, the linear-issue skill. Once a day the `linear-issue-skill` workflow on Acquisity/Foreman copies the skill from Acquisity main and opens a PR when it changed.",
    hits: "Every ticket Foreman files. They keep following the last copy of the guide, so a rule Acquisity added or changed since is missed until this is fixed.",
    priority: MEDIUM_PRIORITY,
    should:
      "The sync passes and opens or updates its PR, or finds Foreman's copy already up to date.",
    stopped: "The linear-issue skill sync stopped",
    subject: "it",
  },
  tools: {
    background:
      "The support widget reads a customer's account through tools generated from Acquisity's support endpoint manifest. Each manifest change starts the `widget-tools` workflow on Acquisity/Foreman, which regenerates the tools and opens a PR.",
    hits: "Every support widget customer. The widget keeps its last tools, so a read Acquisity added or changed since doesn't reach it until this is fixed.",
    priority: HIGH_PRIORITY,
    should: "The rebuild passes and opens or updates its tools PR.",
    stopped: "The support widget tools stopped updating",
    subject: "their rebuild",
  },
} as const;

export type FailingWorkflow = keyof typeof FAILING_WORKFLOWS;

export interface WorkflowFailure {
  /** The Acquisity commit the run read, when it got that far. */
  commit?: string;
  /** The first error line of the failed step's log. */
  error?: string;
  /** Lines a correction keeps though their page dropped them (ENG-26248). */
  forced?: ForcedRule[];
  kind: FailingWorkflow;
  page?: string;
  refusals: PageRefusal[];
  runUrl: string;
  step: string;
}

/** The first step `steps` (the workflow's `toJSON(steps)`) says failed, by its id read as words. */
export const failedStep = (steps: string): string | undefined => {
  const outcomes = JSON.parse(steps) as Record<string, { outcome?: string }>;
  return Object.entries(outcomes)
    .find(([, step]) => step.outcome === "failure")?.[0]
    .replaceAll("-", " ");
};

const ERROR_LINE = /^Error: .+/mu;
const BATCH_ERROR = /^Error: batch \d+\/\d+ (\S+): (.*)$/u;
const REFUSED_LINE = /^refused=(.+)$/gmu;
const FORCED_LINE = /^forced=(.+)$/mu;
const ERROR_LIMIT = 2000;

/**
 * What a guide rebuild's log (stdout and stderr) says it failed on: the first
 * error line, the pages that error names, and each one's latest refusal
 * record (refuseBatch logs one per refused try). Refusals from other batches
 * that ran alongside are left out. Without a refusal, the batch's page counts
 * only when the error's cause names it again, as an unexpected slug does; a
 * transport error names the batch by its first page, which isn't at fault.
 * A rebuild that finished with a correction forcing a line its page dropped
 * names that correction's pages instead.
 */
export const guideLogFailure = (
  log: string
): Pick<WorkflowFailure, "error" | "forced" | "page" | "refusals"> => {
  const forcedJson = FORCED_LINE.exec(log)?.[1];
  if (forcedJson) {
    const forced = JSON.parse(forcedJson) as ForcedRule[];
    return {
      forced,
      page: [...new Set(forced.map((rule) => rule.page))].join(" and "),
      refusals: [],
    };
  }
  const error = ERROR_LINE.exec(log)?.[0].slice(0, ERROR_LIMIT);
  const latest = new Map<string, PageRefusal[]>();
  for (const [, json] of log.matchAll(REFUSED_LINE)) {
    const record = JSON.parse(json) as PageRefusal[];
    for (const slug of new Set(record.map((refusal) => refusal.slug))) {
      latest.set(
        slug,
        record.filter((refusal) => refusal.slug === slug)
      );
    }
  }
  const named = [...latest].filter(([slug]) => error?.includes(`${slug} `));
  const refusals = named.flatMap(([, record]) => record);
  const batch = error ? BATCH_ERROR.exec(error) : null;
  const page =
    named.map(([slug]) => slug).join(" and ") ||
    (batch?.[2].includes(batch[1]) ? batch[1] : undefined);
  return { error, page, refusals };
};

/** One failure per page its forced rules name, so each correction keeps one ticket however the set of pages changes. */
export const failuresByPage = (failure: WorkflowFailure): WorkflowFailure[] => {
  const { forced } = failure;
  return forced?.length
    ? [...new Set(forced.map((rule) => rule.page))].map((page) => ({
        ...failure,
        forced: forced.filter((rule) => rule.page === page),
        page,
      }))
    : [failure];
};

/** The title, which is also how a later failure finds the open ticket for the same page or step. */
export const failureTitle = ({
  forced,
  kind,
  page,
  step,
}: WorkflowFailure): string => {
  const { stopped, subject } = FAILING_WORKFLOWS[kind];
  if (forced?.length) {
    return `The support widget guide keeps a rule its Help Centre page dropped: fix the ${page} correction`;
  }
  return page
    ? `${stopped}: ${subject} fails on the ${page} page`
    : `${stopped}: ${subject} fails at the "${step}" step`;
};

/** Inline code that survives backticks in the text. */
const code = (text: string) => {
  const fence = "`".repeat(
    Math.max(0, ...(text.match(/`+/gu) ?? []).map((ticks) => ticks.length)) + 1
  );
  return fence.length > 1
    ? `${fence} ${text} ${fence}`
    : `${fence}${text}${fence}`;
};

const run = ({ commit, runUrl, step }: WorkflowFailure) =>
  `[This run](<${runUrl}>)${commit ? ` from Acquisity [${commit.slice(0, 12)}](<https://github.com/Acquisity/Acquisity/commit/${commit}>)` : ""} failed at its "${step}" step`;

/** Each refusing rule with the lines it refused, as bullets; empty with no refusals. */
const refusalBullets = (refusals: readonly PageRefusal[]): string[] =>
  refusals.flatMap(({ lines, rule, slug }) => [
    `* ${slug}: ${code(rule)}`,
    ...(lines.length
      ? lines.map((line) => `  * ${code(line)}`)
      : [
          "  * No single line matches: the rule reads the page as a whole. The refused section is in the run's log under `refused section`.",
        ]),
  ]);

/** Each forced line with the correction's check and the sentence its page dropped, as bullets. */
const forcedBullets = (forced: readonly ForcedRule[]): string[] =>
  forced.flatMap(({ check, line, page, sentence }) => [
    `* ${page}: ${code(check)} keeps ${code(line)}`,
    `  * The page dropped: ${code(sentence)}`,
  ]);

const happening = (failure: WorkflowFailure) => {
  const { forced, refusals, error } = failure;
  if (forced?.length) {
    return `${run(failure)}: the correction for the ${failure.page} page requires a fact its page no longer states, so the guide keeps a line repeating a sentence the page dropped. The run's log lists it under \`forced:\`, and the guide PR's body lists it as a hard error when this run wrote that body. The guide must not merge with it.`;
  }
  if (refusals.length) {
    return `${run(failure)}: Foreman's correction rules refused ${refusals.length === 1 ? "a line" : "lines"} on the ${failure.page} page on every try.`;
  }
  return `${run(failure)}${error ? `, with ${code(error)}` : ""}.`;
};

/** The ticket for a correction forcing a line its page dropped (ENG-26248). */
const forcedDescription = (
  failure: WorkflowFailure,
  forced: readonly ForcedRule[]
): string =>
  [
    `**Background:** ${FAILING_WORKFLOWS.guide.background} A correction can also require a fact of a page's section or summary lines, and it keeps the fact as the page had it when the correction was written.`,
    `**What's happening:** ${happening(failure)}`,
    "**What should happen:** The correction follows its page, so the guide says what the Help Centre says now.",
    "**Who it hits and how bad:** Every support widget customer who asks about this rule. Once the guide PR merges, the widget tells them the rule the page dropped.",
    "**How to see it:** open the run and read the regenerate step's log from its `forced:` lines, or the guide PR body's hard errors.",
    "**What we know so far:** the workflow filed this ticket itself (ENG-26248); a later run that fails the same way comments here. Nobody has checked the page yet.",
    [
      "+++ For whoever builds it",
      "",
      "Forced, by correction check:",
      "",
      ...forcedBullets(forced),
      "",
      "Read each page at that commit. When the page changed the rule, change the correction's note and check to the page's new rule, or remove them, with the old line as a refused case in its tests. When the page still says it, the sentence was only reworded: narrow the check or say so on the guide PR. Then dispatch the workflow again.",
      "",
      "+++",
    ].join("\n"),
  ].join("\n\n");

export const failureDescription = (failure: WorkflowFailure): string => {
  if (failure.forced?.length) {
    return forcedDescription(failure, failure.forced);
  }
  const { background, hits, should } = FAILING_WORKFLOWS[failure.kind];
  const bullets = refusalBullets(failure.refusals);
  return [
    `**Background:** ${background}`,
    `**What's happening:** ${happening(failure)}`,
    `**What should happen:** ${should}`,
    `**Who it hits and how bad:** ${hits}`,
    `**How to see it:** open the run and read the failed step's log${failure.refusals.length ? ", which shows each refused section under `refused section <page>:`" : ""}.`,
    "**What we know so far:** the workflow filed this ticket itself (ENG-25712); a later run that fails the same way comments here. Nobody has checked the cause yet.",
    [
      "+++ For whoever builds it",
      "",
      ...(bullets.length
        ? [
            "Refused, by rule:",
            "",
            ...bullets,
            "",
            "Check each refused line against its Help Centre page at that commit. A wrong line is a model slip or an unclear page: fix the page or the rule's correction note. A right line means the rule is too wide: fix it, with the line as a new right case in its tests. Then dispatch the workflow again.",
          ]
        : [
            "Read the failed step's log from the first `Error:` line, fix the cause, then dispatch the workflow again.",
          ]),
      "",
      "+++",
    ].join("\n"),
  ].join("\n\n");
};

export const failureComment = (failure: WorkflowFailure): string =>
  [
    `Failed again. ${happening(failure)}`,
    ...(failure.refusals.length
      ? ["", ...refusalBullets(failure.refusals)]
      : []),
    ...(failure.forced?.length ? ["", ...forcedBullets(failure.forced)] : []),
  ].join("\n");

/** Comments on the open ticket with this failure's title, or files one. */
export const fileOrCommentFailure = async (
  linear: LinearRequest,
  failure: WorkflowFailure
): Promise<{ identifier: string; reused: boolean }> => {
  const title = failureTitle(failure);
  const found = await linear<{
    issues: { nodes: { id: string; identifier: string }[] };
    issueLabels: {
      nodes: { id: string; name: string; team: { id: string } | null }[];
    };
    project: { lead: { id: string } | null } | null;
    teams: { nodes: { id: string }[] };
    users: { nodes: { id: string }[] };
    workflowStates: { nodes: { id: string }[] };
  }>(
    'query($title:String!,$team:String!,$labels:[String!]!,$project:String!,$owner:String!){issues(first:1,filter:{team:{key:{eq:$team}},title:{eq:$title},state:{type:{nin:["completed","canceled"]}}}){nodes{id identifier}} issueLabels(filter:{name:{in:$labels}}){nodes{id name team{id}}} project(id:$project){lead{id}} teams(filter:{key:{eq:$team}}){nodes{id}} users(filter:{name:{eq:$owner}}){nodes{id}} workflowStates(filter:{team:{key:{eq:$team}},name:{eq:"Todo"}}){nodes{id}}}',
    {
      labels: [FIXY_LABEL, TYPE_LABEL],
      owner: SUPPORT_OWNER,
      project: FOREMAN_PROJECT_ID,
      team: TEAM_KEY,
      title,
    }
  );

  const [open] = found.issues.nodes;
  if (open) {
    const commented = await linear<{ commentCreate: { success: boolean } }>(
      "mutation($input:CommentCreateInput!){commentCreate(input:$input){success}}",
      { input: { body: failureComment(failure), issueId: open.id } }
    );
    if (!commented.commentCreate.success) {
      throw new Error("Linear did not confirm commentCreate");
    }
    return { identifier: open.identifier, reused: true };
  }

  const teamId = found.teams.nodes[0]?.id;
  const fixyId = teamLabel(found.issueLabels.nodes, FIXY_LABEL, teamId);
  const bugId = teamLabel(found.issueLabels.nodes, TYPE_LABEL, teamId);
  const assigneeId = found.project?.lead?.id ?? found.users.nodes[0]?.id;
  const stateId = found.workflowStates.nodes[0]?.id;
  if (!(teamId && fixyId && bugId && assigneeId && stateId)) {
    throw new Error(
      `Linear has no ${TEAM_KEY} team, ${FIXY_LABEL} or ${TYPE_LABEL} label, Foreman lead or Todo state`
    );
  }
  const fields: IssueFields = {
    assigneeId,
    labelIds: [bugId, fixyId],
    priority: FAILING_WORKFLOWS[failure.kind].priority,
    projectId: FOREMAN_PROJECT_ID,
    stateId,
  };
  const issue = await createIssue(linear, fields, {
    description: failureDescription(failure),
    teamId,
    title,
  });
  await fixDroppedFields(linear, fields, issue);
  return { identifier: issue.identifier, reused: false };
};
