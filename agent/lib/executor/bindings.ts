import { z } from "zod";
import { ExecutorError, OPERATION_PATH } from "./transport.js";

const bindingsSchema = z.record(
  z.string(),
  z.object({
    path: z.string().max(500).regex(OPERATION_PATH),
  })
);

/** Every deployed binding, operation to catalog path. Deployment supplies paths only; arguments are owned by typed source code. */
export function operationBindings(): Record<string, string> {
  const raw = process.env.EXECUTOR_OPERATION_BINDINGS;
  if (!raw || raw.length > 64_000) {
    throw new ExecutorError("operation_bindings_missing");
  }
  try {
    return Object.fromEntries(
      Object.entries(bindingsSchema.parse(JSON.parse(raw))).map(
        ([operation, { path }]) => [operation, path]
      )
    );
  } catch {
    // biome-ignore lint/style/useErrorCause: configuration parser diagnostics can echo deployment values.
    throw new ExecutorError("invalid_operation_bindings");
  }
}

export function operationPath(operation: string): string {
  const path = operationBindings()[operation];
  if (!path || path.startsWith("executor.")) {
    throw new ExecutorError("operation_not_bound");
  }
  return path;
}
