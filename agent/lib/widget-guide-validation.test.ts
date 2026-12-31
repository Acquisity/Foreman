import assert from "node:assert/strict";
import { test } from "node:test";
import { previousNote } from "./widget-guide-references.js";
import {
  answerLosses,
  answerWords,
  assertGuideSections,
  assertOwnAnswers,
  bulletedFacts,
  frontmatterField,
  lossOrder,
  lostGround,
  plainDashes,
  quotedLabels,
  retryKeeps,
  shortAnswers,
} from "./widget-guide-validation.js";
import {
  PRODUCT_GUIDE,
  PRODUCT_GUIDE_ARTICLES,
} from "./widget-product-guide.js";

const MISSING = /missing slugs: second/u;
const HEALTHY = /[Hh]ealthy/gu;
const POINTERS =
  /sections answer with another article: dashboard\/faq\/sample, offer-creator\/faq\/count$/u;
const DUPLICATE = /duplicate slug: first/u;
const UNEXPECTED = /unexpected slug: other/u;
const INVALID = /invalid heading: ### Second; missing slugs: second/u;

test("guide coverage rejects missing, duplicate, unexpected and invalid sections", () => {
  const first = "### First {slug: first}";
  const second = "### Second {slug: second}";
  const slugs = ["first", "second"];
  assert.doesNotThrow(() => assertGuideSections(`${first}\n${second}`, slugs));
  assert.throws(() => assertGuideSections(first, slugs), MISSING);
  assert.throws(
    () => assertGuideSections(`${first}\n${first}\n${second}`, slugs),
    DUPLICATE
  );
  assert.throws(
    () =>
      assertGuideSections(
        `${first}\n${second}\n### Other {slug: other}`,
        slugs
      ),
    UNEXPECTED
  );
  assert.throws(
    () => assertGuideSections(`${first}\n### Second`, slugs),
    INVALID
  );
  // Check the committed artifact without regenerating it or making model calls.
  assert.doesNotThrow(() =>
    assertGuideSections(PRODUCT_GUIDE, Object.keys(PRODUCT_GUIDE_ARTICLES))
  );
});

test("front matter titles read folded block scalars, not the >- marker", () => {
  const front =
    "title: >-\n  Can I prevent the AI SDR from auto-booking\n  into the client's calendar?\ndescription: Short.";
  assert.equal(
    frontmatterField(front, "title"),
    "Can I prevent the AI SDR from auto-booking into the client's calendar?"
  );
  assert.equal(frontmatterField(front, "description"), "Short.");
  assert.equal(frontmatterField('title: "Quoted"', "title"), "Quoted");
  assert.equal(frontmatterField("other: x", "title"), "");
  assert.equal(
    frontmatterField(
      "title: >-\n  First part\n\n  second part\nnext: y",
      "title"
    ),
    "First part second part"
  );
});

test("em dashes become commas between words and a hyphen when they stand alone", () => {
  assert.equal(
    plainDashes("A dash (\u2014) means not enough data yet \u2014 check back."),
    "A dash (-) means not enough data yet, check back."
  );
  assert.equal(
    plainDashes('shows "\u2014" or word\u2014word'),
    'shows "-" or word, word'
  );
  // A dash at a line edge must not join the next line, such as a section heading.
  assert.equal(
    plainDashes("Status: —\n### Next {slug: next}"),
    "Status:, \n### Next {slug: next}"
  );
});

test("a section that answers with another article's slug is refused", () => {
  // Shapes seen in Foreman#274's guide (ENG-20311).
  const guide = [
    "### Where did my sample data go? {slug: dashboard/faq/sample}",
    "Same as: dashboard",
    "### How many offers? {slug: offer-creator/faq/count}",
    "Same as offer-creator.",
    "Same as slug cold-email-agent/faq/billing-domains/redirect.",
    "  * Same as: dashboard",
    "### Campaign settings {slug: cold-email-agent/settings}",
    '- Who takes the calls: "Same as default" or "This campaign only".',
    "Same as the monthly plan: $20.",
  ].join("\n");
  assert.throws(() => assertOwnAnswers(guide), POINTERS);
  assert.doesNotThrow(() =>
    assertOwnAnswers(guide.split("\n").slice(6).join("\n"))
  );
});

