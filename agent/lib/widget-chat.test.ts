import assert from "node:assert/strict";
import { test } from "node:test";
import { simulateStreamingMiddleware, wrapLanguageModel } from "ai";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { NO_ENABLE_ASK } from "./help-center.js";
import {
  answerFromGuide,
  chatGuideEnabled,
  chatMessages,
  citedSections,
  customerWords,
  defaultChatDeps,
  googleSuspendedRule,
  guideCitations,
  guideFor,
  numberSlugs,
} from "./widget-chat.js";
import {
  finishedSummary,
  GUIDE_CITATION,
  splitGuideSections,
} from "./widget-guide-cache.js";
import { defaultKbDeps, type KbDeps } from "./widget-kb.js";
import { PRODUCT_GUIDE } from "./widget-product-guide.js";
import type { GoogleSuspended } from "./widget-suspended-inboxes.js";

const TRY_AGAIN = /try your message again/u;
const WHO_CAN = /\n## Who can do what\n([\s\S]*?)\n## /u;

test("SDK failures never log provider text or raw errors", async (t) => {
  const sentinel = "private-customer-sentinel";
  const errors = t.mock.method(console, "error", () => undefined);
  const info = t.mock.method(console, "info", () => undefined);
  const model = new MockLanguageModelV4({
    doStream: () =>
      Promise.resolve({
        stream: simulateReadableStream({
          chunkDelayInMs: null,
          chunks: [{ error: new Error(sentinel), type: "error" }],
          initialDelayInMs: null,
        }),
      }),
  });
  const answer = await answerFromGuide(
    "hi",
    { conversationId: "c", runId: "r" },
    undefined,
    undefined,
    { generate: (input) => defaultChatDeps.generate(input, model) }
  );
  assert.match(answer.message, TRY_AGAIN);
  assert.equal(errors.mock.callCount(), 0);
  const lines = info.mock.calls.map((call) => call.arguments.join(" "));
  assert.ok(lines.length > 0);
  assert.ok(lines.every((line) => !line.includes(sentinel)));
  assert.ok(
    lines.some((line) => line.includes('"event":"widget.chat.answer"'))
  );
});

test("a stream cut off by its token limit never sends the partial procedure", async (t) => {
  const info = t.mock.method(console, "info", () => undefined);
  const partial = "1. Open Settings.\n2. Delete";
  const model = wrapLanguageModel({
    middleware: simulateStreamingMiddleware(),
    model: new MockLanguageModelV4({
      doGenerate: {
        content: [{ text: partial, type: "text" }],
        finishReason: { raw: "length", unified: "length" },
        usage: {
          inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 1, total: 1 },
          outputTokens: { reasoning: 0, text: 900, total: 900 },
        },
        warnings: [],
      },
    }),
  });
  const answer = await answerFromGuide(
    "How do I delete this?",
    { conversationId: "c", runId: "r" },
    undefined,
    undefined,
    { generate: (input) => defaultChatDeps.generate(input, model) }
  );
  assert.match(answer.message, TRY_AGAIN);
  assert.ok(!answer.message.includes(partial));
  assert.equal(answer.citations.length, 0);
  assert.ok(
    info.mock.calls.some((call) =>
      call.arguments.join(" ").includes("reason=incomplete_reply")
    )
  );
});

test("prototype keys are dropped as unknown citation slugs", () => {
  assert.deepEqual(guideCitations("Open it. {constructor}"), {
    citations: [],
    message: "Open it.",
  });
});

test("the guide lane answers unless WIDGET_CHAT is legacy", () => {
  assert.equal(chatGuideEnabled(undefined), true);
  assert.equal(chatGuideEnabled("guide"), true);
  assert.equal(chatGuideEnabled("legacy"), false);
});

test("guide slugs become numbered citations and unknown slugs are dropped", () => {
  const answer = guideCitations(
    "Open Members. {workspace-settings/members}\nThen invite. {slug: workspace-settings/members}\nBuy inboxes. {cold-email-agent/email-accounts/buying-inboxes} Nothing here. {not/a-real-slug}\nBoth. {slug: workspace-settings/members, cold-email-agent/email-accounts/buying-inboxes}"
  );
  assert.deepEqual(
    answer.citations.map((c) => c.url),
    [
      "https://app.acquisity.ai/docs/workspace-settings/members",
      "https://app.acquisity.ai/docs/cold-email-agent/email-accounts/buying-inboxes",
    ]
  );
  assert.ok(!answer.message.includes("{"));
  assert.ok(!answer.message.includes("not/a-real-slug"));
});

