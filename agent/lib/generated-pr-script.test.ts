import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, test } from "node:test";

const SCRIPT = resolve("scripts/generated-pr.sh");
const BRANCH = "bot/widget-guide";
const FILES = ["guide.ts", "cache.json"];
const REBASED = /committing on the latest main/u;
const KEPT_BASE = /keeps this job's base/u;
const NO_PUSH = /already has this output; no push/u;

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { force: true, recursive: true });
  }
});

// A bare origin, a seed clone that plays main and the pending bot PR, and a
// depth-1 checkout set up the way actions/checkout makes one.
const setup = () => {
  const root = mkdtempSync(join(tmpdir(), "generated-pr-"));
  roots.push(root);
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "gh"),
    '#!/usr/bin/env bash\n[[ "$*" == *POST* ]] && echo https://example.test/pull/1\nexit 0\n'
  );
  chmodSync(join(bin, "gh"), 0o755);
  const env = {
    ...process.env,
    GIT_AUTHOR_EMAIL: "t@example.test",
    GIT_AUTHOR_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.test",
    GIT_COMMITTER_NAME: "t",
    GITHUB_REPOSITORY: "o/r",
    GITHUB_REPOSITORY_OWNER: "o",
    PATH: `${bin}:${process.env.PATH}`,
  };
  const origin = join(root, "origin.git");
  const seed = join(root, "seed");
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", env }).trim();
  const write = (cwd: string, files: Record<string, string>) => {
    for (const [name, text] of Object.entries(files)) {
      writeFileSync(join(cwd, name), text);
    }
  };
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "init", "-q", "-b", "main", seed);
  git(seed, "remote", "add", "origin", origin);
  write(seed, { "cache.json": "c0\n", "guide.ts": "g0\n", "other.ts": "o0\n" });
  git(seed, "add", "-A");
  git(seed, "commit", "-qm", "main 0");
  git(seed, "push", "-q", "origin", "main");

  const commitMain = (files: Record<string, string>) => {
    git(seed, "checkout", "-q", "main");
    write(seed, files);
    git(seed, "commit", "-qam", "main");
    git(seed, "push", "-q", "origin", "main");
  };
  const pending = (text: string) => {
    git(seed, "checkout", "-q", "-B", BRANCH, "main");
    write(seed, { "cache.json": text, "guide.ts": text });
    git(seed, "commit", "-qam", "bot");
    git(seed, "push", "-q", "-f", "origin", BRANCH);
    git(seed, "checkout", "-q", "main");
  };
  const squashPending = () => {
    git(seed, "checkout", "-q", BRANCH, "--", ...FILES);
    git(seed, "commit", "-qm", "squash bot PR");
    git(seed, "push", "-q", "origin", "main");
  };
  const checkout = () => {
    const work = mkdtempSync(join(root, "run-"));
    git(work, "init", "-q");
    git(work, "remote", "add", "origin", origin);
    git(work, "fetch", "-q", "--depth=1", "origin", "main");
    git(work, "checkout", "-q", "-B", "main", "FETCH_HEAD");
    if (git(origin, "branch", "--list", BRANCH)) {
      git(
        work,
        "fetch",
        "-q",
        "--no-tags",
        "origin",
        `refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`
      );
    }
    return work;
  };
  const run = (work: string, ...args: string[]) =>
    execFileSync("bash", [SCRIPT, ...args], {
      cwd: work,
      encoding: "utf8",
      env,
    });
  const publish = (work: string, files: Record<string, string>) => {
    write(work, files);
    const body = join(root, "body.md");
    writeFileSync(body, "body\n");
    return run(work, "publish", BRANCH, "bot", "regen", body, ...FILES);
  };
  const bot = () => ({
    containsMain:
      git(origin, "merge-base", "main", BRANCH) ===
      git(origin, "rev-parse", "main"),
    guide: git(origin, "show", `${BRANCH}:guide.ts`),
    other: git(origin, "show", `${BRANCH}:other.ts`),
  });
  return {
    bot,
    checkout,
    commitMain,
    git,
    origin,
    pending,
    publish,
    run,
    squashPending,
  };
};

test("a bot PR merged while the run worked: the push goes on the latest main", () => {
  const repo = setup();
  repo.pending("g1\n");
  const work = repo.checkout();
  repo.squashPending();
  const out = repo.publish(work, { "cache.json": "c2\n", "guide.ts": "g2\n" });
  assert.match(out, REBASED);
  assert.deepEqual(repo.bot(), {
    containsMain: true,
    guide: "g2",
    other: "o0",
  });
});

