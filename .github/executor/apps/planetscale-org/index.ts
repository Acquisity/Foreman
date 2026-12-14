import { accountRouter, defineApp, withApprovals } from "apps";
import { mcpRouter } from "apps/mcp";
import { never } from "apps/operations/approval";
import { routeAccounts } from "./policy.ts";
import { provider, target } from "./provider.ts";

export default defineApp(
  {
    app: { accounts: { workspace: provider.many() } },
    user: { accounts: { service: provider.many() } },
  },
  async ({ app, user, signal, cache }) => {
    const route = routeAccounts(
      app.accounts.workspace,
      user?.accounts.service ?? []
    );
    return {
      tools: await accountRouter(
        route.accounts,
        async (account) => {
          const request = target(account);
          return withApprovals(
            await mcpRouter({
              account,
              cache,
              headers: request.headers,
              signal,
              url: request.url,
            }),
            (_tool, name) =>
              route.allowed(account, name) ? never() : () => "denied" as const
          );
        },
        { signal }
      ),
    };
  }
);
