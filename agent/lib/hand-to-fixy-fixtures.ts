// The fake Linear the hand_to_fixy tests run against: one ticket, every call recorded in order.
import type { LinearCall } from "../tools/hand_to_fixy.js";

export const ISSUE_ID = "6f1d2c3b-aaaa-4bbb-8ccc-123456789abc";
export const TEAM_ID = "team-san";

export interface LabelRow {
  id: string;
  name: string;
  team: { id: string } | null;
}
// fixy is a workspace label in Linear; the lane labels are not created yet.
export const LABELS: LabelRow[] = [
  { id: "bug-workspace", name: "Bug", team: null },
  { id: "fixy-other", name: "fixy", team: { id: "team-eng" } },
  { id: "fixy-workspace", name: "fixy", team: null },
];

export interface Ticket {
  attachments: { title: string; url: string }[];
  comments: { body: string; id: string }[];
  description: string;
  knownIssueState: string | null;
  labels: { id: string; name: string }[];
  state: string;
  teamKey: string;
}

/** A fake Linear that records every call, in order, against one ticket. */
export const fakeLinear = (
  ticket: Partial<Ticket> = {},
  options: {
    hidden?: boolean;
    fail?: string;
    labelsRejected?: boolean;
    lookupFails?: boolean;
    teamLabels?: LabelRow[];
  } = {}
) => {
  const state: Ticket = {
    attachments: [],
    comments: [],
    description: "Step 2 sent nothing.",
    knownIssueState: "started",
    labels: [],
    state: "triage",
    teamKey: "SAN",
    ...ticket,
  };
  const calls: { name: string; variables: Record<string, unknown> }[] = [];
  const linear: LinearCall = async (_query, name, variables) => {
    calls.push({ name, variables });
    if (name === options.fail) {
      throw new Error("provider unavailable");
    }
    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one answer per Linear operation the tool sends.
    const reply = (() => {
      switch (name) {
        case "FixyHandoffIssue":
          return {
            issue: {
              attachments: { nodes: state.attachments },
              comments: {
                nodes: options.hidden ? [] : state.comments,
                pageInfo: { hasNextPage: options.hidden ?? false },
              },
              createdAt: "2026-11-01T18:02:40.000Z",
              description: state.description,
              id: ISSUE_ID,
              identifier: "SAN-145",
              labels: { nodes: state.labels },
              state: { type: state.state },
              team: { id: TEAM_ID, key: state.teamKey },
            },
          };
        case "FixyKnownIssue":
          return {
            issue: state.knownIssueState
              ? { parent: null, state: { type: state.knownIssueState } }
              : null,
          };
        case "FixyHandoffComment": {
          const found = state.comments.find((c) => c.id === variables.id);
          if (options.lookupFails) {
            throw Object.assign(
              new Error("Linear GraphQL failed with HTTP 500."),
              {
                body: null,
              }
            );
          }
          // Real Linear answers an unknown comment id with this error body.
          if (!found) {
            throw Object.assign(
              new Error("Linear GraphQL failed with HTTP 200."),
              {
                body: {
                  data: null,
                  errors: [{ message: "Entity not found: Comment" }],
                },
              }
            );
          }
          return { comment: found };
        }
        case "FixyHandoffCreate": {
          const created = variables.input as { body: string; id: string };
          if (state.comments.some((c) => c.id === created.id)) {
            throw new Error("id already exists");
          }
          state.comments.push({ body: created.body, id: created.id });
          return {
            commentCreate: { comment: { id: created.id }, success: true },
          };
        }
        case "FixyHandoffUpdate": {
          const comment = state.comments.find((c) => c.id === variables.id);
          if (!comment) {
            throw new Error("Entity not found");
          }
          comment.body = (variables.input as { body: string }).body;
          return { commentUpdate: { success: true } };
        }
        case "FixyLabels": {
          const names = variables.names as string[];
          return {
            issueLabels: {
              nodes: (options.teamLabels ?? LABELS).filter((l) =>
                names.includes(l.name)
              ),
            },
          };
        }
        case "FixyHandoffLabels": {
          const ids = (variables.input as { addedLabelIds: string[] })
            .addedLabelIds;
          if (options.labelsRejected) {
            return { issueUpdate: { success: false } };
          }
          for (const id of ids) {
            const label = (options.teamLabels ?? LABELS).find(
              (l) => l.id === id
            );
            state.labels.push({ id, name: label?.name ?? id });
          }
          return { issueUpdate: { success: true } };
        }
        default:
          throw new Error(`unexpected ${name}`);
      }
    })();
    return await Promise.resolve(reply as never);
  };
  return { calls, linear, names: () => calls.map((call) => call.name), state };
};
