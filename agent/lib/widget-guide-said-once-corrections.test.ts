import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { batchRefusals, summaryOutcome } from "./widget-guide-corrections.js";
import {
  BALANCE_MATCH_FULL_PATHS,
  BELOW_80_ONCE,
  CALLING_NOW_LAG,
  CASES_LISTED_ONCE,
  DASH_NO_NUMBERS,
  GATE_SAID_ONCE,
  HOW_QUICKLY_NO_SETTING,
  REPLY_USES_CREDITS,
  STARTER_SKILLS_AS_EXAMPLES,
} from "./widget-guide-said-once-checks.js";

// Wrong lines are Foreman#900's at d56b25e0, from Acquisity 48275619b89b, as
// ENG-26189 lists them. Right lines follow the Help Centre at that commit.

const CREDITS = "cold-email-agent/concepts/credits";
const CONSULTANT = "ai-consultant";
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const SKILLS = "ai-consultant/acquisity-agent/skills";
const SETTINGS = "cold-email-agent/settings";
const DNC = "crm/faq/what-is-add-to-dnc-in-the-ai-sdr-inbox";
const HEALTH = "cold-email-agent/email-accounts/health-and-troubleshooting";
const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";
const MY_DAY = "crm/my-day";
const AGENT = "ai-consultant/acquisity-agent";

/** Wrong claims: refused on every try. */
const CLAIMS: { right: string[]; slug: string; wrong: string[] }[] = [
  {
    right: [
      'Get here: Click "Chat" in the "Home" / "Chat" toggle at the top of the left sidebar, under the workspace switcher.',
    ],
    slug: CONSULTANT,
    wrong: [
      'Get here: Click "Chat" in the "Home" / "Chat" toggle at the top of the left sidebar, under the workspace switcher. The page header reads "AI Consultant".',
    ],
  },
  {
    right: [
      '- Only where Cold Email Engine and Acquisity Agent are both turned on: the same settings are also at "Settings" > "Acquisity Agent" > "Permissions", on its "On your campaigns" tab.',
      '- Only on workspaces where Cold Email Engine and the Acquisity Agent have both been turned on: the "Everywhere" tab of "Permissions" sets one preset for your campaigns and your chats together, with an "Undo" if you change your mind.',
    ],
    slug: SETTINGS,
    wrong: [
      '- Only on workspaces where Acquisity Agent has been turned on: the same settings are also at "Settings" > "Acquisity Agent" > "Permissions", on its "On your campaigns" tab.',
      '- Only on workspaces where Acquisity Agent has been turned on: the "Everywhere" tab of "Permissions" sets one preset for your campaigns and your chats together, with an "Undo" if you change your mind.',
    ],
  },
  {
    right: [
      '- Use when a lead asks to stop or unsubscribes by reply; footer unsubscribes are automatic. A lead who asks to be contacted again later: mark the lifecycle "Declined", no DNC.',
    ],
    slug: DNC,
    wrong: [
      '- Use when a lead asks to stop or unsubscribes by reply; footer unsubscribes are automatic. "Try later" replies: mark "Declined", no DNC.',
    ],
  },
];

test("each ENG-26189 wrong claim is refused and its Help Centre wording passes", () => {
  for (const { right, slug, wrong } of CLAIMS) {
    for (const line of wrong) {
      assert.notDeepEqual(wrongClaims(slug, section(slug, line)), [], line);
    }
    assert.deepEqual(wrongClaims(slug, section(slug, ...right)), [], slug);
  }
});

/** Facts said twice, or the skills as a full list: asked again, kept on the last try. */
const REPEATS: {
  pattern: RegExp;
  right: string[][];
  slug: string;
  wrong: string[][];
}[] = [
  {
    pattern: GATE_SAID_ONCE,
    right: [
      [
        "- Only on workspaces where the Acquisity Agent has been turned on.",
        '- "Everywhere": sets one preset for chat and your campaigns together.',
        '- "On your campaigns" (only on workspaces where Cold Email Engine has been turned on): what the agent does on its own.',
      ],
    ],
    slug: PERMISSIONS,
    wrong: [
      [
        '- "Everywhere" (only on workspaces where the Acquisity Agent has been turned on): sets one preset for chat and your campaigns together.',
        '- "In chat" (only on workspaces where the Acquisity Agent has been turned on): your own chat setting, yours alone, as above.',
      ],
      [
        '- Only on workspaces where the Acquisity Agent has been turned on: "Everywhere" sets one preset.',
        '- **"In chat"**: your own chat setting (where the Acquisity Agent is turned on).',
      ],
    ],
  },
  {
    pattern: CASES_LISTED_ONCE,
    right: [
      [
        "- \"Everywhere\" leaves the campaign setting alone when the agent isn't set up for campaigns yet, is off or paused, isn't in your plan, or you're a Member.",
        '- "Everywhere" also leaves the campaign setting alone in the cases listed under "Who can do what".',
      ],
    ],
    slug: PERMISSIONS,
    wrong: [
      [
        "- \"Everywhere\" leaves the campaign setting alone when the agent isn't set up for campaigns yet, is off or paused, isn't in your plan, or you're a Member (only Owners and Admins can change it).",
        '- "AI SDR": links to the AI SDR Agent settings.',
        "- \"Everywhere\" also leaves the campaign setting alone when the agent isn't set up for campaigns yet, is off or paused, isn't in your plan, or you're a Member. The page says which.",
      ],
    ],
  },
  {
    pattern: STARTER_SKILLS_AS_EXAMPLES,
    right: [
      [
        '- Every workspace starts with skills from Acquisity, such as "Today", "Meeting prep" and "Deal summary".',
      ],
      [
        '- Every workspace starts with skills from Acquisity, which include "Today", "Meeting prep" and "Deal summary".',
      ],
      [
        '- Starter skills, for example: "Today", "Meeting prep" and "Deal summary".',
      ],
    ],
    slug: SKILLS,
    wrong: [
      [
        '- Every workspace starts with skills from Acquisity: "Today", "Meeting prep" and "Deal summary". Owners and Admins can change them like any other skill, or turn one off with its switch.',
      ],
      [
        '- Starter skills ("Today", "Meeting prep", "Deal summary"): Owners and Admins can change them.',
      ],
    ],
  },
  {
    pattern: BELOW_80_ONCE,
    right: [
      [
        "- Health score between 80% and 90%: keep warmup running, don't add new campaign volume, and watch reply rate including auto-replies. Replace the inbox if it drops below 80%.",
      ],
    ],
    slug: HEALTH,
    wrong: [
      [
        "- Health score between 80% and 90%: keep warmup running, don't add new campaign volume, and watch reply rate including auto-replies. Replace if it drops below 80%. Below 80%: replace.",
      ],
    ],
  },
];

