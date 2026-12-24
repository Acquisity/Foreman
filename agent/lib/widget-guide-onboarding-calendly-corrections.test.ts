import assert from "node:assert/strict";
import { test } from "node:test";
import { correctionPath, failedChecks } from "./widget-guide-corrections.js";

const ONBOARDING = "onboarding";
const CALENDLY = "onboarding@calendly_integration";

const page = (...lines: string[]) =>
  [
    "### Complete the Guided Setup {slug: onboarding}",
    '- About 3 min. Screens: "Get started", website ("I don\'t have one yet"), workspace (name, full name, job title), "What do you sell?", "Pick your plan", calendar and meeting link, "Ready".',
    '- Paid ("Pro"): setup page ("Check again", "Try again").',
    "- Activation fails: same button again, then support chat.",
    ...lines,
  ].join("\n");

const part = (...lines: string[]) =>
  [
    "",
    `### Complete the Guided Setup {slug: ${CALENDLY}}`,
    "- Only on workspaces where it has been turned on.",
    ...lines,
  ].join("\n");

const claims = (text: string) =>
  failedChecks(ONBOARDING, text).filter((c) => c.kind === "claim");

// Foreman#833's lines at Acquisity c0658e3028c0 (ENG-25703).
test("an onboarding line never sends I don't know yet answers to the Brain", () => {
  const wrong = [
    '- "I don\'t know yet": answers go to "Settings" > "Acquisity Brain" (Cold Email Agent workspaces).',
    '- "I don\'t know yet": answers saved in "Settings" > "Acquisity Brain" (Cold Email Agent workspaces).',
  ];
  const right = [
    '- "I don\'t know yet": your AI SDR asks when you create your first campaign. Answers are saved to "Settings" > "Acquisity Brain" (Cold Email Agent workspaces).',
    '- Not sure? "I don\'t know yet"; your AI SDR asks at your first campaign.',
    '- Answers are saved to "Settings" > "Acquisity Brain" on Cold Email Agent workspaces, except for Clients.',
  ];
  for (const line of wrong) {
    assert.notDeepEqual(claims(page(line)), [], line);
  }
  for (const line of right) {
    assert.deepEqual(claims(page(line)), [], line);
  }
});

test("the Calendly part's booking line keeps If you use Calendly", () => {
  const wrong = [
    '- On campaigns with someone picked under "Who takes the calls", AI SDR can book without a connected calendar and meeting link.',
    '- AI SDR can book without a calendar or meeting link on campaigns where someone is picked under "Who takes the calls".',
  ];
  const right = [
    '- If you use Calendly, AI SDR can book without a connected calendar and meeting link on campaigns with someone picked under "Who takes the calls".',
    '- With Calendly, the AI SDR can book without a calendar or meeting link on campaigns where someone is picked under "Who takes the calls".',
    "- No one picked: a teammate with a connected calendar is still needed.",
  ];
  for (const line of wrong) {
    assert.notDeepEqual(claims(page() + part(line)), [], line);
  }
  for (const line of right) {
    assert.deepEqual(claims(page() + part(line)), [], line);
  }
});

test("the Calendly part is reached from the campaign's Settings tab", () => {
  assert.equal(
    correctionPath(CALENDLY),
    '"Campaigns" > the campaign\'s "Settings" tab > "Booking and replies" > "Who takes the calls"'
  );
  assert.equal(correctionPath(ONBOARDING), undefined);
});
