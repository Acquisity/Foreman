---
description: "The one guide for every Linear issue any agent files, in every repo and team. Every new issue gets a label, Todo status, an assignee, a priority (Medium unless urgent) and a project in the create call, plus its relations, then is read back. Write, rewrite or split Linear issues as short tickets anyone can read in under a minute with no context: a title in the user's words, Now, After, Done when and an example, with detail in AI context. Use to create or rewrite an issue, file a bug or follow-up found during work, break a plan into a master, sub-issues or a milestone, or plan a change first with /ticket (references/plan-first.md)."
---

<!-- Synced from Acquisity/Acquisity .agents/skills/linear-issue at 520428edc9f06526d18bc87925d45b153e8964dc. Do not edit here: change Acquisity's skill, and the daily linear-issue-skill workflow opens the sync PR (scripts/sync-linear-issue-skill.ts). -->

In Foreman, file and edit issues only with the Linear tools your session has. Where this guide names Executor's `linear` tools, `/ticket` or Acquisity files, use your own tools and skip what you cannot reach. Your lane's skill names the fixed fields it keeps (a label a workflow reads, Triage while Foreman triages a delegated ticket, Backlog for a feature request); keep those and follow this guide for the rest.

# Linear issue

A ticket exists to change something for someone. Whoever opens it, with no context and without opening the code, should know in under a minute what's wrong or wanted, why it matters, and how we'll know it worked. Everything else (evidence, cause, code paths, the plan) lives in AI context, one click away.

Write every line as a person would say it to a teammate at their desk, about what users see and want. "Reps can't see why a text didn't send" passes. "`safelyMarkOperationAfterError` saves Twilio 4xx as `unknown`" belongs in AI context. Use the words the UI shows and the product words in `CONTEXT.md`.

Splitting work into several tickets (a master with sub-issues, or a milestone)? Read [references/breakdown.md](references/breakdown.md) after this file, before you draft.

Planning a change before anyone builds it (`/ticket`)? Read [references/plan-first.md](references/plan-first.md) after this file.

**Every issue you create, whoever you are and whichever repo you're in, gets all of these in the create call**, then a read-back (section 5). Section 4 says how to pick each one.

- **Label:** Bug, Feature, Improvement, Chore, or what the user asked for.
- **Status:** `Todo`. Triage and Backlog drop out of the working queue.
- **Assignee:** the project's lead in Linear, or the person you're working for when the project has no lead, resolved to their Linear user ID (section 4, Fields). A `Needs Ticket Owner` step stays unassigned until the hand-over.
- **Priority:** `3` (Medium) unless the work says otherwise: `1` Urgent when a customer is blocked now, `2` High for a bug customers hit.
- **Project:** never empty.
- **Relations:** the issue or PR it came from, as a real relation, not only a link in the text.

An issue filed with only a team, title and description lands in Backlog with no owner, priority or project, where nobody sees it (ENG-22794, ENG-22827).

## 1. Find the evidence first

Answer each with evidence, not memory. The answers feed the body in one line each and go in full into AI context.

1. **What's true in production right now?** Look at one real customer: a workspace, a user, a campaign, a call. For a bug, what they see and how often, with proof (a replica count, a Sentry issue, an Axiom line, a PostHog funnel, a screenshot, a support thread, or steps you ran on `bun replay workspace`). For a feature, what they do today instead and what it costs them. Internal work (CI, tooling, docs) names one real instance instead: a PR, a run, a session.
2. **What should be true after the change?** The same customer, after: what they see or can do.
3. **How will we check that in production afterwards?** The query, event, log or screen that proves it, who reads it and when. A SQL or Axiom count that can run within seven days of deploy goes in a `post-deploy-checks/<ticket id>.json` file in the PR (`docs/agents/post-deploy-checks.md`); plan it on the replica first, because it must stay inside that page's plan limit. Any other check names who runs it, on what date, and where the result goes.

For an investigation, "after" is the decision the answer feeds, and "how we'll check" is where the answer is written down and who acts on it. Without proof, write "Not reproduced yet" in Now and say what you looked at in AI context. If you can't answer question 3, the goal isn't clear yet: make it an open question.

## 2. Title

Write the title last, after the Example in section 3, because the Example is already in the user's words: shorten it to about 15 words or fewer. Clear beats short: never drop the feature name or what's wrong to save words. The title says what goes wrong for a person, or what they'll be able to do, the way they'd say it. Someone who has never seen the code, the PR or the conversation should recognise it at once.

