import assert from "node:assert/strict";
import { test } from "node:test";
import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import {
  refuseSummaryLines,
  sectionProblems,
  summaryOutcome,
} from "./widget-guide-corrections.js";

const BILLING = "workspace-settings/billing";
const BRIEF = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
const CALLING = "crm/calling-and-texting";
const CONTACT_HOURS = "crm/contact-hours-and-calling-settings";
const LIST = "crm/calling-a-list";
const SEQUENCES = "crm/sequences";
const SETTINGS = "cold-email-agent/settings";

const section = (slug: string, ...lines: string[]) =>
  [`### Title {slug: ${slug}}`, ...lines].join("\n");

const refusedLines = (cannot: string[]) =>
  refuseSummaryLines({ cannot, who: [] }).refused;

// Wrong text is Foreman#518's at 705a85b4 (from Acquisity f06427295d01).
// Right text is written to the Help Centre at Acquisity 44ccf3f0ed8.

test("no article has two corrections, since the later one would hide the earlier", () => {
  const slugs = GUIDE_CORRECTIONS.flatMap((c) => c.slugs);
  assert.deepEqual(
    slugs.filter((slug, i) => slugs.indexOf(slug) !== i),
    []
  );
});

test("the Campaign brief section says when the tab is missing", () => {
  const kept = [
    "- Only you can answer these: show name, link and host.",
    '- "Is it free to be a guest?" is "Free" by default.',
  ];
  const wrong = section(
    BRIEF,
    "- Tells the AI SDR how to answer this campaign's replies. Client users don't see it.",
    ...kept
  );
  const right = section(
    BRIEF,
    "- Tells the AI SDR how to answer this campaign's replies. Every workspace has it unless campaign briefs or the AI SDR are turned off. Client users don't see it.",
    ...kept
  );
  assert.equal(sectionProblems(BRIEF, wrong).length, 1);
  assert.deepEqual(sectionProblems(BRIEF, right), []);
});

test("the Start calling a list section keeps switching tabs, saving first and the start screen", () => {
  const wrong = section(
    LIST,
    '- Needs phone calling. Click "Power dialler", then "Start calling"; nothing dials before.',
    '- Pick "Answered", "No answer" or "Left voicemail", then "Save outcome".'
  );
  const right = section(
    LIST,
    '- Open a saved view in "People" or "Deals". Save any changes first.',
    '- Click "Power dialler". On the start screen, check the Caller ID and the ring time, then click "Start calling".',
    '- In another browser tab the next call waits, unless you turn on "Keep calling when I switch tabs" (your own setting, off to begin with).'
  );
  assert.equal(sectionProblems(LIST, wrong).length, 5);
  assert.deepEqual(sectionProblems(LIST, right), []);
});

test("the Contact hours section keeps the calling tabs' conditions and settings", () => {
  const wrong = section(
    CONTACT_HOURS,
    '- Owners/admins only. "Only contact people inside set hours": scheduled texts wait; hand calls warn.',
    '- "Calling": "Inbound" ("Ring available teammates"), "Confirmation", "Queues", "Outcomes".'
  );
  const mainWrong = section(
    CONTACT_HOURS,
    '- "Calling" tabs: "Queues", "Outcomes" (Power Dialer only), "Inbound" ("Ring available teammates"), "Confirmation".'
  );
  const right = section(
    CONTACT_HOURS,
    "- Texts sent by a Sequence follow the text hours in Sequences settings.",
    '- "Queues" and "Outcomes" show only when the Power Dialer is on.',
    '- "Ring available teammates" works for teams of up to 11 people.',
    '- "Confirmation": "Text people to confirm their booked call", "Send the text", "Call people who haven\'t replied by", "The text".',
    '- "Team" picker: "Change for this team only"; "Go back to workspace settings".'
  );
  assert.equal(sectionProblems(CONTACT_HOURS, wrong).length, 7);
  assert.equal(
    sectionProblems(CONTACT_HOURS, mainWrong).some((p) => p.includes("Queues")),
    true
  );
  assert.deepEqual(sectionProblems(CONTACT_HOURS, right), []);
});

test("the Billing section says calls and texts wait for phone billing", () => {
  const credits =
    "- Plan credits and one-time packs never expire. A monthly pack's credits end with it.";
  const wrong = section(
    BILLING,
    credits,
    '- Phone costs (Owners, Admins, only where on): add funds on "Phone", click "Finish setup". "Phone billing is being set up." means wait.'
  );
  const right = section(
    BILLING,
    credits,
    '- When calling is first turned on, calls and texts stay off until phone billing is set up: add funds on "Phone", click "Finish setup", and they start on their own a few minutes later.'
  );
  assert.equal(sectionProblems(BILLING, wrong).length, 2);
  assert.deepEqual(sectionProblems(BILLING, right), []);
});

test("the Sequences section quotes the opt-out switch and keeps the reminder exception", () => {
  const wrong = section(
    SEQUENCES,
    "- A step that falls outside the sending windows goes when the next window opens.",
    "- Opt-out line on the first text: only when phone calling is on."
  );
  const right = section(
    SEQUENCES,
    "- A step that falls outside the sending windows goes when the next window opens. A reminder timed before a meeting keeps its exact time when waiting would make it arrive at or after the meeting.",
    '- "Opt-out line on the first text": only when phone calling is on.'
  );
  assert.equal(sectionProblems(SEQUENCES, wrong).length, 2);
  assert.deepEqual(sectionProblems(SEQUENCES, right), []);
});

test("a Sequences summary line about the next window keeps the reminder exception", () => {
  const wrong = [
    `- A sequence step outside the sending windows goes when the next window opens. {${SEQUENCES}}`,
  ];
  const right = [
    `- A step outside the sending windows waits for the next window, except a reminder before a meeting that would then arrive at or after it. {${SEQUENCES}}`,
    `- Owners and admins set the sending rules in "Settings" > "Sequences" (sending windows, weekends, daily cap). {${SEQUENCES}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});

test("the Calling and texting summary keeps the do-not-contact and Contact hours limits", () => {
  const summary = (...cannot: string[]) =>
    summaryOutcome(
      [
        "## Who can do what",
        "## What Acquisity cannot do",
        ...cannot.map((line) => `${line} {${CALLING}}`),
      ].join("\n"),
      [CALLING]
    ).missing;
  assert.equal(
    summary(
      "- Without A2P registration, texts from your numbers may be blocked."
    ).length,
    2
  );
  assert.deepEqual(
    summary(
      '- Calls and texts are blocked when the person\'s status is "Do not contact" or the number is on the workspace\'s do-not-contact list.',
      "- When Contact hours is on, the Power Dialer only calls inside them, in the person's own time zone."
    ),
    []
  );
});

test("a Cold Email Agent summary line about the kind of campaign says Agent mode", () => {
  const wrong = [
    `- "Kind of campaign" keeps at least one kind on. {${SETTINGS}}`,
    `- Agent-built campaigns don't start sending until the AI SDR knows them. {${SETTINGS}}`,
  ];
  const right = [
    `- With "Agent mode", "Kind of campaign" keeps at least one kind on. {${SETTINGS}}`,
    `- On the Agent mode version, a campaign the agent builds starts sending only once the AI SDR knows it. {${SETTINGS}}`,
    `- "Sending schedule" needs at least one sending day and an end time after the start. {${SETTINGS}}`,
  ];
  assert.deepEqual(refusedLines([...wrong, ...right]), wrong);
});