test("the conversation reaches the model as chat turns after the app's note", () => {
  const messages = chatMessages(
    {
      latest: "and the second one?",
      screenshots: ["Screen: Members page"],
      turns: [
        { role: "customer", text: "two options?" },
        { role: "assistant", text: "Search or import." },
      ],
    },
    { canInvestigate: false, role: "member", workspace: "w" }
  );
  assert.deepEqual(
    messages.map((m) => m.role),
    ["system", "user", "assistant", "user"]
  );
  assert.ok(messages[0].content.includes('"role":"member"'));
  assert.equal(
    messages.at(-1)?.content,
    "and the second one?\n\nScreenshot reading: Screen: Members page"
  );
});

test("an earlier reply reaches the writer without the [n] numbers it was sent with", () => {
  const messages = chatMessages(
    {
      latest: "and on Monday?",
      turns: [
        { role: "customer", text: "is step [2] right?" },
        {
          role: "assistant",
          text: "Open Availability [1]. Busy events block booking [1, 2].\n[2] Click Save [3].",
        },
      ],
    },
    { canInvestigate: false, role: "owner", workspace: "w" }
  );
  assert.deepEqual(
    messages.slice(1, 3).map((m) => m.content),
    [
      "is step [2] right?",
      "Open Availability. Busy events block booking.\n Click Save.",
    ]
  );
});

test("the team's schedule reaches the guide writer in the app's note only when the server sent one", () => {
  const customer = { canInvestigate: false, role: "owner", workspace: "w" };
  const note =
    "The support team's hours, from the app, in Eastern Time: Monday–Friday: 9:00 AM–5:00 PM.";
  assert.ok(
    chatMessages(
      { latest: "when are you open?" },
      {
        ...customer,
        officeSchedule: note,
      }
    )[0].content.includes(note)
  );
  assert.ok(
    !chatMessages(
      { latest: "when are you open?" },
      customer
    )[0].content.includes("support team's hours")
  );
});

test("the Google-suspended counts reach the guide writer, with other errors and named inboxes apart, only when the app read some", () => {
  const customer = { canInvestigate: true, role: "owner", workspace: "w" };
  const none = { other: [], suspended: [] };
  const system = (googleSuspended?: GoogleSuspended) =>
    chatMessages(
      { latest: "my inboxes are in error" },
      googleSuspended ? { ...customer, googleSuspended } : customer
    )[0].content;
  const all = system({
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 6,
    inboxes: 18,
    named: none,
    otherErrors: 0,
  });
  assert.ok(
    all.includes(
      "Google suspended the inboxes on 6 of its domains (18 inboxes)"
    )
  );
  assert.ok(!all.includes("in Error now on its other domains"));
  assert.ok(!all.includes("googleSuspended"));
  const mixed = system({
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 1,
    inboxes: 0,
    named: none,
    otherErrors: 1,
  });
  assert.ok(mixed.includes("on 1 of its domains in a sweep"));
  assert.ok(
    mixed.includes("also has 1 inbox in Error now on its other domains")
  );
  const unknown = system({
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 1,
    inboxes: 2,
    named: none,
    otherErrors: null,
  });
  assert.ok(!unknown.includes("in Error now on its other domains"));
  const elsewhere = system({
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 1,
    inboxes: 2,
    named: { other: ["alive.co"], suspended: [] },
    otherErrors: 0,
  });
  assert.ok(
    elsewhere.includes(
      "Of what the customer named, alive.co is not on those domains"
    )
  );
  assert.ok(elsewhere.includes("unless they say they already reconnected it"));
  const one = system({
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 2,
    inboxes: 6,
    named: { other: ["b.co"], suspended: ["a.co"] },
    otherErrors: null,
  });
  const swapped = system({
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 2,
    inboxes: 6,
    named: { other: ["a.co"], suspended: ["b.co"] },
    otherErrors: null,
  });
  assert.notEqual(one, swapped);
  assert.ok(one.includes("b.co is not on those domains"));
  assert.ok(one.includes("a.co is on those domains."));
  assert.ok(swapped.includes("a.co is not on those domains"));
  assert.ok(!system().includes("Google suspended"));
});

