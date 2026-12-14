/** Every tool PlanetScale doesn't mark read-only asks a person, so no bot on the shared key can write. */
export const asksPerson = (hints?: { readonly readOnlyHint?: boolean }) =>
  hints?.readOnlyHint !== true;