test("a long article answered in a line is short, and a short article or a full answer is not", () => {
  // Foreman#274's guide at 30052833: Client Portal came out as "View-only." (ENG-20575).
  const guide = [
    "### Client Portal {slug: client-portal}",
    'Get here: "Client Portal"',
    "View-only.",
    "### Voice tone {slug: sca/voice}",
    "No, text only.",
    "### Sales Call Analyzer {slug: sca}",
    'Get here: In the left sidebar, click "Sales Call Analyzer"',
    "- Upload a recording or paste a transcript of 175 words or more, then",
    "  read the scores, the summary and the coaching notes for each call.",
  ].join("\n");
  const long = "x".repeat(2000);
  assert.deepEqual(
    shortAnswers(guide, [
      { slug: "client-portal", text: long },
      { slug: "sca/voice", text: "Text only." },
      { slug: "sca", text: long },
      { slug: "missing", text: long },
    ]),
    ["client-portal", "missing"]
  );
  assert.deepEqual(
    [...answerWords(guide)],
    [
      ["client-portal", 1],
      ["sca/voice", 3],
      ["sca", 25],
    ]
  );
});

test("a how-to with many steps answered in a line is short, even when its page is short", () => {
  const steps = [
    "1. Log in.",
    "2. Open DNS.",
    "3. Add the record.",
    "4. Save.",
  ].join("\n");
  const guide = [
    "### Connect a Porkbun domain {slug: porkbun}",
    "Add the DNS records at Porkbun.",
    "### Connect a Cloudflare domain {slug: cloudflare}",
    "- Log in, open DNS for the domain, add the CNAME and TXT records the",
    "  Partner Panel shows, turn the proxy off, then click Verify Domain.",
  ].join("\n");
  assert.deepEqual(
    shortAnswers(guide, [
      { slug: "porkbun", text: steps },
      { slug: "cloudflare", text: steps },
    ]),
    ["porkbun"]
  );
});

test("a section that drops a label the page still names, or most of main's words, has lost ground", () => {
  // Foreman#374 at dc68cdb2 dropped "Send later" and "Power dialler" from
  // Calling and Texting while the page still has both (ENG-21319).
  const main = [
    "### Calling and Texting {slug: crm/calling-and-texting}",
    'Get here: "Settings" > "Phone"',
    '- Texts: "Send later". With no funds, texts sent now wait.',
    '- Only where turned on: "Power dialler" on a saved view. "Retired label".',
    "### People {slug: crm/people}",
    "one two three four five six seven eight nine ten",
    "### Deals {slug: crm/deals}",
    "one two three four five six seven eight nine ten",
  ].join("\n");
  const regenerated = [
    "### Calling and Texting {slug: crm/calling-and-texting}",
    'Get here: "People"',
    '- Texts wait when phone funds are empty. Use "Send later" to schedule.',
    "- Calls ring the assigned member.",
    "### People {slug: crm/people}",
    "one two three four five six seven eight",
    "### Deals {slug: crm/deals}",
    "one two three four five six seven",
    "### Dialling speed {slug: crm/dialling}",
    "one",
  ].join("\n");
  const sources = new Map([
    [
      "crm/calling-and-texting",
      "Click **Send later**. Open **Power dialler** from **Settings**.",
    ],
  ]);
  const losses = answerLosses(regenerated, main, sources);
  assert.deepEqual(losses, [
    {
      dropped: ["Power dialler"],
      now: 17,
      slug: "crm/calling-and-texting",
      was: 22,
    },
    { dropped: [], now: 8, slug: "crm/people", was: 10 },
    { dropped: [], now: 7, slug: "crm/deals", was: 10 },
  ]);
  assert.deepEqual(
    losses.filter(lostGround).map((loss) => loss.slug),
    ["crm/calling-and-texting", "crm/deals"]
  );
});

