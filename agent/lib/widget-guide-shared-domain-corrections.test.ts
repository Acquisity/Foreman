import assert from "node:assert/strict";
import { test } from "node:test";
import {
  failedChecks,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const SLUG = "workspace-settings/cancel";
const section = (...lines: string[]) =>
  [
    `### Cancel your plan, domains or inboxes {slug: ${SLUG}}`,
    'Get here: Click "Settings" at the bottom of the sidebar > "Billing" under "Workspace".',
    ...lines,
  ].join("\n");
const count = (kind: "claim" | "missing", text: string) =>
  failedChecks(SLUG, text).filter((c) => c.kind === kind).length;
const missing = (text: string) => count("missing", text);
const claims = (text: string) => count("claim", text);
const INBOX_RIGHT =
  '- One inbox can\'t be cancelled on its own: it\'s billed with its domain, so cancel the whole domain, or click "Pause" on the inbox in "Email accounts". Pausing doesn\'t stop billing.';
const DOMAIN_RIGHT =
  "- A domain that a workspace on another billing account still sends from keeps running, and its billing doesn't stop on its own. Contact support to move that billing.";

// Foreman#859's section, built from Acquisity fb78b9940bd0 (ENG-25802).
const FOREMAN_859 = [
  "- Plan and domains cancel separately. Cancel both to stop all billing.",
  '- Plan (Owner only): "Cancel subscription" > reason > "Continue" > offer or "No thanks, keep cancelling" > "Continue" > "Cancel subscription". It ends for every workspace it covers.',
  '- At period end, campaigns stop, billed domains and inboxes cancel, and warm-up is lost. Before then, click "Reactivate Subscription".',
  '- Whop or partner billing: "Manage billing in Whop" or "Manage subscription".',
  '- Domains (Owner/Admin): "Email domains and inboxes" > "⋯" > "Cancel domain…" > "Cancel domain". Most end at month end, some at once. Or "Cancel all domains and inboxes" > "Cancel all". Irreversible.',
];
// Foreman#859's section with its first line saying "now", as the page does,
// so the tests below each see only the check they're about.
const CURRENT = [
  "- Plan and domains cancel separately, so to stop all billing now, cancel both.",
  ...FOREMAN_859.slice(1),
];
const INBOX_BARE =
  "- One inbox can't be cancelled. \"Pause\" doesn't stop billing.";

test("Foreman#859's cancel section, which leaves out the domain another billing account still uses, is asked again (ENG-25802)", () => {
  assert.equal(missing(section(...CURRENT, INBOX_RIGHT)), 1);
});

// The page's own sentence, and the lines Foreman#859 wrote for the billing
// page and the domains FAQ from the same change.
test("sections that say a domain on another billing account keeps billing pass", () => {
  for (const line of [
    DOMAIN_RIGHT,
    "- A domain that a workspace on another billing account still sends from isn't counted: it keeps running, and its billing doesn't stop on its own.",
    "- A domain still used by a workspace on another billing account keeps running, billing continues; contact support.",
  ]) {
    assert.equal(missing(section(...CURRENT, INBOX_RIGHT, line)), 0, line);
  }
});

test("a cancel section saying only that one inbox can't be cancelled is refused and asked again (ENG-25807)", () => {
  const text = section(...CURRENT, DOMAIN_RIGHT, INBOX_BARE);
  assert.equal(claims(text), 1);
  assert.equal(missing(text), 1);
  for (const line of [
    "- You can't cancel an inbox. Pausing doesn't stop billing.",
    "- Inboxes cannot be cancelled; cancel the domain instead.",
    "- One inbox isn't cancellable. Its domain is.",
    "- Inboxes are not cancelable.",
    "- There's no way to cancel one inbox.",
    "- One inbox can't be cancelled, and a domain another billing account uses doesn't stop billing on its own.",
    "- You can cancel an inbox separately from its domain.",
  ]) {
    assert.equal(claims(section(...CURRENT, DOMAIN_RIGHT, line)), 1, line);
  }
});

// The shared-domain line's own "on its own", and the page's plan-end
// paragraph naming domains and inboxes, don't stand in for the inbox line.
test("a cancel section with no line tying one inbox to its domain is asked again (ENG-25807)", () => {
  for (const line of [
    "- Plan, domains and inboxes cancel separately. Cancel both to stop billing.",
    "- Email domains and inboxes billed with your plan are cancelled when it ends. A domain another billing account uses keeps running, and its billing doesn't stop on its own.",
    "- Pausing an inbox doesn't stop billing.",
    '- Full steps are in "Cancel your plan, domains or inboxes", including what to do when something can\'t be cancelled.',
  ]) {
    assert.equal(missing(section(...CURRENT, DOMAIN_RIGHT, line)), 1, line);
  }
});

// The page's own sentence, and the wordings other articles' sections use.
test("a cancel section saying an inbox goes only with its domain passes (ENG-25807)", () => {
  for (const line of [
    INBOX_RIGHT,
    "- Inboxes are billed with their domain, so you can't cancel one inbox on its own. Cancel the whole domain, or pause the inbox (that doesn't stop billing).",
    "- You can't cancel only the inboxes and keep the domain; inboxes are billed with their domain.",
    "- Inboxes can't be cancelled without their domain. \"Pause\" doesn't stop billing.",
    "- Inboxes can't be cancelled without cancelling their domain.",
    "- An inbox can't be cancelled except with its domain.",
    "- An inbox can only be cancelled with its domain.",
    '- "Cancel" or "Cancel all" ends managed domains and their inboxes at period end; inboxes alone can\'t be cancelled.',
    "- Can't cancel only inboxes while keeping the domain; cancel the whole domain.",
  ]) {
    const text = section(...CURRENT, DOMAIN_RIGHT, line);
    assert.equal(claims(text), 0, line);
    assert.equal(missing(text), 0, line);
  }
});

test("Foreman#861's summary line that one inbox can't be cancelled is dropped, the one before it is kept (ENG-25807)", () => {
  const bare = "One inbox can't be cancelled. {workspace-settings/cancel}";
  const notCancellable =
    "One inbox isn't cancellable. {workspace-settings/cancel}";
  const onItsOwn =
    "One inbox can't be cancelled on its own. {workspace-settings/cancel}";
  const pause = `"Pause" doesn't stop billing. {workspace-settings/cancel}`;
  const members =
    "Members can't cancel domains or inboxes. {workspace-settings/cancel}";
  assert.deepEqual(
    refuseSummaryLines({
      cannot: [bare, notCancellable, onItsOwn, pause],
      who: [members],
    }).refused,
    [bare, notCancellable]
  );
});

// Foreman#865's section and summary line, from Acquisity c7c677a17e07 (ENG-25822).
const BOTH_NO_NOW = [
  "- Plan and domains cancel separately; cancel both to stop billing. Exception: a domain a workspace on another billing account still sends from keeps running, its billing doesn't stop on its own, so contact support to move it.",
  "- Cancelling the plan and cancelling domains are separate actions, and cancelling both is needed to stop billing.",
  FOREMAN_859[0],
  "- You must cancel both the plan and its domains to stop all billing.",
  "- To stop billing, cancel the plan and domains.",
];

test('a cancel line saying both must be cancelled to stop billing, without "now", is refused (ENG-25822)', () => {
  for (const line of BOTH_NO_NOW) {
    assert.equal(
      claims(section(...CURRENT.slice(1), DOMAIN_RIGHT, INBOX_RIGHT, line)),
      1,
      line
    );
  }
});

test("a cancel line saying cancelling both stops billing now passes, and counts as the now line (ENG-25822)", () => {
  for (const line of [
    CURRENT[0],
    "- Plan and domains cancel separately; to stop all billing now, cancel both.",
    "- Cancel both the plan and its domains to stop billing now; domains billed with the plan otherwise stop when it ends.",
  ]) {
    const text = section(...CURRENT.slice(1), DOMAIN_RIGHT, INBOX_RIGHT, line);
    assert.equal(claims(text), 0, line);
    assert.equal(missing(text), 0, line);
  }
});

test("a line saying something doesn't stop billing isn't refused (ENG-25822)", () => {
  for (const line of [
    "- Pausing a campaign doesn't stop billing.",
    "- Pausing both the campaign and its inboxes doesn't stop billing.",
  ]) {
    assert.equal(
      claims(section(...CURRENT, DOMAIN_RIGHT, INBOX_RIGHT, line)),
      0,
      line
    );
  }
});

test("a cancel section with no line saying domains billed with the plan cancel when it ends is asked again (ENG-25822)", () => {
  const withoutPlanEnd = CURRENT.filter(
    (l) => !l.startsWith("- At period end")
  );
  assert.equal(
    missing(section(...withoutPlanEnd, DOMAIN_RIGHT, INBOX_RIGHT)),
    1
  );
  for (const line of [
    "- At the end, billed domains and inboxes cancel; inboxes stop that day or at month end, depending on the domain.",
    "- Email domains and inboxes billed with your plan are cancelled when it ends, and billing for them stops.",
    "- When the plan ends, its domains stop billing.",
  ]) {
    assert.equal(
      missing(section(...withoutPlanEnd, DOMAIN_RIGHT, INBOX_RIGHT, line)),
      0,
      line
    );
  }
});

test('Foreman#865\'s summary line dropping "now" is dropped (ENG-25822)', () => {
  const noNow =
    "Cancelling the plan and cancelling domains are separate actions, and cancelling both is needed to stop billing. {workspace-settings/cancel}";
  const now =
    "Cancelling the plan and cancelling domains are separate actions; to stop all billing now, cancel both. {workspace-settings/cancel}";
  assert.deepEqual(
    refuseSummaryLines({ cannot: [noNow, now], who: [] }).refused,
    [noNow]
  );
});

const BASE = [...CURRENT.slice(1), DOMAIN_RIGHT, INBOX_RIGHT];

test('close wordings of the both-to-stop-billing line without "now" are refused, and an unrelated "now" doesn\'t excuse one (ENG-25822)', () => {
  for (const line of [
    "- To stop being billed, cancel both.",
    "- To end all billing, cancel both.",
    "- Cancel both to stop all charges.",
    "- Cancel your plan and email domains to stop all billing.",
    "- Cancel both to stop billing. A domain that never finished setup stops billing now.",
  ]) {
    assert.equal(claims(section(CURRENT[0], ...BASE, line)), 1, line);
  }
});

test('correct cancel lines that don\'t say "now" in those words pass (ENG-25822)', () => {
  for (const line of [
    "- Cancel both to stop all billing immediately.",
    "- Cancel both to stop billing right away.",
    "- Cancelling both stops billing straight away; domains billed with the plan otherwise cancel when it ends.",
    "- You don't need to cancel both to stop billing: domains billed with the plan stop when it ends.",
    "- When the plan ends, domains and inboxes billed with it are both cancelled and stop billing.",
  ]) {
    assert.equal(claims(section(CURRENT[0], ...BASE, line)), 0, line);
  }
});

test("a cancel section with no line saying cancelling both stops billing now is asked again (ENG-25822)", () => {
  assert.equal(missing(section(...BASE)), 1);
  assert.equal(
    missing(section("- Cancel both to stop all billing immediately.", ...BASE)),
    0
  );
});

test("a line saying domains keep billing when the plan ends doesn't count as the plan-end line (ENG-25822)", () => {
  const withoutPlanEnd = BASE.filter((l) => !l.startsWith("- At period end"));
  for (const line of [
    "- A domain a workspace on another billing account still sends from keeps running when the plan ends, its billing doesn't stop on its own, and support can move that billing.",
    "- When the plan ends, its domains do not stop billing.",
    "- When the plan ends, its domains don't stop billing.",
    "- At period end, campaigns stop, but domains billed with the plan keep running and billing.",
  ]) {
    assert.equal(
      missing(section(CURRENT[0], ...withoutPlanEnd, line)),
      1,
      line
    );
  }
});
