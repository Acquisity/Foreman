<!-- Synced from Acquisity/Acquisity .agents/skills/linear-issue at 56deb95716b969276559d2bfb2296d7d97205694. Do not edit here: change Acquisity's skill, and the daily linear-issue-skill workflow opens the sync PR (scripts/sync-linear-issue-skill.ts). -->

# Splitting work into several tickets

Read this when a plan, spec or conversation needs more than one ticket. Every ticket still uses the title and body rules in `SKILL.md`. Every extra ticket costs a full branch, review, QA and monitoring cycle, so make the fewest tickets that deliver the outcome, and lean towards bigger PRs. A person should be able to read the list and see the goal move as each ticket closes.

## 1. Gather and search

Read the plan, or the master's body, comments, sub-issues and milestone. Run the `SKILL.md` search separately for the master outcome and for every sub-issue outcome. When an existing issue owns one, don't duplicate it or quietly change it: rebuild the breakdown around it and show the change (Example 4).

## 2. Find the fewest tickets

Start from one ticket per user outcome. Add a ticket only when it:

- can ship, roll back or be prioritised on its own;
- has a different owner, security or data risk, rollout timing or QA;
- is a migration step that can't share a release with the next one;
- or still can't fit one PR after speculative scope is removed.

Schema, API, UI, setup, tests and cleanup for one feature are steps in one ticket when they share the reviewer, QA journey, release and rollback. A list of similar work (10 endpoints, 11 test areas) is a checklist inside one ticket. One outcome normally takes one to four tickets; with more, merge any two that share a reviewer, QA journey and release.

Count every ticket you'd create: masters, sub-issues and plain tickets. A whole breakdown normally fits in about 8. A big programme can need more, but give each ticket past 8 a one-line reason it can't merge. A master with one or two sub-issues is usually one bigger ticket.

Each ticket cuts through every layer it needs and can be shown on a preview once it lands. A backend-only ticket stands alone only when it's released, risky or rolled out on its own. A wide mechanical change (a column rename that breaks call sites everywhere) goes expand, then migrate call sites in batches, then contract.

## 3. Master or milestone

