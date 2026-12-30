import assert from "node:assert/strict";
import { test } from "node:test";
import type { LinearRequest } from "./generated-pr-ticket.js";
import {
  failedStep,
  failureComment,
  failureDescription,
  failuresByPage,
  failureTitle,
  fileOrCommentFailure,
  guideLogFailure,
  type WorkflowFailure,
} from "./workflow-failure-ticket.js";

const RUN = "https://github.com/Acquisity/Foreman/actions/runs/51551692572";
const BILLING = "workspace-settings/billing";
const NEVER_EXPIRE =
  "- Credits never expire: your balance carries forward every month.";
const RULE = String.raw`matches /\bnever expire\b/u`;

// The end of run 51551692572's rebuild log (stdout and stderr), cut short,
// with the refused= record its last try now logs.
const REFUSED_LOG = [
  "batch 13/17 crm/tasks-and-notes",
  "  out=2213 reasoning=1492 words=267",
  "  retry batch 14/17 workspace-settings/billing after Error: corrections refused: workspace-settings/billing matches /x/u",
  // Another batch's last try, running alongside, that the fatal error doesn't name.
  `refused=${JSON.stringify([{ lines: ["- Other."], rule: "matches /y/u", slug: "crm/calling-and-texting" }])}`,
  `refused=${JSON.stringify([{ lines: [NEVER_EXPIRE], rule: RULE, slug: BILLING }])}`,
  "  refused section workspace-settings/billing:",
  "### Billing & Credits {slug: workspace-settings/billing}",
  NEVER_EXPIRE,
  "/home/runner/work/Foreman/Foreman/agent/lib/widget-guide-cache.ts:161",
  "        throw new Error(`label: error`, { cause: error });",
  "              ^",
  "",
  String.raw`Error: batch 14/17 workspace-settings/billing: Error: corrections refused: workspace-settings/billing matches /\bnever expire\b/u`,
  "    at checkedGuideCall (/home/runner/work/Foreman/Foreman/agent/lib/widget-guide-cache.ts:161:15)",
  String.raw`  [cause]: Error: corrections refused: workspace-settings/billing matches /\bnever expire\b/u`,
].join("\n");

// The end of run 51680659931's log: a batch that failed on something other than a refusal.
const SLUG_LOG = [
  "  retry batch 3/11 ai-consultant/acquisity-agent/permissions after Error: corrections refused: ai-consultant/acquisity-agent/permissions matches /\\bKeep going if I['’]m busy\\b/iu",
  "batch 10/11 workspace-settings/faq/billing-subscriptions/is-there-a-limit-on-how-many-leads-i-can-upload-or-store",
  "Error: batch 3/11 ai-consultant/acquisity-agent/permissions: Error: Invalid product guide: unexpected slug: ai-consultant/acquisity-agent/permissions@cold_email_engine",
  "  [cause]: Error: Invalid product guide: unexpected slug: ai-consultant/acquisity-agent/permissions@cold_email_engine",
].join("\n");

const refusedFailure: WorkflowFailure = {
  commit: "0123456789abcdef0123",
  kind: "guide",
  runUrl: RUN,
  step: "regenerate the guide",
  ...guideLogFailure(REFUSED_LOG),
};

test("failedStep names the first failed step by its id", () => {
  assert.equal(
    failedStep(
      JSON.stringify({
        "list-corrections-whose-page-changed": {
          conclusion: "success",
          outcome: "success",
        },
        "regenerate-the-guide": { conclusion: "failure", outcome: "failure" },
      })
    ),
    "regenerate the guide"
  );
  assert.equal(failedStep("{}"), undefined);
});

test("a refused rebuild's log gives its page and only the refusals its error names", () => {
  assert.deepEqual(guideLogFailure(REFUSED_LOG), {
    error: String.raw`Error: batch 14/17 workspace-settings/billing: Error: corrections refused: workspace-settings/billing matches /\bnever expire\b/u`,
    page: BILLING,
    refusals: [{ lines: [NEVER_EXPIRE], rule: RULE, slug: BILLING }],
  });
});

test("a rebuild that failed on something else still names its batch's page and error", () => {
  assert.deepEqual(guideLogFailure(SLUG_LOG), {
    error:
      "Error: batch 3/11 ai-consultant/acquisity-agent/permissions: Error: Invalid product guide: unexpected slug: ai-consultant/acquisity-agent/permissions@cold_email_engine",
    page: "ai-consultant/acquisity-agent/permissions",
    refusals: [],
  });
});

