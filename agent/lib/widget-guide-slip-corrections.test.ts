import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionNotes,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const CHATS = "ai-consultant/acquisity-agent/chats";
const IMPORTING = "crm/importing";
const MY_DAY = "crm/my-day";
const NUMBERS = "crm/phone-numbers";
const OWN_NUMBER = "crm/calling-from-your-own-number";
const SEVERAL = "crm/calling-several-people-at-once";
const PLAIN_INSTRUCTION = /tell anyone else to ask an owner or an admin/u;
const QUOTED_REPLY = /"Ask an owner/u;

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

const refusedLines = (cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

// Wrong lines are main's guide at Acquisity 99d1a7abf50a (ENG-23032).
test("a summary line saying automatic numbers are US only is refused", () => {
  const wrong = [
    `- Automatic numbers and the area code search for requesting a number are US only. {${NUMBERS}}`,
    `- Automatic numbers are only available in the United States. {${NUMBERS}}`,
  ];
  const right = [
    `- New numbers can only be bought in the United States; elsewhere a spare number is reused. {${NUMBERS}}`,
    `- "Automatic numbers" card: spare number (unused 30 days) first, else buys (US only). {${NUMBERS}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

test("the chats section must say Owners and Admins can't open a personal chat", () => {
  const thin = section(
    CHATS,
    '- Default "Personal"; Owner/Admin: "Settings" > "General" > "Chat sharing" > "Shared with your team".'
  );
  const full = section(
    CHATS,
    '- Chats are "Personal" by default: only the starter can open one, and Owners and Admins can\'t open it either.'
  );
  assert.equal(sectionProblems(CHATS, thin).length, 1);
  assert.deepEqual(sectionProblems(CHATS, full), []);
});

test("the facts the guide never kept are required", () => {
  assert.equal(
    sectionProblems(
      MY_DAY,
      section(MY_DAY, '- "Add task"; "Today" follows your time zone.')
    ).length,
    1
  );
  assert.deepEqual(
    sectionProblems(
      MY_DAY,
      section(
        MY_DAY,
        '- "Add task"; "Today" follows your time zone; "Action queue": priority follow-ups.'
      )
    ),
    []
  );
  assert.equal(
    sectionProblems(
      IMPORTING,
      section(IMPORTING, "- Deals: pipeline and stage columns.")
    ).length,
    1
  );
  assert.deepEqual(
    sectionProblems(
      IMPORTING,
      section(
        IMPORTING,
        '- Missing pipelines and stages are added, so check the spelling: "Proposall" adds a second stage.'
      )
    ),
    []
  );
  assert.equal(
    sectionProblems(
      OWN_NUMBER,
      section(
        OWN_NUMBER,
        '- Owners and admins assign numbers: "Assign member".'
      )
    ).length,
    2
  );
});

test("the second-person message note gives a plain instruction, not a quote to repeat", () => {
  const [note] = correctionNotes(SEVERAL);
  assert.match(note ?? "", PLAIN_INSTRUCTION);
  assert.doesNotMatch(note ?? "", QUOTED_REPLY);
});
