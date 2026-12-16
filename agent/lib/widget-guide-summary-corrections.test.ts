import assert from "node:assert/strict";
import { test } from "node:test";
import {
  correctionNotes,
  failedChecks,
  refuseSummaryLines,
  sectionProblems,
} from "./widget-guide-corrections.js";

const CREATE = "cold-email-agent/campaigns/create-a-campaign";
const STEPS_FAQ =
  "cold-email-agent/faq/campaigns/what-are-the-step-by-step-instructions-for-creating-a-new-campaign";
const SEQUENCES = "crm/sequences";
const SEVERAL = "crm/calling-several-people-at-once";
const RESULTS = "ai-consultant/acquisity-agent/results-and-charts";
const UPLOAD = /Upload a list instead/u;
const ON_ITS_OWN = /on its own/u;
const NOBODY_CAN_CHANGE = /\bnobody can change\b/iu;
const LAUNCH_STEP = /Launch step\b/u;

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

// Wrong lines are Foreman#492's at 69d3ccd6 (ENG-22960), or the same claims
// reworded. Right lines are written to the Help Centre at Acquisity
// e9230eb6693f, and include #492's own sections for these articles.
test("wrong summary lines from Foreman#492 are dropped", () => {
  const wrong = [
    `- A campaign needs at least 100 people and at most 10,000 added at a time. {${CREATE}}`,
    `- A campaign needs a minimum of 100 people in the "Who" step. {${STEPS_FAQ}}`,
    `- Nothing sends from a sequence until you press "Start sequence". {${SEQUENCES}}`,
    `- Owners and admins both see and change "Message when a second person answers"; anyone else should ask an owner or an admin. {${SEVERAL}}`,
    `- The smallest campaign list is 100 people. {${CREATE}}`,
    `- Campaigns have a 100 people minimum. {${STEPS_FAQ}}`,
    `- You can't launch a campaign with fewer than 100 people. {${CREATE}}`,
    `- A sequence sends nothing until a rep clicks "Start sequence". {${SEQUENCES}}`,
    `- No emails go out from a sequence until someone presses "Start sequence". {${SEQUENCES}}`,
    `- Owners/admins can edit "Message when a second person answers" (300 characters). {${SEVERAL}}`,
    `- Only admins see the "Message when a second person answers" setting for calling several people at once. {${SEVERAL}}`,
    `- Admins only: "Message when a second person answers". {${SEVERAL}}`,
    `- Campaigns have a 100-person minimum. {${CREATE}}`,
  ];
  const right = [
    `- A list found by search needs at least 100 people; "Upload a list instead" has no minimum. {${CREATE}}`,
    `- "Add N people" takes at least 100 and at most 10,000 at a time. {${CREATE}}`,
    `- Searched lists need at least 100 people; uploaded CSVs have no minimum. {${STEPS_FAQ}}`,
    `- CSV upload is limited to 100 MB and 20,000 rows; rows missing Name, Email or Industry are skipped. {${CREATE}}`,
    `- If fewer than 100 people match your filters, remove a filter. {${CREATE}}`,
    `- Acquisity Agent results under 100 people or 100 sends: "too early to judge". {${RESULTS}}`,
    `- People you put on a sequence by hand get nothing until you press "Start sequence"; a sequence can also start on its own from an event. {${SEQUENCES}}`,
    `- A sequence that starts by itself must be shared with the team. {${SEQUENCES}}`,
    `- People marked do not contact can't be put on a sequence. {${SEQUENCES}}`,
    `- Owners and admins can see "Message when a second person answers" on the "Team calls" tab; nobody can change it. {${SEVERAL}}`,
    `- Calling 2 or 3 people at once is only available on workspaces where it has been turned on. {${SEVERAL}}`,
    `- Uploaded CSV lists can contain fewer than 100 people. {${CREATE}}`,
    `- Uploaded CSV lists have no 100-person minimum. {${CREATE}}`,
    `- An uploaded list has no minimum. {${STEPS_FAQ}}`,
    `- No emails send until you connect Gmail or Outlook in "Settings" > "Email & Calendar". {${SEQUENCES}}`,
    `- Nothing sends until the sequence is turned on. {${SEQUENCES}}`,
    `- Nothing sends from a sequence until you start it, except one that starts on a booking. {${SEQUENCES}}`,
    `- The message a second answerer hears is fixed and not editable. {${SEVERAL}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: wrong, who: right }), {
    kept: { cannot: [], who: right },
    refused: wrong,
  });
});

// ENG-24312: US calling rules set the message's words, so nobody can change
// it, and owners see it as well as admins (ENG-22960). Wrong lines are main's
// 870 and 1846 and Foreman#518's 894 at 34b9e8bb, or the same claims reworded.
test("a section saying anyone can change the second-person message, or only admins see it, is refused", () => {
  for (const line of [
    '- Owners/admins: "Settings" > "Phone" > "Calling" > "Message when a second person answers" (300 characters), "Save message".',
    '- Owners and admins can change "Message when a second person answers" under "Settings" > "Phone" > "Calling".',
    '- Admins: "Message when a second person answers", 300 characters, "Save message".',
    '- Admins see "Message when a second person answers" on the "Team calls" tab.',
  ]) {
    assert.notDeepEqual(
      failedChecks(SEVERAL, section(SEVERAL, line)).filter(
        (c) => c.kind === "claim"
      ),
      [],
      line
    );
  }
});

test("Foreman#492's right sections and the Help Centre's own lines pass", () => {
  const right: [string, string][] = [
    [
      CREATE,
      section(
        CREATE,
        '- Four steps: "Who", "Offer", "Emails", "Launch". Nothing sends until you launch.',
        '- Who: describe people and click "Find people", or "Pick filters myself". Then "Show people" and "Add N people" (100 minimum, 10,000 maximum).',
        '- "Upload a list instead": CSV up to 100 MB, 20,000 rows. Needs Name, Email, Industry; rows missing one are skipped. Click "Import N leads".',
        '- Fewer than 100 match: remove or widen a filter. "None of these people can be emailed": click "Search again".'
      ),
    ],
    [
      STEPS_FAQ,
      section(
        STEPS_FAQ,
        '1. "Who": describe people, "Find people" or "Upload a list instead" (CSV); check filters and sample; "Add N people". Minimum 100.'
      ),
    ],
    [
      SEQUENCES,
      section(
        SEQUENCES,
        '- In the "Start a sequence" window, pick the sequence, check the times, then click "Start sequence". Nothing sends until you press it.',
        '- Under "What starts this sequence", leave "When a rep starts it" or pick an event.',
        '- "Opt-out line on the first text": only with phone calling.',
        "- A reminder timed before a meeting keeps its exact time when waiting would make it arrive at or after the meeting."
      ),
    ],
    [
      SEVERAL,
      section(
        SEVERAL,
        '- Start screen: "1 at a time", "2 at once", "3 at once"; first answerer connects; greyed beyond your numbers or "Most reps can pick".',
        "- You can only pick 1: Ask an admin to add numbers.",
        "- A second answerer hears a fixed message (not editable). Pressing 9 adds them to do-not-contact.",
        '- Owners and admins can see "Message when a second person answers" on the "Team calls" tab. Nobody can change it: US calling rules set the words.',
        '- If a second person answers while the rep is talking, they hear a short message and the rep gets a "Call back" task.',
        "- Near the 3% limit we ring at most 2 from 2% dropped and one at a time from 2.8%, sooner when 30% or more answer, and go back up by ourselves within about 15 seconds as more people answer without being dropped.",
        '- "Lines at once" stays as you set it, unless a session drops too many of its own answers after its first 30: then it drops by one with "Now calling 2 at a time" (or 1); raise it again any time.'
      ),
    ],
  ];
  for (const [slug, text] of right) {
    assert.deepEqual(sectionProblems(slug, text), [], text);
  }
});

test("each corrected article tells the model the rule it misread", () => {
  for (const slug of [CREATE, STEPS_FAQ, SEQUENCES, SEVERAL]) {
    assert.equal(correctionNotes(slug).length, 1, slug);
  }
  assert.match(correctionNotes(CREATE)[0], UPLOAD);
  assert.match(correctionNotes(SEQUENCES)[0], ON_ITS_OWN);
  assert.match(correctionNotes(SEVERAL)[0], NOBODY_CAN_CHANGE);
});

// ENG-24426: with no sending address it is the Launch step's main button that
// stays greyed out, never "New campaign". The first wrong line is Foreman#580's
// at its limits list; the rest are the same claim reworded. Right lines are
// main's at 9bf9cc2d and the Help Centre at Acquisity fe5715753d7d.
test('a line saying "New campaign" is greyed out without a sending address is refused', () => {
  const wrong = [
    `- You cannot finish a campaign without at least one sending address; with none, the "New campaign" button is greyed out. {${CREATE}}`,
    `- "New campaign" stays greyed out until you add a sending address. {${CREATE}}`,
    `- With no sending addresses, the New campaign button is disabled. {${STEPS_FAQ}}`,
    `- Without a sending address you can't click "New campaign". {${CREATE}}`,
    `- You can't create a campaign without a sending address. {${CREATE}}`,
    `- With no inbox connected you cannot start a new campaign. {${STEPS_FAQ}}`,
  ];
  const right = [
    `- You need at least one sending address to finish a campaign; with none, the button is greyed out. {${CREATE}}`,
    `- With no sending addresses, the Launch step's main button stays greyed out: click "Add sending addresses". {${CREATE}}`,
    `- You can't launch a campaign without a sending address. {${CREATE}}`,
    `- "New campaign" opens the flow even with no sending address; you need one only to finish. {${CREATE}}`,
    `- If sending isn't set up for the workspace, you can't add people until it's fixed. {${CREATE}}`,
    `- "New campaign" is never greyed out for this; the Launch step's button is. {${CREATE}}`,
    `- "New campaign" is not disabled without a sending address; only the Launch step's button is greyed out. {${CREATE}}`,
    `- You cannot open a campaign's emails from your inbox. {${CREATE}}`,
    `- You can't make a campaign's test email go to someone else's inbox. {${CREATE}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: wrong, who: right }), {
    kept: { cannot: [], who: right },
    refused: wrong,
  });
  assert.notDeepEqual(
    sectionProblems(
      CREATE,
      section(
        CREATE,
        '- Needs a sending address. With none, "New campaign" is greyed out: click "Add sending addresses".'
      )
    ),
    []
  );
  assert.deepEqual(
    sectionProblems(
      CREATE,
      section(
        CREATE,
        'Get here: In the left sidebar, click "Campaigns", then click "New campaign" at the top right.',
        '- Needs at least one sending address; new done-for-you ones still warming up can send at once. With none, the button is greyed out: click "Add sending addresses".',
        '- "New campaign" is never greyed out for this: with no sending addresses, the Launch step\'s main button is.'
      )
    ),
    []
  );
  assert.match(correctionNotes(CREATE)[0], LAUNCH_STEP);
});

// Wrong lines are Foreman#384's (ENG-21427) and main's at 37e81f4e: the
// model's own question, and an FAQ title glued to its answer.
test("a summary line that asks a question is dropped", () => {
  const BLOCKLIST = "cold-email-agent/settings/cold-email-blocklist";
  const GHL = "crm/faq/does-acquisity-integrate-with-gohighlevel-ghl-crm";
  const wrong = [
    `- Only owners and admins can add and use the Cold Email Blocklist? Removal and entries carry no role limit, so none is claimed here. {${BLOCKLIST}}`,
    `- Does Acquisity integrate with GoHighLevel (GHL) CRM?: there is no live two-way sync with GHL. {${GHL}}`,
  ];
  const right = [
    `- There is no live two-way sync with GHL, Salesforce, HubSpot or Pipedrive. {${GHL}}`,
    `- Onboarding asks "What do you sell?" and accepts "I don't know yet". {onboarding}`,
    `- The FAQ "Can I pause billing without deleting my workspace?" says no. {${GHL}}`,
  ];
  assert.deepEqual(refuseSummaryLines({ cannot: wrong, who: right }), {
    kept: { cannot: [], who: right },
    refused: wrong,
  });
});
