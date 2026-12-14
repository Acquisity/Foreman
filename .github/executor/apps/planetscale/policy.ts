const askPerson = () => "user-approval" as const;

/** Every tool PlanetScale doesn't mark read-only asks a person, so no bot on the shared key can write. */
export const approvalFor = (hints?: { readonly readOnlyHint?: boolean }) =>
  hints?.readOnlyHint === true ? undefined : askPerson;
