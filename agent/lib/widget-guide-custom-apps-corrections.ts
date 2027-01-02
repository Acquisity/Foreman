import type { GuideCorrection } from "./widget-guide-correction-type.js";
import { SCOPED_TO } from "./widget-guide-part-gate-checks.js";

/** Custom apps said to be off, after its name. */
const OFF = String.raw`(?:has not|hasn['’]t|is not|isn['’]t|is off|(?:is |has been )?(?:turned|switched) off)\b`;

/**
 * A line naming workspaces with Custom apps on. The name may be quoted, and
 * the off check sits before the closing quote, since SCOPED_TO's own check
 * reads the quote as the next word and misses `"Custom apps" has not`.
 * SCOPED_TO needs "only" or "workspaces" before the name, or "turned on"
 * after it, so a plain `Where "Custom apps" is on` is added.
 */
const WITH_CUSTOM_APPS = String.raw`(?:${SCOPED_TO(`"?Custom apps(?!"? ${OFF})"?`)}|\bwhere (?:the )?"?Custom apps"? is on\b)`;

/** A line naming workspaces without Custom apps. */
const WITHOUT_CUSTOM_APPS = String.raw`(?:\bwithout (?:the )?"?Custom apps\b|"?Custom apps"? ${OFF}|\bunless (?:the )?"?Custom apps\b|\bworkspaces? that (?:don['’]t|do not) have (?:the )?"?Custom apps\b)`;

/**
 * `fact` on a line that doesn't say `side`, or also says `other`: SCOPED_TO
 * reads `without "Custom apps" turned on` as the on side too.
 */
const unscoped = (side: string, fact: string, other = "(?!)") =>
  new RegExp(
    String.raw`^(?:(?![^\n]*${side})|(?=[^\n]*${other}))[^\n]*(?:${fact})`,
    "imu"
  );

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
    String.raw`\b(?:computer|desktop)\b|\bon (?:a |your )?(?:phone|mobile)\b`
  ),
  // Funnels and cold email campaigns skipped for now: without Custom apps only.
  unscoped(
    WITHOUT_CUSTOM_APPS,
    String.raw`\b(?:funnels?|campaigns?)\b[^\n]*\bskipped\b|\bskipped\b[^\n]*\b(?:funnels?|campaigns?)\b`
  ),
  // "What stays here" when you save one: saving is only with Custom apps.
  unscoped(
    WITH_CUSTOM_APPS,
    String.raw`\b(?:does not|doesn['’]t|never|won['’]t) (?:include|hold|take|carry|copy|save)\b|\b(?:aren['’]t|are not|isn['’]t|is not|not) (?:included|saved|copied|taken)\b|\bleaves? (?:out|behind)\b|\bwhat stays here\b|\bstays? (?:here|behind)\b`,
    WITHOUT_CUSTOM_APPS
  ),
];

/**
 * The Custom apps page's "What It Can't Do" limits, said of Acquisity as a
 * whole: Foreman#942's summary wrote "Acquisity can't put a page on your own
 * web address", though websites in "Sites" can use the customer's own domain
 * (ENG-26443, from the ENG-26442 review). Each is a limit of apps, so a
 * summary line giving one names an app, before its citation, which for this
 * page ends in "apps".
 */
const APP_LIMIT_UNSCOPED =
  /^(?![^\n{]*\bapp(?:s|['’]s)?\b)[^\n]*(?:\bown (?:web )?(?:address|domain)\b|\bcustom domain\b|\bcard (?:details|payments?)\b|\b(?:check|verify)\b[^\n]*\bID\b)/imu;

/**
 * The Custom apps page, added with the custom_apps feature at Acquisity
 * 01a14215c8f0: main's guide has no article for it until the regeneration
 * that adds the page merges.
 */
export const CUSTOM_APPS_PAGE = "ai-consultant/acquisity-agent/apps";

export const CUSTOM_APPS_CORRECTIONS: GuideCorrection[] = [
  {
    note: "Every line in \"What It Can't Do\" is a limit of apps, not of Acquisity: an app's page can't use your own web address, an app's page can't take card details (people pay on a separate payment page), an app can't check the ID of someone who signs a document, and clients can't make apps. In the summary, name the app on each of those lines, as \"An app's page can't…\", never \"Acquisity can't…\" (ENG-26443).",
    rejectSummary: [APP_LIMIT_UNSCOPED],
    slugs: [CUSTOM_APPS_PAGE],
  },
  {
    note: 'The page has one version for workspaces where "Custom apps" has not been turned on and another for workspaces where it has. In the summary, say on the same line which kind of workspace a fact holds for when the page gives it on one side only, as "Only on workspaces where "Custom apps" has not been turned on" or "Only on workspaces where "Custom apps" has been turned on": "the page needs a computer", and funnels and cold email campaigns being skipped, only where it has not; saving a snapshot, what a saved snapshot leaves behind ("What stays here"), "Your snapshots", "Use in a workspace" and the "Every new client of" switch, only where it has (ENG-26443).',
    rejectSummary: SNAPSHOT_SIDE_UNSCOPED,
    slugs: ["workspace-settings/workspace-snapshots"],
  },
];