test("an unrelated main commit while the run worked: the push goes on the latest main", () => {
  const repo = setup();
  const work = repo.checkout();
  repo.commitMain({ "other.ts": "o1\n" });
  repo.publish(work, { "cache.json": "c2\n", "guide.ts": "g2\n" });
  assert.deepEqual(repo.bot(), {
    containsMain: true,
    guide: "g2",
    other: "o1",
  });
});

test("main changed a generated file outside the bot branch: the run's base is kept, not reverted silently", () => {
  const repo = setup();
  const work = repo.checkout();
  repo.commitMain({ "guide.ts": "by hand\n" });
  const out = repo.publish(work, { "cache.json": "c2\n", "guide.ts": "g2\n" });
  assert.match(out, KEPT_BASE);
  assert.deepEqual(repo.bot(), {
    containsMain: false,
    guide: "g2",
    other: "o0",
  });
});

test("the latest main already holds the output: nothing is pushed", () => {
  const repo = setup();
  repo.pending("g1\n");
  const work = repo.checkout();
  repo.squashPending();
  const before = repo.git(repo.origin, "rev-parse", BRANCH);
  const out = repo.publish(work, { "cache.json": "g1\n", "guide.ts": "g1\n" });
  assert.match(out, NO_PUSH);
  assert.equal(repo.git(repo.origin, "rev-parse", BRANCH), before);
});

// Shaped like the real generated files: every line that names the commit.
const SOURCED: Record<string, (sha: string) => string> = {
  guide: (sha) =>
    `// Generated by scripts/widget-product-guide.ts from Acquisity ${sha.slice(0, 12)}. Do not edit by hand; rerun the script.\nbody\nDistilled from the Acquisity help center (apps/web/content/docs at ${sha.slice(0, 12)}). Each article heading carries its slug in braces.\n`,
  skill: (sha) =>
    `---\nname: x\n---\n\n<!-- Synced from Acquisity/Acquisity .agents/skills/linear-issue at ${sha}. Do not edit here. -->\nbody\n`,
  tools: (sha) =>
    `// Generated by scripts/widget-endpoint-tools.ts from Acquisity ${sha}. Do not edit by hand; rerun the script.\nimport type { EndpointManifest } from "./widget-endpoint-schema.js";\n\nexport const WIDGET_ENDPOINT_SOURCE =\n  "${sha}";\n\nexport const WIDGET_ENDPOINT_MANIFEST = {};\n`,
};

for (const [kind, render] of Object.entries(SOURCED)) {
  test(`the latest main differs from the ${kind} output only in its source commit: nothing is pushed`, () => {
    const repo = setup();
    const old = render("a".repeat(40));
    repo.pending(old);
    const work = repo.checkout();
    repo.squashPending();
    const before = repo.git(repo.origin, "rev-parse", BRANCH);
    const out = repo.publish(work, {
      "cache.json": old,
      "guide.ts": render("b".repeat(40)),
    });
    assert.match(out, NO_PUSH);
    assert.equal(repo.git(repo.origin, "rev-parse", BRANCH), before);
  });
}

test("a pending PR behind main with unchanged output is rebuilt on main", () => {
  const repo = setup();
  repo.pending("g1\n");
  repo.commitMain({ "other.ts": "o1\n" });
  const work = repo.checkout();
  assert.equal(repo.run(work, "contains-main", BRANCH).trim(), "no");
  repo.publish(work, { "cache.json": "g1\n", "guide.ts": "g1\n" });
  assert.deepEqual(repo.bot(), {
    containsMain: true,
    guide: "g1",
    other: "o1",
  });
});

test("contains-main reads the latest main, not only the one the run checked out", () => {
  const repo = setup();
  repo.pending("g1\n");
  const work = repo.checkout();
  assert.equal(repo.run(work, "contains-main", BRANCH).trim(), "yes");
  repo.commitMain({ "other.ts": "o1\n" });
  assert.equal(repo.run(work, "contains-main", BRANCH).trim(), "no");
});

test("contains-main says no for a pending branch behind main, and yes once rebuilt", () => {
  const repo = setup();
  repo.pending("g1\n");
  repo.commitMain({ "other.ts": "o1\n" });
  const work = repo.checkout();
  assert.equal(repo.run(work, "contains-main", BRANCH).trim(), "no");
  repo.publish(work, { "cache.json": "c2\n", "guide.ts": "g2\n" });
  assert.equal(
    repo.run(repo.checkout(), "contains-main", BRANCH).trim(),
    "yes"
  );
});

test("contains-main fails when the branch was never fetched", () => {
  const repo = setup();
  assert.throws(() =>
    repo.run(repo.checkout(), "contains-main", "bot/missing")
  );
});
