import assert from "node:assert/strict";
import { test } from "node:test";
import { refuseSummaryLines } from "./widget-guide-corrections.js";
import { CUSTOM_APPS_PAGE } from "./widget-guide-custom-apps-corrections.js";

const SNAPSHOTS = "workspace-settings/workspace-snapshots";

const refused = (...lines: string[]) =>
  refuseSummaryLines({ cannot: lines, who: [] }).refused;
const cites = (slug: string, ...lines: string[]) =>
  lines.map((line) => `- ${line} {${slug}}`);

// Foreman#942's summary lines at e3c14ef2, from Acquisity 01a14215c8f0.
const UNSCOPED_942 = cites(
  SNAPSHOTS,
  `The "Workspace Snapshots" page needs a computer; it doesn't work on a phone.`,
  "A saved snapshot does not include people, companies, deals and every other record, the team and its conversations, files, keys and connected accounts, phone numbers, mailboxes, campaigns, websites and funnels.",
  `Workspace Snapshots: funnels and cold email campaigns listed in a snapshot are skipped for now and counted under "Skipped" when you apply it.`
);
const BOTH_SIDES_942 = cites(
  SNAPSHOTS,
  "Applying a snapshot only adds things; nothing is changed or deleted. Most items that already exist in the workspace are skipped. Websites are the exception: each time you apply a snapshot with a website in it, you get a new copy.",
  `A workflow in a snapshot whose trigger has been switched off, such as "Recall Calendar Recording Completed", is skipped because it would never start.`,
  `A built-in snapshot version that shows "Applied" can't be applied again.`,
  `"Apply latest version" is off while you have unsaved changes to a custom snapshot.`
);

test("Workspace Snapshots lines true on one side of Custom apps only are refused without it (ENG-26443)", () => {
  assert.deepEqual(refused(...UNSCOPED_942), UNSCOPED_942);
  assert.deepEqual(refused(...BOTH_SIDES_942), []);
});

test("rewordings of the one-sided facts are refused without their side", () => {
  const unscoped = cites(
    SNAPSHOTS,
    "People, companies and deals aren't included in a saved snapshot.",
    "People, companies, deals and files are not saved in a snapshot.",
    "A saved snapshot leaves out people, companies, deals and files.",
    `The "Workspace Snapshots" page only works on a computer.`,
    `You can't use the "Workspace Snapshots" page on a phone.`,
    "Cold email campaigns in a snapshot are skipped for now."
  );
  assert.deepEqual(refused(...unscoped), unscoped);
});

test("the one-sided facts pass once they say their side", () => {
  const scoped = cites(
    SNAPSHOTS,
    `Only on workspaces where "Custom apps" has not been turned on: the "Workspace Snapshots" page needs a computer; it doesn't work on a phone.`,
    `Without Custom apps, the "Workspace Snapshots" page needs a computer.`,
    `Where "Custom apps" is off, the page needs a computer.`,
    `Unless "Custom apps" is turned on, the page needs a computer.`,
    `On workspaces without "Custom apps" turned on, the page needs a computer.`,
    `Where "Custom apps" is turned off, funnels are skipped.`,
    `Where Custom apps isn't turned on, cold email campaigns in a snapshot are skipped for now.`,
    `Only on workspaces where "Custom apps" has been turned on: a saved snapshot does not include people, companies or deals.`,
    `Where "Custom apps" is on, a saved snapshot does not include deals.`,
    `On workspaces where "Custom apps" is on, a saved snapshot does not include deals.`,
    "On workspaces with Custom apps, what stays here when you save a snapshot: records, files and mailboxes."
  );
  assert.deepEqual(refused(...scoped), []);
});

test("a one-sided fact given the other side is refused", () => {
  const wrongSide = cites(
    SNAPSHOTS,
    `Only on workspaces where "Custom apps" has been turned on: the "Workspace Snapshots" page needs a computer.`,
    `Only on workspaces where "Custom apps" has not been turned on: a saved snapshot does not include people, companies or deals.`,
    "On workspaces where Custom apps is turned off, a saved snapshot does not include people.",
    "Where Custom apps is switched off, a saved snapshot does not include people.",
    `On workspaces without "Custom apps" turned on, a saved snapshot does not include deals.`
  );
  assert.deepEqual(refused(...wrongSide), wrongSide);
});

// Foreman#942's "What Acquisity cannot do" lines for the Custom apps page, at
// e3c14ef2: Sites can use the customer's own domain, so the first is false of
// Acquisity (ENG-26442's review).
const APP_LIMITS_942 = cites(
  CUSTOM_APPS_PAGE,
  "Acquisity can't put a page on your own web address.",
  "Acquisity can't take card details on your page; people pay on a separate payment page.",
  "Acquisity can't check the ID of someone who signs a document."
);

test("the Custom apps page's limits are refused when said of Acquisity (ENG-26443)", () => {
  assert.deepEqual(refused(...APP_LIMITS_942), APP_LIMITS_942);
});

test("the same limits pass once they name the app, and the page's other lines stay", () => {
  const kept = cites(
    CUSTOM_APPS_PAGE,
    "An app's page can't use your own web address.",
    "An app's page can't take card details; people pay on a separate payment page.",
    "An app can't check the ID of someone who signs a document.",
    "Acquisity can't let your clients make apps.",
    "Turning an app off can't call back an email or undo a change to a deal.",
    "Records and keys don't go along when you save an app as a template and use it in another workspace."
  );
  assert.deepEqual(refused(...kept), []);
});
