// Copies Acquisity's linear-issue skill into agent/skills/linear-issue
// (ENG-23747), with no model. Called by .github/workflows/linear-issue-skill.yml
// and by hand:
//   tsx scripts/sync-linear-issue-skill.ts --source <Acquisity checkout> [--check]
// A file whose text matches the copy here apart from the source commit is
// kept as it is, so a new Acquisity commit alone changes nothing. --check
// writes nothing and exits 1 when the copy here is behind.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import {
  renderSkillFile,
  SKILL_SOURCE,
  SKILL_TARGET,
  sameContent,
} from "../agent/lib/linear-issue-skill.js";

const { values } = parseArgs({
  options: {
    check: { type: "boolean" },
    source: { type: "string" },
  },
});
if (!values.source) {
  throw new Error("Usage: --source <Acquisity checkout> [--check]");
}
const commit = execFileSync("git", ["-C", values.source, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();

const files = (root: string): string[] =>
  existsSync(root)
    ? readdirSync(root, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => relative(root, join(entry.parentPath, entry.name)))
        .sort()
    : [];

const sourceRoot = join(values.source, SKILL_SOURCE);
const wanted = files(sourceRoot);
if (!wanted.includes("SKILL.md")) {
  throw new Error(`${sourceRoot} has no SKILL.md`);
}
const changed: string[] = [];
for (const path of wanted) {
  const target = join(SKILL_TARGET, path);
  const rendered = renderSkillFile(
    path,
    readFileSync(join(sourceRoot, path), "utf8"),
    commit
  );
  const previous = existsSync(target) ? readFileSync(target, "utf8") : null;
  if (previous !== null && sameContent(previous, rendered)) {
    continue;
  }
  changed.push(path);
  if (!values.check) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, rendered);
  }
}
for (const path of files(SKILL_TARGET).filter((p) => !wanted.includes(p))) {
  changed.push(path);
  if (!values.check) {
    rmSync(join(SKILL_TARGET, path));
  }
}
console.log(
  changed.length
    ? `${values.check ? "out of date" : "synced"} from Acquisity ${commit}: ${changed.join(", ")}`
    : `up to date with Acquisity ${commit}`
);
if (values.check && changed.length) {
  process.exitCode = 1;
}
