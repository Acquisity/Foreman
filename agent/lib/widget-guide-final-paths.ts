import { splitGuideSections } from "./widget-guide-cache.js";
import {
  GUIDE_WIDE_REJECT,
  type PageRefusal,
} from "./widget-guide-corrections.js";

export const GET_HERE = /^Get here: (.*)$/u;

/**
 * Each "Get here:" line of a finished guide that a guide-wide check refuses
 * (ENG-26119). The checks read the model's text, and the generator rewrites
 * each path after them: in ENG-26112 the heading rewrite dropped "Cold email"
 * and left "Settings" > "Acquisity Agent" > "Usage".
 */
export const refusedGetHerePaths = (guide: string): PageRefusal[] =>
  [...splitGuideSections(guide)].flatMap(([slug, section]) =>
    section
      .split("\n")
      .flatMap((line) =>
        GET_HERE.test(line)
          ? GUIDE_WIDE_REJECT.filter((pattern) => pattern.test(line)).map(
              (pattern) => ({ lines: [line], rule: `matches ${pattern}`, slug })
            )
          : []
      )
  );

/**
 * Throws, logging the refusal record the failure ticket reads, when a
 * finished guide's "Get here:" path fails a guide-wide check. The fix belongs
 * in the rewrite that broke it, not in the model's text.
 */
export function refuseGetHerePaths(guide: string): void {
  const refusals = refusedGetHerePaths(guide);
  if (refusals.length) {
    console.log(`refused=${JSON.stringify(refusals)}`);
    throw new Error(
      `Get here paths refused after the generator's rewrites: ${refusals
        .map(({ lines, slug }) => `${slug} ${lines[0]}`)
        .join("; ")}`
    );
  }
}