test("a failed model call is a short ask to send again", async () => {
  const answer = await answerFromGuide(
    "hi",
    { conversationId: "c", runId: "r" },
    undefined,
    undefined,
    {
      generate: () => Promise.reject(new Error("down")),
    }
  );
  assert.equal(answer.citations.length, 0);
  assert.match(answer.message, TRY_AGAIN);
});

const LEAK =
  "Since glassOffered is true, I cannot offer the magnifying glass again. Since canInvestigate is true, you can ask for a teammate here.";
const attempt = (text: string) => ({
  cachedTokens: 0,
  inputTokens: 1,
  model: "m",
  text,
  ttftMs: 1,
});
const glassTurns = {
  latest: "nothing is there",
  turns: [
    { role: "customer" as const, text: "where is my domain?" },
    {
      role: "assistant" as const,
      text: "Tap the magnifying glass next to the message box and send your message again to have your account investigated.",
    },
  ],
};
const owner = { canInvestigate: true, role: "owner", workspace: "w" };

test("a reply naming the app's note fields is written again, never sent", async (t) => {
  const info = t.mock.method(console, "info", () => undefined);
  const plain = "Check that the domain is in the list on the Domains page.";
  const replies = [LEAK, plain];
  const notes: string[] = [];
  const answer = await answerFromGuide(
    glassTurns,
    { conversationId: "c", runId: "r" },
    owner,
    undefined,
    {
      generate: ({ messages }) => {
        notes.push(messages[0]?.content ?? "");
        return Promise.resolve(attempt(replies.shift() ?? plain));
      },
    }
  );
  assert.equal(answer.message, plain);
  assert.equal(replies.length, 0);
  // The earlier offer in the conversation is what tells the writer.
  assert.ok(notes.every((note) => note.includes('"glassOffered":true')));
  const lines = info.mock.calls.map((call) => call.arguments.join(" "));
  assert.ok(lines.some((line) => line.includes("note_leak")));
});

test("when every attempt names a note field, braced or in any case, the customer gets a next step, never the setting", async (t) => {
  t.mock.method(console, "info", () => undefined);
  const leaks = [
    LEAK,
    "Since {glassOffered} is true, I cannot offer it.",
    "Your {featuresOff} list hides that page.",
    "Since {GlassOffered is true, try Settings.",
    "CANINVESTIGATE is false here.",
  ];
  const ask = (leak: string, customer: typeof owner & { escalates?: true }) =>
    answerFromGuide(
      glassTurns,
      { conversationId: "c", runId: "r" },
      customer,
      undefined,
      { generate: () => Promise.resolve(attempt(leak)) }
    );
  const answers = await Promise.all(leaks.map((leak) => ask(leak, owner)));
  for (const answer of answers) {
    assert.equal(
      answer.message,
      "I'm not sure about that one. If it's about your own account, you can ask in this chat for the team to look into your workspace, and the team's answer will come here."
    );
  }
  const escalating = await ask(LEAK, { ...owner, escalates: true });
  assert.equal(
    escalating.message,
    "I'm not sure about that one. You can ask for a person right here in this chat at any time, and Support will answer here."
  );
});

test("after an offer, the model itself receives the next-step rule and the note saying the glass was offered", async () => {
  const inner = new MockLanguageModelV4({
    doGenerate: {
      content: [{ text: "Check the Domains page.", type: "text" }],
      finishReason: { raw: "stop", unified: "stop" },
      usage: {
        inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 1, total: 1 },
        outputTokens: { reasoning: 0, text: 5, total: 5 },
      },
      warnings: [],
    },
  });
  const model = wrapLanguageModel({
    middleware: simulateStreamingMiddleware(),
    model: inner,
  });
  const answer = await answerFromGuide(
    glassTurns,
    { conversationId: "c", runId: "r" },
    owner,
    undefined,
    { generate: (input) => defaultChatDeps.generate(input, model) }
  );
  assert.equal(answer.message, "Check the Domains page.");
  const system = (inner.doGenerateCalls[0]?.prompt ?? [])
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n");
  assert.ok(
    system.includes(
      "when glassOffered is true, it was already offered, so never mention it again; answer the latest message with the next thing to try from the guide"
    )
  );
  assert.ok(system.includes("The note is for you only: never name its fields"));
  assert.ok(system.includes('"glassOffered":true'));
});

