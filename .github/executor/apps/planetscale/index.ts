import { defineApp, toolAnnotations, withApprovals } from "apps";
import { mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { asksPerson } from "./policy.ts";
import { provider, target } from "./provider.ts";

// One workspace account, linked once for everyone in the organization.
export default defineApp(
  { app: { accounts: { workspace: provider } } },
  async ({ app, signal, cache }) => {
    const account = app.accounts.workspace;
    const request = target(account);
    return {
      tools: withApprovals(
        await mcpRouter({
          account,
          cache,
          headers: request.headers,
          signal,
          url: request.url,
        }),
        (tool) => (asksPerson(toolAnnotations(tool)) ? always() : undefined)
      ),
    };
  }
);
