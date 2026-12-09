import assert from "node:assert/strict";
import { test } from "node:test";
import {
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const CHATS = "ai-consultant/acquisity-agent/chats";
const IMPORTING = "crm/importing";
const MY_DAY = "crm/my-day";
const NUMBERS = "crm/phone-numbers";
const OWN_NUMBER = "crm/calling-from-your-own-number";
const SEVERAL = "crm/calling-several-people-at-once";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

const refusedLines = (cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

// Wrong lines are main's guide at Acquisity 99d1a7abf50a (ENG-23032).
test("a summary line saying automatic numbers are US only is refused", () => {
  const wrong = [
    `- Automatic numbers and the area code search for requesting a number are US only. {${NUMBERS}}`,
    `- Automatic numbers are only available in the United States. {${NUMBERS}}`,
    `- Automatic numbers work only in the US. {${NUMBERS}}`,
    `- Automatic numbers are limited to the US. {${NUMBERS}}`,
  ];
  const right = [
    `- New numbers can only be bought in the United States; elsewhere a spare number is reused. {${NUMBERS}}`,
    `- "Automatic numbers" card: spare number (unused 30 days) first, else buys (US only). {${NUMBERS}}`,
    `- Automatic numbers reuse a spare number first, and buying a new one is US only. {${NUMBERS}}`,
    `- Automatic numbers reuse spare numbers outside the US, but new purchases are US only. {${NUMBERS}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

test("a line saying only admins give out numbers is refused", () => {
  const wrong = [
    `- Admins assign numbers through the "Numbers" tab > "Assign member". {${OWN_NUMBER}}`,
    `- Admins: "Numbers" tab > "Assign member". {${OWN_NUMBER}}`,
  ];
  const right = [
    `- Owners and admins assign numbers: "Assign member", "Reassign member" or "Hand over". {${OWN_NUMBER}}`,
    `- Owners/admins give a rep a number on the "Numbers" tab. {${OWN_NUMBER}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
  for (const line of wrong) {
    assert.notDeepEqual(
      sectionProblems(OWN_NUMBER, section(OWN_NUMBER, line)),
      []
    );
  }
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
  const otherSubject = section(
    CHATS,
    '- Default "Personal"; Owner/Admin: "Settings" > "General" > "Chat sharing" > "Shared with your team"; Members can\'t change it.',
    '- Owners and Admins can switch "Chat sharing"; Members cannot.'
  );
  assert.equal(sectionProblems(CHATS, thin).length, 1);
  assert.equal(sectionProblems(CHATS, otherSubject).length, 1);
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
      section(IMPORTING, '- Deals: "Pipeline" and "Stage" columns.')
    ).length,
    1
  );
  assert.deepEqual(
    sectionProblems(
      IMPORTING,
      section(
        IMPORTING,
        '- Deals: one pipeline, or "Pipeline" and "Stage" columns. Missing pipelines and stages are added, so check the spelling: "Proposall" adds a second stage.'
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

test("the leaked review-note line about the second-person message is refused", () => {
  const leaked = `- Owners and admins can change "Message when a second person answers" under "Settings" > "Phone" > "Calling"; the guide's review note says to tell others to ask an owner or an admin, because only they can see and change it. {${SEVERAL}}`;
  const plain = `- Owners and admins change "Message when a second person answers"; anyone else asks an owner or an admin. {${SEVERAL}}`;
  assert.deepEqual(refusedLines([leaked, plain]), [leaked]);
});
