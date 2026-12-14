---
description: "The one guide for every Linear issue any agent files, in every repo and team. Every new issue gets a label, Todo status, an assignee, a priority (Medium unless urgent) and a project in the create call, plus its relations, then is read back. Write, rewrite or split Linear issues as short tickets anyone can read in under a minute with no context: a title in the user's words and the Bug or Feature template (section 3), every term explained, with detail in AI context. Use to create or rewrite an issue, file a bug or bug found during work, break a plan into a master, sub-issues or a milestone, or plan a change first with /ticket (references/plan-first.md)."
---

<!-- Synced from Acquisity/Acquisity .agents/skills/linear-issue at 6ca3950397fbcbd7edd1bc985ecaa8b453e382fe. Do not edit here: change Acquisity's skill, and the daily linear-issue-skill workflow opens the sync PR (scripts/sync-linear-issue-skill.ts). -->

In Foreman, file and edit issues only with the Linear tools your session has. Where this guide names Executor's `linear` tools, `/ticket` or Acquisity files, use your own tools and skip what you cannot reach. Your lane's skill names the fixed fields it keeps (a label a workflow reads, Triage while Foreman triages a delegated ticket, Backlog for a feature request); keep those and follow this guide for the rest.

# Linear issue

A ticket exists to change something for someone. Whoever opens it, with no context and without opening the code, should know in under a minute what's wrong or wanted, why it matters, and how we'll know it worked. Everything else (evidence, cause, code paths, the plan) lives in AI context, one click away.

Write every line as a person would say it to a teammate at their desk, about what users see and want. "Reps can't see why a text didn't send" passes. "`safelyMarkOperationAfterError` saves Twilio 4xx as `unknown`" belongs in AI context. Use the words the UI shows and the product words in `CONTEXT.md`.

Splitting work into several tickets (a master with sub-issues, or a milestone)? Read [references/breakdown.md](references/breakdown.md) after this file, before you draft.

Planning a change before anyone builds it (`/ticket`)? Read [references/plan-first.md](references/plan-first.md) after this file.

## 0. Should this be a ticket at all?

Follow-up issues are the exception.

- react_on_rails AGENTS.md: "Follow-up issues are the exception. Prefer fixing or declining review feedback in the PR. If deferred work remains valuable, present one bundled deferred-work summary and ask whether to track it. Prefer an existing issue; otherwise create at most one bundled issue per PR unless the user explicitly approves more."
- Mattermost AGENTS.md: "Do not file a bug report based only on reading the code." A suspected bug seen only in code, with no observed impact, isn't ticketed.
- Linear's zero-bugs policy: a bug is fixed or marked won't fix, never sent to Backlog. Features and ideas may go to Backlog.

Every bug ticket's **How to see it** names what was observed: a screenshot, a production count with its source, a Sentry, Raindrop, PostHog or support link, or steps someone ran. Add a screenshot whenever a screen shows it, and a small Mermaid flowchart when the problem crosses several steps or systems. Anything that needs a lot of context goes in the AI context doc, never the description. The title says what goes wrong for a person, in words anyone can follow.

**Every issue you create, whoever you are and whichever repo you're in, gets all of these in the create call**, then a read-back (section 5). Section 4 says how to pick each one.

