// Foreman's copy of Acquisity's linear-issue skill, the one ticket guide every
// filer follows (ENG-23747). Code lanes and model lanes both follow it; this
// renders the copy under agent/skills/linear-issue from Acquisity's files.

export const SKILL_SOURCE = ".agents/skills/linear-issue";
export const SKILL_TARGET = "agent/skills/linear-issue";

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/u;
const NAME_LINE = /^name:.*\n?/mu;
const SYNCED =
  /^<!-- Synced from Acquisity\/Acquisity [^\n]* at ([0-9a-f]{40})\. [^\n]*-->\n/mu;

const header = (commit: string) =>
  `<!-- Synced from Acquisity/Acquisity ${SKILL_SOURCE} at ${commit}. Do not edit here: change Acquisity's skill, and the daily linear-issue-skill workflow opens the sync PR (scripts/sync-linear-issue-skill.ts). -->\n`;

/** Read by Foreman's model lanes before the guide itself. */
const FOREMAN_NOTE =
  "In Foreman, file and edit issues only with the Linear tools your session has. Where this guide names Executor's `linear` tools, `/ticket` or Acquisity files, use your own tools and skip what you cannot reach. Your lane's skill names the fixed fields it keeps (a label a workflow reads, Triage while Foreman triages a delegated ticket, Backlog for a feature request); keep those and follow this guide for the rest.\n";

/**
 * One file as Foreman keeps it: the skill's frontmatter loses `name` (eve
 * takes a skill's identity from its path), then the source header, then for
 * SKILL.md the Foreman note.
 */
export const renderSkillFile = (
  path: string,
  source: string,
  commit: string
): string => {
  const match = FRONTMATTER.exec(source);
  const frontmatter = match
    ? `---\n${match[1].replace(NAME_LINE, "").trim()}\n---\n\n`
    : "";
  const body = (match ? source.slice(match[0].length) : source).trimStart();
  const note = path === "SKILL.md" ? `${FOREMAN_NOTE}\n` : "";
  return `${frontmatter}${header(commit)}\n${note}${body.trimEnd()}\n`;
};

/** The commit a rendered file names, or null. */
export const syncedCommit = (rendered: string): string | null =>
  SYNCED.exec(rendered)?.[1] ?? null;

/** Whether two rendered copies differ in more than the commit they name. */
export const sameContent = (a: string, b: string) =>
  a.replace(SYNCED, "") === b.replace(SYNCED, "");
