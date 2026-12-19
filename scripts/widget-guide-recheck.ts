// Prints the corrected pages whose Help Centre file changed since main's guide
// was distilled, for the widget-guide PR body (ENG-25144). Called by
// .github/workflows/widget-guide.yml before the guide is regenerated, so the
// committed guide's header still names main's commit:
//   tsx scripts/widget-guide-recheck.ts --repo <acquisity checkout> --ref <commit>
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { correctionsToRecheck } from "../agent/lib/widget-guide-corrections.js";

const { values } = parseArgs({
  options: { ref: { type: "string" }, repo: { type: "string" } },
});
if (!(values.repo && values.ref)) {
  throw new Error("Usage: --repo <acquisity checkout> --ref <commit>");
}

const mainSha = readFileSync("agent/lib/widget-product-guide.ts", "utf8").match(
  /content\/docs at ([0-9a-f]{12})\)/u
)?.[1];

try {
  const changed = execFileSync(
    "git",
    [
      "-C",
      values.repo,
      "diff",
      "--name-only",
      mainSha ?? "",
      values.ref,
      "--",
      "apps/web/content/docs",
    ],
    { encoding: "utf8", timeout: 60_000 }
  );
  console.log(correctionsToRecheck(changed.split("\n")).join(", ") || "none");
} catch {
  // Main's guide names a commit this checkout lacks, or has no header.
  console.log(
    `unknown, since main's guide commit ${mainSha ?? "(none)"} isn't in this checkout: re-check every correction whose page this PR regenerates`
  );
}