test("a section that keeps its length but drops a role main names has lost ground (ENG-22458)", () => {
  // Foreman#468 at 6bb4a48 rewrote the Acquisity Agent section in as many
  // words and dropped what Clients see.
  const slug = "ai-consultant/acquisity-agent";
  const main = [
    `### Acquisity Agent {slug: ${slug}}`,
    "- Acquisity team enables it; all members chat; Clients see only own chats.",
    "- Sees only your workspace and role. Replies use AI credits.",
  ].join("\n");
  const regenerated = [
    `### Acquisity Agent {slug: ${slug}}`,
    "- Acquisity team turns it on, for the whole workspace. Each reply uses AI credits.",
    "- Sees only your workspace, and only what your role sees.",
  ].join("\n");
  const page =
    "Owners, Admins and Members can chat with it. Clients always see only their own chats. A Member sees only the CRM records the CRM screens show them.";
  const [loss] = answerLosses(regenerated, main, new Map([[slug, page]]));
  // Who can chat went with the Clients line, and is a plain fact (ENG-25782).
  assert.deepEqual(loss.dropped, [
    "role: Client",
    "fact: all members chat",
    "fact: Clients see only own chats",
  ]);
  assert.ok(lostGround(loss));
  // Only a role as the docs name one counts: "email client" is not a Client.
  const [plain] = answerLosses(
    "### Mail {slug: crm/mail}\n- Check your mail app settings.",
    "### Mail {slug: crm/mail}\n- Check your email client settings.",
    new Map([["crm/mail", "Check your email client settings."]])
  );
  assert.deepEqual(plain.dropped, []);
  // A role the page no longer names isn't counted, and one kept isn't either.
  const [kept] = answerLosses(
    `${regenerated}\n- Clients see only their own chats.`,
    main,
    new Map([[slug, "Clients always see only their own chats."]])
  );
  assert.deepEqual(kept.dropped, []);
});

test("a label is kept whatever punctuation sits inside its closing quote", () => {
  const main = [
    "### Calling and Texting {slug: crm/calling-and-texting}",
    '- Texts: "Send later". Use "Allow texts."',
  ].join("\n");
  const regenerated = [
    "### Calling and Texting {slug: crm/calling-and-texting}",
    '- Click "Send later." Then "Allow texts", done.',
  ].join("\n");
  const sources = new Map([
    ["crm/calling-and-texting", "Click **Send later**, then **Allow texts**."],
  ]);
  assert.deepEqual(answerLosses(regenerated, main, sources)[0].dropped, []);
});

test('a "..." menu is not a label and leaves the labels after it in step (ENG-25521)', () => {
  // Foreman#817 listed ", " and " / " as dropped from Views and Filters: the
  // scan skipped "..." and paired each closing quote with the next opening one.
  const slug = "crm/views-and-filters";
  const main = [
    `### Views and Filters {slug: ${slug}}`,
    '- The "..." menu has: "Duplicate", "Rename", "Move to team" / "Move to personal", and "Delete".',
  ].join("\n");
  assert.deepEqual(
    [...quotedLabels(main)],
    ["Duplicate", "Rename", "Move to team", "Move to personal", "Delete"]
  );
  const regenerated = [
    `### Views and Filters {slug: ${slug}}`,
    '- Open the "..." menu for "Duplicate" or "Rename". "Move to team" and "Move to personal" swap a view, "Delete" removes it.',
  ].join("\n");
  const page =
    "Click **...** for **Duplicate**, **Rename**, **Move to team** / **Move to personal** and **Delete**.";
  const [loss] = answerLosses(regenerated, main, new Map([[slug, page]]));
  assert.deepEqual(loss.dropped, []);
  assert.equal(lostGround(loss), false);
});

test("a retry is kept when it drops fewer of main's labels, or the same ones in more words", () => {
  const thin = { dropped: ["Send later", "Power dialler"], now: 107 };
  assert.equal(retryKeeps(thin, { dropped: ["Power dialler"], now: 90 }), true);
  assert.equal(retryKeeps(thin, { dropped: [], now: 224 }), true);
  assert.equal(retryKeeps(thin, { dropped: ["Allow texts"], now: 183 }), true);
  assert.equal(
    retryKeeps(thin, { dropped: ["Send later", "Allow texts"], now: 300 }),
    false
  );
  assert.equal(
    retryKeeps(thin, {
      dropped: ["Send later", "Allow texts", "Load more"],
      now: 300,
    }),
    false
  );
  assert.equal(retryKeeps(thin, { ...thin, now: 108 }), true);
  assert.equal(retryKeeps(thin, thin), false);
});

test("a retry that wins back most of main's labels is kept though it drops a few the first try kept (ENG-21597)", () => {
  const first = {
    dropped: Array.from({ length: 32 }, (_, i) => `main label ${i}`),
    now: 126,
  };
  assert.equal(
    retryKeeps(first, { dropped: ["Call", "Text", "Phone"], now: 237 }),
    true
  );
});

