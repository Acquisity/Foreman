import type { GuideCorrection } from "./widget-guide-correction-type.js";

/**
 * A line naming workspaces with Custom apps on. The lookahead sits before an
 * optional closing quote, so `"Custom apps" has not been turned on` isn't
 * read as the on side.
 */
const WITH_CUSTOM_APPS = String.raw`(?:\b(?:only|workspaces?)\b[^.;\n]*\b(?:with|where|that have|has) (?:the )?"?Custom apps(?!"? (?:has not|hasn['’]t|is not|isn['’]t)\b)|"?Custom apps"? (?:is |has been )?(?:turned|switched) on\b)`;

/** A line naming workspaces without Custom apps. */
const WITHOUT_CUSTOM_APPS = String.raw`(?:\bwithout (?:the )?"?Custom apps\b|"?Custom apps"? (?:has not|hasn['’]t|is not|isn['’]t)(?: been)? (?:turned |switched )?on\b|\bworkspaces? that (?:don['’]t|do not) have (?:the )?"?Custom apps\b)`;

/** `fact` on a line that doesn't say `condition`. */
const unscoped = (condition: string, fact: string) =>
  new RegExp(String.raw`^(?![^\n]*${condition})[^\n]*(?:${fact})`, "imu");

/**
 * The Workspace Snapshots page is two pages, one each side of Custom apps
 * (Acquisity 01a14215c8f0), and Foreman#942's summary gave three of its
 * one-sided facts as true everywhere (ENG-26443). Summary lines only: the
 * section keeps each fact under its side's gate line.
 */
const SNAPSHOT_SIDE_UNSCOPED = [
  // "The page needs a computer; it doesn't work on a phone": without Custom apps only.
  unscoped(
    WITHOUT_CUSTOM_APPS,
    String.raw`\b(?:needs|requires) a (?:computer|desktop)\b|\b(?:doesn['’]t|does not|won['’]t|can['’]t|cannot) (?:work|be used|open) on (?:a |your )?(?:phone|mobile)\b`
  ),
  // Funnels and cold email campaigns skipped for now: without Custom apps only.
  unscoped(
    WITHOUT_CUSTOM_APPS,
    String.raw`\bfunnels?\b[^\n]*\bskipped\b|\bskipped\b[^\n]*\bfunnels?\b`
  ),
  // "What stays here" when you save one: saving is only with Custom apps.
  unscoped(
    WITH_CUSTOM_APPS,
    String.raw`\b(?:does not|doesn['’]t|never|won['’]t) (?:include|hold|take|carry|copy|save)\b|\bwhat stays here\b|\bstays? (?:here|behind)\b`
  ),
];

export const SNAPSHOT_CORRECTIONS: GuideCorrection[] = [
  {
    note: 'The page has one version for workspaces where "Custom apps" has not been turned on and another for workspaces where it has. In the summary, say on the same line which kind of workspace a fact holds for when the page gives it on one side only: "the page needs a computer", and funnels and cold email campaigns being skipped, only where "Custom apps" has not been turned on; saving a snapshot, what a saved snapshot leaves behind ("What stays here"), "Your snapshots", "Use in a workspace" and the "Every new client of" switch, only where it has (ENG-26443).',
    rejectSummary: SNAPSHOT_SIDE_UNSCOPED,
    slugs: ["workspace-settings/workspace-snapshots"],
  },
];