test("each page's latest refusal record counts, so a stored batch's first-try refusal is quoted", () => {
  const log = [
    `refused=${JSON.stringify([{ lines: ["- Old."], rule: "matches /old/u", slug: BILLING }])}`,
    `refused=${JSON.stringify([{ lines: [NEVER_EXPIRE], rule: RULE, slug: BILLING }])}`,
    String.raw`Error: batch 14/17 crm/leads: Error: corrections refused: workspace-settings/billing matches /\bnever expire\b/u`,
  ].join("\n");
  const { page, refusals } = guideLogFailure(log);
  assert.equal(page, BILLING);
  assert.deepEqual(refusals, [
    { lines: [NEVER_EXPIRE], rule: RULE, slug: BILLING },
  ]);
});

test("a transport error names no page, since the batch's first page isn't at fault", () => {
  const failure = guideLogFailure(
    "Error: batch 7/14 workspace-settings/team: Error: CLI Proxy request timed out after 120000 ms"
  );
  assert.equal(failure.page, undefined);
  assert.equal(
    failureTitle({
      kind: "guide",
      runUrl: RUN,
      step: "regenerate the guide",
      ...failure,
    }),
    'The support widget guide stopped updating: its rebuild fails at the "regenerate the guide" step'
  );
});

test("the title names the page, or the step when there is no page", () => {
  assert.equal(
    failureTitle(refusedFailure),
    "The support widget guide stopped updating: its rebuild fails on the workspace-settings/billing page"
  );
  assert.equal(
    failureTitle({
      kind: "skill",
      refusals: [],
      runUrl: RUN,
      step: "sync the skill",
    }),
    'The linear-issue skill sync stopped: it fails at the "sync the skill" step'
  );
});

test("the description quotes each rule and the line it refused", () => {
  const description = failureDescription(refusedFailure);
  assert.ok(
    description.includes(
      `**What's happening:** [This run](<${RUN}>) from Acquisity [0123456789ab](<https://github.com/Acquisity/Acquisity/commit/0123456789abcdef0123>) failed at its "regenerate the guide" step: Foreman's correction rules refused a line on the workspace-settings/billing page on every try.`
    )
  );
  assert.ok(
    description.includes(`* ${BILLING}: \`${RULE}\`\n  * \`${NEVER_EXPIRE}\``)
  );
  const other = failureDescription({
    kind: "guide",
    runUrl: RUN,
    step: "regenerate the guide",
    ...guideLogFailure(SLUG_LOG),
  });
  assert.ok(
    other.includes(
      "with `Error: batch 3/11 ai-consultant/acquisity-agent/permissions: Error: Invalid product guide: unexpected slug: ai-consultant/acquisity-agent/permissions@cold_email_engine`."
    )
  );
});

// A rebuild that finished, then failed on a correction keeping a line its
// page dropped (ENG-26248), as Foreman#917 would have.
const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";
const FORCED = {
  check: "requireSummary.cannot /defaults?.*created after/imu",
  line: `- Changes to the "Cold email" defaults affect only campaigns created afterward. {${OPTIONS}}`,
  page: OPTIONS,
  sentence:
    "Existing campaigns keep their current setup until you open the campaign, go to its Settings tab, and save a new campaign-specific setup.",
};
const FORCED_LOG = [
  "regenerated=crm/people",
  `forced: ${OPTIONS}'s correction (...) keeps ...`,
  `forced=${JSON.stringify([FORCED])}`,
  "successful_calls=8 attempts=8",
].join("\n");

test("a correction keeping a dropped rule files a ticket to fix that correction, quoting its check and the page's dropped sentence", () => {
  const failure: WorkflowFailure = {
    commit: "bd054bdf6f0af1baff35",
    kind: "guide",
    runUrl: RUN,
    step: "fail on a correction keeping a dropped rule",
    ...guideLogFailure(FORCED_LOG),
  };
  assert.equal(failure.page, OPTIONS);
  assert.deepEqual(failure.forced, [FORCED]);
  assert.equal(
    failureTitle(failure),
    `The support widget guide keeps a rule its Help Centre page dropped: fix the ${OPTIONS} correction`
  );
  const description = failureDescription(failure);
  assert.ok(
    description.includes(
      `failed at its "fail on a correction keeping a dropped rule" step: the correction for the ${OPTIONS} page requires a fact its page no longer states`
    )
  );
  assert.ok(
    description.includes(
      `* ${OPTIONS}: \`${FORCED.check}\` keeps \`${FORCED.line}\`\n  * The page dropped: \`${FORCED.sentence}\``
    )
  );
  assert.ok(
    failureComment(failure).includes(`* ${OPTIONS}: \`${FORCED.check}\``)
  );
  assert.equal(guideLogFailure(REFUSED_LOG).forced, undefined);
});

