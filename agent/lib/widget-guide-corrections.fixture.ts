import { failedChecks } from "./widget-guide-corrections.js";

/** A guide article section with these lines. */
export const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

/** A section's wrong claims, not the facts it is too short to hold. */
export const wrongClaims = (slug: string, text: string) =>
  failedChecks(slug, text).filter((check) => check.kind === "claim");

/** The required facts a section lacks, as their patterns. */
export const missingFacts = (slug: string, text: string) =>
  failedChecks(slug, text)
    .filter((check) => check.kind === "missing")
    .map((check) => String(check.pattern));
