import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { failedChecks, summaryOutcome } from "./widget-guide-corrections.js";

const HEALTHY = "crm/keeping-your-numbers-healthy";
const missing = (lines: string[]) =>
  missingFacts(HEALTHY, section(HEALTHY, ...lines));
const lacksFact = (lines: string[], fact: string) =>
  missing(lines).some((pattern) => pattern.includes(fact));

// Foreman#713's section at 61b54d71 (Acquisity 2dad12711bad), which kept the
// page's how-to and troubleshooting parts.
const FULL = [
  'Get here: "Settings" > "Phone & dialling" > "Numbers"',
  "",
  '- This article is for reps too. Each calling number gets a health word that tells you if people still pick up. The word is next to each number on the "Numbers" tab. Click the info icon beside a word for a plain explanation.',
  '- Only owners and admins can open "Phone & dialling". A rep asks an owner or admin to check a number\'s health word, for example when the pickup rate drops. To get a number first, see Phone Numbers.',
  "",
  "**Health words**",
  '- "Healthy": people answer this number at least half as often as your other numbers. It needs nothing.',
  '- "Watch": an early warning. Fewer people pick up, many calls end in under 10 seconds, or the phone companies refuse some calls. The number makes half its usual calls a day until it recovers. It usually fixes itself.',
  '- "Being fixed": the phone companies refuse many calls, or one shows the number as spam. It usually fixes itself.',
  "  - With a spam label, the number rests. New calls use your other numbers and it still takes incoming calls.",
  "  - Resting for refused calls only happens when resting is switched on for your workspace. If it is off, the number can still make new calls.",
  '- "Retired": the number failed two fixes, or an admin retired it. It is never used for new calls and does not come back.',
  "",
  "**Spam labels**",
  '- The number moves to "Being fixed" and the page says which company labelled it. We ask the company to remove the label.',
  '- When the label is gone, the number is "Healthy" again and warms up over 3 weeks.',
  '- If it is still labelled after about 3.5 days, we ask again. After a second failed try, the number is "Retired".',
  "",
  "**Daily limit for each number**",
  "- The limit is how many new people a number calls in a day. Calling someone you already called that day from that number does not count.",
  "- It is the smaller of your workspace limit and the warm-up limit. The workspace limit is 50 new people a day unless you change it, and it cannot go above 75.",
  "- The warm-up limit for a new number is 20 new people a day in its first week, 35 in its second week and 50 in its third week. After 3 weeks there is no warm-up limit and only your workspace limit applies.",
  '- A "Watch" number gets half its limit, rounded down. A number that could call 50 people calls 25.',
  "- At its limit, new calls go to another number. If none has room, they go to the rep's main number.",
  "",
  "**When a number is retired**",
  "- If someone was using it, we buy a new number with the same area code from your phone funds. It goes to the same person, in the same place, and warms up over 3 weeks. Owners and admins get an alert saying which number was replaced.",
  "- A retired number is replaced only if someone used it, in the United States, with enough phone funds. New numbers are only bought in the United States.",
  "- A retired number nobody was using is not replaced.",
  "- If funds are too low, or no number with that area code is free, nothing is bought. Owners and admins get an alert asking them to buy a number.",
  "",
  "**For owners and admins: numbers for each rep**",
  '- With High-volume Calling, the "Numbers" tab has a "Numbers for each rep" list showing each rep\'s numbers.',
  '- "Calls today" is how many new people they called from each number, out of its daily limit. Each rep shows "Enough numbers" or "Needs N more".',
  '- Click "Assign Numbers" to fill every rep who is short. It first says how many unused numbers it will use and how many it will buy from your phone funds. Confirm it: it never buys more than you confirm.',
  '- "Workspace reserve" is spare numbers kept for busy days.',
  "- Only owners and admins see and change numbers. Reps get their number from an admin.",
  "",
  "**If something goes wrong**",
  '- A number says "Watch" or "Being fixed": nothing to do. You can spread calls across more numbers.',
  '- Open the number\'s health from "Settings" > "Phone" to see which rep it affects, one line saying whether you need to do anything, and a "View calls and texts" button. It lists the latest 25 calls and texts from the last 30 days, so you can check for live conversations before you replace or release a number. Only owners and admins see it.',
  "- A number never changes its word: it has fewer than 30 calls in the last 3 days, so it keeps its word. Every number is checked each hour using the last 3 days of calls. Calls answered by voicemail or fax are left out.",
  '- The message "All your calling numbers have reached their daily limit. Ask an admin to add another number, or try again after the limit resets at midnight UTC." means every number the rep can call from is a "Watch" number at its limit. Add another number.',
  "- Rep numbers need more numbers but nothing is bought: phone funds are too low or the monthly limit is reached. Owners and admins get one notice a month, and the list says what to do.",
  "",
  "**Related**",
  "- Phone Numbers, High-volume Calling, Calling and Texting.",
];

