import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { summaryOutcome } from "./widget-guide-corrections.js";
import {
  BALANCE_MATCH_FULL_PATHS,
  CALLING_NOW_LAG,
  HOW_QUICKLY_NO_SETTING,
  REPLY_USES_CREDITS,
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

const CASES: { right: string[]; slug: string; wrong: string[] }[] = [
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
      '**The "Permissions" tab and its tabs**',
      '- "Everywhere": sets one preset for chat and your campaigns together.',
      '- "In chat": your own chat setting, yours alone, as above.',
    ],
    slug: PERMISSIONS,
    wrong: [
      '- "Everywhere" (only on workspaces where the Acquisity Agent has been turned on): sets one preset for chat and your campaigns together.\n- "In chat" (only on workspaces where the Acquisity Agent has been turned on): your own chat setting, yours alone, as above.',
    ],
  },
  {
    right: [
      '- "Everywhere" leaves the campaign setting alone when the agent isn\'t set up for campaigns yet, is off or paused, isn\'t in your plan, or you\'re a Member (only Owners and Admins can change it). The page says which, so you know what changed.',
    ],
    slug: PERMISSIONS,
    wrong: [
      '- "Everywhere" leaves the campaign setting alone when the agent isn\'t set up for campaigns yet, is off or paused, isn\'t in your plan, or you\'re a Member (only Owners and Admins can change it). The page says which, so you know what changed.\n- "AI SDR": links to the AI SDR Agent settings.\n- "Everywhere" also leaves the campaign setting alone when the agent isn\'t set up for campaigns yet, is off or paused, isn\'t in your plan, or you\'re a Member. The page says which.',
    ],
  },
  {
    right: [
      '- Every workspace starts with skills from Acquisity, such as "Today", "Meeting prep" and "Deal summary". Owners and Admins can change them like any other skill, or turn one off with its switch.',
    ],
    slug: SKILLS,
    wrong: [
      '- Every workspace starts with skills from Acquisity: "Today", "Meeting prep" and "Deal summary". Owners and Admins can change them like any other skill, or turn one off with its switch.',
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
  {
    right: [
      "- Health score between 80% and 90%: keep warmup running, don't add new campaign volume, and watch reply rate including auto-replies. Replace the inbox if it drops below 80%.",
    ],
    slug: HEALTH,
    wrong: [
      "- Health score between 80% and 90%: keep warmup running, don't add new campaign volume, and watch reply rate including auto-replies. Replace if it drops below 80%. Below 80%: replace.",
    ],
  },
];

test("each ENG-26189 slip is refused and its Help Centre wording passes", () => {
  for (const { right, slug, wrong } of CASES) {
    for (const line of wrong) {
      assert.notDeepEqual(wrongClaims(slug, section(slug, line)), [], line);
    }
    assert.deepEqual(wrongClaims(slug, section(slug, ...right)), [], slug);
  }
});

test("a summary line keeps its own Acquisity Agent condition on a permissions tab", () => {
  const line =
    '- "Everywhere" (only on workspaces where the Acquisity Agent has been turned on) sets one preset for chat and your campaigns together.';
  assert.deepEqual(wrongClaims(PERMISSIONS, section(PERMISSIONS, line)), []);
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
    ["## Who can do what", "## What Acquisity cannot do", ...cannot].join(
      "\n"
    ),
    [slug]
  ).missing;

// Main's lines at d9eb7f9d that #900's summary dropped (its "Summary lines
// main's guide had" list), and #900's lines for the same pages.
const SUMMARY_CASES = [
  {
    main: '- Only on workspaces with Cold Email Engine turned on, there is no "How quickly it acts" setting in the campaign\'s "Acquisity Agent" section. {cold-email-agent/campaigns/managing-campaigns/options}',
    pattern: HOW_QUICKLY_NO_SETTING,
    pr900: "- The campaign can only send when it has working inboxes chosen. {cold-email-agent/campaigns/managing-campaigns/options}",
    slug: OPTIONS,
  },
  {
    main: '- Conversations and meetings booked in "Calling now" come from "Floor Command" and can be about 10 minutes behind; a dash means "Floor Command" has no numbers for that person. {crm/my-day@power_dialer}',
    pattern: CALLING_NOW_LAG,
    pr900:
      '- "Listen" in "Calling now" is greyed out when the rep is on a direct call from a record (not a Power Dialer line) or isn\'t talking to anyone yet. {crm/my-day@power_dialer}',
    slug: `${MY_DAY}@power_dialer`,
  },
  {
    main: "- Each Acquisity Agent reply uses AI credits. {ai-consultant/acquisity-agent}",
    pattern: REPLY_USES_CREDITS,
    pr900:
      "- The Acquisity Agent has no mode to pick, because it replaces the AI Consultant's modes. {ai-consultant/acquisity-agent}",
    slug: AGENT,
  },
];

test("a summary that drops a fact main's had is asked again", () => {
  for (const { main, pattern, pr900, slug } of SUMMARY_CASES) {
    const lacks = (line: string) =>
      summaryGaps(slug, [line]).some((gap) => gap.endsWith(String(pattern)));
    assert.ok(lacks(pr900), pr900);
    assert.ok(!lacks(main), main);
  }
});
