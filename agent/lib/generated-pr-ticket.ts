// Files the Fixy ticket for a PR a generator workflow opened (ENG-20297). Fixy reviews and merges those PRs; the
// `fixy` label is what starts its run, so it is added last, after the PR is attached for the run to find.
// The ticket follows the linear-issue skill (ENG-23747): Todo, Aaron, Medium, Chore and a project in the create call.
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
import { WIDGET_FEEDBACK_PROJECT_ID } from "./widget-support-report.js";

const LINEAR_URL = "https://api.linear.app/graphql";
const LINEAR_TIMEOUT_MS = 20_000;
export const TEAM_KEY = "ENG";
export const FIXY_LABEL = "fixy";
/** The guide's type label for this upkeep work (ENG-23747). */
const TYPE_LABEL = "Chore";
/** The Fixy McFixerson project, where the skill sync's review ticket goes. */
const FIXY_PROJECT_ID = "741cd7c6-4152-4d57-afb3-76a07fc023cc";
export const MEDIUM_PRIORITY = 3;
const PR_URL =
  /^https:\/\/github\.com\/Acquisity\/Foreman\/pull\/(?<number>\d{1,7})$/u;

export const GENERATED_PR_KINDS = {
  guide: {
    name: "widget guide",
    project: WIDGET_FEEDBACK_PROJECT_ID,
    review:
      "check its whole guide change against the Help Centre docs at the Acquisity commit its guide header names, and its body lists no hard errors",
    source: "the Help Centre docs",
  },
  skill: {
    name: "linear-issue skill",
    project: FIXY_PROJECT_ID,
    review:
      "the diff changes only agent/skills/linear-issue, and each file matches Acquisity's skill at the commit its header names",
    source: "Acquisity's linear-issue skill",
  },
  tools: {
    name: "widget tools",
    project: WIDGET_FEEDBACK_PROJECT_ID,
    review:
      "CI passes, and nothing is removed or renamed unless the manifest adds it as a new endpoint version",
    source: "Acquisity's support endpoint manifest",
  },
} as const;

export type GeneratedPrKind = keyof typeof GENERATED_PR_KINDS;

export type LinearRequest = <T>(
  query: string,
  variables: Record<string, unknown>
) => Promise<T>;

interface OpenTicket {
  id: string;
  identifier: string;
  labels: { nodes: { id: string }[] };
  state: { type: string };
  title: string;
}

const prNumber = (url: string): string => {
  const number = PR_URL.exec(url)?.groups?.number;
  if (!number) {
    throw new Error("The PR URL must be an Acquisity/Foreman pull request");
  }
  return number;
};

export const ticketTitle = (kind: GeneratedPrKind, url: string): string =>
  `Review and merge the generated ${GENERATED_PR_KINDS[kind].name} PR (Foreman#${prNumber(url)})`;

export const ticketDescription = (
  kind: GeneratedPrKind,
  url: string
): string => {
  const { name, review, source } = GENERATED_PR_KINDS[kind];
  const pr = `[Foreman#${prNumber(url)}](<${url}>)`;
  return [
    `**Background:** ${source} changed, so its generator opened ${pr}, a ${name} PR. Its body names the Acquisity commit it came from. Later updates to the same PR land on this ticket while it is open.`,
    "**What we want:** The PR is reviewed and merged, or closed with a comment saying why.",
    `**Why:** Until it merges, Foreman works from the ${name} made before ${source} changed.`,
    [
      "**How it should work:**",
      `### ${pr} — Review passes: ${review}. The review-bot loop has cleared on its latest commit.`,
      "### The generated files — Nobody edits them by hand. A wrong line is fixed at its source, and the next run regenerates the PR.",
    ].join("\n\n"),
  ].join("\n\n");
};

const CLOSED_STATES = new Set(["completed", "canceled"]);

const write = async (
  linear: LinearRequest,
  field: string,
  query: string,
  variables: Record<string, unknown>
): Promise<void> => {
  const result = await linear<Record<string, { success: boolean }>>(
    query,
    variables
  );
  if (!result[field]?.success) {
    throw new Error(`Linear did not confirm ${field}`);
  }
};

const addFixyLabel = (linear: LinearRequest, id: string, labelId: string) =>
  write(
    linear,
    "issueAddLabel",
    "mutation($id:String!,$label:String!){issueAddLabel(id:$id,labelId:$label){success}}",
    { id, label: labelId }
  );

type LabelNodes = {
  id: string;
  name: string;
  team: { id: string } | null;
}[];

/** The label's id for the team, a workspace-wide label included. */
export const teamLabel = (
  labels: LabelNodes,
  name: string,
  teamId: string | undefined
): string | undefined =>
  labels.find(
    (node) => node.name === name && (!node.team || node.team.id === teamId)
  )?.id;

type CreatedIssue = { id: string; identifier: string } & SavedFields;

/** Creates the issue with the guide's fields in the create call. */
export const createIssue = async (
  linear: LinearRequest,
  fields: IssueFields,
  input: { description: string; teamId: string; title: string }
): Promise<CreatedIssue> => {
  const created = await linear<{ issueCreate: { issue: CreatedIssue | null } }>(
    `mutation($input:IssueCreateInput!){issueCreate(input:$input){issue{id identifier ${SAVED_FIELDS}}}}`,
    { input: { ...fields, ...input } }
  );
  const { issue } = created.issueCreate;
  if (!issue) {
    throw new Error("Linear did not confirm issueCreate");
  }
  return issue;
};

