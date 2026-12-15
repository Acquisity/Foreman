import { z } from "zod";
import { executorOrigin } from "./endpoint.js";
import { ExecutorError } from "./transport.js";

/** Acquisity's Executor organization; the operator CLI may name another with EXECUTOR_ORGANIZATION. */
export const EXECUTOR_ORGANIZATION_ID = "Rv1TE88lr4iZUmdPkUQDmHmGXh9OKpBp";
const READ_TIMEOUT_MS = 20_000;
const APPS_AT_ONCE = 6;
const ERROR_CODE = /^[A-Za-z0-9_.-]{1,100}$/u;

export const inventorySchema = z.object({
  apps: z.array(z.object({ id: z.string(), slug: z.string() })),
});
type App = z.infer<typeof inventorySchema>["apps"][number];
const toolPageSchema = z.object({
  items: z.array(z.object({ name: z.string() })),
  next: z.string().optional(),
});
const errorSchema = z.object({ _tag: z.string().regex(ERROR_CODE) });

/**
 * One Executor metadata read as the token's owner; never provider credentials
 * or tool calls. A refusal carries Executor's own error tag, such as
 * `OAuthReconnectRequired` for an app whose account's sign-in has lapsed.
 */
export const readApi = async (
  token: string,
  organization: string,
  path: string,
  signal: AbortSignal = AbortSignal.timeout(READ_TIMEOUT_MS)
): Promise<unknown> => {
  const response = await fetch(
    `${executorOrigin()}/api/organizations/${encodeURIComponent(organization)}${path}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(READ_TIMEOUT_MS)]),
    }
  );
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const tag = errorSchema.safeParse(body);
    throw new ExecutorError(
      tag.success ? tag.data._tag : "http_error",
      response.status
    );
  }
  return response.json();
};

/** Every tool name an app lists, page by page. A repeated cursor would page forever, so it throws instead. */
export const appToolNames = async (
  read: (path: string) => Promise<unknown>,
  appId: string
): Promise<string[]> => {
  const names: string[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    if (cursor !== undefined) {
      if (seen.has(cursor)) {
        throw new ExecutorError("repeated_cursor");
      }
      seen.add(cursor);
    }
    const page = toolPageSchema.parse(
      // biome-ignore lint/performance/noAwaitInLoops: each page needs the cursor the last one returned.
      await read(
        `/apps/${encodeURIComponent(appId)}/tools${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`
      )
    );
    names.push(...page.items.map(({ name }) => name));
    cursor = page.next;
  } while (cursor);
  return names;
};

const userAccountsSchema = z.array(
  z.object({ signIn: z.object({ state: z.string().regex(ERROR_CODE) }) })
);

const lapsedAccount = async (
  read: (path: string) => Promise<unknown>,
  appId: string
): Promise<string | undefined> => {
  const accounts = userAccountsSchema.parse(
    await read(`/apps/${encodeURIComponent(appId)}/accounts/user`)
  );
  const lapsed = accounts.find(({ signIn }) => signIn.state !== "saved");
  return lapsed && `account_${lapsed.signIn.state}`;
};

/**
 * A read Executor didn't answer in time, dropped, or failed with an untagged
 * 5xx. On 15 Dec 2026 such blips turned both PostHog apps, and in one run 30
 * apps, into findings that read cleanly minutes later (ENG-24616). A tagged
 * refusal or a malformed answer is the app's own state, so it isn't retried.
 */
const passing = (error: unknown) =>
  error instanceof ExecutorError
    ? error.code === "http_error" &&
      error.status !== undefined &&
      error.status >= 500
    : error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "TypeError");

/** Executor's tag, or the error's name (`TimeoutError`, `ZodError`), never its message. */
const failureCode = (error: unknown) => {
  if (error instanceof ExecutorError) {
    return error.code;
  }
  return error instanceof Error && ERROR_CODE.test(error.name)
    ? error.name
    : "read_failed";
};

/** An app's tool names and, when one of the bot's own accounts on it isn't signed in, that state; or the code its tools refused with. */
export type AppTools = Record<
  string,
  { tools: string[]; account?: string } | { error: string }
>;

/**
 * Each app the token's owner reaches, with its tool names, or the code its
 * tools refused with, or `account_<state>` when one of the owner's own
 * accounts on it isn't signed in. Executor's own app is visible to every
 * member and is never called, so it is left out.
 */
export const inventoryTools = async (
  token: string,
  signal: AbortSignal,
  organization = EXECUTOR_ORGANIZATION_ID
): Promise<AppTools> => {
  const read = (path: string) => readApi(token, organization, path, signal);
  const { apps } = inventorySchema.parse(await read("/inventory"));
  const readApp = async (app: App) => {
    try {
      const tools = await appToolNames(read, app.id);
      const lapsed = await lapsedAccount(read, app.id);
      return { app, listed: lapsed ? { account: lapsed, tools } : { tools } };
    } catch (error) {
      return { app, error };
    }
  };
  // Every app at once timed out five apps' 20s reads on the QA preview,
  // though each lists in 1 to 4s alone, so a few apps are read at a time.
  const readAll = async (queue: App[]) => {
    const results: Awaited<ReturnType<typeof readApp>>[] = [];
    for (let at = 0; at < queue.length; at += APPS_AT_ONCE) {
      results.push(
        // biome-ignore lint/performance/noAwaitInLoops: batches bound the load on Executor.
        ...(await Promise.all(queue.slice(at, at + APPS_AT_ONCE).map(readApp)))
      );
    }
    return results;
  };
  const first = await readAll(apps.filter(({ slug }) => slug !== "executor"));
  // An app a passing blip caught is read once more after every other app;
  // a second failure is its finding.
  const blipped = signal.aborted
    ? []
    : first.filter((result) => "error" in result && passing(result.error));
  const retried = await readAll(blipped.map(({ app }) => app));
  // A retry the check's deadline cut off proves nothing, so the first failure stands.
  const again = blipped.map((earlier, at) => {
    const second = retried[at];
    return second && !("error" in second && signal.aborted) ? second : earlier;
  });
  return Object.fromEntries(
    [...first.filter((result) => !blipped.includes(result)), ...again].map(
      (result) => [
        result.app.slug,
        // One slow or malformed app is that app's finding, never the lane's.
        "error" in result
          ? { error: failureCode(result.error) }
          : result.listed,
      ]
    )
  );
};
