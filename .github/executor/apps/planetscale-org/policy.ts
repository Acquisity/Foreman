/** The PlanetScale reads Foreman's manifests list. Through the shared account every other tool is denied. */
export const FOREMAN_READ_TOOLS: ReadonlySet<string> = new Set([
  "execute_read_query",
  "get_branch",
  "get_branch_insights",
  "get_branch_schema",
  "get_database",
  "get_organization",
  "get_payment_method",
  "get_payment_method_setup",
  "get_postgres_logs",
  "get_query_tag",
  "list_branches",
  "list_databases",
  "list_invoice_line_items",
  "list_invoices",
  "list_organization_cluster_sizes",
  "list_organization_regions",
  "list_organizations",
  "list_query_error_executions",
  "list_query_error_patterns",
  "list_query_tag_summaries",
  "list_query_tags",
  "list_schema_recommendations",
  "search_documentation",
]);

const approve = () => "approved" as const;
const deny = () => "denied" as const;

/**
 * Each account once, the caller's own links first. fixy-money links the shared key as its own
 * account, and its own copy must win so its approved writes keep every tool.
 */
export const routeAccounts = <Account extends { readonly id: string }>(
  shared: readonly Account[],
  own: readonly Account[]
) => {
  const ownIds = new Set(own.map((account) => account.id));
  return {
    accounts: [...own, ...shared.filter((account) => !ownIds.has(account.id))],
    approval: (account: Account, tool: string) =>
      ownIds.has(account.id) || FOREMAN_READ_TOOLS.has(tool) ? approve : deny,
  };
};