- **Bug:** the symptom a user sees, in their words. "Reps hear silence instead of ringing on outbound calls."
- **Feature:** the goal, from the user's side. "Let local search cover a whole state, country or several cities."
- **Internal work:** what the team notices or loses. "Our cold email guide gives the wrong healthy reply rates."

Three habits make a title land:

- **Name the feature the way users know it:** "the cold email agent", "Floor Command", never a bare "the agent" or "the step".
- **Use the everyday verb:** "deleting a big lead list", not our noun for it ("a lead clear").
- **Say plainly that it's wrong:** it incorrectly says "Scheduled", shows the wrong price, charges twice. Quote the words on screen when there are any.

Keep the system's own words out: internal status names a user never sees ("uncertain", "needs_attention", "done"), names for internal steps ("lead clears", "directive", "fallback", "parse", "Check Brand"), verbs about what the code does ("ends", "maps", "flags", "spreads"), field and file names, and "Area:" prefixes. When the problem has no symptom a user sees, name what it costs a person: a false alarm, a wrong number, money lost, time wasted.

Before you keep a title, ask: could a new teammate in support say who is affected and what goes wrong, from the title alone? If not, rewrite it. When rewriting a ticket, keep a title that already passes.

## 3. Description

One shape for every ticket. Aim for about 150 words, Example included; a small change needs far fewer. A bug with several symptoms or a big master can run longer, but past 200 words detail has crept in from AI context, so move it back. Count the words before you publish. Leave out an optional part with nothing in it, and never write "N/A".

Keep each line short: Now is one sentence, After is one sentence or up to 3 short bullets, and each Done when line is under 15 words. Settings, edge cases, column lists and baselines go in AI context.

````markdown
<One or two sentences: what's broken or wanted, and why it matters to users.>

**Now:** what happens today, in a sentence, with one proof link.
**After:** what should happen, in a sentence or up to 3 bullets.

**Done when**
- [ ] 2 to 4 things a person can check in the app
- [ ] After deploy: <the production check> (when there is one)

**Decided:** only what a builder could get wrong. (optional)
**Not doing:** one line, naming the issue that owns it. (optional)
**Open question:** one line, with a recommended answer and who decides. (optional)

**AI context:** [AI context.md](<url>): what it holds, in a few words.

**Example** (paraphrased): "<the problem as a user would tell support>"
````

