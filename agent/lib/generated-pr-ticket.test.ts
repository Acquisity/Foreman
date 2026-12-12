import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fileOrReuseTicket,
  type LinearRequest,
  linearRequest,
  ticketTitle,
} from "./generated-pr-ticket.js";

const PR = "https://github.com/Acquisity/Foreman/pull/274";
const OPERATION = /\{(\w+)/u;
const LABEL_UNCONFIRMED = /did not confirm issueAddLabel/u;
const NOT_FOUND = /Entity not found/u;
const CHORE_MISSING = /Chore label/u;

// Shaped like Linear's measured answers: attachmentsForURL, teams and issueLabels (fixy is workspace-wide).
const fakeLinear = (failLabelWrites = 0, dropLabelsOnCreate = false) => {
  let labelFailures = failLabelWrites;
  const issues: {
    id: string;
    identifier: string;
    state: { type: string };
    title: string;
    attachments: { title: string; url: string }[];
    labels: string[];
  }[] = [];
  const calls: string[] = [];
  const created: Record<string, unknown>[] = [];
  const request = ((query: string, variables: Record<string, unknown>) => {
    const op = OPERATION.exec(query.slice(query.indexOf(")") + 1))?.[1] ?? "";
    calls.push(op);
    const input = variables.input as Record<string, string> | undefined;
    if (op === "attachmentsForURL") {
      return Promise.resolve({
        attachmentsForURL: {
          nodes: issues.flatMap((issue) =>
            issue.attachments
              .filter((attachment) => attachment.url === variables.url)
              .map(({ title }) => ({
                issue: {
                  ...issue,
                  labels: { nodes: issue.labels.map((id) => ({ id })) },
                },
                title,
              }))
          ),
        },
        issueLabels: {
          nodes: [
            { id: "label-fixy", name: "fixy", team: null },
            { id: "label-chore", name: "Chore", team: { id: "team-eng" } },
          ],
        },
        teams: { nodes: [{ id: "team-eng" }] },
        users: { nodes: [{ id: "user-aaron" }] },
        workflowStates: { nodes: [{ id: "state-todo" }] },
      });
    }
    if (op === "issueCreate") {
      created.push({ ...input });
      const issue = {
        attachments: [] as { title: string; url: string }[],
        id: `id-${issues.length + 1}`,
        identifier: `ENG-${900 + issues.length}`,
        labels: [] as string[],
        state: { type: "triage" },
        title: input?.title ?? "",
      };
      issues.push(issue);
      return Promise.resolve({
        issueCreate: {
          issue: {
            ...issue,
            assignee: { id: input?.assigneeId },
            labels: {
              nodes: dropLabelsOnCreate
                ? []
                : ([] as string[])
                    .concat(input?.labelIds ?? [])
                    .map((id) => ({ id })),
            },
            priority: input?.priority,
            project: { id: input?.projectId },
            state: { id: input?.stateId },
          },
        },
      });
    }
    if (op === "issueUpdate") {
      const issue = issues.find((i) => i.id === variables.id);
      const fix = variables.input as { addedLabelIds?: string[] };
      issue?.labels.push(...(fix.addedLabelIds ?? []));
      return Promise.resolve({
        issueUpdate: {
          issue: {
            assignee: { id: "user-aaron" },
            labels: { nodes: (issue?.labels ?? []).map((id) => ({ id })) },
            priority: 3,
            project: { id: "84ab288a-6a7b-4316-ab6f-f67809a40211" },
            state: { id: "state-todo" },
          },
          success: true,
        },
      });
    }
    if (op === "attachmentCreate") {
      issues
        .find((i) => i.id === input?.issueId)
        ?.attachments.push({
          title: input?.title ?? "",
          url: input?.url ?? "",
        });
      return Promise.resolve({ attachmentCreate: { success: true } });
    }
    if (op === "issueAddLabel") {
      if (labelFailures > 0) {
        labelFailures -= 1;
        return Promise.resolve({ issueAddLabel: { success: false } });
      }
      issues
        .find((i) => i.id === variables.id)
        ?.labels.push(variables.label as string);
      return Promise.resolve({ issueAddLabel: { success: true } });
    }
    throw new Error(`unexpected ${op}`);
  }) as LinearRequest;
  return { calls, created, issues, request };
};

test("a new PR files one fixy ticket with the PR attached before the label starts Fixy", async () => {
  const linear = fakeLinear();
  const result = await fileOrReuseTicket(linear.request, "guide", PR);

  assert.deepEqual(result, {
    addedLabel: true,
    identifier: "ENG-900",
    reused: false,
  });
  assert.deepEqual(linear.calls, [
    "attachmentsForURL",
    "issueCreate",
    "attachmentCreate",
    "issueAddLabel",
  ]);
  assert.deepEqual(linear.issues[0]?.attachments, [
    { title: "Foreman#274", url: PR },
  ]);
  assert.deepEqual(linear.issues[0]?.labels, ["label-fixy"]);
  assert.equal(
    linear.issues[0]?.title,
    "Review and merge the generated widget guide PR (Foreman#274)"
  );
  const { description, ...fields } = linear.created[0] ?? {};
  assert.deepEqual(fields, {
    assigneeId: "user-aaron",
    labelIds: ["label-chore"],
    priority: 3,
    projectId: "84ab288a-6a7b-4316-ab6f-f67809a40211",
    stateId: "state-todo",
    teamId: "team-eng",
    title: "Review and merge the generated widget guide PR (Foreman#274)",
  });
  for (const section of [
    "**Now:**",
    "**After:**",
    "**Done when**",
    "**Example**",
  ]) {
    assert.ok(String(description).includes(section), section);
  }
});

test("the skill sync's ticket goes in the Fixy project", async () => {
  const linear = fakeLinear();
  await fileOrReuseTicket(linear.request, "skill", PR);
  assert.equal(
    linear.created[0]?.projectId,
    "741cd7c6-4152-4d57-afb3-76a07fc023cc"
  );
  assert.equal(
    linear.issues[0]?.title,
    "Review and merge the generated linear-issue skill PR (Foreman#274)"
  );
});

test("a ticket whose owner, Todo state or Chore label Linear can't find is not created", async () => {
  const calls: string[] = [];
  const request = ((query: string) => {
    calls.push(query);
    return Promise.resolve({
      attachmentsForURL: { nodes: [] },
      issueLabels: { nodes: [{ id: "label-fixy", name: "fixy", team: null }] },
      teams: { nodes: [{ id: "team-eng" }] },
      users: { nodes: [{ id: "user-aaron" }] },
      workflowStates: { nodes: [{ id: "state-todo" }] },
    });
  }) as LinearRequest;
  await assert.rejects(fileOrReuseTicket(request, "guide", PR), CHORE_MISSING);
  assert.equal(calls.length, 1);
});

test("a type label Linear drops is added back without taking fixy off", async () => {
  const linear = fakeLinear(0, true);
  await fileOrReuseTicket(linear.request, "guide", PR);
  assert.deepEqual(linear.calls, [
    "attachmentsForURL",
    "issueCreate",
    "attachmentCreate",
    "issueAddLabel",
    "issueUpdate",
  ]);
  assert.deepEqual(linear.issues[0]?.labels, ["label-fixy", "label-chore"]);
});

test("an updated PR reuses its open ticket, and a closed one gets a new ticket", async () => {
  const linear = fakeLinear();
  await fileOrReuseTicket(linear.request, "guide", PR);

  assert.deepEqual(await fileOrReuseTicket(linear.request, "guide", PR), {
    addedLabel: false,
    identifier: "ENG-900",
    reused: true,
  });
  assert.equal(linear.issues.length, 1);

  const [first] = linear.issues;
  if (first) {
    first.state.type = "completed";
  }
  assert.deepEqual(await fileOrReuseTicket(linear.request, "guide", PR), {
    addedLabel: true,
    identifier: "ENG-901",
    reused: false,
  });
});

test("an unrelated open ticket that links the PR is not reused (ENG-24309)", async () => {
  const linear = fakeLinear();
  await fileOrReuseTicket(linear.request, "guide", PR);
  const [review] = linear.issues;
  if (review) {
    review.state.type = "canceled";
  }
  linear.issues.push({
    attachments: [{ title: "Foreman#274 widget guide regeneration", url: PR }],
    id: "id-bug",
    identifier: "ENG-800",
    labels: [],
    state: { type: "started" },
    title: "The widget still says pre-warmed domains can't be forwarded",
  });

  assert.deepEqual(await fileOrReuseTicket(linear.request, "guide", PR), {
    addedLabel: true,
    identifier: "ENG-902",
    reused: false,
  });
  assert.deepEqual(linear.issues.find((i) => i.id === "id-bug")?.labels, []);

  const filed = linear.issues.at(-1);
  if (filed) {
    filed.title = "Widget guide review, retitled by a person";
    filed.state.type = "started";
  }
  assert.deepEqual(await fileOrReuseTicket(linear.request, "guide", PR), {
    addedLabel: false,
    identifier: "ENG-902",
    reused: true,
  });
});

test("a fixy label write that failed is retried on the reused ticket", async () => {
  const linear = fakeLinear(1);
  await assert.rejects(
    fileOrReuseTicket(linear.request, "guide", PR),
    LABEL_UNCONFIRMED
  );
  assert.deepEqual(linear.issues[0]?.labels, []);

  assert.deepEqual(await fileOrReuseTicket(linear.request, "guide", PR), {
    addedLabel: true,
    identifier: "ENG-900",
    reused: true,
  });
  assert.deepEqual(linear.issues[0]?.labels, ["label-fixy"]);
  assert.equal(linear.issues.length, 1);
});

test("a personal key is sent as is, an app token as Bearer, and GraphQL errors throw", async () => {
  const sent: string[] = [];
  const fakeFetch = ((_url: string, init: RequestInit) => {
    sent.push(new Headers(init.headers).get("Authorization") ?? "");
    const body =
      sent.length === 3
        ? { errors: [{ message: "Entity not found" }] }
        : { data: { viewer: { id: "v" } } };
    return Promise.resolve(Response.json(body));
  }) as typeof fetch;

  assert.deepEqual(
    await linearRequest("lin_api_personal", fakeFetch)("{viewer{id}}", {}),
    { viewer: { id: "v" } }
  );
  await linearRequest("lin_oauth_app", fakeFetch)("{viewer{id}}", {});
  await assert.rejects(
    linearRequest("lin_oauth_app", fakeFetch)("{viewer{id}}", {}),
    NOT_FOUND
  );
  assert.deepEqual(sent, [
    "lin_api_personal",
    "Bearer lin_oauth_app",
    "Bearer lin_oauth_app",
  ]);
});

test("only a Foreman PR URL is accepted", () => {
  assert.equal(
    ticketTitle("tools", "https://github.com/Acquisity/Foreman/pull/9"),
    "Review and merge the generated widget tools PR (Foreman#9)"
  );
  assert.throws(() =>
    ticketTitle("tools", "https://github.com/Acquisity/Acquisity/pull/9")
  );
});
