// Files or updates the fixy ticket for a failed generator workflow run (ENG-25712). Called by the `if: failure()`
// step of .github/workflows/widget-guide.yml, linear-issue-skill.yml and widget-tools.yml:
//   LINEAR_API_KEY=... tsx scripts/workflow-failure-ticket.ts --kind guide|skill|tools --steps '<toJSON(steps)>'
//     --run <run URL> [--commit <Acquisity SHA>] [--log <guide log>] [--dry-run]
// A log with forced rules files or comments on one ticket per page they name (ENG-26248).
// --dry-run prints the ticket instead of writing it, and needs no key.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { linearRequest } from "../agent/lib/generated-pr-ticket.js";
import {
  FAILING_WORKFLOWS,
  type FailingWorkflow,
  failedStep,
  failureDescription,
  failuresByPage,
  failureTitle,
  fileOrCommentFailure,
  guideLogFailure,
  type WorkflowFailure,
} from "../agent/lib/workflow-failure-ticket.js";

const { values } = parseArgs({
  options: {
    commit: { type: "string" },
    "dry-run": { type: "boolean" },
    kind: { type: "string" },
    log: { type: "string" },
    run: { type: "string" },
    steps: { type: "string" },
  },
});
if (
  !(
    values.kind &&
    Object.hasOwn(FAILING_WORKFLOWS, values.kind) &&
    values.run &&
    values.steps
  )
) {
  throw new Error(
    "Usage: --kind guide|skill|tools --steps <json> --run <run URL> [--commit <sha>] [--log <file>] [--dry-run]"
  );
}
const failure: WorkflowFailure = {
  commit: values.commit || undefined,
  kind: values.kind as FailingWorkflow,
  refusals: [],
  runUrl: values.run,
  step: failedStep(values.steps) ?? "setup",
  // The workflow passes the guide rebuild's log only when that step or the forced-rule step failed.
  ...(values.log ? guideLogFailure(readFileSync(values.log, "utf8")) : {}),
};

const failures = failuresByPage(failure);
if (values["dry-run"]) {
  for (const one of failures) {
    console.log(`${failureTitle(one)}\n\n${failureDescription(one)}`);
  }
} else {
  const key = process.env.LINEAR_API_KEY;
  if (!key) {
    throw new Error("LINEAR_API_KEY is not set");
  }
  const filed = await Promise.all(
    failures.map((one) => fileOrCommentFailure(linearRequest(key), one))
  );
  failures.forEach((one, i) => {
    console.log(
      `${filed[i].reused ? "Commented on" : "Filed"} ${filed[i].identifier}: ${failureTitle(one)}`
    );
  });
}