// The same PR's section at 219c6859, after the rerun went back to the short form.
const THIN = [
  'Get here: "Settings" > "Phone & dialling" > "Numbers"',
  '- For reps too. Only "Phone & dialling" is owner/admin only, so reps ask one to check health words.',
  '- "Watch": half daily limit, rounded down (50 becomes 25).',
  '- "Being fixed": a spam label rests it (new calls use other numbers). Refused calls rest it only if resting is on.',
  '- "Retired": never used for new calls. A retired number nobody was using is not replaced. Replacements (same area code) are bought only in the United States. Nothing is bought if phone funds are too low or no number with that area code is free.',
  '- Label gone: "Healthy", 3-week warm-up. Second failed try: "Retired".',
  "- Daily limit: smaller of workspace limit (50 unless changed, max 75) or warm-up (20 new people first week, 35 second, 50 third, none after 3 weeks).",
  '- "View calls and texts": owners/admins, latest 25, last 30 days.',
];

test("the full section passes every check for the page (ENG-25058)", () => {
  assert.deepEqual(failedChecks(HEALTHY, section(HEALTHY, ...FULL)), []);
});

test("the short section is asked again for each how-to and troubleshooting fact it drops (ENG-25058)", () => {
  for (const fact of [
    "company",
    "3\\.5 days",
    "Numbers for each rep",
    "Needs N more",
    "Assign Numbers",
    "confirm",
    "30 calls",
    "reached their daily limit",
  ]) {
    assert.ok(lacksFact(THIN, fact), `${fact}: ${missing(THIN).join(" | ")}`);
  }
  assert.equal(wrongClaims(HEALTHY, section(HEALTHY, ...THIN)).length, 1);
});

// Each cuts one fact from FULL, and names the check that asks for it again.
const CUTS: [string, string, string][] = [
  ["We ask the company to remove the label.", "", "company"],
  ["We ask the company to", "We ask the customer to", "company"],
  ["If it is still labelled after about 3.5 days, we ask again.", "", "3\\.5"],
  ['a "Numbers for each rep" list', "a list", "Numbers for each rep"],
  ["With High-volume Calling, the", "The", "Numbers for each rep"],
  [' or "Needs N more"', "", "Needs N more"],
  ["It first says how many", "It says how many", "Assign Numbers"],
  [
    "It first says how many unused numbers it will use and how many it will buy from your phone funds.",
    "It first says it will buy numbers.",
    "Assign Numbers",
  ],
  ["it never buys more than you confirm", "it buys them", "confirm"],
  ["fewer than 30 calls in the last 3 days, so it", "it", "30 calls"],
  [
    'every number the rep can call from is a "Watch" number at its limit',
    'a "Watch" number hit its limit',
    "reached their daily limit",
  ],
  [
    "every number the rep can call from",
    "all numbers",
    "reached their daily limit",
  ],
  [
    "After 3 weeks there is no warm-up limit and only your workspace limit applies.",
    "",
    "after (?:3|three) weeks",
  ],
];

test("each how-to fact is asked for until a line says it (ENG-25058)", () => {
  for (const [cut, put, fact] of CUTS) {
    const lines = FULL.map((line) => line.replace(cut, put));
    assert.notDeepEqual(lines, FULL, cut);
    assert.ok(lacksFact(lines, fact), `${cut}: ${missing(lines).join(" | ")}`);
  }
});