test("forced rules on two pages file one ticket per page, each titled for its own correction", () => {
  const other = { ...FORCED, page: "crm/people" };
  const failures = failuresByPage({
    kind: "guide",
    runUrl: RUN,
    step: "fail on a correction keeping a dropped rule",
    ...guideLogFailure(
      `forced=${JSON.stringify([FORCED, other, { ...FORCED, line: "- Another." }])}`
    ),
  });
  assert.deepEqual(
    failures.map((failure) => [failureTitle(failure), failure.forced?.length]),
    [
      [
        `The support widget guide keeps a rule its Help Centre page dropped: fix the ${OPTIONS} correction`,
        2,
      ],
      [
        "The support widget guide keeps a rule its Help Centre page dropped: fix the crm/people correction",
        1,
      ],
    ]
  );
  assert.equal(failuresByPage(refusedFailure)[0], refusedFailure);
});

test("a refused line holding backticks keeps its code span whole", () => {
  const description = failureDescription({
    ...refusedFailure,
    refusals: [{ lines: ["- Click `Save`."], rule: RULE, slug: BILLING }],
  });
  assert.ok(description.includes("  * `` - Click `Save`. ``"));
});

const OPERATION = /\{(\w+)/u;

const fakeLinear = () => {
  const open: { id: string; identifier: string; title: string }[] = [];
  const created: Record<string, unknown>[] = [];
  const comments: { body: string; issueId: string }[] = [];
  const request = ((query: string, variables: Record<string, unknown>) => {
    const op = OPERATION.exec(query.slice(query.indexOf(")") + 1))?.[1] ?? "";
    const input = variables.input as Record<string, unknown> | undefined;
    if (op === "issues") {
      return Promise.resolve({
        issueLabels: {
          nodes: [
            { id: "label-fixy", name: "fixy", team: null },
            { id: "label-bug", name: "Bug", team: { id: "team-eng" } },
            { id: "label-bug-other", name: "Bug", team: { id: "team-other" } },
          ],
        },
        issues: {
          nodes: open.filter((issue) => issue.title === variables.title),
        },
        project: { lead: { id: "user-lead" } },
        teams: { nodes: [{ id: "team-eng" }] },
        users: { nodes: [{ id: "user-aaron" }] },
        workflowStates: { nodes: [{ id: "state-todo" }] },
      });
    }
    if (op === "issueCreate") {
      created.push({ ...input });
      const issue = {
        id: `id-${open.length + 1}`,
        identifier: `ENG-${900 + open.length}`,
        title: String(input?.title),
      };
      open.push(issue);
      return Promise.resolve({
        issueCreate: {
          issue: {
            ...issue,
            assignee: { id: input?.assigneeId },
            labels: {
              nodes: ((input?.labelIds ?? []) as string[]).map((id) => ({
                id,
              })),
            },
            priority: input?.priority,
            project: { id: input?.projectId },
            state: { id: input?.stateId },
          },
        },
      });
    }
    if (op === "commentCreate") {
      comments.push(input as { body: string; issueId: string });
      return Promise.resolve({ commentCreate: { success: true } });
    }
    return Promise.reject(new Error(`unexpected ${op}`));
  }) as LinearRequest;
  return { comments, created, request };
};

test("a first failure files a Bug ticket with fixy for the Foreman lead, and the same failure again comments on it", async () => {
  const linear = fakeLinear();
  assert.deepEqual(await fileOrCommentFailure(linear.request, refusedFailure), {
    identifier: "ENG-900",
    reused: false,
  });
  assert.equal(linear.created.length, 1);
  const { description, ...fields } = linear.created[0];
  assert.deepEqual(fields, {
    assigneeId: "user-lead",
    labelIds: ["label-bug", "label-fixy"],
    priority: 2,
    projectId: "81ad1d9c-7568-4479-9f9f-ee5fba106efc",
    stateId: "state-todo",
    teamId: "team-eng",
    title:
      "The support widget guide stopped updating: its rebuild fails on the workspace-settings/billing page",
  });
  assert.equal(description, failureDescription(refusedFailure));

  assert.deepEqual(await fileOrCommentFailure(linear.request, refusedFailure), {
    identifier: "ENG-900",
    reused: true,
  });
  assert.equal(linear.created.length, 1);
  assert.deepEqual(linear.comments, [
    { body: failureComment(refusedFailure), issueId: "id-1" },
  ]);
  assert.ok(
    linear.comments[0].body.startsWith(
      `Failed again. [This run](<${RUN}>) from Acquisity`
    )
  );
  assert.ok(linear.comments[0].body.includes(`  * \`${NEVER_EXPIRE}\``));
});

test("a failure on another page files its own ticket", async () => {
  const linear = fakeLinear();
  await fileOrCommentFailure(linear.request, refusedFailure);
  await fileOrCommentFailure(linear.request, {
    kind: "guide",
    runUrl: RUN,
    step: "regenerate the guide",
    ...guideLogFailure(SLUG_LOG),
  });
  assert.equal(linear.created.length, 2);
  assert.equal(linear.comments.length, 0);
});
