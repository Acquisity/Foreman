// A fake Linear for the capability-gap filing tests.
export interface Call {
  name: string;
  variables: Record<string, unknown>;
}
interface FakeIssue {
  /** Days since the ticket was closed; open when unset. */
  closedDaysAgo?: number;
  comments: { body: string; id: string }[];
  description: string;
  id: string;
  identifier: string;
  labels: string[];
  links?: { title: string; url: string }[];
  project?: string;
}

// The shape eve's LinearApiError has (measured on real Linear, SAN-284).
const taken = () =>
  Object.assign(
    new Error("Linear GraphQL WidgetTicketComment failed with HTTP 200."),
    {
      body: {
        data: null,
        errors: [{ message: "conflict on insert of Comment" }],
      },
    }
  );

/**
 * A fake Linear holding one team, its labels, and the tickets and comments
 * written. A call named in `failing` throws once, after nothing was written.
 */
export const fakeLinear = (labels = ["Improvement"]) => {
  const calls: Call[] = [];
  const issues: FakeIssue[] = [];
  const failing = new Set<string>();
  const issueOf = (id: unknown) => issues.find((entry) => entry.id === id);
  const request = <T>(
    name: string,
    _query: string,
    variables: Record<string, unknown> = {}
  ): Promise<T> => {
    calls.push({ name, variables });
    if (failing.delete(name)) {
      return Promise.reject(new Error(`${name} timed out`));
    }
    const input = variables.input as Record<string, unknown> | undefined;
    const answers: Record<string, () => unknown> = {
      CapabilityGapCount: () => {
        const issue = issueOf(variables.id);
        if (issue) {
          issue.description = String(variables.description);
        }
        return { issueUpdate: { success: true } };
      },
      CapabilityGapCreate: () => {
        const issue: FakeIssue = {
          comments: [],
          description: String(input?.description),
          id: `issue-${issues.length + 1}`,
          identifier: `ENG-${issues.length + 1}`,
          labels: [...((input?.labelIds as string[] | undefined) ?? [])],
          links: [],
          project: input?.projectId as string | undefined,
        };
        issues.push(issue);
        return {
          issueCreate: {
            issue: {
              ...issue,
              assignee: { id: input?.assigneeId },
              labels: { nodes: issue.labels.map((id) => ({ id })) },
              priority: input?.priority,
              project: { id: input?.projectId },
              state: { id: input?.stateId },
            },
          },
        };
      },
      CapabilityGapDetails: () => {
        for (const issue of issues) {
          const comment = issue.comments.find((c) => c.id === variables.id);
          if (comment) {
            comment.body = String(variables.body);
          }
        }
        return { commentUpdate: { success: true } };
      },
      CapabilityGapFields: () => {
        const fix = variables.input as Record<string, unknown>;
        if (failing.delete("CapabilityGapFields:refused")) {
          return { issueUpdate: { issue: null, success: false } };
        }
        return {
          issueUpdate: {
            issue: {
              assignee: { id: "user-aaron" },
              labels: { nodes: [{ id: "label-Improvement" }] },
              priority: 4,
              project: {
                id: fix.projectId ?? "84ab288a-6a7b-4316-ab6f-f67809a40211",
              },
              state: { id: "state-todo" },
            },
            success: true,
          },
        };
      },
      CapabilityGapFill: () => {
        const issue = issueOf(variables.id);
        if (issue) {
          issue.project = String(
            (variables.input as { projectId: string }).projectId
          );
        }
        return { issueUpdate: { success: true } };
      },
      CapabilityGapFind: () => ({
        issueLabels: {
          nodes: labels.map((label) => ({ id: `label-${label}`, name: label })),
        },
        issues: {
          nodes: issues
            .filter((issue) => issue.closedDaysAgo === undefined)
            .slice(0, 1)
            .map((issue) => ({
              ...issue,
              comments: { nodes: [...issue.comments] },
              labels: { nodes: issue.labels.map((id) => ({ id })) },
              project: issue.project ? { id: issue.project } : null,
            })),
        },
        judged: {
          nodes: issues
            .filter(
              ({ closedDaysAgo, comments }) =>
                closedDaysAgo !== undefined &&
                closedDaysAgo <= 30 &&
                comments.some(
                  (c) =>
                    c.body.startsWith(String(variables.seen)) ||
                    c.body.startsWith(String(variables.seenLegacy))
                )
            )
            .slice(0, 1)
            .map(({ identifier }) => ({ identifier })),
        },
        teams: { nodes: [{ id: "team-eng" }] },
        users: { nodes: [{ id: "user-aaron" }] },
        workflowStates: { nodes: [{ id: "state-todo" }] },
      }),
      CapabilityGapLink: () => {
        const link = variables.input as {
          issueId: string;
          title: string;
          url: string;
        };
        const issue = issueOf(link.issueId);
        const url = String(link.url);
        if (issue) {
          issue.links = [
            ...(issue.links ?? []).filter((each) => each.url !== url),
            { title: String(link.title), url },
          ];
        }
        return { attachmentCreate: { success: true } };
      },
      WidgetTicketComment: () => {
        const issue = issueOf(input?.issueId);
        const id = String(input?.id);
        if (
          !issue ||
          issues.some((entry) => entry.comments.some((c) => c.id === id))
        ) {
          throw taken();
        }
        issue.comments.push({ body: String(input?.body), id });
        return { commentCreate: { success: true } };
      },
    };
    return Promise.resolve(answers[name]?.() as T);
  };
  return { calls, failing, issues, request };
};