- **Opening lines:** the problem and why it matters to a person or the business, never the mechanism.
- **Now and After:** the real customer from section 1, in the words the UI shows. Describe an internal state by what a person experiences ("the agent stops and asks someone to check"), not by its name ("ends uncertain"). Name a workspace by a link or its ID, never by its name or people's emails. Put a count and its base in Now; the query behind it goes in AI context.
- **Done when:** outcomes QA can check in the app, plus the post-deploy check. `REVIEW.md` holds PRs to these lines, so each must be checkable. A code constraint (a guard, a column value, a function's contract) goes in AI context.
- **AI context:** what an implementer needs and a reader doesn't. When the ticket comes from real implementation, review, QA, incident or planning work, create `AI context.md` per [references/ai-context.md](references/ai-context.md), which also holds the suggested implementation comment, diagrams and the affected-workspace list. A small, self-contained ticket puts that detail as bullets in Linear's collapsible section instead: a line `+++ For whoever builds it`, the bullets, then a line `+++`. Never an HTML `<details>` block, which Linear shows as raw tags.
- **Example:** the problem in two or three sentences as a user would tell support: first person, what they did, what they saw, why it bothers them. No code, field names or log keys. Every fact in it must already be in the ticket. Label it `**Example** (paraphrased):` unless it's a real quote, which carries its source link and no names. For internal work, use a teammate's voice ("We just ate that cost"). When nobody has seen the problem happen yet, write what a user would see if it did, as a condition ("If my calendar drops off, I'd show as free and get double-booked").

Link issues as `[ENG-123](https://linear.app/acquisity/issue/ENG-123)`, and PRs, documents and sources as `[text](<url>)`, never as a bare id, a mention tag or a local path. Never mention Claude, Codex or AI authorship except the `AI context.md` title. Write what the work needs ("needs a dry run before it runs"), never who is waiting on whom.

## 4. Search, then create or update

Reach Linear through the Executor MCP's `linear` integration, which is signed in to the Acquisity workspace: in `execute`, find the tools with `tools.search({ namespace: "linear", query: "issues" })` and use the paths it returns (on 20 Nov 2026 they were GraphQL-shaped, such as `query_searchIssues`, `query_issue`, `query_projects`, `mutation_issueCreate` and `mutation_issueUpdate`). A write pauses for approval. Accept it yourself only for this task's own ticket (creating it, creating its `AI context.md` and editing the description to link it, linking the PR, commenting on it), which the user asked for or the PR needs. The ticket for build-and-fix Reflect's skill-edit PR counts as the task's own. Ask before any other write. Don't hand creating the ticket back to the user. If no connection works, say which one failed and mark the ticket step BLOCKED.

- **Search first.** Run a few short queries (the outcome in plain words, the symptom, the feature name, related PR or ticket ids) across open, done, cancelled and duplicate issues with `includeArchived: true`. Judge each match by outcome, not keywords. When an issue already owns the outcome, don't create another: use it, add what this work learned as a comment, and change it only when the request covers that. A close match with a different outcome becomes a `relatedTo` relation.
- **One issue per user outcome.** Prefer one bigger PR to several small tickets: code layers (schema, API, UI, tests) are steps in one ticket, not tickets. Split only when parts ship or roll back on their own ([references/breakdown.md](references/breakdown.md)).
- **Review notes aren't sub-issues.** A review note, test fix or refactor found during a PR is fixed in that PR. When it can't be, file one follow-up issue for all of them in the same project, related to the master, not a sub-issue of it, even when the request says to file them under the master; say why in your reply (Example 3).
- **Fields.** File code tickets in the **Acquisity** team (`ENG`), not the legacy `AIAA` team. Label **Bug** or **Feature** (or **Improvement**, **Chore**, or what the user asked for). Keep every field the user gave. Without a status, set `Todo`, because Triage and Backlog drop out of the working queue. Without an assignee, assign the project's lead in Linear (read `project { lead { id } }` when you pick the project); only when the project has no lead, assign the person you're working for (for a follow-up found during other work, the owner of that work's issue), resolved to their Linear user ID; through Executor, "me" is whoever owns the connection. Project leads are the source of truth, kept current in Linear, so never copy an owner list into a prompt or skill (Aaron, 8 Dec 2026, ENG-23758). Without a priority, set `3` (Medium); `1` (Urgent) when a customer is blocked now, `2` (High) for a bug customers hit.
- **Steps only a person can do** (a production setting, a secret, a supplier or org setting): file each as its own sub-issue (`parentId`), labelled `Needs Ticket Owner` and left unassigned, with what to set, where, and how to check it worked (never a secret's value). Check the parent's sub-issues first, so a step is filed once. Leave them unassigned while the parent's work goes on, so they reach a person together instead of getting lost one by one. Whoever finishes the parent's work hands them over: assign each open one to the parent issue's owner (or whoever your own instructions name), and list them in the order to do them, with links, in one comment on the parent. Hand a step over at once, and ask its owner where you're working, only when the work can't move without it (the build, tests or proof can't run, or the merge would break production) or it takes days to come through (a supplier approval, a new account, a DNS change). Never close one yourself while the parent's work goes on: closing a parent's last open sub-issue closes the parent too (ENG-20870).
- **Project.** Put every issue in a project, because issues without one drop out of the views the team plans from. List the team's active projects, pick the one whose area owns the outcome, and when two fit, pick the one the related issues sit in. When none fits, ask the person you're working for; never leave it empty. The one exception is a sandbox or test team such as `SAN`, which may have no fitting project or label: leave that field empty, don't create one, and say in your report which field you left empty and why.
- **Relations.** Set `parentId` in the create call. Add every other link afterwards with `mutation_issueRelationCreate` (`issueId`, `relatedIssueId`, `type`): for "B is blocked by A", `issueId` A, `relatedIssueId` B, type `blocks`; for a related issue, type `related`; for a duplicate, `issueId` the duplicate, `relatedIssueId` the issue that owns the outcome, type `duplicate`. A link in the text doesn't replace them. To replace a ticket, create the new one, move its parent, blocker and related links, then add a `duplicate` relation from the old one to the new one.
- **PRs.** When the ticket is for a PR, put `Closes ENG-<n>` in the PR body and add the PR as a link on the issue. Don't move the issue's status in a PR hand-off; `linear-sync` and the Ready to Merge publisher do (`.claude/workflows/linear-status-routing.md`).
- **Rewrites.** Fetch the issue first, with its comments and relations. Keep every fact, link and decision: the ones a reader needs go in the body, the rest move into AI context. When asked to change one part, change only that part.

## 5. Read it back

Fetch every issue you created or changed and confirm: the title, body, label, status, assignee (none on a `Needs Ticket Owner` step before its hand-over), priority, project and other fields; every issue reference stored as a `[ENG-n](url)` link with no raw id or mention tag; relations and their direction; one `AI context.md` linked when required; one suggested implementation comment when a plan existed. Fix anything Linear changed and read it again. Report the issue link, what you set, what you left unset and anything you couldn't prove. If nothing was posted, say so plainly and give the paste-ready text.

## Examples

### Example 1: titles a reader with no context can follow
**Input:** "Clean up these titles." `Lead magnet Check Brand drops proof that is on the fetched page, and the dropped proof still reaches the page through the ad copy` · `HTTP Request step puts HTML in .data but spreads JSON to the top level` · `Lead search: collect or reconcile the signal-filter credit in seven edge cases`
**Good output:** `Lead magnet pages drop real proof but still show it in the ad copy` · `HTTP Request step returns web pages and JSON in different places` · `Charge both credits on every signal-filter lead search`
**Not:** keeping the originals because they're accurate, or a rewrite that's still vague or still in the system's words: `Our workflow builder guide says the wrong thing about broken lists` (wrong how?) rather than `Our workflow guide says a tag like [VIP] is ignored, but it's saved`; `The agent asks for a check when a big lead clear just needs another pass` (which agent? what's a lead clear?) rather than `The cold email agent asks for a check when deleting a big lead list just needs another pass`; `Managers open a no-show in Floor Command and it says "Scheduled"` (is that wrong?) rather than `Managers open a no-show in Floor Command and it incorrectly says "Scheduled"`.
**Why:** each original describes the code's behaviour, so a reader has to know the pipeline before they can tell what's wrong; the rewrites name what a user or teammate notices.
<!-- source: real, ENG-21012 and ENG-20942 (26 Nov 2026), ENG-20393 (mock-up approved 25 Nov 2026); the weak rewrites of ENG-18678, ENG-21009 and ENG-20330 came from this skill's own test run, and the ENG-21009 and ENG-20330 fixes from a reviewer, 26 Nov 2026 -->

### Example 2: a bug that buried its goal
**Input:** "Rewrite ENG-18062." Its 516 words opened with the mechanism ("the send is saved as unknown"), mixed code guards into Done when (`WHERE status = <expected>`), and never said what success looks like for a rep.
**Good output** (about 160 words):

````markdown
Reps can't tell when a text didn't send, so they wait instead of fixing the number or resending.

**Now:** texts Twilio refuses still show "checking" and can't be retried: 369 in one workspace in the 30 days to 9 Nov 2026, and 33 across two more.
**After:** a refused text shows "Not delivered" with Twilio's reason, and the rep can retry. A text that timed out still shows "checking".

**Done when**
- [ ] A refused text shows "Not delivered" with the reason, and retry works
- [ ] A timed-out text still shows "checking"
- [ ] After deploy: `post-deploy-checks/ENG-18062.json` finds 0 refused texts still "checking"

**Open question:** move the 402 old stuck texts to failed? Recommended yes, after a dry run. The engineering lead decides, because it's a production write.

**AI context:** [AI context.md](<url>): cause, status guard, files, the replica query.

**Example** (paraphrased): "I texted a lead and it still says checking. I can't resend it and nothing told me it failed."
````

**Not:** the original, where a reader met the cause and a diagram before learning what a rep would see afterwards.
**Why:** the problem, the after and the checks are what the PR is judged against, so they're all a reader sees; the mechanism lives in AI context.
<!-- source: real, ENG-18062 (9 Nov 2026), reshaped to the short format 25 Nov 2026 -->

### Example 3: review notes the request files under a master
**Input:** "From the code review of PR #9689 for the campaign agent chat, file the two non-blocking findings under the master ENG-19207."
**Good output:** fix the small one in the PR, and file the other as one issue, "Agent chat shows a raw error code when a reply fails to send", in the master's project, related to ENG-19207, not a sub-issue of it. The reply says: "Filed as a related follow-up rather than a sub-issue, because sub-issues are the plan for the goal and review notes aren't part of it."
**Not:** two new sub-issues under ENG-19207, because the request said "under".
**Why:** ENG-19207 grew to 57 sub-issues, 49 of them cancelled, mostly review notes, so its list stopped showing the goal moving.
<!-- source: real, ENG-19207 (57 sub-issues counted 25 Nov 2026); the follow-up title is constructed -->
