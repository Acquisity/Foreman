import assert from "node:assert/strict";
import { test } from "node:test";
import type { GuideLimits } from "./widget-guide-cache.js";
import { thinnedSummaryLines } from "./widget-guide-thinned-summary.js";

const FIELDS = "workspace-settings/records-and-fields";

// Foreman#768's records-and-fields section at c6496176168f, from Acquisity
// a387ff4e983e (ENG-25203).
const SECTION = `### Records & fields {slug: ${FIELDS}}
- "Do not contact": while a person has it, emails, texts and calls to them from Acquisity are blocked, and the buttons say why. It also covers email addresses and phone numbers added later, and blocks the "Send Email" and "Schedule Email" workflow steps. It can't stop a call started from a phone number link outside Acquisity.
- Clearing the status removes only the blocks it added. Someone who replied STOP to a text, or was marked do not contact by hand, stays blocked.
- The old Status is used only to check "Old Status" and isn't kept in the run. Anyone who can see the workflow's runs sees the new Status in them. You can retry or replay a run while the workflow keeps the same Status Changed trigger. If the trigger changed since that run, start a new run.`;

// Main's lines at 1716a1b1 and Foreman#768's rewrites of them.
const DO_NOT_CONTACT = `- The "Do not contact" status blocks emails, texts and calls from Acquisity, including the "Send Email" and "Schedule Email" workflow steps, but it can't stop a call started from a phone number link outside Acquisity. {${FIELDS}}`;
const CLEARING = `- Clearing a status removes only the blocks it added. Someone who replied STOP to a text or was marked do not contact by hand stays blocked. {${FIELDS}}`;
const RETRY = `- The old Status is used only for the "Old Status" filter and isn't kept in the run. You can retry or replay a run only while the workflow keeps the same Status Changed trigger. If the trigger changed since, start a new run. {${FIELDS}}`;
const MAIN = [DO_NOT_CONTACT, CLEARING, RETRY];
const REWRITE = [
  `- "Do not contact" can't stop a call started from a phone number link outside Acquisity. {${FIELDS}}`,
  `- Clearing a status removes only the blocks it added. Someone who replied STOP to a text, or was marked do not contact by hand, stays blocked. {${FIELDS}}`,
  `- A run can be retried or replayed only while the workflow keeps the same Status Changed trigger. If the trigger changed since that run, start a new run. {${FIELDS}}`,
  `- The old Status is used only to check "Old Status" and isn't kept in the run. {${FIELDS}}`,
];

const limits = (cannot: string[]): Map<string, GuideLimits> =>
  new Map([[FIELDS, { cannot, who: [] }]]);
const previous = (section = SECTION) => ({
  limits: limits(MAIN),
  sections: new Map([[FIELDS, section]]),
});

test("a rewrite that keeps only a line's exception is listed with what it lost", () => {
  assert.deepEqual(thinnedSummaryLines(limits(REWRITE), previous()), [
    `thinned: ${DO_NOT_CONTACT} (rewrite lacks: status, blocks, email, texts, send, schedule, workflow, steps)`,
  ]);
});

test("rewordings, reinflections and unchanged summaries are not listed", () => {
  const kept = [
    `- "Do not contact" blocks emails, texts and calls from Acquisity, and the "Send Email" and "Schedule Email" workflow steps, including calls it can't stop from a phone number link outside Acquisity. {${FIELDS}}`,
    ...REWRITE.slice(1),
  ];
  assert.deepEqual(thinnedSummaryLines(limits(kept), previous()), []);
  assert.deepEqual(thinnedSummaryLines(limits(MAIN), previous()), []);
});

test("a fact the section no longer states is not listed", () => {
  const section = SECTION.split("\n")
    .filter((line) => !line.includes("blocks"))
    .join("\n");
  assert.deepEqual(thinnedSummaryLines(limits(REWRITE), previous(section)), []);
});

test("a rewrite citing a gated part of the page counts for the page", () => {
  const part = `${FIELDS}@crm`;
  const moved = new Map<string, GuideLimits>([
    [FIELDS, { cannot: REWRITE, who: [] }],
    [
      part,
      {
        cannot: [
          `- "Do not contact" blocks emails, texts and calls from Acquisity, including the "Send Email" and "Schedule Email" workflow steps. {${part}}`,
        ],
        who: [],
      },
    ],
  ]);
  assert.deepEqual(thinnedSummaryLines(moved, previous()), []);
});

test("short lines that each share one of a dropped line's words don't hide it", () => {
  const scattered = [
    ...REWRITE,
    `- Blocks expire. {${FIELDS}}`,
    `- Emails queue. {${FIELDS}}`,
    `- Texts queue. {${FIELDS}}`,
    `- Sending pauses. {${FIELDS}}`,
    `- Schedules expire. {${FIELDS}}`,
    `- Workflow steps queue. {${FIELDS}}`,
    `- Status expires. {${FIELDS}}`,
  ];
  assert.equal(thinnedSummaryLines(limits(scattered), previous()).length, 1);
});

test("plural and singular forms ending in -ing or -ss are one word", () => {
  const line = `- Only an Owner changes workspace settings, email addresses and member access. {${FIELDS}}`;
  const section = `${SECTION}\n- Only an Owner changes workspace settings, email addresses and member access.`;
  assert.deepEqual(
    thinnedSummaryLines(
      limits([
        `- Only an Owner changes a workspace setting, an email address or a member's accessed records. {${FIELDS}}`,
      ]),
      { limits: limits([line]), sections: new Map([[FIELDS, section]]) }
    ),
    []
  );
});

test("a short line no rewrite holds is listed, and one a rewrite holds is not", () => {
  // Two fact words can't reach MIN_LOST: such lines vanished unlisted (ENG-26424).
  const short = `- Owners export contacts. {${FIELDS}}`;
  const main = {
    limits: limits([...MAIN, short]),
    sections: new Map([[FIELDS, `${SECTION}\n- Owners can export contacts.`]]),
  };
  assert.deepEqual(thinnedSummaryLines(limits(MAIN), main), [
    `thinned: ${short} (rewrite lacks: export, contacts)`,
  ]);
  assert.deepEqual(
    thinnedSummaryLines(
      limits([...MAIN, `- Contacts can be exported by Owners. {${FIELDS}}`]),
      main
    ),
    []
  );
});

test("a short line is not held by a rewrite that lacks its roles", () => {
  // Main's "Everything it did" line and its Undo line, which holds "only"
  // and "everything" too, at agent/lib/widget-product-guide.ts (ENG-26424).
  const everything = `- Only Owners and Admins see "Everything it did". {${FIELDS}}`;
  const undo = `- Undo works only on the last change, not on everything in the run. {${FIELDS}}`;
  const main = {
    limits: limits([...MAIN, everything]),
    sections: new Map([
      [FIELDS, `${SECTION}\n- Only Owners and Admins see "Everything it did".`],
    ]),
  };
  assert.equal(thinnedSummaryLines(limits([...MAIN, undo]), main).length, 1);
});