test("a leak and a model failure give the next step in either order, and a filing turn only the answer", async (t) => {
  t.mock.method(console, "info", () => undefined);
  const next =
    "I'm not sure about that one. If it's about your own account, you can ask in this chat for the team to look into your workspace, and the team's answer will come here.";
  const run = (
    tries: (() => Promise<ReturnType<typeof attempt>>)[],
    customer: typeof owner & { ticketFiling?: true } = owner
  ) =>
    answerFromGuide(
      glassTurns,
      { conversationId: "c", runId: "r" },
      customer,
      undefined,
      {
        generate: () =>
          (tries.shift() ?? (() => Promise.reject(new Error("down"))))(),
      }
    );
  const leak = () => Promise.resolve(attempt(LEAK));
  const down = () => Promise.reject(new Error("down"));
  const answers = await Promise.all([
    run([leak, down]),
    run([down, leak]),
    run([leak, leak], { ...owner, ticketFiling: true }),
  ]);
  assert.deepEqual(
    answers.map((answer) => answer.message),
    [next, next, "I'm not sure about that one."]
  );
});

test("the guide's own words never reach the customer", () => {
  assert.equal(
    customerWords(
      'Get here: In the left sidebar, click "Workflows". The guide says so; buy inboxes in the guide\'s page.'
    ),
    'In the left sidebar, click "Workflows". The help center says so; buy inboxes in the guide\'s page.'
  );
  assert.equal(
    customerWords(
      "Tap the magnifying glass and resend your message so we can investigate why it stalls. We can look into your workspace for you. Then check Leads."
    ),
    "Tap the magnifying glass and send your message again. Then check Leads."
  );
  const glass =
    "Tap the magnifying glass next to the message box and send your message again to have your account investigated.";
  assert.equal(customerWords(glass), glass);
});

test("the guide writer's ticket note replaces the no-notification rule while its default prompt stays identical", async () => {
  const { CHAT_PROMPT, chatPrompt } = await import("./widget-chat.js");
  assert.equal(chatPrompt(), CHAT_PROMPT);
  assert.ok(CHAT_PROMPT.includes("nobody is notified"));
  assert.ok(!chatPrompt(true).includes("nobody is notified"));
  assert.ok(chatPrompt(true).includes("Do not deny notification or follow-up"));
  assert.ok(chatPrompt(true).includes("do not introduce yourself"));
  const calls: Parameters<
    import("./widget-chat.js").ChatDeps["generate"]
  >[0][] = [];
  await answerFromGuide(
    "Where do I find the AI Consultant?",
    { conversationId: "c", runId: "r" },
    {
      canInvestigate: true,
      role: "owner",
      ticketFiling: true,
      workspace: "Company One",
    },
    undefined,
    {
      generate: (input) => {
        calls.push(input);
        return Promise.reject(new Error("mock"));
      },
    }
  );
  assert.equal(calls[0].ticketFiling, true);
  assert.ok(
    calls[0].messages[0].content.includes(
      "The app is filing this conversation's ticket"
    )
  );
});

test("with escalation on, the guide writer is told asking here reaches a person, never a set phrase or hours", async () => {
  const { CHAT_PROMPT, chatPrompt } = await import("./widget-chat.js");
  const on = chatPrompt(undefined, undefined, true);
  assert.ok(!on.includes("nobody is notified"));
  assert.ok(on.includes("pick up or follow up on this message."));
  assert.equal(on.length, CHAT_PROMPT.length - ": nobody is notified".length);
  const calls: Parameters<
    import("./widget-chat.js").ChatDeps["generate"]
  >[0][] = [];
  await answerFromGuide(
    "Can I talk to a human?",
    { conversationId: "c", runId: "r" },
    { canInvestigate: true, escalates: true, role: "owner", workspace: "W" },
    undefined,
    {
      generate: (input) => {
        calls.push(input);
        return Promise.reject(new Error("mock"));
      },
    }
  );
  assert.equal(calls[0].escalates, true);
  const note = calls[0].messages[0].content;
  assert.ok(note.includes("ask for one right here in this chat at any time"));
  assert.ok(note.includes('such as "human agent"'));
  assert.ok(note.includes("never give support hours"));
});