- **Master:** one outcome a person can see moving as its sub-issues close. Its body is the `SKILL.md` shape for the whole outcome. Done when holds the number we read after release (base, today's value, target, read date), only on the master. Under the opening lines, add `Design: [page title](<url>) (date)` when an approved design exists. Linear's sub-issue list shows the sub-issues, so the body doesn't list them.
- **Sub-issue:** its title names the part of the goal it delivers, in user terms, so the list reads as the plan. Its body holds only what's new to it, usually under 80 words, and Not doing names the sibling that owns nearby work. It gets an Example only when it has its own evidence. A sub-issue never has sub-issues of its own.
- **Milestone:** when the list still runs past about 8 after merging, or the parts are separate outcomes behind one number, make a project milestone holding several masters and plain tickets. Name it `Milestone: <improve a number or outcome>`. Its description is two or three lines (the outcome and why it matters, today's number with its base and source, the target and when it's read, who posts the number), then the Example. Bugs found along the way are plain tickets in the milestone.

Order lives in Linear's priority field and native blocked-by relations, never in the text. A blocker is a real dependency, never a way to say which ticket goes first.

For each Done when line, name what would show it false and check it's false today. Drop a line that only another ticket can make true or that restates the request. Drop a line that already passes too, unless it protects behaviour the change must keep (a regression the fix could cause, or a settled decision).

## 4. Check the list before publishing

Show the breakdown as a numbered list: per ticket, the **title**, **priority**, **blocked by** (or `None`) and **demo when done** (what someone can see on the preview once it lands). A ticket with no demo is a layer, so merge it into the ticket it serves. Group a milestone's tickets under their masters. Ask whether every ticket earns its own review and QA cycle, whether every blocker is real, and whether the priority order is right.

Publish only once the person who asked approves this exact list: titles, count, priorities, blockers and milestone. Any later change to the list needs approval again. When `build-and-fix` or `ai-pr-cycle` already recorded this exact list as approved, don't ask twice.

## 5. Publish and read back

Create the milestone first, then the master, then the sub-issues with blockers first, each with the master as parent, in the master's project and milestone. Set priorities, and add blocked-by relations with `mutation_issueRelationCreate` as `SKILL.md` section 4 says. Read back the milestone, the master, every sub-issue and every relation, and confirm each sits under the right parent, project and milestone with its approved priority. Body text never proves a relation was set. Then work the unblocked tickets in priority order, each in its own PR.

## Examples

### Example 1: several layers, one outcome
**Input:** "Make tickets so the AI SDR uses the prospect's job title and company. Split it into importing the fields, storing them on the lead, and passing them to the AI SDR."
**Good output:** one issue, "Let the AI SDR use each lead's job title and company", because it's one user outcome with one PR, one QA pass and one rollback.
**Not:** a master with three sub-issues, one per code layer.
**Why:** code layers aren't outcomes, and each extra issue adds a full PR, review and QA cycle that buys nothing here.
<!-- source: real, ENG-14729, which shipped as one PR (#6862), 6 Oct 2026; the three-way split request is constructed -->

### Example 2: a master whose sub-issues read as the plan
**Input:** "Break down the campaign agent page work: one page from Campaigns, preview what an ask changes, set every action at once, chat with the agent (needs the page first), approve and decline through the API, and stop the daily repeat of red warning emails."
**Good output:** master "Show clients what the cold email agent does and let them steer it" (why clients switch the agent off, Now, After, Done when with the 14-day answered-asks number, the design link, AI context and the Example), with six sub-issues:

```markdown
1. Add a Campaign agent page, opened from Campaigns        Priority: High    Blocked by: None
2. Show what each ask will change before users approve it  Priority: High    Blocked by: None
3. Let users set every agent action on one screen          Priority: Medium  Blocked by: None
4. Let users chat with the agent to ask why                Priority: Medium  Blocked by: 1
5. Let API users approve and decline asks                  Priority: Low     Blocked by: None
6. Send each red warning email once, not every day         Priority: Medium  Blocked by: None
```

**Not:** the old ENG-19207: 777 words, an execution order with raw issue ids, and 57 sub-issues, 49 of them cancelled, most of them PR review notes ("Agent settings API: keep the call host redirect text in one place").
**Why:** each title says which part of the goal it delivers, so a reader sees progress from the list alone; review notes were fixed in their PRs or filed as related follow-ups.
<!-- source: real, ENG-19207 mock-up approved 25 Nov 2026 -->

### Example 3: too big for one master, so a milestone
**Input:** "Plan the work to lift the AI SDR booked rate." The old master ENG-18086 had 100 sub-issues (82 done) and 9 more under those.
**Good output:** a milestone in the AI SDR V2 project:

```markdown
Milestone: Improve AI SDR meeting booked rate

More interested replies turn into booked meetings, because each lost reply is a lost sales call.
Today: 10.1% (369 booked of 3,670 interested replies, 11 Oct to 9 Nov 2026). Target: 15%, 4 weeks after the last fix ships (a recommendation). The AI SDR owner posts the weekly number here.

**Example** (paraphrased): "Plenty of people say yes to a call, but only one in ten ends up on my calendar."
```

with four masters, each with a short list of sub-issues: "Find out why interested replies don't get booked", "Book meetings on the right person's calendar", "Offer times the prospect can actually make", "Stop booked meetings falling through afterwards".
**Not:** one master with 100 sub-issues, or sub-issues with sub-issues of their own.
**Why:** a list nobody can scan hides whether the goal is moving; the milestone carries the number and each master is a list a person can read.
<!-- source: real, ENG-18086 mock-up approved 25 Nov 2026 -->

### Example 4: older tickets already own part of the outcome
**Input:** the search for an AI SDR follow-ups plan finds seven older open tickets about follow-up prompts, fabricated links and meeting reminders, and one more whose scheduler fixes are still wanted.
**Good output:** show the matches with a recommendation: mark the seven as duplicates of the matching new sub-issues, keep the scheduler ticket open for its own fixes, and move only its "circle back next week" part into the logging sub-issue. Publish after the person who asked decides.
**Not:** publishing new sub-issues beside the old tickets, or quietly closing the old ones.
**Why:** an existing ticket that owns an outcome is never duplicated or silently changed; the breakdown is rebuilt around it and shown again.
<!-- source: real, ENG-14756, decided 6 Oct 2026 -->
