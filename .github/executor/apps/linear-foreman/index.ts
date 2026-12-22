import { accountRouter, defineApp, withApprovals } from "apps";
import { mcpRouter } from "apps/mcp";
import { approvalFor } from "./policy.ts";
import { headers, provider, url } from "./provider.ts";

// Each member links their own accounts, and each tool takes the account to use.
export default defineApp(
  { user: { accounts: { service: provider.many() } } },
  async ({ user, signal, cache }) => ({
    tools: await accountRouter(
      user?.accounts.service ?? [],
      async (account) =>
        withApprovals(
          await mcpRouter({
            account,
            cache,
            headers: headers(account),
            signal,
            url,
          }),
          (_tool, name) => approvalFor(name)
        ),
      { signal }
    ),
  })
);
