/**
 * A claim is judged within its clause, which starts a line or follows "." or
 * ";": `CLAUSE + IN_CLAUSE(a) + IN_CLAUSE(b)` needs a and b in one clause.
 */
export const CLAUSE = "(?:^|[.;])";
export const IN_CLAUSE = (pattern: string) =>
  String.raw`(?=[^.;\n]*${pattern})`;