const helpCenter = {
  featuresOff: [
    {
      feature: "deliverability",
      pages: [
        "cold-email-agent/deliverability",
        "cold-email-agent/deliverability/faq",
      ],
      title: "Deliverability",
    },
  ],
  viewer: "signed.help.viewer",
};

test("the guide drops the articles and summary lines for pages the customer's features hide", () => {
  const guide = [
    "## What Acquisity cannot do",
    "- Placement tests cannot be scheduled {cold-email-agent/deliverability}",
    "- Workspaces cannot be deleted {workspace-settings/general}",
    "- Both {cold-email-agent/deliverability} {workspace-settings/general}",
    "",
    "## Articles",
    "",
    "### Deliverability {slug: cold-email-agent/deliverability}",
    "- Inbox placement per provider.",
    "",
    "### FAQ {slug: cold-email-agent/deliverability/faq}",
    "- Test before launch.",
    "",
    "### General {slug: workspace-settings/general}",
    "- Rename the workspace.",
    "",
  ].join("\n");
  const none = new Set<string>();
  assert.equal(guideFor({ hidden: none, off: none }, guide), guide);
  assert.equal(
    guideFor({ hidden: new Set(["no-such-page"]), off: none }),
    guideFor()
  );
  assert.equal(
    guideFor(
      { hidden: new Set(helpCenter.featuresOff[0].pages), off: none },
      guide
    ),
    [
      "## What Acquisity cannot do",
      "- Workspaces cannot be deleted {workspace-settings/general}",
      "- Both {cold-email-agent/deliverability} {workspace-settings/general}",
      "",
      "## Articles",
      "",
      "### General {slug: workspace-settings/general}",
      "- Rename the workspace.",
      "",
    ].join("\n")
  );
});

test("the guide writer answers from the customer's guide, is told what is off, and never cites a hidden page", async () => {
  const { chatPrompt, CHAT_PROMPT } = await import("./widget-chat.js");
  const prompt = chatPrompt(undefined, {
    featuresOff: [
      {
        feature: "local_business_leads",
        pages: ["dashboard"],
        title: "Dashboard",
      },
    ],
    viewer: "v",
  });
  assert.ok(CHAT_PROMPT.includes("{slug: dashboard}"));
  assert.ok(!prompt.includes("{slug: dashboard}"));
  assert.equal(chatPrompt(undefined, undefined), CHAT_PROMPT);

  const generated: { system: string; view?: unknown }[] = [];
  const customer = {
    canInvestigate: false,
    helpCenter: {
      ...helpCenter,
      featuresOff: [{ ...helpCenter.featuresOff[0], pages: ["dashboard"] }],
    },
    role: "member",
    workspace: "w",
  };
  const answer = await answerFromGuide(
    "how am I doing?",
    { conversationId: "c", runId: "r" },
    customer,
    undefined,
    {
      generate: (input) => {
        generated.push({
          system: input.messages[0].content,
          view: input.view,
        });
        return Promise.resolve({
          cachedTokens: 0,
          inputTokens: 0,
          model: "m",
          text: "That isn't available in your workspace. {dashboard} See {faq}.",
          ttftMs: 1,
        });
      },
    }
  );
  assert.equal(generated[0].view, customer.helpCenter);
  assert.ok(generated[0].system.includes('"featuresOff":["Deliverability"]'));
  assert.ok(
    generated[0].system.includes("say how to get it or who could turn it on")
  );
  assert.ok(generated[0].system.includes(NO_ENABLE_ASK));
  assert.ok(!generated[0].system.includes(helpCenter.viewer));
  assert.deepEqual(
    answer.citations.map((citation) => citation.url),
    ["https://app.acquisity.ai/docs/faq"]
  );
});

