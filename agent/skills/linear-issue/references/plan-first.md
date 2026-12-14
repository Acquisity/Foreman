<!-- Synced from Acquisity/Acquisity .agents/skills/linear-issue at 6ca3950397fbcbd7edd1bc985ecaa8b453e382fe. Do not edit here: change Acquisity's skill, and the daily linear-issue-skill workflow opens the sync PR (scripts/sync-linear-issue-skill.ts). -->

# Plan first: `/ticket`

Read this after `SKILL.md` when someone asks for a ticket an agent can pick up cold: `/ticket <what should change>`, "explore this and file it", or a change that needs a plan before anyone builds it. You explore the code read-only, write the plan, and create one issue with a short description and the plan attached as a **Handoff** document. Every rule in `SKILL.md` still holds: the title, the body shape, the fields and the read-back.

## Stance

- Exploring is read-only, as in plan mode. Don't edit, branch, commit or run anything with side effects. The output is the ticket, not the change.
- Thoroughness is the point. Whoever picks this up has nothing but the ticket and its Handoff, so a caller you miss here becomes a bug later.
- The requester's ask is the decision. Write it into the Handoff as made, with their name and the date, and never reopen it there.
- Keep the ask and your design apart. The builder and its reviewers read every line of the Handoff as required, so a build idea you picked while exploring says "Suggested:", or it gets held up as missing when the builder finds a simpler way (Example 1).

## 1. Explore

1. Search for every name, synonym and phrasing of the thing being changed: the identifier, its kebab and snake case forms, and the way people write it in prose ("ask the requester", "clarifying question"). Leave out `node_modules`, `.git` and build output. On a wide sweep, hand the search to a read-only sub-agent and keep only its conclusions.
2. Read each hit in context and sort it: **in scope**, with the exact edit, or **out of scope**, with the reason (another area, retired, a historical doc, an unrelated use of the word).
3. Find what the search misses, meaning anything that relies on the old behaviour without naming it:
   - judges, classifiers and decision tools, with their tool descriptions
   - prompts and tool descriptions that channels inject
   - tests that assert exact strings or skill lists
   - evals, docs and README lists
   - for each behaviour you remove, what depended on it (for example, "no more questions" means a follow-up gate keyed on "answers our question" stops firing)
4. List what the removed piece did that must keep working, and say where each one moves.
5. Ask whether the change can report its own future gaps and get them fixed. Most changes cover today's cases, and the next feature, table, supplier or doc page opens a gap nobody files. Look for a way the change notices that gap itself, logs it or files a ticket, and gets it fixed without a person spotting it first. The model is Foreman's support widget: each check it can't make files a capability-gap ticket, and the endpoint gets added (ENG-20299). Often nothing fits, such as a copy fix, a removal or a change with nothing downstream that can drift. That's fine: say so in one line. This covers gaps that are sure to come as new work lands, not guards for failures nobody has seen.
6. Only a question whose answer changes the scope goes back to the requester, as one question with your recommendation. For everything else, pick the sensible default and list it under Defaults chosen.

## 2. Plan

Write the plan as markdown in a scratch file outside the repo, with these sections. Goal, Out of scope and What must survive hold only what the requester asked for or decided; how you'd build it goes in File-by-file changes.

