import { REQUIRED_HELPER_OPERATIONS } from "./operations.js";

/** Splits `app.tool.path` at its first dot. */
export const splitPath = (path: string) => {
  const dot = path.indexOf(".");
  return { app: path.slice(0, dot), tool: path.slice(dot + 1) };
};

/** Each app's tool names among the paths, in first-seen order. */
export const toolsByApp = (paths: Iterable<string>) => {
  const byApp = new Map<string, Set<string>>();
  for (const path of paths) {
    const { app, tool } = splitPath(path);
    byApp.set(app, (byApp.get(app) ?? new Set()).add(tool));
  }
  return byApp;
};

/** The wanted tools an app no longer has. */
export const missingTools = (
  wanted: Iterable<string>,
  installed: Iterable<string>
) => {
  const have = new Set(installed);
  return [...wanted].filter((tool) => !have.has(tool));
};

/** Helper operations Foreman's code calls that have no binding. */
export const unboundOperations = (bindings: Record<string, unknown>) =>
  REQUIRED_HELPER_OPERATIONS.filter(
    (operation) => !Object.hasOwn(bindings, operation)
  );