test("a member's role limits come from their own guide, never a hidden page", () => {
  // The guide is regenerated from the docs, so the line comes from whatever
  // guide this runs against: the first role limit citing exactly one page.
  const [line, slug] =
    (PRODUCT_GUIDE.match(WHO_CAN)?.[1] ?? "")
      .split("\n")
      .map((limit) => [
        limit,
        ...[...limit.matchAll(GUIDE_CITATION)].map((m) => m[1]),
      ])
      .find((cited) => cited[0].startsWith("- ") && cited.length === 2) ?? [];
  assert.ok(line && slug, "the guide has a role limit citing one page");
  const member = { canInvestigate: false, role: "member", workspace: "w" };
  const note = (
    featuresOff: { feature: string; pages: string[]; title: string }[]
  ) =>
    chatMessages(
      { latest: "who can use it?" },
      { ...member, helpCenter: { featuresOff, viewer: "v" } }
    )[0].content;
  assert.ok(note([]).includes(line));
  assert.ok(
    !note([
      {
        feature: "hidden_feature",
        pages: [slug],
        title: "Hidden feature",
      },
    ]).includes(line)
  );
});

/** A guide in the shape ENG-25041's generator writes: gated parts and marked entries. */
const GATED_GUIDE = [
  "## Navigation",
  '- Under the "CRM" heading: "My Day" (only where turned on) [feature: my_day], "Deals"',
  '- Settings menu, by group, as an owner sees it: "Workspace": "General", "Teams" [feature: workspace_rbac], "Roles & Permissions" [feature: workspace_rbac], "Billing". A page shows only when the workspace has its feature.',
  "",
  "## Who can do what",
  "- Only owners and admins take payments on a deal {crm/deals@crm_payments}",
  "- Anyone can edit a deal {crm/deals}",
  "",
  "## Articles",
  "",
  "### Deals {slug: crm/deals}",
  "- Each deal has a Notes tab.",
  "",
  "### Deals {slug: crm/deals@crm_payments}",
  "- Only on workspaces where it has been turned on.",
  "- Deals also have a Payments tab.",
  "",
  "### Billing {slug: workspace-settings/billing}",
  "- Plans and credits.",
  "",
].join("\n");

test("the guide drops the gated parts and menu entries for features the customer lacks", () => {
  const none = new Set<string>();
  const view = (off: string[], hidden: string[] = []) => ({
    hidden: new Set(hidden),
    off: new Set(off),
  });
  const full = guideFor(view([]), GATED_GUIDE);
  assert.ok(!full.includes("[feature:"));
  assert.ok(full.includes('"Teams", "Roles & Permissions", "Billing"'));
  assert.ok(full.includes("{slug: crm/deals@crm_payments}"));
  assert.equal(guideFor({ hidden: none, off: none }, GATED_GUIDE), full);

  const lacking = guideFor(
    view(["crm_payments", "workspace_rbac"]),
    GATED_GUIDE
  );
  assert.ok(!lacking.includes("[feature:"));
  assert.ok(!lacking.includes("Payments tab"));
  assert.ok(!lacking.includes("take payments"));
  assert.ok(!lacking.includes('"Teams"'));
  assert.ok(!lacking.includes('"Roles & Permissions"'));
  assert.ok(lacking.includes('"Workspace": "General", "Billing".'));
  assert.ok(lacking.includes("### Deals {slug: crm/deals}"));
  assert.ok(lacking.includes("- Anyone can edit a deal {crm/deals}"));
  assert.ok(lacking.includes('"My Day" (only where turned on), "Deals"'));

  // A hidden page takes its parts with it.
  const pageHidden = guideFor(view([], ["crm/deals"]), GATED_GUIDE);
  assert.ok(!pageHidden.includes("crm/deals"));
  assert.ok(pageHidden.includes("{slug: workspace-settings/billing}"));
});

test("a citation of a gated part links its page once, and none where the feature is off", () => {
  const known = {
    "crm/deals": "Deals and Pipelines",
    "crm/deals@crm_payments": "Deals and Pipelines",
  };
  const lacking = (features: string[]) => ({
    hidden: new Set<string>(),
    off: new Set(features),
  });
  const on = numberSlugs(
    "Open it. {crm/deals} Pay. {slug: crm/deals@crm_payments, crm/deals}",
    lacking([]),
    known
  );
  assert.equal(on.numbered, "Open it. [1] Pay. [1]");
  assert.deepEqual(on.articles, [
    {
      title: "Deals and Pipelines",
      url: "https://app.acquisity.ai/docs/crm/deals",
    },
  ]);
  const off = numberSlugs(
    "Pay. {crm/deals@crm_payments}",
    lacking(["crm_payments"]),
    known
  );
  assert.equal(off.numbered, "Pay. ");
  assert.deepEqual(off.articles, []);
});