- **Label:** exactly one type label, so tickets can be sorted and filtered: **Bug** (the product does something wrong or breaks), **Feature** (something users can't do yet), **Improvement** (it works, but could work better or be easier to use), **Performance** (anything about speed: slow pages, timeouts, long waits), **Savings** (lowers what we spend to run the product, such as model or data costs, with no change users notice), **Security** (users' or prospects' data or accounts at risk), **Design** (how it looks, with no change to what it does), **Refactor** (same behaviour, simpler code) or **Chore** (tests, CI and upkeep users never see). When you rewrite a ticket that has no type label, add one (106 of 108 tickets in three projects had none, 9 Dec 2026).
- **Status:** `Todo`. Triage and Backlog drop out of the working queue. A Bug never goes to Backlog: it is Todo or cancelled as won't fix.
- **Assignee:** the project's lead in Linear, or the person you're working for when the project has no lead, resolved to their Linear user ID (section 4, Fields). A `Needs ticket owner: ` step stays unassigned until the hand-over.
- **Priority:** `3` (Medium) unless the work says otherwise: `1` Urgent when a customer is blocked now, `2` High for a bug customers hit.
- **Project:** never empty.
- **Relations:** the issue or PR it came from, as a real relation, not only a link in the text.

An issue filed with only a team, title and description lands in Backlog with no owner, priority or project, where nobody sees it (ENG-22794, ENG-22827).

## 1. Find the evidence first

Answer each with evidence, not memory. The answers feed the body in one line each and go in full into AI context.

1. **What's true in production right now?** Look at one real customer: a workspace, a user, a campaign, a call. For a bug, what they see and how often, with proof (a replica count, a Sentry issue, an Axiom line, a PostHog funnel, a screenshot, a support thread, or steps you ran on `bun replay workspace`). For a feature, what they do today instead and what it costs them. Internal work (CI, tooling, docs) names one real instance instead: a PR, a run, a session.
2. **What should be true after the change?** The same customer, after: what they see or can do.
3. **How will we check that in production afterwards?** The query, event, log or screen that proves it, who reads it and when. A SQL or Axiom count that can run within seven days of deploy goes in a `post-deploy-checks/<ticket id>.json` file in the PR (`docs/agents/post-deploy-checks.md`); plan it on the replica first, because it must stay inside that page's plan limit. Any other check names who runs it, on what date, and where the result goes.

For an investigation, "after" is the decision the answer feeds, and "how we'll check" is where the answer is written down and who acts on it. Without proof, write "Not reproduced yet" in How to see it and say what you looked at in AI context. If you can't answer question 3, the goal isn't clear yet: make it an open question.

## 2. Title

Write the title last, after What's happening (bug) or What we want (feature) in section 3, because that line is already in the user's words: shorten it to about 10 to 15 words. Name the problem, never the fix. Clear beats short: never drop the feature name or what's wrong to save words. The title says what goes wrong for a person, or what they'll be able to do, the way they'd say it. Someone who has never seen the code, the PR or the conversation should recognise it at once.

End the title with what the problem costs the business or what fixing it gains, in a short clause: booked meetings, replies, spend or users' time. Leave "trust" out of titles; name the concrete cost instead. "AI SDR sends a list of times when a prospect names a free one, costing booked meetings"; "Agent adds leads to campaigns that are already bouncing, damaging users' inbox reputation" (9 Dec 2026). Up to about 18 words is fine when the cost clause needs it.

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

Two templates (Blaise, 9 Dec 2026). A **Bug** ticket uses the Bug template; every other ticket uses the Feature template. Both start with **Background**; after it, use the headings exactly as written, each as a bold label starting its own paragraph, with a blank line between sections. The quoted examples under each heading are the bar: match their length, plain words and concrete detail (who, roughly how many, what they see), and never write vaguer or longer than they do. Background explains any feature part a reader may not know, so a teammate in support can follow every later line.

Write in ASD-STE100 Simplified Technical English: short sentences (at most 20 words for steps, 25 for descriptions), one idea per sentence, active voice, and common words with one meaning each.

### Bug

**Background:** how this part of the product works today, so someone who has never seen it can follow: what the feature does for the user, what each named thing is, and where it shows. Two to four sentences.

- "The AI SDR reads each prospect's reply and sorts it: interested, question, objection or not interested. A 'not interested' reply gets a polite goodbye, and the campaign's remaining follow-ups to that prospect stop."
- "Users connect Zoom or Google Meet under conferencing in their settings. Connecting Zoom sends them to Zoom to sign in and approve, then back to Acquisity, and every meeting the AI SDR books after that gets a Zoom link."
- "The cold email agent asks a question in the agent feed when it needs a decision. Questions tied to a ready-made action get Yes and No buttons and are emailed to the owner; the rest can only be answered in the Acquisity Agent chat."

**What's happening:** one or two sentences, in the UI's words.

- "When an Incubator member clicks Launch campaign, the page goes blank and the campaign stays in draft."
- "The AI Business Partner tells Done For You members to build their own website, even though our team builds it for them."
- "Members who change their niche still get the old 1,000 leads on the Campaigns page."

**What should happen:** one sentence.

- "The campaign launches and the member lands on the campaign page with a 'Sending soon' badge."
- "It should tell them the team is building it and point them to their website brief."
- "The leads should refresh for the new niche within about an hour."

**Who it hits and how bad:** who, roughly how many, what it costs them. Link the ticket or post.

- "Every Incubator 2.0 member trying to launch, about 40 this week. They can't send a single email until it's fixed, and three have opened support tickets."
- "Done For You members asking about their website, maybe 10 a week. Nothing breaks, but they get confused and some start building a site we're already building."
- "Only members who change their niche after onboarding, a handful a month. Annoying, not urgent."

**How to see it:** numbered steps someone else can follow, then the proof.

- "1. Log in as the Incubator 2.0 QA account. 2. Go to Campaigns. 3. Click Launch campaign on the draft. The page goes white (screenshot below)."
- "Ask the AI Business Partner 'how do I build my website?' as the DFY QA account. It answers with the do-it-yourself steps."
- "Not reproduced yet. Rose saw it on a member's account (link to Jam); the QA accounts behave normally."

**What we know so far:** cause, timing, related work. Mark guesses as guesses.

- "Started after Tuesday's release. My guess is the new plan check, since it's the only change on that page."
- "The help center has no article on the Done For You website, so the AI falls back to the course lesson, which is written for do-it-yourself members."
- "No idea yet. Logs show the leads job running, but with the old niche."

### Feature

**Background:** as for bugs: how this part of the product works today, in two to four sentences.

**What we want:** one or two sentences on what someone can do afterwards.

- "When the AI Business Partner can't answer something, it drafts the missing help article and an admin approves it from Slack."
- "Members can see when their inboxes will be ready instead of guessing."
- "Staff can see when a member last opened their private messages."

**Why:** what it costs today and who asked. One number if there is one.

- "76 unanswered-question drafts are sitting untouched because nobody looks at the admin page."
- "'When will my inboxes be ready?' is one of the five most asked questions in the community, and staff answer it by hand every day."
- "Blaise asked for it after two members said they never got a reply that was sitting in their messages."

**How it should work:** page by page from the user's side. One `###` per page, message, or email, headed with its user-facing name (and route), then one or two lines.

- "### Slack message — Shows the member's question, the drafted answer, and Approve, Reject and Edit buttons."
- "### Inboxes page (/inboxes) — Each inbox shows 'Ready in about 2 days' until it's set up, then 'Ready'."
- "### Member profile, staff view — A line under the name: 'Last opened messages 3 days ago'."

### Under either template

- **Screenshots:** when the problem shows on a screen, upload it under How to see it, captured on the local dev server or a preview with test data, never a customer's screen with their data.
- **Checkable:** review holds the PR to What should happen and How it should work, so each line must be something a person can check in the app. A code constraint goes in AI context.
- **Customers:** name a workspace by a link or its ID, never by its name or people's emails.
- **AI context:** everything an implementer needs and a reader doesn't: cause, files, queries, settings, edge cases, baselines. When the ticket comes from real implementation, review, QA, incident or planning work, create `AI context.md` per [references/ai-context.md](references/ai-context.md). A small, self-contained ticket puts that detail as bullets in Linear's collapsible section instead: a line `+++ For whoever builds it`, the bullets, then a line `+++`. Never an HTML `<details>` block, which Linear shows as raw tags.

Link issues as `[ENG-123](https://linear.app/acquisity/issue/ENG-123)`, and PRs, documents and sources as `[text](<url>)`, never as a bare id, a mention tag or a local path. Never mention Claude, Codex or AI authorship except the `AI context.md` title. Write what the work needs ("needs a dry run before it runs"), never who is waiting on whom.

## 4. Search, then create or update

Reach Linear through the Executor MCP's `linear` integration, which is signed in to the Acquisity workspace: in `execute`, find the tools with `tools.search({ namespace: "linear", query: "issues" })` and use the paths it returns (on 20 Nov 2026 they were GraphQL-shaped, such as `query_searchIssues`, `query_issue`, `query_projects`, `mutation_issueCreate` and `mutation_issueUpdate`). A write pauses for approval. Accept it yourself only for this task's own ticket (creating it, creating its `AI context.md` and editing the description to link it, linking the PR, commenting on it), which the user asked for or the PR needs. The ticket for build-and-fix Reflect's skill-edit PR counts as the task's own. Ask before any other write. Don't hand creating the ticket back to the user. If no connection works, say which one failed and mark the ticket step BLOCKED.

- **Search first.** Run a few short queries (the outcome in plain words, the symptom, the feature name, related PR or ticket ids) across open, done, cancelled and duplicate issues with `includeArchived: true`. Judge each match by outcome, not keywords. When an issue already owns the outcome, don't create another: use it, add what this work learned as a comment, and change it only when the request covers that. A close match with a different outcome becomes a `relatedTo` relation.
- **One issue per user outcome.** Prefer one bigger PR to several small tickets: code layers (schema, API, UI, tests) are steps in one ticket, not tickets. Split only when parts ship or roll back on their own ([references/breakdown.md](references/breakdown.md)).
- **Review notes aren't tickets.** Fix a review note, test fix or refactor in the PR, or decline it in the review thread with a reason. File at most one bundled follow-up issue per PR, and only for a problem a user hit or a production count shows. Put it in the same project, related to the master, not a sub-issue of it, even when the request says to file them under the master; say why in your reply (Example 3).
- **Fields.** File code tickets in the **Acquisity** team (`ENG`), not the legacy `AIAA` team. Add one type label from the Label list in section 0. Keep every field the user gave. Without a status, set `Todo`, because Triage and Backlog drop out of the working queue; a Bug never goes to Backlog, so it is `Todo` or cancelled as won't fix. Without an assignee, assign the project's lead in Linear (read `project { lead { id } }` when you pick the project); only when the project has no lead, assign the person you're working for (for a follow-up found during other work, the owner of that work's issue), resolved to their Linear user ID; through Executor, "me" is whoever owns the connection. Project leads are the source of truth, kept current in Linear, so never copy an owner list into a prompt or skill (Aaron, 8 Dec 2026, ENG-23758). Without a priority, set `3` (Medium); `1` (Urgent) when a customer is blocked now, `2` (High) for a bug customers hit.
- **Steps only a person can do** (a production setting, a secret, a supplier or org setting): file each as its own sub-issue (`parentId`), titled `Needs ticket owner: ` followed by the action ("Needs ticket owner: Set `FOO_URL` in Vercel production for apps/web"), labelled `Chore` and left unassigned, with what to set, where, and how to check it worked (never a secret's value). Check the parent's sub-issues first, so a step is filed once. Leave them unassigned while the parent's work goes on, so they reach a person together instead of getting lost one by one. Whoever finishes the parent's work hands them over: assign each open one to the parent issue's owner (or whoever your own instructions name), and list them in the order to do them, with links, in one comment on the parent. Hand a step over at once, and ask its owner where you're working, only when the work can't move without it (the build, tests or proof can't run, or the merge would break production) or it takes days to come through (a supplier approval, a new account, a DNS change). Never close one yourself while the parent's work goes on: closing a parent's last open sub-issue closes the parent too (ENG-20870).
- **Project.** Put every issue in a project, because issues without one drop out of the views the team plans from. List the team's active projects, pick the one whose area owns the outcome, and when two fit, pick the one the related issues sit in. When none fits, ask the person you're working for; never leave it empty. The one exception is a sandbox or test team such as `SAN`, which may have no fitting project or label: leave that field empty, don't create one, and say in your report which field you left empty and why.
- **Relations.** Set `parentId` in the create call. Add every other link afterwards with `mutation_issueRelationCreate` (`issueId`, `relatedIssueId`, `type`): for "B is blocked by A", `issueId` A, `relatedIssueId` B, type `blocks`; for a related issue, type `related`; for a duplicate, `issueId` the duplicate, `relatedIssueId` the issue that owns the outcome, type `duplicate`. A link in the text doesn't replace them. To replace a ticket, create the new one, move its parent, blocker and related links, then add a `duplicate` relation from the old one to the new one.
- **PRs.** When the ticket is for a PR, put `Closes ENG-<n>` in the PR body and add the PR as a link on the issue. Don't move the issue's status in a PR hand-off; `linear-sync` and the Ready to Merge publisher do (`.claude/workflows/linear-status-routing.md`).
- **Rewrites.** Fetch the issue first, with its comments and relations. Keep every fact, link and decision: the ones a reader needs go in the body, the rest move into AI context. When asked to change one part, change only that part.