test("every fact line of a section is a list item, so the widget reads each fact as its own point (ENG-24702)", () => {
  const distilled = [
    "### Tasks and Notes {slug: crm/tasks-and-notes}",
    'Get here: In the left sidebar, click "Tasks"',
    'Tick completes ("Undo"); menu: "Mark open", "Mark completed".',
    "**Bulk actions**",
    "  Cmd/Ctrl-click to select.",
    "- Already a bullet.",
    "  - A nested bullet.",
    '1. Click "New task".',
    "",
    "#### Notes {slug: crm/notes}",
    "**Owners** can see every note.",
  ].join("\n");
  assert.equal(
    bulletedFacts(distilled),
    [
      "### Tasks and Notes {slug: crm/tasks-and-notes}",
      'Get here: In the left sidebar, click "Tasks"',
      '- Tick completes ("Undo"); menu: "Mark open", "Mark completed".',
      "**Bulk actions**",
      "- Cmd/Ctrl-click to select.",
      "- Already a bullet.",
      "  - A nested bullet.",
      '1. Click "New task".',
      "",
      "#### Notes {slug: crm/notes}",
      "- **Owners** can see every note.",
    ].join("\n")
  );
});

test("a section's horizontal rule is dropped, never made a bullet (ENG-25660)", () => {
  // Foreman#827's stored health-and-troubleshooting section ended "- ---".
  const stored = [
    "### Health & troubleshooting {slug: cold-email-agent/email-accounts/health-and-troubleshooting}",
    "**Limits**",
    "- It starts again after a daily check.",
    "",
    "- ---",
    "---",
    "* * *",
    "| --- | --- |",
  ].join("\n");
  assert.equal(
    bulletedFacts(stored),
    [
      "### Health & troubleshooting {slug: cold-email-agent/email-accounts/health-and-troubleshooting}",
      "**Limits**",
      "- It starts again after a daily check.",
      "",
      "- | --- | --- |",
    ].join("\n")
  );
});

test("bulleting a section's lines leaves its word count and short-answer verdict as they were (ENG-24702)", () => {
  const plain =
    "### Long {slug: long}\nOne two three four five.\nSix seven eight nine ten.";
  const long = [{ slug: "long", text: "x".repeat(1500) }];
  assert.equal(answerWords(bulletedFacts(plain)).get("long"), 10);
  assert.deepEqual(shortAnswers(bulletedFacts(plain), long), ["long"]);
});

test("bulleting a section's lines leaves its loss against main as it was (ENG-24702)", () => {
  const main = `### Long {slug: long}\n${"word ".repeat(20).trim()}`;
  const now = `### Long {slug: long}\n${"word ".repeat(8).trim()}\n${"word ".repeat(7).trim()}`;
  const [loss] = answerLosses(bulletedFacts(now), main, new Map());
  assert.equal(loss.now, 15);
  assert.equal(lostGround(loss), true);
});