test("a stored summary line for a gated part's fact reaches only workspaces with that feature", () => {
  // Shaped like Foreman#713 at 0dd3cfc2, whose Power Dialer lines cited their page (ENG-25073).
  const page = "crm/calling-and-texting";
  const part = `${page}@power_dialer`;
  const articles = [
    `### Calling and Texting {slug: ${page}}`,
    "- Until you complete A2P registration, texts from your numbers may be blocked.",
    "",
    `### Calling and Texting {slug: ${part}}`,
    "- The Power Dialer setup check never shows how much money is in your phone funds.",
  ].join("\n");
  const dialer = `- The Power Dialer setup check never shows how much money is in your phone funds. {${page}}`;
  const texting = `- Until you complete A2P registration, texts from your numbers may be blocked. {${page}}`;
  const summary = finishedSummary(
    [page, part],
    new Map([[page, { cannot: [dialer, texting], who: [] }]]),
    splitGuideSections(articles)
  );
  const guide = `${summary}\n\n## Articles\n\n${articles}\n`;
  const recited = dialer.replace(`{${page}}`, `{${part}}`);
  const none = new Set<string>();
  const on = guideFor({ hidden: none, off: new Set(["texting"]) }, guide);
  assert.ok(on.includes(recited) && on.includes(texting));
  const off = guideFor({ hidden: none, off: new Set(["power_dialer"]) }, guide);
  assert.ok(!off.includes("setup check never shows"));
  assert.ok(off.includes(texting));
});

const INBOXES = "cold-email-agent/email-accounts";
const PAUSED = `Click "Email accounts" {${INBOXES}}. A paused inbox keeps warming up {${INBOXES}}.`;
type GroundInput = Parameters<KbDeps["ground"]>[0];

test("the written reply is checked against what the guide says on the pages it cites, and the customer gets the checked reply", async () => {
  const seen: GroundInput[] = [];
  const answer = await answerFromGuide(
    { latest: "what happens when I pause an inbox?" },
    { conversationId: "c", runId: "r" },
    { ...owner, askedAt: "ASKED AT: Monday, 15 December 2026" },
    undefined,
    {
      generate: () => Promise.resolve(attempt(PAUSED)),
      ground: (checked) => {
        seen.push(checked);
        return Promise.resolve({
          notSure: "",
          reply: `Click "Email accounts" [1]. I'm not sure whether a paused inbox keeps warming up.`,
          stillAnswers: true,
          unsupported: ["A paused inbox keeps warming up"],
        });
      },
    }
  );
  assert.equal(
    answer.message,
    `Click "Email accounts". I'm not sure whether a paused inbox keeps warming up.`
  );
  assert.equal(answer.citations.length, 1);
  const [input] = seen;
  assert.equal(input?.model, "kbChat");
  assert.equal(
    input?.reply,
    `Click "Email accounts" [1]. A paused inbox keeps warming up [1].`
  );
  assert.equal(input?.articles.length, 1);
  assert.ok(
    input?.articles[0].content.startsWith(`### Overview {slug: ${INBOXES}}`)
  );
  assert.ok(input?.facts?.includes("ASKED AT: Monday, 15 December 2026"));
  assert.ok(input?.facts?.some((fact) => fact.startsWith("Left sidebar")));
});

test("a flagged claim the second look quotes from its page reaches the customer as written, with its citation", async () => {
  const looked: Parameters<NonNullable<KbDeps["confirm"]>>[0][] = [];
  const answer = await answerFromGuide(
    { latest: "what happens when I pause an inbox?" },
    { conversationId: "c", runId: "r" },
    owner,
    undefined,
    {
      confirm: (look) => {
        looked.push(look);
        return Promise.resolve({
          verdicts: [
            { quote: `### Overview {slug: ${INBOXES}}`, stated: true },
          ],
        });
      },
      generate: () => Promise.resolve(attempt(PAUSED)),
      ground: () =>
        Promise.resolve({
          notSure: "",
          reply: `Click "Email accounts" [1].`,
          stillAnswers: true,
          unsupported: ["A paused inbox keeps warming up"],
        }),
      trim: () => assert.fail("nothing is left to trim"),
    }
  );
  assert.equal(
    answer.message,
    `Click "Email accounts". A paused inbox keeps warming up.`
  );
  assert.equal(answer.citations.length, 1);
  const [input] = looked;
  assert.equal(input?.model, "kbChat");
  assert.deepEqual(input?.claims, ["A paused inbox keeps warming up"]);
  assert.ok(input?.facts?.some((fact) => fact.startsWith("Left sidebar")));
});

