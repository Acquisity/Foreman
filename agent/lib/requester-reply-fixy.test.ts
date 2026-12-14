import assert from "node:assert/strict";
import { test } from "node:test";
import { replyToRequester, type ThreadComment } from "./requester-reply.js";

const FOREMAN = "foreman";
const slackAnchor: ThreadComment = {
  body: "Slack thread connected in [#acquisity-refunds-request](https://x.slack.com/archives/C1/p1)",
  createdAt: "2026-12-10T15:08:52Z",
  id: "slack",
  parentId: null,
  userId: "aaron",
};
const inboxAnchor: ThreadComment = {
  body: "Support conversation connected in [Acquisity](https://app.acquisity.ai/inbox/1)",
  createdAt: "2026-12-10T15:08:53Z",
  id: "inbox",
  parentId: null,
  userId: "aaron",
};
const inboxNote: ThreadComment = {
  body: "**Sam** added a note in the support inbox:\n\nwhat did we tell them?",
  createdAt: "2026-12-10T15:20:00Z",
  id: "n1",
  parentId: "inbox",
  userId: "aaron",
};

/** Linear as replyToRequester reads it: each issue id names its state and comments. */
const mockLinear = (
  issues: Record<
    string,
    { comments: ThreadComment[]; state: { name: string; type: string } }
  >
) => {
  const posted: { body: string; issue: string; parentId: string }[] = [];
  const fetch = (_url: unknown, init?: RequestInit) => {
    const { query, variables } = JSON.parse(String(init?.body));
    if (query.includes("mutation RequesterReply")) {
      posted.push({
        body: variables.input.body,
        issue: variables.input.issueId,
        parentId: variables.input.parentId,
      });
      const comment = { id: "created", url: "https://linear.app/comment" };
      return Promise.resolve(
        Response.json({ data: { commentCreate: { comment, success: true } } })
      );
    }
    const issue = issues[variables.id];
    if (query.includes("IssueComments")) {
      const nodes = issue?.comments.map((c) => ({
        ...c,
        parent: c.parentId ? { id: c.parentId } : null,
        user: { id: c.userId, name: "Tester" },
      }));
      const pageInfo = { endCursor: null, hasNextPage: false };
      return Promise.resolve(
        Response.json({ data: { issue: { comments: { nodes, pageInfo } } } })
      );
    }
    return Promise.resolve(
      Response.json({
        data: {
          issue: {
            id: variables.id,
            identifier: variables.id,
            labels: { nodes: [{ name: "fixy" }] },
            project: null,
            state: issue?.state,
          },
          viewer: { displayName: "foreman", id: FOREMAN, url: "u" },
        },
      })
    );
  };
  return { fetch, posted };
};

test("ENG-24459: posts nothing in the Slack thread while Fixy works the ticket, and answers once Fixy's part is over", async (t) => {
  const slack = (state: { name: string; type: string }) => ({
    comments: [slackAnchor],
    state,
  });
  const linear = mockLinear({
    "ENG-1": slack({ name: "Todo", type: "unstarted" }),
    "ENG-2": slack({ name: "In Progress", type: "started" }),
    "ENG-3": slack({ name: "Duplicate", type: "canceled" }),
    "ENG-4": slack({ name: "Done", type: "completed" }),
  });
  t.mock.method(globalThis, "fetch", linear.fetch);
  const message = "A person needs to make this decision.";
  const open = ["ENG-1", "ENG-2", "ENG-3"];
  const refused = await Promise.all(
    open.map((issue) => replyToRequester(issue, message, "test-token"))
  );
  assert.deepEqual(
    refused,
    open.map(() => ({
      outcome: "fixy",
      posted: false,
      reason:
        "Fixy is working this ticket and answers the requester in the Slack thread itself. Post nothing to the requester: no Slack reply, no ticket comment. End the session with one short line.",
    }))
  );
  assert.deepEqual(linear.posted, []);
  assert.equal(
    (await replyToRequester("ENG-4", message, "test-token")).posted,
    true,
    "once Fixy's part is over, Foreman answers"
  );
  assert.deepEqual(linear.posted, [
    { body: message, issue: "ENG-4", parentId: "slack" },
  ]);
});

test("ENG-24459: a support inbox note on a ticket Fixy works still gets Foreman's answer", async (t) => {
  const linear = mockLinear({
    "ENG-5": {
      comments: [slackAnchor, inboxAnchor, inboxNote],
      state: { name: "In Progress", type: "started" },
    },
  });
  t.mock.method(globalThis, "fetch", linear.fetch);
  const result = await replyToRequester(
    "ENG-5",
    "We told them it's fixed.",
    "test-token"
  );
  assert.equal(result.posted, true);
  assert.deepEqual(linear.posted, [
    { body: "We told them it's fixed.", issue: "ENG-5", parentId: "inbox" },
  ]);
});
