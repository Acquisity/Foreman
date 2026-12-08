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
export const fakeLinear = (labels = ["Capability Gap", "Docs Gap"]) => {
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
        };
        issues.push(issue);
        return { issueCreate: { issue } };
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
            })),
        },
        judged: {
          nodes: issues
            .filter(
              ({ closedDaysAgo, comments }) =>
                closedDaysAgo !== undefined &&
                closedDaysAgo <= 30 &&
                comments.some((c) => c.body.startsWith(String(variables.seen)))
            )
            .slice(0, 1)
            .map(({ identifier }) => ({ identifier })),
        },
        teams: { nodes: [{ id: "team-eng" }] },
      }),
      CapabilityGapLabel: () => {
        issueOf(variables.id)?.labels.push(String(variables.label));
        return { issueAddLabel: { success: true } };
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