test("the guide chat's default check runs the second look and its trim", () => {
  assert.equal(defaultChatDeps.confirm, defaultKbDeps.confirm);
  assert.equal(defaultChatDeps.trim, defaultKbDeps.trim);
  assert.ok(defaultKbDeps.confirm && defaultKbDeps.trim);
});

test("a check that fails sends the writer's reply, and one that finds nothing left sends its short honest reply with no sources", async () => {
  const ask = (ground: KbDeps["ground"]) =>
    answerFromGuide(
      "pause?",
      { conversationId: "c", runId: "r" },
      owner,
      undefined,
      {
        generate: () => Promise.resolve(attempt(PAUSED)),
        ground,
      }
    );
  const failed = await ask(() => Promise.reject(new Error("down")));
  assert.equal(
    failed.message,
    `Click "Email accounts". A paused inbox keeps warming up.`
  );
  const emptied = await ask(() =>
    Promise.resolve({
      notSure:
        "I'm not sure what happens to a paused inbox. Which inbox is it?",
      reply: "",
      stillAnswers: false,
      unsupported: ["A paused inbox keeps warming up"],
    })
  );
  assert.equal(
    emptied.message,
    "I'm not sure what happens to a paused inbox. Which inbox is it?"
  );
  assert.equal(emptied.citations.length, 0);
});

test("a cited page's text for the check is its article, its gated parts and the summary lines citing either, and nothing else", () => {
  const guide = [
    "# Guide",
    "- Paused inboxes send nothing. {a/page}",
    "- A gated fact. {a/page@flag}",
    "- Another page's fact. {b/page}",
    "",
    "## Articles",
    "",
    "### Page {slug: a/page}",
    "Get here: Settings.",
    "",
    "### Gated {slug: a/page@flag}",
    "Only with the flag.",
    "",
    "### Other {slug: b/page}",
    "Unrelated.",
  ].join("\n");
  const [page, none] = citedSections(["a/page", "c/page"], guide);
  assert.equal(
    page,
    [
      "### Page {slug: a/page}\nGet here: Settings.",
      "### Gated {slug: a/page@flag}\nOnly with the flag.",
      "- Paused inboxes send nothing. {a/page}",
      "- A gated fact. {a/page@flag}",
    ].join("\n")
  );
  assert.equal(none, "");
});

test("the writer is told today's date when the app sends it", () => {
  const [note] = chatMessages(
    { latest: "why no slots on Wednesday?" },
    { ...owner, askedAt: "ASKED AT: Monday, 15 December 2026" }
  );
  assert.ok(note.content.includes("ASKED AT: Monday, 15 December 2026"));
  assert.ok(
    !chatMessages({ latest: "hi" }, owner)[0].content.includes("ASKED AT")
  );
});

test("the suspension note says when the domains were cancelled, and only for a question about inboxes, once", () => {
  const rule = (first: string, last: string) =>
    googleSuspendedRule({
      cancelled: { first, last },
      domains: 3,
      inboxes: 9,
      named: { other: [], suspended: [] },
      otherErrors: 0,
    });
  const oneDay = rule("2026-12-08", "2026-12-08");
  assert.ok(oneDay.includes("cancelled those domains on 8 December 2026,"));
  assert.ok(
    rule("2026-12-08", "2026-12-10").includes(
      "cancelled those domains between 8 December 2026 and 10 December 2026,"
    )
  );
  assert.ok(
    oneDay.includes(
      "Domains and inboxes bought after that were not part of it."
    )
  );
  assert.ok(
    oneDay.includes(
      "Mention the suspension only when the latest message asks about inboxes"
    )
  );
  assert.ok(
    oneDay.includes(
      "when an earlier reply in this conversation already said it, do not repeat it"
    )
  );
});
