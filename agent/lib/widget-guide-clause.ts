/**
 * A claim is judged within its clause, which starts a line or follows "." or
 * ";": `CLAUSE + IN_CLAUSE(a) + IN_CLAUSE(b)` needs a and b in one clause.
 */
export const CLAUSE = "(?:^|[.;])";
export const IN_CLAUSE = (pattern: string) =>
  String.raw`(?=[^.;\n]*${pattern})`;

/** A negation word, as a pattern fragment. */
export const NOT = String.raw`\b(?:not|no|never|cannot|can[’']?t|don[’']?t|doesn[’']?t|aren[’']?t|isn[’']?t|won[’']?t)\b`;