test("a section that drops a plain fact its page still states has lost ground (ENG-25782)", () => {
  // Foreman#854 at 09572288 rewrote the sending section and dropped "Rising
  // is healthy", which the page at Acquisity 1e82e28c5dda still states.
  const slug =
    "cold-email-agent/faq/campaigns/why-is-my-new-campaign-sending-so-few-emails";
  const heading = `### Why is my new campaign sending so few emails? {slug: ${slug}}\nGet here: "Campaigns", open the campaign, "Analytics" tab`;
  const main = [
    heading,
    "- Low early volume is normal; settles within a week.",
    '- Volume = inboxes × "Daily limit" (default 30, 1-300), shared by active campaigns.',
    "- Causes: mid-day launch, batch imports, new contacts ~70%, DFY ramp (no skip).",
    '- Rising is healthy; flat zero: check "Attention Needed", sending hours, errored inboxes.',
  ].join("\n");
  const regenerated = [
    heading,
    "- Low early volume is normal; it settles within a week.",
    '- Volume = inboxes × "Daily limit" (default 30, 1-300), shared by active campaigns.',
    "- Causes: mid-day launch, batch imports, new contacts ~70% of limit (follow-ups first unless new contacts go first), DFY ramp (no skip).",
    '- Flat zero: check "Attention Needed", sending hours, errored inboxes.',
  ].join("\n");
  const page = [
    "Low volume in the first day or two of a brand-new campaign is expected behavior, not a fault, even when every attached inbox shows **Active**, **Ready to send**, and a healthy score. Most campaigns reach their steady daily volume within the first week.",
    "## How to tell a healthy start from a real problem",
    "- **Healthy**: the daily count is small but increasing (a few dozen the first day, noticeably more the next). Nothing to fix; let it climb.",
    "- **Possible problem**: sends are **flat at zero** or stopped entirely after some initial activity.",
  ].join("\n");
  const [loss] = answerLosses(regenerated, main, new Map([[slug, page]]));
  assert.deepEqual(loss.dropped, ["fact: Rising is healthy"]);
  assert.ok(lostGround(loss));
  // The retry is told what its last version left out (ENG-25781).
  assert.ok(
    previousNote(
      slug,
      {
        added: [],
        missed: loss.dropped,
        newLines: [],
        section: main,
        words: 40,
      },
      true
    ).includes('left out: "fact: Rising is healthy"')
  );
  // Kept in other words, the fact isn't dropped.
  const [kept] = answerLosses(
    `${regenerated}\n- A small but rising daily count is fine.`,
    main,
    new Map([[slug, page]])
  );
  assert.deepEqual(kept.dropped, []);
  // A fact whose words the page lost since main's commit is the page's change.
  const [gone] = answerLosses(
    regenerated,
    main,
    new Map([[slug, page.replace(HEALTHY, "Normal")]]),
    new Map(),
    new Map([[slug, page]])
  );
  assert.deepEqual(gone.dropped, []);
});

test("a role-scoped fact counts, and a clause of only role names doesn't (ENG-25782)", () => {
  const slug = "crm/call-recordings-and-call-log";
  const line =
    "- While communication sharing is on, anyone who can see the linked person or deal can also play its recordings";
  const main = `### Call recordings {slug: ${slug}}\n${line}. Clients never get this.\n- Owners/Admins.`;
  const regenerated = `### Call recordings {slug: ${slug}}\n${line}.\n- Clients do not see the call log tab. Owners/Admins.`;
  const page =
    "While communication sharing is on, anyone who can see the linked person or deal can also play its recordings. Clients never get this. Owners and Admins see every call.";
  const [loss] = answerLosses(regenerated, main, new Map([[slug, page]]));
  assert.deepEqual(loss.dropped, ["fact: Clients never get this"]);
});

test("a section that drops a number its page still gives has lost ground (ENG-21957)", () => {
  // Foreman#435 rebuilt the Campaign brief section and lost its card limit.
  const slug = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
  const main = [
    `### Campaign brief {slug: ${slug}}`,
    '- Empty: "Fill it in from my setup" (free) or "Write it myself".',
    "- First two cards: 8,000 characters each.",
  ].join("\n");
  const page =
    "The first two cards (What it knows, Rules for this campaign) hold up to 8,000 characters each.";
  const sources = new Map([[slug, page]]);
  // A rewrite that keeps the cards and their names but not the limit.
  const regenerated = [
    `### Campaign brief {slug: ${slug}}`,
    '- Empty brief: "Fill it in from my setup" (no credits) or "Write it myself".',
    "- The first two cards are What it knows and Rules for this campaign.",
  ].join("\n");
  const [loss] = answerLosses(regenerated, main, sources);
  assert.deepEqual(loss.dropped, ["number: 8,000 characters"]);
  assert.ok(lostGround(loss));
  // Written without its comma, or as a numbered step, the limit is kept.
  const kept = `${regenerated}\n1. Each holds up to 8000 characters.`;
  // Written with a sign main's lacked, it is kept too (Foreman#882's "2%").
  const signed = regenerated.replace("this campaign.", "this campaign. 8,000%");
  assert.deepEqual(answerLosses(signed, main, sources)[0].dropped, []);
  // The page may count it with a hyphen.
  const hyphen = new Map([[slug, "Each card has an 8,000-character limit."]]);
  assert.deepEqual(answerLosses(regenerated, main, hyphen)[0].dropped, [
    "number: 8,000 characters",
  ]);
  assert.deepEqual(answerLosses(kept, main, sources)[0].dropped, []);
  // A number the page no longer gives is the page's change, not a drop.
  const changed = new Map([[slug, page.replace("8,000", "10,000")]]);
  assert.deepEqual(answerLosses(regenerated, main, changed)[0].dropped, []);
});

