import assert from "node:assert/strict";
import { test } from "node:test";
import {
  confirmedIssue,
  formatCustomerReport,
} from "./linear-ticket-report.js";

test("ticket confirmation reads Linear's created issue and its link", () => {
  const issue = {
    id: "0658fba6-7c02-45cd-88e0-03dce9045a3a",
    identifier: "ENG-13902",
    url: "https://linear.app/acquisity/issue/ENG-13902/customer-report",
  };
  assert.deepEqual(
    confirmedIssue({
      content: [{ text: JSON.stringify(issue), type: "text" }],
    }),
    { identifier: "ENG-13902", url: issue.url }
  );
  assert.deepEqual(confirmedIssue({ structuredContent: { issue } }), {
    identifier: "ENG-13902",
    url: issue.url,
  });
  // No link back: the issue's own link is built from its identifier.
  assert.deepEqual(
    confirmedIssue({
      structuredContent: { id: issue.id, identifier: "ENG-13902" },
    }),
    {
      identifier: "ENG-13902",
      url: "https://linear.app/acquisity/issue/ENG-13902",
    }
  );
  assert.throws(() => confirmedIssue({ nested: { issue } }));
  assert.throws(() =>
    confirmedIssue({ structuredContent: { id: issue.id, url: issue.url } })
  );
  assert.throws(() =>
    confirmedIssue({
      structuredContent: {
        ...issue,
        url: "https://linear.app/acquisity/issue/ENG-13903/other",
      },
    })
  );
});

test("a customer report is the plain Markdown body, never wrapped in a code block, with tags kept literal and quotes kept", () => {
  assert.equal(
    formatCustomerReport(
      "## What the customer wants\n\nCancel before renewal. <img src=x>\n\n> Their words\n"
    ),
    "## What the customer wants\n\nCancel before renewal. &lt;img src=x>\n\n> Their words"
  );
});

test("text in a customer report cannot open a code block, so an unclosed fence never swallows the scope block after it", () => {
  assert.equal(
    formatCustomerReport(
      "Try this:\n```\nsteps\n~~~ and `code`\n\n    indented log line \\` here"
    ),
    "Try this:\n\\`\\`\\`\nsteps\n\\~\\~\\~ and \\`code\\`\n\nindented log line \\\\\\` here"
  );
});
