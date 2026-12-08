<!-- Synced from Acquisity/Acquisity .agents/skills/linear-issue at 56deb95716b969276559d2bfb2296d7d97205694. Do not edit here: change Acquisity's skill, and the daily linear-issue-skill workflow opens the sync PR (scripts/sync-linear-issue-skill.ts). -->

# AI context, the implementation comment, diagrams and affected workspaces

Read this when a ticket comes out of real implementation, review, QA, incident or planning work, or an implementer will need point-in-time code, schema, provider or test detail. The ticket body stays short; this is where the detail goes.

## AI context.md

Create one issue-scoped Linear document titled exactly `AI context.md`, after the issue exists, then put its URL in the ticket's `**AI context:**` line. If issue documents aren't available, attach a UTF-8 file `ai-context.md` (`text/markdown`) with the upload flow in the affected-workspace section below, and say you used the fallback. Never create both. Reuse an existing one rather than adding a second; update it only when the request covers that ticket.

Use these sections in order, leaving out any that can't apply:

```markdown
# AI context

## Goal and user impact
## Why this is separate work        (what the originating PR deliberately leaves alone)
## Source work                      (ticket and PR links, the reviewed head SHA, the date captured)
## Current behaviour and evidence   (the queries, counts, logs and cause; guesses marked as guesses)
## Settled decisions and constraints
## Proposed implementation          (labelled as suggestions)
## Tests and QA
## Open questions                   (each with a recommended answer)
## Freshness warning                (re-read the ticket, PR, code and schema before building)
```

Summarise; never paste a conversation, transcript or long review log. The ticket body is the contract, so AI context can explain and recommend but never add requirements. Use repo-relative paths and real links, never local or temporary paths. Never include secrets, connection strings, personal data, customer names or production row dumps. Keep facts, decisions, suggestions and open questions apart.

## Suggested implementation comment

When a plan exists, post one comment right after creating the issue, because few people open `AI context.md`:

```markdown
**Suggested implementation**

**Confidence: medium.** What it's based on, in one sentence. It's a suggestion: if you find a better way, take it and say why in the PR.

- Approach: one or two sentences, starting with the smallest fix that removes the cause.
- Steps, in order.
- Where in the code: functions and files as links at a commit.
- Risks and gotchas.
- Still open: anything not decided.

Full detail: [AI context.md](<url>)
```

Confidence is **high** when checked against the code at a named commit and proved (a merged PR, a prototype or a reproducing test), **medium** when traced through the code but not run, and **low** for an outline from the ticket's evidence. Post no comment when no plan exists.

## Diagrams

Draw one only when the code path isn't clear from one sentence; never for copy, config or metadata changes. Put it in `AI context.md` or the folded section, never in the body, because previews and notifications show the raw source.

- Use a fenced `mermaid` block (`flowchart TD` or `sequenceDiagram`), which Linear renders. Use an uploaded PNG at most 1600 px wide only when Mermaid can't show the point.
- At most 6 boxes and 5 words a box, under about 600 px wide, because Linear shrinks wider diagrams until they can't be read. Start a changed box with `NEW:` or `CHANGED:`. No colours, links or production identifiers.
- On a master, show the shared path with each sub-issue's change point numbered.
- Read back that the persisted `mermaid` block kept its source; if Linear changed it twice, use an image.

## Affected-workspace list

A bug that hits customers gets a Markdown file attached to the issue listing every affected workspace, so support can contact people without rerunning the query. Pull it from the read-only production replica. One row per workspace: name, slug, count, first and last date, the user whose setup matters, and the owners' emails, with the date read, totals and column meanings at the top. It holds customer emails, so keep it out of the description, git and shared pages: store it in the session scratchpad and attach it with Linear's upload flow (`fileUpload` for a signed URL, a raw PUT, then `attachmentCreate` on the issue). The body's Now line names the attachment.
