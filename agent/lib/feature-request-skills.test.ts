import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const triageSkill = readFileSync(
  new URL("../skills/triage/SKILL.md", import.meta.url),
  "utf8"
);
const triageReportingReference = readFileSync(
  new URL("../skills/triage/references/reporting.md", import.meta.url),
  "utf8"
);
const handoffSkill = readFileSync(
  new URL(
    "../skills/triage/references/engineering-handoff.md",
    import.meta.url
  ),
  "utf8"
);
const extractInstruction = (skill: string, start: string, end: string) => {
  const startIndex = skill.indexOf(start);
  const endIndex = skill.indexOf(end, startIndex);

  assert.ok(startIndex >= 0);
  assert.ok(endIndex > startIndex);
  return skill.slice(startIndex, endIndex);
};

test("the engineering hand-off admits only a Bug, never a feature request (ENG-23988)", () => {
  const preconditions = extractInstruction(
    handoffSkill,
    "## Preconditions",
    "## Match by cause, not symptom"
  );
  assert.ok(
    preconditions.includes(
      "Stage 5 settled the classification as `Bug` and the handling path as `Engineering Todo`."
    )
  );
  assert.ok(
    preconditions.includes(
      "Never create a master for a feature request or a closed explanation"
    )
  );
  assert.equal(preconditions.includes("`Approved`"), false);
});

test("the engineering hand-off stops when the master's owner is outside the roster", () => {
  assert.ok(
    handoffSkill.includes(
      "When the tool refuses because the master's owner is not in the owner map, write nothing else"
    )
  );
});

test("a master carries only labels ENG has, and the read-back checks them (ENG-23988)", () => {
  const create = extractInstruction(
    handoffSkill,
    "## Create one master",
    "## Read back before finishing"
  );
  assert.ok(create.includes("labelled `Bug` and nothing else"));
  const reuse = extractInstruction(
    handoffSkill,
    "## Reuse an existing master",
    "## Create one master"
  );
  assert.ok(reuse.includes("Add `Bug` to the master"));
  assert.ok(reuse.includes("whenever it lacks `Bug`"));
  const readBack = extractInstruction(
    handoffSkill,
    "## Read back before finishing",
    "Hand back the master id"
  );
  assert.ok(readBack.includes("the `Bug` label"));
  for (const gone of ["`Area:`", "`Approved`", "`fast-lane`"]) {
    assert.equal(handoffSkill.includes(gone), false, gone);
  }
  const hotlane = readFileSync(
    new URL("../skills/triage/references/incident-hotlane.md", import.meta.url),
    "utf8"
  );
  assert.equal(hotlane.includes("proposed_label"), false);
});

test("Stage 5 hands decide_triage the ticket's own labels", () => {
  const stage = extractInstruction(
    triageSkill,
    "Call `decide_triage` with",
    "Unproven:"
  );
  assert.ok(stage.includes("the ticket's own labels as `ticketLabels`"));
  const tool = readFileSync(
    new URL("../tools/decide_triage.ts", import.meta.url),
    "utf8"
  );
  const start = tool.indexOf("ticketLabels: z");
  assert.ok(start >= 0, "decide_triage declares ticketLabels");
  const end = tool.indexOf("\n      ),\n", start);
  assert.ok(end > start, "the ticketLabels field closes");
  const field = tool.slice(start, end);
  assert.equal(field.includes(".optional()"), false);
});

test("the not-engineering branch covers a feature request waiting in Backlog", () => {
  assert.ok(
    triageSkill.includes(
      "A Feature Request waits in Backlog with James and never closes in triage"
    )
  );
  const branch = extractInstruction(
    triageSkill,
    "- Not engineering actionable",
    "- A `Bug` on `Engineering Todo`"
  );
  assert.ok(branch.includes("`Backlog/low-impact`"));
  assert.ok(branch.includes("`Feature Request`"));
  assert.equal(branch.includes("unless a lift is wanted"), false);
  assert.equal(branch.includes("closureHeld"), false);
  assert.ok(branch.includes('`grouping: "needs-grouping"`'));
});

test("the unblock never replaces the root cause or the master ticket", () => {
  const unblock = extractInstruction(
    triageSkill,
    "Find the unblock:",
    "Call `decide_triage` with"
  );
  assert.ok(
    unblock.includes(
      "The unblock never replaces the root cause or the master ticket."
    )
  );
});

test("the investigation document template records the handling path completion reads", () => {
  assert.ok(triageReportingReference.includes("**Handling path**:"));
});

test("an Intercom feature request is filed and runs the shared decision", () => {
  const intercom = readFileSync(
    new URL("../skills/triage/references/intercom-source.md", import.meta.url),
    "utf8"
  );
  assert.ok(
    intercom.includes(
      "File the customer report before Stage 5 when the evidence shows a `Bug`"
    )
  );
  assert.ok(intercom.includes("or a `Feature Request`"));
  assert.ok(intercom.includes("Then run Stages 5 to 7 on it"));
  assert.ok(
    triageSkill.includes(
      "- A `Bug` on `Engineering Todo`: follow [references/engineering-handoff.md]"
    )
  );
  assert.ok(
    triageSkill.includes(
      "- `Feature Request`: any ask for a new capability or a lifted limit, however infeasible."
    )
  );
});

test("a correction to a feature request supersedes its case because both use the source id", () => {
  const correction = extractInstruction(
    triageSkill,
    "A colleague correcting you",
    "## Intercom source"
  );
  const lookup = correction.indexOf(
    "look up the source's case with `search_investigation_memory` and its `sourceIssueId` (the ticket identifier, or `intercom:<conversation id>` for a ticketless Intercom case)"
  );
  const correct = correction.indexOf(
    "then `correct_investigation_case` on the active case"
  );
  assert.ok(lookup >= 0, "source-scoped lookup");
  assert.ok(correct > lookup, "corrects the active case after the lookup");
  assert.ok(
    correction.includes(
      "or a new case that puts your overturned conclusion in `ruledOut`"
    )
  );
  assert.ok(
    readFileSync(
      new URL(
        "../skills/triage/references/intercom-source.md",
        import.meta.url
      ),
      "utf8"
    ).includes(
      "Never create a placeholder issue and never ask for a Linear identifier."
    )
  );
});

test("the handling skill follows the returned decision instead of a 0.6 unproven rule (C4)", () => {
  assert.equal(
    triageSkill.includes(
      "below 0.6 on the classification or path it is `unproven`"
    ),
    false
  );
  assert.ok(
    triageSkill.includes(
      "Follow the returned decision: `unproven` only when it says so"
    )
  );
});