test("a repeat is asked again but kept on the last try, and its one-time wording passes", () => {
  for (const { pattern, right, slug, wrong } of REPEATS) {
    for (const lines of wrong) {
      const text = section(slug, ...lines);
      assert.ok(missingFacts(slug, text).includes(String(pattern)), lines[0]);
      assert.deepEqual(wrongClaims(slug, text), [], lines[0]);
      const sections = new Map([[slug, text]]);
      const refused = (last: boolean) =>
        batchRefusals([slug], sections, last).some((r) =>
          r.endsWith(String(pattern))
        );
      assert.ok(refused(false), lines[0]);
      assert.ok(!refused(true), lines[0]);
    }
    for (const lines of right) {
      assert.ok(
        !missingFacts(slug, section(slug, ...lines)).includes(String(pattern)),
        lines[0]
      );
    }
  }
});

test("the credits section gives both full paths on the balance line", () => {
  const short = section(
    CREDITS,
    '- It should match the lead finder badge, "Billing" and "Usage".'
  );
  const full = section(
    CREDITS,
    '- The balance should match the lead finder badge, "Settings" > "Billing" > "Credits" and "Settings" > "Acquisity Agent" > "Cold email" > "Usage".'
  );
  assert.ok(
    missingFacts(CREDITS, short).includes(String(BALANCE_MATCH_FULL_PATHS))
  );
  assert.ok(
    !missingFacts(CREDITS, full).includes(String(BALANCE_MATCH_FULL_PATHS))
  );
});

const summaryGaps = (slug: string, cannot: string[]) =>
  summaryOutcome(
    ["## Who can do what", "## What Acquisity cannot do", ...cannot].join("\n"),
    [slug]
  ).missing;

// Main's lines at d9eb7f9d that #900's summary dropped (its "Summary lines
// main's guide had" list), the options line with the section's new name
// ("Acquisity Agent", not "Cold Email Agent"), and other right wordings, with
// #900's lines for the same pages.
const SUMMARY_CASES = [
  {
    patterns: [HOW_QUICKLY_NO_SETTING],
    pr900: [
      "- The campaign can only send when it has working inboxes chosen. {cold-email-agent/campaigns/managing-campaigns/options}",
    ],
    right: [
      [
        '- Only on workspaces with Cold Email Engine turned on, there is no "How quickly it acts" setting in the campaign\'s "Acquisity Agent" section. {cold-email-agent/campaigns/managing-campaigns/options}',
      ],
      [
        '- In Agent mode, "How quickly it acts" can\'t be set. {cold-email-agent/campaigns/managing-campaigns/options}',
      ],
    ],
    slug: OPTIONS,
  },
  {
    patterns: [CALLING_NOW_LAG, DASH_NO_NUMBERS],
    pr900: [
      "- Power Dialer sessions time out after 10 minutes; a dash in the list means no numbers were dialled. {crm/my-day@power_dialer}",
      '- "Listen" in "Calling now" is greyed out when the rep is on a direct call from a record (not a Power Dialer line) or isn\'t talking to anyone yet. {crm/my-day@power_dialer}',
    ],
    right: [
      [
        '- Conversations and meetings booked in "Calling now" come from "Floor Command" and can be about 10 minutes behind; a dash means "Floor Command" has no numbers for that person. {crm/my-day@power_dialer}',
      ],
      [
        '- "Calling now" conversations and meetings come from Floor Command and can be about 10 minutes behind. {crm/my-day@power_dialer}',
        '- In "Calling now", a dash means Floor Command doesn\'t have numbers for that person. {crm/my-day@power_dialer}',
      ],
    ],
    slug: `${MY_DAY}@power_dialer`,
  },
  {
    patterns: [REPLY_USES_CREDITS],
    pr900: [
      "- The Acquisity Agent has no mode to pick, because it replaces the AI Consultant's modes. {ai-consultant/acquisity-agent}",
    ],
    right: [
      [
        "- Each Acquisity Agent reply uses AI credits. {ai-consultant/acquisity-agent}",
      ],
    ],
    slug: AGENT,
  },
];

test("a summary that drops a fact main's had is asked again", () => {
  for (const { patterns, pr900, right, slug } of SUMMARY_CASES) {
    const lacks = (lines: string[], pattern: RegExp) =>
      summaryGaps(slug, lines).some((gap) => gap.endsWith(String(pattern)));
    for (const pattern of patterns) {
      assert.ok(lacks(pr900, pattern), `${pr900[0]} ${pattern}`);
      for (const lines of right) {
        assert.ok(!lacks(lines, pattern), `${lines[0]} ${pattern}`);
      }
    }
  }
});
