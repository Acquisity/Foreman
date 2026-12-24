// Files a fixy ticket when a generator workflow fails, or comments on the open one for the same page or step
// (ENG-25712). A failed run used to fail silently in GitHub Actions: the guide stayed on its last good build and
// nobody heard until someone read the Actions log by hand, five times in December 2026.
// The ticket follows the linear-issue skill's Bug template: Todo, the Foreman project's lead, Bug and fixy, and a
// priority in the create call, then read back.
import type { LinearRequest } from "./generated-pr-ticket.js";
import {
  FIX_FIELDS,
  type FixResult,
  fieldNames,
  fieldsToFix,
  type IssueFields,
  SAVED_FIELDS,
  type SavedFields,
  stillWrong,
} from "./linear-issue-fields.js";
import { SUPPORT_OWNER } from "./owner-map.js";
import type { PageRefusal } from "./widget-guide-corrections.js";

const TEAM_KEY = "ENG";
const FIXY_LABEL = "fixy";
const TYPE_LABEL = "Bug";
/** The Foreman project, whose code the fix goes in; Aaron leads it. */
const FOREMAN_PROJECT_ID = "81ad1d9c-7568-4479-9f9f-ee5fba106efc";
const HIGH_PRIORITY = 2;
const MEDIUM_PRIORITY = 3;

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
  kind: FailingWorkflow;
  /** The guide page the run failed on. */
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
const BATCH_PAGE = /^Error: batch \d+\/\d+ (\S+):/u;
const REFUSED_LINE = /^refused=(.+)$/gmu;
const ERROR_LIMIT = 2000;

/**
 * What a guide rebuild's log (stdout and stderr) says it failed on: the first
 * error line, the page of the batch that threw, and the refusals the
 * generator logged for the pages that error names (`refused=` lines from
 * refuseBatch's last try). Refusals from other batches that ran alongside are
 * left out.
 */
export const guideLogFailure = (
  log: string
): Pick<WorkflowFailure, "error" | "page" | "refusals"> => {
  const error = ERROR_LINE.exec(log)?.[0].slice(0, ERROR_LIMIT);
  const refusals = [...log.matchAll(REFUSED_LINE)]
    .flatMap(([, json]) => JSON.parse(json) as PageRefusal[])
    .filter((refusal) => error?.includes(`${refusal.slug} `));
  const pages = [...new Set(refusals.map((refusal) => refusal.slug))];
  const page =
    pages.join(" and ") || (error && BATCH_PAGE.exec(error)?.[1]) || undefined;
  return { error, page, refusals };
};

/** The title, which is also how a later failure finds the open ticket for the same page or step. */
export const failureTitle = ({ kind, page, step }: WorkflowFailure): string => {
  const { stopped, subject } = FAILING_WORKFLOWS[kind];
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

const happening = (failure: WorkflowFailure) => {
  const { refusals, error } = failure;
  if (refusals.length) {
    return `${run(failure)}: Foreman's correction rules refused ${refusals.length === 1 ? "a line" : "lines"} on the ${failure.page} page on every try.`;
  }
  return `${run(failure)}${error ? `, with ${code(error)}` : ""}.`;
};

export const failureDescription = (failure: WorkflowFailure): string => {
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
  const label = (name: string) =>
    found.issueLabels.nodes.find(
      (node) => node.name === name && (!node.team || node.team.id === teamId)
    )?.id;
  const fixyId = label(FIXY_LABEL);
  const bugId = label(TYPE_LABEL);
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
  const created = await linear<{
    issueCreate: {
      issue: ({ id: string; identifier: string } & SavedFields) | null;
    };
  }>(
    `mutation($input:IssueCreateInput!){issueCreate(input:$input){issue{id identifier ${SAVED_FIELDS}}}}`,
    {
      input: {
        ...fields,
        description: failureDescription(failure),
        teamId,
        title,
      },
    }
  );
  const { issue } = created.issueCreate;
  if (!issue) {
    throw new Error("Linear did not confirm issueCreate");
  }
  const fix = fieldsToFix(fields, issue);
  const missing =
    fix &&
    stillWrong(
      fields,
      fix,
      await linear<FixResult>(FIX_FIELDS, { id: issue.id, input: fix })
    );
  if (missing) {
    throw new Error(
      `${issue.identifier} was saved without its ${fieldNames(missing)}; set them in Linear`
    );
  }
  return { identifier: issue.identifier, reused: false };
};