- **Goal:** what changes and why, in two or three sentences. "<Requester>'s decision, YYYY-MM-DD. Don't reopen it."
- **Out of scope (don't touch):** each path, with its reason.
- **What must survive:** numbered rules, so later sections can say "rule 4".
- **File-by-file changes,** grouped as Delete / Code / Judges / Tests / Skills / Docs. Each entry gives the path, the anchor (function, constant, section or rough line) and the old text → new text when it's short. An entry that's your own design choice rather than something the ask needs (a helper split, a new function name, an extra trigger, a timing) starts with "Suggested:", so the builder may take a simpler route.
- **Self-healing:** the loop from Explore step 5: what notices the gap, where it lands (a ticket, a log line a sweep reads) and who or what fixes it. Each entry starts with "Suggested:" unless the requester asked for it. When nothing fits, one line: "None: <why>".
- **Needs a human:** each step only a person can do (a production environment value, a Slack channel, a GitHub secret or variable, a supplier or org setting), and whether it can't wait: the work can't move without it, or it's needed ahead of time.
- **How to verify:**
  - search commands, with the hits expected to remain
  - the repo's validate command
  - for a judge, rule or reading change, a before/after replay over saved real production cases, reported as pass rates against hand labels
  - preview QA sized to the change, one case per behaviour, after checking the deployed commit
- **Delivery:** a branch off main and one PR that names the ticket and has a `## Proof` section. Whether it's marked ready or merged is up to the session owner, or the skill guiding the run.
- **Defaults chosen:** each call you made that the requester didn't and might change, one line each. The same list goes in the report.

## 3. Create the ticket

Follow `SKILL.md` section 4, with these differences:

1. **Search for a duplicate first.** If an issue already owns the outcome, stop and report it rather than filing another.
2. **Description:** the `SKILL.md` shape, kept short. **After** holds 3 to 5 bullets of the ask only, with no build ideas; **Not doing** says what's out of scope; and the **AI context:** line links the Handoff instead of an `AI context.md`.
3. **Project:** the one whose area owns the change. When two fit, pick the one where recent issues touching the same code sit. `Foreman` for the Foreman repo; `Fixy McFixerson` for Fixy's own repo.
4. **Create it** in `ENG` with every field from `SKILL.md`: `Todo`, priority `3` unless the work says otherwise, the project's lead as assignee (`SKILL.md` section 4, Fields), the label and the project. If the create call times out, errors or returns no issue, search for the exact title before any retry, so no duplicate gets filed.
5. **Attach the plan** as a native, issue-scoped Linear document titled `Handoff: <short title>`, never a file upload. It takes the place of `AI context.md` for this ticket: don't create both. To revise it later, send the full new content.
6. **File each Needs a human step** as its own sub-issue (`parentId`), titled `Needs ticket owner: ` followed by the action, labelled `Chore` and left unassigned until the hand-over (`SKILL.md` section 4), saying what to set, where, the value or where to get it (never a secret's value), which issue needs it and how to check it worked. Check the existing sub-issues first, so a step is filed once.
7. **Read it back** (`SKILL.md` section 5): label, status, assignee, priority, project, description, the Handoff document and the sub-issues. Fix anything that didn't land before you report.

## 4. Report

Reply where the request came from. Lead with the ticket link, then the Handoff link. Then 3 to 5 bullets: what the plan touches, the self-healing loop you suggested (or that none fits, and why), the `Needs ticket owner: ` sub-issues you filed, and any default the owner might want changed, phrased so the answer is yes or no. Nothing else.

## Examples

### Example 1: a build idea written as a requirement
<!-- source: real, ENG-19865, 19 Nov 2026 -->
**Input:** Aaron asks for one status reaction on each #fixy-aia-approvals post. While exploring, the agent decides it would also be nice to re-check one ticket right after its card posts.
**Good output:** the ticket's After lists the reaction stages and the swap. File-by-file changes has "Suggested: also check right after a card posts or is approved (per ticket, `markStage(ticket)`)."
**Not:** After says "It checks every minute, and straight after a card posts or is approved", and a numbered rule names `markStage(ticket)`.
**Why:** the builder ran the whole one-minute sweep instead, which is simpler. Three reviewers then flagged the missing per-ticket check as an unmet requirement, which cost a review round to explain the idea was the agent's own.

### Example 2: a change that will drift
<!-- source: real, ENG-20299, 23 Nov 2026 -->
**Input:** Aaron asks to move Foreman's support widget off Executor and raw SQL onto direct Acquisity endpoints.
**Good output:** File-by-file changes covers the endpoints that exist today. Self-healing has "Suggested: when the widget can't check something, Foreman files a `Capability gap:` ticket naming the area and the conversation, and the endpoint gets added and that conversation answered."
**Not:** a plan that covers only today's endpoints, so each new feature leaves the widget blind until a customer complains and someone happens to notice.
**Why:** new features land every week. With the loop, each gap becomes a ticket that gets built, and nobody has to remember the widget exists.