/** Read back as the guide asks: a field Linear dropped is written again, and one still missing throws. */
export const fixDroppedFields = async (
  linear: LinearRequest,
  fields: IssueFields,
  issue: CreatedIssue
): Promise<void> => {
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
};

// The ticket is found by the PR attachment and its review title, so a ticket a person moved or relabelled is still
// reused, and a retitled one isn't. A reused ticket without `fixy` gets it, so a label write that failed after the
// attachment is retried by the next run.
export const fileOrReuseTicket = async (
  linear: LinearRequest,
  kind: GeneratedPrKind,
  url: string
): Promise<{ identifier: string; reused: boolean; addedLabel: boolean }> => {
  const title = ticketTitle(kind, url);
  const found = await linear<{
    attachmentsForURL: { nodes: { issue: OpenTicket | null }[] };
    teams: { nodes: { id: string }[] };
    issueLabels: { nodes: LabelNodes };
    users: { nodes: { id: string }[] };
    workflowStates: { nodes: { id: string }[] };
  }>(
    'query($url:String!,$team:String!,$labels:[String!]!,$owner:String!){attachmentsForURL(url:$url){nodes{issue{id identifier title state{type} labels{nodes{id}}}}} teams(filter:{key:{eq:$team}}){nodes{id}} issueLabels(filter:{name:{in:$labels}}){nodes{id name team{id}}} users(filter:{name:{eq:$owner}}){nodes{id}} workflowStates(filter:{team:{key:{eq:$team}},name:{eq:"Todo"}}){nodes{id}}}',
    {
      labels: [FIXY_LABEL, TYPE_LABEL],
      owner: SUPPORT_OWNER,
      team: TEAM_KEY,
      url,
    }
  );
  const teamId = found.teams.nodes[0]?.id;
  const label = (name: string) =>
    teamLabel(found.issueLabels.nodes, name, teamId);
  const labelId = label(FIXY_LABEL);
  if (!(teamId && labelId)) {
    throw new Error(
      `Linear has no ${TEAM_KEY} team or no ${FIXY_LABEL} label for it`
    );
  }
  const assigneeId = found.users.nodes[0]?.id;
  const stateId = found.workflowStates.nodes[0]?.id;
  const typeLabelId = label(TYPE_LABEL);

  // Only the review ticket: another ticket can link the PR too, and taking a
  // Blocked bug ticket for it left Foreman#518 with no review (ENG-23810).
  const open = found.attachmentsForURL.nodes
    .map((node) => node.issue)
    .find(
      (ticket) =>
        ticket?.title === title && !CLOSED_STATES.has(ticket.state.type)
    );
  if (open) {
    const addedLabel = !open.labels.nodes.some((node) => node.id === labelId);
    if (addedLabel) {
      await addFixyLabel(linear, open.id, labelId);
    }
    return { addedLabel, identifier: open.identifier, reused: true };
  }

  if (!(assigneeId && stateId && typeLabelId)) {
    throw new Error(
      `Linear has no ${SUPPORT_OWNER}, Todo state or ${TYPE_LABEL} label for ${TEAM_KEY}`
    );
  }

  const fields: IssueFields = {
    assigneeId,
    labelIds: [typeLabelId],
    priority: MEDIUM_PRIORITY,
    projectId: GENERATED_PR_KINDS[kind].project,
    stateId,
  };
  const issue = await createIssue(linear, fields, {
    description: ticketDescription(kind, url),
    teamId,
    title,
  });
  await write(
    linear,
    "attachmentCreate",
    "mutation($input:AttachmentCreateInput!){attachmentCreate(input:$input){success}}",
    {
      input: {
        issueId: issue.id,
        title: `Foreman#${prNumber(url)}`,
        url,
      },
    }
  );
  await addFixyLabel(linear, issue.id, labelId);
  // After the PR is attached, so a failure here can't lead a retry to a second ticket.
  await fixDroppedFields(linear, fields, issue);
  return { addedLabel: true, identifier: issue.identifier, reused: false };
};

// A personal API key goes in the header as is; an OAuth or app token needs Bearer.
export const linearRequest =
  (key: string, fetchImpl: typeof fetch = fetch): LinearRequest =>
  async <T>(query: string, variables: Record<string, unknown>) => {
    const response = await fetchImpl(LINEAR_URL, {
      body: JSON.stringify({ query, variables }),
      headers: {
        Authorization: key.startsWith("lin_api_") ? key : `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      method: "POST",
      signal: AbortSignal.timeout(LINEAR_TIMEOUT_MS),
    });
    const body = (await response.json()) as {
      data?: T;
      errors?: { message: string }[];
    };
    if (!response.ok || body.errors?.length || !body.data) {
      throw new Error(
        `Linear refused the request (${response.status}): ${body.errors?.map((e) => e.message).join("; ") ?? "no data"}`
      );
    }
    return body.data;
  };
