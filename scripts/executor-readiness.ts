import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
  missingTools,
  toolsByApp,
  unboundOperations,
} from "../agent/lib/executor/catalog-check.js";
import {
  appToolNames,
  inventorySchema,
  readApi,
} from "../agent/lib/executor/metadata.js";
import { REQUIRED_HELPER_OPERATIONS } from "../agent/lib/executor/operations.js";
import {
  LINEAR_OPERATIONS,
  type LinearOperation,
} from "../agent/lib/linear-operations.js";

const root = new URL("../.github/executor/", import.meta.url);
const flagged = ["widget", "support"].find((flag) =>
  process.argv.includes(`--${flag}`)
);
const manifestSchema = z.object({
  toolkit: z.object({
    missing: z.record(z.string(), z.array(z.string())),
    paths: z.array(z.string()),
    slug: z.string(),
  }),
});
const readManifest = async (prefix: string) =>
  manifestSchema.parse(
    JSON.parse(
      await readFile(new URL(`${prefix}toolkit-manifest.json`, root), "utf8")
    )
  );
// The widget runs on the support toolkit (WIDGET_TOOLKIT), so that is the one
// audited; the widget's own catalog only has to be selected inside it.
const audited = flagged === "widget" ? "support" : flagged;
const manifest = await readManifest(audited ? `${audited}-` : "");
const bindings = z
  .record(z.string(), z.object({ path: z.string() }))
  .parse(
    JSON.parse(await readFile(new URL("operation-bindings.json", root), "utf8"))
  );
let failures = 0;
const widget = flagged === "widget" ? await readManifest("widget-") : null;
for (const [provider, missing] of Object.entries(
  widget?.toolkit.missing ?? {}
)) {
  if (missing.length) {
    console.log(
      `MISSING ${widget?.toolkit.slug} widget catalog: ${provider} (${missing.length} coverage gaps)`
    );
    failures += 1;
  }
}
for (const path of widget?.toolkit.paths ?? []) {
  if (!manifest.toolkit.paths.includes(path)) {
    console.log(
      `MISSING widget operation in ${manifest.toolkit.slug}: ${path}`
    );
    failures += 1;
  }
}
// The widget lane calls only the help-center search and Linear reads through
// typed helpers; the root lane calls every helper.
const WIDGET_HELPER_OPERATIONS = REQUIRED_HELPER_OPERATIONS.filter(
  (operation) =>
    operation === "help.search" ||
    (operation.startsWith("linear.") &&
      !LINEAR_OPERATIONS[
        operation.slice("linear.".length) as LinearOperation
      ].document
        .trimStart()
        .startsWith("mutation"))
);
const unbound = new Set(unboundOperations(bindings));
for (const operation of audited
  ? WIDGET_HELPER_OPERATIONS
  : REQUIRED_HELPER_OPERATIONS) {
  if (
    unbound.has(operation) ||
    !manifest.toolkit.paths.includes(bindings[operation]?.path ?? "")
  ) {
    console.log(`MISSING or unselected helper binding: ${operation}`);
    failures += 1;
  }
}
{
  const { toolkit } = manifest;
  for (const [provider, missing] of Object.entries(toolkit.missing)) {
    if (missing.length) {
      console.log(
        `MISSING ${toolkit.slug}: ${provider} (${missing.length} coverage gaps)`
      );
      failures += 1;
    }
  }
}

// Executor v2 scoped connections are readable only from a signed-in browser,
// so this checks that every selected path names an installed app and tool;
// each connection's app, account and tool selection is checked in the dashboard.
if (process.argv.includes("--live")) {
  const token = process.env.EXECUTOR_API_TOKEN;
  const organization = process.env.EXECUTOR_ORGANIZATION;
  if (!(token && organization)) {
    throw new Error(
      "Set EXECUTOR_API_TOKEN to an Executor personal access token and EXECUTOR_ORGANIZATION to the organization ID or slug."
    );
  }
  const api = (path: string) => readApi(token, organization, path);
  const { apps } = inventorySchema.parse(await api("/inventory"));
  const expected = toolsByApp(manifest.toolkit.paths);
  for (const [slug, tools] of expected) {
    const app = apps.find((item) => item.slug === slug);
    if (!app) {
      console.log(`MISSING ${manifest.toolkit.slug}: app ${slug}`);
      failures += 1;
      continue;
    }
    // biome-ignore lint/performance/noAwaitInLoops: one app at a time bounds operator API load.
    const installed = await appToolNames(api, app.id);
    const absent = missingTools(tools, installed);
    console.log(
      `${absent.length ? "FAIL" : "PASS"} ${manifest.toolkit.slug}: ${slug} (${tools.size - absent.length}/${tools.size} tools)`
    );
    for (const tool of absent) {
      console.log(`  missing ${slug}.${tool}`);
    }
    if (absent.length) {
      failures += 1;
    }
  }
}

// Each lane's bot must reach exactly the apps its manifest selects. Run on an
// operator machine only; the lane tokens are the bots' personal access tokens,
// never deployment config.
if (process.argv.includes("--isolation")) {
  const organization = process.env.EXECUTOR_ORGANIZATION;
  const lanes = [
    ["foreman", "", process.env.EXECUTOR_LANE_TOKEN_FOREMAN],
    ["foreman-support", "support-", process.env.EXECUTOR_LANE_TOKEN_SUPPORT],
  ] as const;
  if (!(organization && lanes.every(([, , token]) => token))) {
    throw new Error(
      "Set EXECUTOR_ORGANIZATION and EXECUTOR_LANE_TOKEN_FOREMAN and _SUPPORT to the lane bots' tokens."
    );
  }
  // Both lanes, read together; each result is printed in lane order.
  const results = await Promise.all(
    lanes.map(async ([lane, prefix, token]) => {
      const expected = new Set(
        (await readManifest(prefix)).toolkit.paths.map((path) =>
          path.slice(0, path.indexOf("."))
        )
      );
      const { apps } = inventorySchema.parse(
        await readApi(token as string, organization, "/inventory")
      );
      // Executor's own app is visible to every member and is never called.
      const actual = new Set(
        apps.map((app) => app.slug).filter((slug) => slug !== "executor")
      );
      return {
        absent: [...expected].filter((slug) => !actual.has(slug)),
        extra: [...actual].filter((slug) => !expected.has(slug)),
        lane,
      };
    })
  );
  for (const { absent, extra, lane } of results) {
    console.log(
      `${extra.length || absent.length ? "FAIL" : "PASS"} ${lane} bot reaches exactly its apps`
    );
    for (const slug of extra) {
      console.log(`  unexpected ${slug}`);
    }
    for (const slug of absent) {
      console.log(`  missing ${slug}`);
    }
    if (extra.length || absent.length) {
      failures += 1;
    }
  }
}

console.log(
  `Configuration audit: ${failures} unresolved checks. Live helper, role, requester and attachment acceptance tests are also required.`
);
process.exitCode = failures ? 1 : 0;