test("a number only a page's markup or another unit holds is not a dropped number (ENG-21957)", () => {
  // Foreman#882: the Home page dropped its 1% target, but its screenshot URLs
  // still hold a 1, and a "30 days" doesn't state a "30 inboxes".
  const slug = "dashboard";
  const main = [
    `### Home {slug: ${slug}}`,
    '- "Positive reply rate": positive replies per leads contacted; target 1%.',
    "- Start with 30 inboxes.",
  ].join("\n");
  const regenerated = [
    `### Home {slug: ${slug}}`,
    '- "Positive reply rate": positive replies per leads contacted.',
  ].join("\n");
  const page = [
    'Open a campaign to check the healthy rate for its email method. "Positive reply rate" counts positive replies.',
    '<img src="https://pub-9c9c5d1bdc02.r2.dev/home-1.png" width={1200} />',
    "[Inboxes](/docs/cold-email-agent/email-accounts/30) Data covers 30 days.",
  ].join("\n");
  const [loss] = answerLosses(regenerated, main, new Map([[slug, page]]));
  assert.deepEqual(
    loss.dropped.filter((d) => d.startsWith("number: ")),
    []
  );
  // A number main's copy of the page didn't give is not main's to keep.
  const brief = "cold-email-agent/campaigns/managing-campaigns/campaign-brief";
  const [added] = answerLosses(
    `### Campaign brief {slug: ${brief}}\n- Cards hold text.`,
    `### Campaign brief {slug: ${brief}}\n- Cards hold 8,000 characters.`,
    new Map([[brief, "Cards hold 8,000 characters."]]),
    new Map(),
    new Map([[brief, "Cards hold text."]])
  );
  assert.deepEqual(added.dropped, []);
});

test("a number the page gives in bold, before another form of its word or a filler word, or with a sign is still stated (ENG-21957)", () => {
  const slug = "leads/why-did-my-lead-search-count-drop-after-importing-leads";
  const main = [
    `### Lead search count {slug: ${slug}}`,
    "- Shows 10,800 available, minus 4,000 imported.",
    "- Inbox replies are capped at 50 messages.",
    "- The plan costs $129 a month.",
    // A short unit still counts something: the page's "2 GB" isn't "2 MB".
    "- Files up to 2 MB.",
  ].join("\n");
  const regenerated = `### Lead search count {slug: ${slug}}\n- The count drops after an import.`;
  // Foreman#455 dropped 10,800 and 4,000 while the page still gave both in bold.
  const page =
    "It shows **10,800** available; import **4,000** of them and the count drops. There's a 50-message cap. The plan is $129 per month. Exports up to 2 GB.";
  const [loss] = answerLosses(regenerated, main, new Map([[slug, page]]));
  assert.deepEqual(
    loss.dropped.filter((d) => d.startsWith("number: ")),
    [
      "number: 10,800 available",
      "number: 4,000 imported",
      "number: 50 messages",
      "number: $129",
    ]
  );
});

test("a lost role is retried before a section that only dropped numbers (ENG-21957)", () => {
  const numbers = {
    dropped: ["number: 8,000 characters", "number: 20 colleagues"],
    now: 10,
    slug: "numbers",
    was: 10,
  };
  const role = { dropped: ["role: Client"], now: 10, slug: "role", was: 10 };
  assert.deepEqual(
    [numbers, role].sort(lossOrder).map((loss) => loss.slug),
    ["role", "numbers"]
  );
});

test("a lost label is retried before a section that only dropped plain facts (ENG-25782)", () => {
  const facts = {
    dropped: ["fact: a b", "fact: c d", "fact: e f"],
    now: 10,
    slug: "facts",
    was: 10,
  };
  const label = { dropped: ["Send later"], now: 10, slug: "label", was: 10 };
  const shrunk = { dropped: [], now: 2, slug: "shrunk", was: 10 };
  assert.deepEqual(
    [shrunk, facts, label].sort(lossOrder).map((loss) => loss.slug),
    ["label", "facts", "shrunk"]
  );
});
