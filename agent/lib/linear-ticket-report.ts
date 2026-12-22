import { z } from "zod";
import { providerData } from "./provider-data.js";

const issueUrl =
  /^https:\/\/linear\.app\/acquisity\/issue\/(ENG-\d+)(?:\/[^\s?#]*)?(?:[?#][^\s]*)?$/u;
const issueIdentifier = /^ENG-\d+$/u;
const ISSUE_LINK = "https://linear.app/acquisity/issue/";
/** Linear's new connector returns the identifier, and may leave the link out (ENG-25443). */
const createdIssue = z.object({
  identifier: z.string().regex(issueIdentifier),
  url: z.string().regex(issueUrl).optional(),
});
const writtenIssue = z
  .union([
    createdIssue,
    z.object({ issue: createdIssue }).transform(({ issue }) => issue),
  ])
  .transform(({ identifier, url = `${ISSUE_LINK}${identifier}` }, ctx) => {
    if (issueUrl.exec(url)?.[1] !== identifier) {
      ctx.addIssue({ code: "custom", message: "Issue URL does not match." });
      return z.NEVER;
    }
    return { identifier, url };
  });

export const confirmedIssue = (data: unknown) =>
  writtenIssue.parse(providerData(data));

const FENCE_CHARACTER = /[\\`~]/gu;
const INDENT = /^[ \t]+/gmu;

/**
 * A widget ticket's body as the team reads it, with no code block. Backslashes,
 * backticks and tildes are escaped and line indents dropped, so no text inside can open
 * a code block that would swallow what follows, and an opening angle bracket
 * stays literal, so it cannot become markup. A line's `>` still quotes.
 */
export const formatCustomerReport = (summary: string) =>
  summary
    .trim()
    .replaceAll(INDENT, "")
    .replaceAll("<", "&lt;")
    .replaceAll(FENCE_CHARACTER, (character) => `\\${character}`);