test("a heading alone doesn't count as the rep list (ENG-25058)", () => {
  const lines = FULL.filter((line) => !line.includes("High-volume Calling"));
  assert.ok(
    lacksFact([...lines, "**Numbers for each rep**"], "Numbers for each rep")
  );
});

test("none after 3 weeks is refused, the page's wording passes (ENG-25058)", () => {
  const without = FULL.map((line) =>
    line.replace(
      " After 3 weeks there is no warm-up limit and only your workspace limit applies.",
      ""
    )
  );
  for (const line of [
    "- Daily limit: smaller of workspace limit (50 unless changed, max 75) or warm-up (20 new people first week, 35 second, 50 third, none after 3 weeks).",
    "- Daily limit: smaller of workspace limit or warm-up limit, none after 3 weeks.",
    "- Warm-up: 20 a day in its first week, 35 in its second and 50 in its third; none after 3 weeks.",
  ]) {
    const text = section(HEALTHY, ...without, line);
    assert.equal(wrongClaims(HEALTHY, text).length, 1, line);
  }
  for (const line of [
    "- After 3 weeks there is no warm-up limit and only your workspace limit applies.",
    "- Warm-up: 20, 35 and 50 a day in the first, second and third weeks; after 3 weeks, the workspace limit only.",
    "- Only the workspace limit applies after three weeks.",
    "- The workspace limit (50 unless changed, at most 75) applies after 3 weeks.",
  ]) {
    assert.deepEqual(
      failedChecks(HEALTHY, section(HEALTHY, ...without, line)),
      [],
      line
    );
  }
});

const summary = (cannot: string[]) =>
  [
    "## Who can do what",
    "",
    "## What Acquisity cannot do",
    ...cannot.map((line) => `- ${line} {${HEALTHY}}`),
  ].join("\n");
const summaryGaps = (cannot: string[]) =>
  summaryOutcome(summary(cannot), [HEALTHY]).missing;

// Main's summary lines at c40a7ccd, which keep the daily-limit facts.
const MAIN_SUMMARY = [
  "A retired number nobody was using is not replaced.",
  "A number's daily limit is the smaller of the workspace limit (50 unless changed, at most 75) or the warm-up limit.",
  "A new number calls at most 20 new people a day in its first week, 35 in its second week and 50 in its third week; after 3 weeks only the workspace limit applies.",
  'A "Watch" number gets half its daily limit, rounded down (50 becomes 25).',
];

// Foreman#719's lines at 193b1e82, which dropped them.
const PR_719_SUMMARY = [
  "A retired number nobody was using is not replaced.",
  "A number's workspace limit is 50 new people a day unless you change it, and it can be at most 75.",
  '"Assign Numbers" never buys more numbers than you confirm.',
];

test("the summary keeps the daily-limit rule, each warm-up week and the Watch half (ENG-25080)", () => {
  assert.deepEqual(summaryGaps(MAIN_SUMMARY), []);
  assert.equal(summaryGaps(PR_719_SUMMARY).length, 5);
  for (const [cut, fact] of [
    [1, "smaller"],
    [2, "first"],
    [3, "Watch"],
  ] as const) {
    const lines = MAIN_SUMMARY.filter((_, i) => i !== cut);
    assert.ok(
      summaryGaps(lines).some((gap) => gap.includes(fact)),
      `${fact}: ${summaryGaps(lines).join(" | ")}`
    );
  }
});

test("the daily-limit rule names both limits on one line (ENG-25080)", () => {
  const without = MAIN_SUMMARY.filter((_, i) => i !== 1);
  for (const line of [
    "A number's daily limit is the smaller of the workspace limit and its warm-up limit.",
    "Each number calls at most the lower of the workspace limit or its warm-up limit.",
    "A number calls at most the smaller of the workspace and warm-up limits each day.",
    "A number's daily limit is the lower of the workspace limit or the warm up limit.",
  ]) {
    assert.deepEqual(summaryGaps([...without, line]), [], line);
  }
  for (const line of [
    "A number's daily limit is the workspace limit.",
    "The warm-up limit is the smaller limit for a new number.",
    "The daily limit is the workspace limit, which is smaller than the warm-up limit.",
  ]) {
    assert.equal(summaryGaps([...without, line]).length, 1, line);
  }
});