## 5. Read it back

Fetch every issue you created or changed and confirm: the title, body, label, status, assignee (none on a `Needs ticket owner: ` step before its hand-over; the step also keeps its title prefix and the `Chore` label), priority, project and other fields; every issue reference stored as a `[ENG-n](url)` link with no raw id or mention tag; relations and their direction; one `AI context.md` linked when required; one suggested implementation comment when a plan existed. Fix anything Linear changed and read it again. Report the issue link, what you set, what you left unset and anything you couldn't prove. If nothing was posted, say so plainly and give the paste-ready text.

## Examples

### Example 1: titles a reader with no context can follow
**Input:** "Clean up these titles." `Lead magnet Check Brand drops proof that is on the fetched page, and the dropped proof still reaches the page through the ad copy` · `HTTP Request step puts HTML in .data but spreads JSON to the top level` · `Lead search: collect or reconcile the signal-filter credit in seven edge cases`
**Good output:** `Lead magnet pages drop real proof but still show it in the ad copy` · `HTTP Request step returns web pages and JSON in different places` · `Charge both credits on every signal-filter lead search`
**Not:** keeping the originals because they're accurate, or a rewrite that's still vague or still in the system's words: `Our workflow builder guide says the wrong thing about broken lists` (wrong how?) rather than `Our workflow guide says a tag like [VIP] is ignored, but it's saved`; `The agent asks for a check when a big lead clear just needs another pass` (which agent? what's a lead clear?) rather than `The cold email agent asks for a check when deleting a big lead list just needs another pass`; `Managers open a no-show in Floor Command and it says "Scheduled"` (is that wrong?) rather than `Managers open a no-show in Floor Command and it incorrectly says "Scheduled"`.
**Why:** each original describes the code's behaviour, so a reader has to know the pipeline before they can tell what's wrong; the rewrites name what a user or teammate notices.
<!-- source: real, ENG-21012 and ENG-20942 (26 Nov 2026), ENG-20393 (mock-up approved 25 Nov 2026); the weak rewrites of ENG-18678, ENG-21009 and ENG-20330 came from this skill's own test run, and the ENG-21009 and ENG-20330 fixes from a reviewer, 26 Nov 2026 -->

### Example 2: a bug that buried its goal
**Input:** "Rewrite ENG-18062." Its 516 words opened with the mechanism ("the send is saved as unknown"), mixed code guards into its checks (`WHERE status = <expected>`), and never said what a rep would see.
**Good output**, titled "Reps can't see when a text didn't send, so they can't resend it":

````markdown
**Background:** reps text leads from a deal. Each text shows its status under it: checking, delivered or not delivered.

**What's happening:** when a text is refused, the rep's screen keeps saying "checking" and there's no way to retry.

**What should happen:** the text shows "Not delivered" with the reason, and the rep can retry.

**Who it hits and how bad:** reps texting leads: 369 texts in one workspace in the 30 days to 9 Nov 2026, and 33 across two more. They wait on a text that will never arrive instead of fixing the number or resending.

**How to see it:** 1. Send a text to an invalid number from a deal. 2. Watch the message. It stays on "checking" (screenshot below).

**What we know so far:** the refusal is saved as an unknown state, so the screen never updates. Started with the new texting setup in October.

+++ For whoever builds it
- Cause, status guard, files and the replica query.
+++
````

**Not:** the original, where a reader met the cause and a diagram before learning what a rep would see.
**Why:** what's happening, what should happen and how bad it is are what the PR is judged against, so they come first; the mechanism sits under What we know so far or in AI context.
<!-- source: real, ENG-18062 (9 Nov 2026), reshaped 25 Nov and 9 Dec 2026 -->

### Example 3: review notes the request files under a master
**Input:** "From the code review of PR #9689 for the campaign agent chat, file the two non-blocking findings under the master ENG-19207."
**Good output:** fix the small one in the PR. Decline the other in the review thread with its reason, unless a user hit it or a production count shows it. If so, file one bundled issue, "Agent chat shows a raw error code when a reply fails to send", with a How to see it section, in the master's project, related to ENG-19207, not a sub-issue of it. The reply says: "Filed one related follow-up rather than a sub-issue, because sub-issues are the plan for the goal and review notes aren't part of it."
**Not:** two new sub-issues under ENG-19207, because the request said "under", or a ticket for a finding nobody hit.
**Why:** ENG-19207 grew to 57 sub-issues, 49 of them cancelled, mostly review notes, so its list stopped showing the goal moving.
<!-- source: real, ENG-19207 (57 sub-issues counted 25 Nov 2026); the follow-up title is constructed -->
