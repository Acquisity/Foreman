import assert from "node:assert/strict";
import { test } from "node:test";
import { verifiedWidgetContext as scope } from "./widget.fixture.js";
import {
  defaultExtractDeps,
  EXTRACT_PROMPT,
  extractWidgetFindings,
  filedTicket,
} from "./widget-extract.js";
import type { WidgetFindings } from "./widget-findings.js";

const UNCHECKED_RULE =
  /list in unchecked each thing the investigator said it could not check, verify or see because of something on our side \(a read that failed, timed out or was unavailable, something our data should hold that it had no way to read, or a product question the Help Centre does not explain\)/;
const PROMPT_EXAMPLE = /\(for example "why a managed domain is suspended"\)/;
const FAILED_STEP_RULE =
  /a documented step the customer already tried that failed are filed as a ticket, not handed to a person[^)]*never tells them to repeat that step or wait it out/;

// What the small model returns: the lenient extraction shape.
const lenient = {
  confidence: "high",
  facts: [
    {
      claim: "The sending inbox is disconnected.",
      entityIds: [],
      evidenceRef: "row-1",
      evidenceTool: "widget_inbox_health",
    },
  ],
  needsHuman: false,
  recommendation: "Reconnect the inbox to resume sending.",
  report: "The inbox is disconnected; reconnect it and sending resumes.",
};
// What normalize should produce: the strict findings.
const expected: WidgetFindings = {
  confidence: "high",
  facts: [
    {
      claim: "The sending inbox is disconnected.",
      entityIds: [],
      evidence: { ref: "row-1", tool: "widget_inbox_health" },
    },
  ],
  needsHuman: false,
  recommendation: "Reconnect the inbox to resume sending.",
  report: "The inbox is disconnected; reconnect it and sending resumes.",
};
const input = {
  investigatorText: "The inbox disconnected, so nothing is going out.",
  question: "Why did my campaign stop sending?",
  scope,
};

test("lenient model output normalizes to validated findings", async () => {
  const out = await extractWidgetFindings(input, {
    generate: () => Promise.resolve(lenient),
  });
  assert.deepEqual(out, expected);
});

test("a fact with no evidence tool defaults to 'investigation'", async () => {
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        facts: [{ claim: "A campaign is paused." }],
        recommendation: "Check it.",
        report: "Something is off.",
      }),
  });
  assert.equal(out?.facts[0].evidence.tool, "investigation");
  assert.deepEqual(out?.facts[0].entityIds, []);
});

test("empty/garbage model output returns null so the caller uses the prose", async () => {
  const out = await extractWidgetFindings(input, {
    generate: () => Promise.resolve({ facts: [] }),
  });
  assert.equal(out, null);
});

test("a generation error returns null and never throws", async () => {
  const out = await extractWidgetFindings(input, {
    generate: () => Promise.reject(new Error("model down")),
  });
  assert.equal(out, null);
});

test("empty investigator text returns null without calling the model", async () => {
  let called = false;
  const out = await extractWidgetFindings(
    { ...input, investigatorText: "   " },
    {
      generate: () => {
        called = true;
        return Promise.resolve(lenient);
      },
    }
  );
  assert.equal(out, null);
  assert.equal(called, false);
});

test("a clarifying question is a normal reply, and only an explicit conclusion hands off to a person", async () => {
  const asked = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        facts: [],
        needsHuman: false,
        recommendation: "Could you tell me which campaign you mean?",
      }),
  });
  assert.equal(asked?.needsHuman, false);
  assert.deepEqual(asked?.facts, []);

  const stuck = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        facts: [],
        needsHuman: true,
        recommendation:
          "This needs a person: the workspace could not be verified.",
      }),
  });
  assert.equal(stuck?.needsHuman, true);
});

test("a filed ticket is read from the closing line; a ticket merely mentioned is not", () => {
  assert.deepEqual(
    filedTicket(
      "Report: orders never provisioned. Related to ENG-14065.\nTicket filed: ENG-14067 https://linear.app/acquisity/issue/ENG-14067/pre-warmed\n"
    ),
    {
      id: "ENG-14067",
      url: "https://linear.app/acquisity/issue/ENG-14067/pre-warmed",
    }
  );
  assert.equal(filedTicket("Engineering ticket filed. See ENG-14065."), null);
  assert.equal(
    filedTicket(
      "Ticket filed: ENG-1 https://linear.app/acquisity/issue/ENG-2/x"
    ),
    null
  );
});

test("a billing review hands off with its facts and unresolved questions intact", async () => {
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        needsHuman: true,
        recommendation:
          "Unresolved: whether the second charge belongs to this workspace.",
      }),
  });
  assert.equal(out?.needsHuman, true);
  assert.deepEqual(out?.facts, expected.facts);
  assert.equal(out?.recommendation.includes("second charge"), true);
});

test("the default extractor runs under a deadline, so a stalled call hands the write-up to a person", async () => {
  const signals: (AbortSignal | null | undefined)[] = [];
  const realFetch = globalThis.fetch;
  const realKey = process.env.AI_GATEWAY_API_KEY;
  process.env.AI_GATEWAY_API_KEY = "test";
  globalThis.fetch = ((request: RequestInfo | URL, init?: RequestInit) => {
    if (
      String(request instanceof Request ? request.url : request).includes(
        "ai-gateway"
      )
    ) {
      signals.push(init?.signal);
    }
    return Promise.resolve(new Response("{}", { status: 400 }));
  }) as typeof fetch;
  try {
    await assert.rejects(
      defaultExtractDeps.generate({
        investigatorText: "The sending inbox is disconnected.",
        question: "Why did my campaign stop?",
        scope,
      })
    );
    await assert.rejects(
      defaultExtractDeps.alreadySaid?.({
        facts: [
          "whether the suspended inboxes are still attached to any campaign",
        ],
        investigatorText: "The sending inbox is disconnected.",
        question: "Why did my campaign stop?",
      }) ?? Promise.resolve()
    );
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) {
      delete process.env.AI_GATEWAY_API_KEY;
    } else {
      process.env.AI_GATEWAY_API_KEY = realKey;
    }
  }
  assert.equal(signals.length, 2);
  assert.ok(signals.every((signal) => signal instanceof AbortSignal));
});

test("a failed documented step is a ticket, never a person, a repeat or a wait", () => {
  assert.match(EXTRACT_PROMPT, FAILED_STEP_RULE);
});

test("what the investigator could not check comes back as unchecked facts for the finish to file", async () => {
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "orders",
            fact: " Why a domain  order is stuck",
            kind: "tool",
          },
          {
            area: "made-up",
            fact: "what partial means for a domain",
            kind: "docs",
          },
          {
            area: "inboxes",
            fact: "why sam@acme.com is disconnected",
            kind: "nope",
          },
          { area: "inboxes", fact: "x" },
        ],
      }),
  });
  // Kept as written: replyGaps decides what reaches a ticket.
  assert.deepEqual(out?.unchecked, [
    { area: "orders", fact: "Why a domain order is stuck", kind: "tool" },
    { area: "other", fact: "what partial means for a domain", kind: "docs" },
    { area: "inboxes", fact: "why sam@acme.com is disconnected", kind: "tool" },
  ]);
  assert.match(EXTRACT_PROMPT, UNCHECKED_RULE);
});

test("an unchecked fact the customer, the future or a person holds is dropped, and one on our side or a Help Centre gap is kept", async () => {
  // ENG-21513: the reply asked what the Plan section shows, and renewals going through can't be known yet.
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "billing",
            fact: "what the plan section shows",
            reason: "asked_customer",
          },
          {
            area: "orders",
            fact: "what the customer's email said",
            reason: "customer_only",
          },
          {
            area: "orders",
            fact: "whether domain renewals will go through",
            reason: "future",
          },
          {
            area: "website",
            fact: "whether https works",
            reason: "waiting_on_customer",
          },
          {
            area: "billing",
            fact: "whether a refund will be approved",
            reason: "person_decides",
          },
          {
            area: "billing",
            fact: "the latest charge",
            reason: "read_failed",
          },
          {
            area: "other",
            fact: "whether campaign playbooks exist",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "orders",
            fact: "whether the renewal will be charged",
            reason: " Future ",
          },
          {
            area: "other",
            fact: "where an api error message comes from",
            kind: "docs",
            reason: "asked_customer",
          },
          {
            area: "orders",
            fact: "whether domain renewals will process successfully",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether reply rates are going to drop next month",
          },
          {
            area: "billing",
            fact: "when the lead credit allowance will renew",
            reason: "no_read",
          },
          {
            area: "billing",
            fact: "whether the next charge will go through",
            reason: "read_failed",
          },
          { area: "orders", fact: "which end date is correct", reason: "?" },
          { area: "orders", fact: "the renewal price" },
        ],
      }),
  });
  assert.deepEqual(out?.unchecked, [
    { area: "billing", fact: "the latest charge", kind: "tool" },
    { area: "other", fact: "whether campaign playbooks exist", kind: "docs" },
    {
      area: "other",
      fact: "where an api error message comes from",
      kind: "docs",
    },
    {
      area: "billing",
      fact: "when the lead credit allowance will renew",
      kind: "tool",
    },
    {
      area: "billing",
      fact: "whether the next charge will go through",
      kind: "tool",
    },
    { area: "orders", fact: "which end date is correct", kind: "tool" },
    { area: "orders", fact: "the renewal price", kind: "tool" },
  ]);
});

test("an item the reply never needed is dropped whatever its kind, one it never said only as docs, and a needed failed read is still kept", async () => {
  // ENG-22717: a complete reply's "Not checked" lines filed live calendars, and the workspace's own knowledge base as a Help Centre gap.
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "ai-sdr",
            fact: "knowledge base text for podcast host wording",
            kind: "docs",
            reason: "not_needed",
          },
          {
            area: "campaigns",
            fact: "campaign email copy text",
            kind: "docs",
            reason: "Not_Said",
          },
          {
            area: "inboxes",
            fact: "live calendar availability",
            needed: false,
            reason: "not_said",
          },
          {
            area: "website",
            fact: "whether a custom domain points at the site",
            reason: "not_said",
          },
          {
            area: "ai-sdr",
            fact: "whether a connected calendar reads as free",
            needed: false,
            reason: "no_read",
          },
          {
            area: "billing",
            fact: "the invoice line items",
            needed: false,
            reason: "read_failed",
          },
          {
            area: "ai-sdr",
            fact: "whether availability settings stop times being offered",
            kind: "tool",
            reason: "not_needed",
          },
          {
            area: "billing",
            fact: "the latest charge",
            needed: true,
            reason: "read_failed",
          },
          {
            area: "other",
            fact: "what a partial domain order means",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "other",
            fact: "whether campaign playbooks exist",
            kind: "docs",
            needed: false,
            reason: "docs_missing",
          },
        ],
      }),
  });
  assert.deepEqual(out?.unchecked, [
    {
      area: "website",
      fact: "whether a custom domain points at the site",
      kind: "tool",
    },
    { area: "billing", fact: "the latest charge", kind: "tool" },
    { area: "other", fact: "what a partial domain order means", kind: "docs" },
    { area: "other", fact: "whether campaign playbooks exist", kind: "docs" },
  ]);
});

test("with no ask in view only a needed failed read and a Help Centre gap file, and no earlier turns or a failed check keeps every item", async () => {
  // ENG-24817: the customer only confirmed free times Support asked for, and the model still marked the calendar items needed.
  const unchecked = [
    {
      area: "ai-sdr",
      fact: "whether a connected calendar reads as free",
      needed: true,
      reason: "no_read",
    },
    {
      area: "ai-sdr",
      fact: "whether availability settings stop times being offered",
      kind: "tool",
      reason: "no_read",
    },
    {
      area: "billing",
      fact: "the latest charge",
      needed: true,
      reason: "read_failed",
    },
    {
      area: "other",
      fact: "what a partial domain order means",
      kind: "docs",
      reason: "docs_missing",
    },
  ];
  const generate = () => Promise.resolve({ ...lenient, unchecked });
  const conversation = {
    ...input,
    question:
      "LATEST CUSTOMER MESSAGE (the one to work on):\nthe whole stretch is free\n\nEARLIER TURNS (context only):\nSupport: Which time blocks show as busy?",
  };
  const noAsk = await extractWidgetFindings(conversation, {
    askInView: () => Promise.resolve(false),
    generate,
  });
  assert.deepEqual(noAsk?.unchecked, [
    { area: "billing", fact: "the latest charge", kind: "tool" },
    { area: "other", fact: "what a partial domain order means", kind: "docs" },
  ]);
  const asked = await extractWidgetFindings(conversation, {
    askInView: () => Promise.resolve(true),
    generate,
  });
  assert.equal(asked?.unchecked?.length, 4);
  const failed = await extractWidgetFindings(conversation, {
    askInView: () => Promise.reject(new Error("timeout")),
    generate,
  });
  assert.equal(failed?.unchecked?.length, 4);
  let checked = false;
  const single = await extractWidgetFindings(input, {
    askInView: () => {
      checked = true;
      return Promise.resolve(false);
    },
    generate,
  });
  assert.equal(single?.unchecked?.length, 4);
  assert.equal(checked, false);
});

test("the platform's error text beyond an inbox's saved reason files nothing, while a failed inboxes read and an unknown saved reason still file", async () => {
  // ENG-24296: ENG-23362 and ENG-24281 each filed the sending platform's own error text, which Acquisity withholds on purpose.
  // ENG-24861: a replay tagged reconnect beyond that reason no_read, so it must drop whatever its reason.
  const withheld = [
    {
      area: "inboxes",
      fact: "why the inbox is in error beyond the recorded reason",
      reason: "platform_error_text",
    },
    {
      area: "inboxes",
      fact: "why reconnect is unavailable beyond the recorded sending-platform reason",
      reason: "no_read",
    },
    {
      area: "inboxes",
      fact: "why a reconnect is unavailable beyond what is recorded",
      reason: "no_read",
    },
  ];
  // Another inbox with no recorded reason, history past what was read, and another area still file beside a saved reason.
  const kept = [
    {
      area: "inboxes",
      fact: "why reconnect is unavailable",
      reason: "no_read",
    },
    {
      area: "inboxes",
      fact: "whether there were reconnect attempts beyond the last seven days",
      reason: "no_read",
    },
    {
      area: "inboxes",
      fact: "whether there were reconnect attempts beyond the recorded seven days",
      reason: "no_read",
    },
    {
      area: "inboxes",
      fact: "whether there were reconnect attempts beyond what is recorded in the last seven days",
      reason: "no_read",
    },
    {
      area: "campaigns",
      fact: "why the campaign stopped beyond the recorded reason",
      reason: "no_read",
    },
    {
      area: "inboxes",
      fact: "which sending accounts are in error",
      reason: "read_failed",
    },
  ];
  const filed = (items: typeof kept) =>
    items.map(({ area, fact }) => ({ area, fact, kind: "tool" }));
  const extract = (investigatorText: string) =>
    extractWidgetFindings(
      { ...input, investigatorText },
      {
        generate: () =>
          Promise.resolve({ ...lenient, unchecked: [...withheld, ...kept] }),
      }
    );
  const saved = await extract(
    "The inbox is in Error. The saved reason is a sending platform error, and no further detail was recorded."
  );
  assert.deepEqual(saved?.unchecked, filed(kept));
  // ENG-24695: the write-up hyphenated it, and the three items filed.
  const hyphenated = await extract(
    "The only saved reason for the Error is a generic sending-platform error with no detail recorded."
  );
  assert.deepEqual(hyphenated?.unchecked, filed(kept));
  const unknown = await extract(
    "The inbox is in Error with no customer-safe reason recorded, so I found an error I can't explain."
  );
  assert.deepEqual(unknown?.unchecked, filed([...withheld, ...kept]));
});

test("what is inside a customer's mailboxes files nothing, while a failed sync read and failed events still file", async () => {
  // ENG-24363: one reply filed ENG-24334, ENG-24335 and ENG-24336 for spam folders and unsynced messages, which no record holds.
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "inboxes",
            fact: "what is in spam, junk or hidden folders for the mailboxes",
            reason: "read_failed",
          },
          {
            area: "inboxes",
            fact: "whether any reply sits in a mailbox without having been synced",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether replies are syncing into the ai inbox",
            reason: "read_failed",
          },
          {
            area: "inboxes",
            fact: "whether replies among the failed events were lost",
            reason: "no_read",
          },
        ],
      }),
  });
  assert.deepEqual(out?.unchecked, [
    {
      area: "inboxes",
      fact: "whether replies are syncing into the ai inbox",
      kind: "tool",
    },
    {
      area: "inboxes",
      fact: "whether replies among the failed events were lost",
      kind: "tool",
    },
  ]);
});

test("a judgement about which cause is behind a result files nothing, while a cause that should be recorded still files", async () => {
  // ENG-24990: the triage dismissed ENG-24701 and ENG-24972, both judgements the reply weighed from what it read, not facts any data holds.
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "inboxes",
            fact: "whether the bounces on 12-15 caused the error state or followed it",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether the cause is the email copy, the lead list or the domain reputation",
            reason: "read_failed",
          },
          {
            area: "inboxes",
            fact: "which of the lead list or the domain reputation is behind the spam placement",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether the recorded bounce events caused the error",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "which of the bounces or the copy caused the spam placement",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether the lead list contributed to the low replies",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "which factor explains the spam placement",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "what partial means for a managed domain and what triggered it",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "the underlying cause of the error",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether a cause was recorded for the domain suspension",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether the cause of the suspension appears in the audit log",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether there is a recorded cause for the inbox error",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether the domain is behind a proxy",
            reason: "no_read",
          },
          {
            area: "billing",
            fact: "whether the cancellation led to a refund",
            reason: "no_read",
          },
          {
            area: "campaigns",
            fact: "which sequence step is behind schedule",
            reason: "no_read",
          },
          {
            area: "campaigns",
            fact: "whether pausing a campaign causes its leads to be removed",
            kind: "docs",
            reason: "docs_missing",
          },
        ],
      }),
  });
  assert.deepEqual(out?.unchecked, [
    {
      area: "inboxes",
      fact: "what partial means for a managed domain and what triggered it",
      kind: "tool",
    },
    {
      area: "inboxes",
      fact: "the underlying cause of the error",
      kind: "tool",
    },
    {
      area: "inboxes",
      fact: "whether a cause was recorded for the domain suspension",
      kind: "tool",
    },
    {
      area: "inboxes",
      fact: "whether the cause of the suspension appears in the audit log",
      kind: "tool",
    },
    {
      area: "inboxes",
      fact: "whether there is a recorded cause for the inbox error",
      kind: "tool",
    },
    {
      area: "inboxes",
      fact: "whether the domain is behind a proxy",
      kind: "tool",
    },
    {
      area: "billing",
      fact: "whether the cancellation led to a refund",
      kind: "tool",
    },
    {
      area: "campaigns",
      fact: "which sequence step is behind schedule",
      kind: "tool",
    },
    {
      area: "campaigns",
      fact: "whether pausing a campaign causes its leads to be removed",
      kind: "docs",
    },
  ]);
});

test("a Help Centre item weighing which cause was behind this workspace's result files nothing, while a product question about a cause still files", async () => {
  // ENG-25014: the ENG-24990 replay tagged its spam placement judgement docs in 1 of 20 runs, which the tool-only match let through.
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "inboxes",
            fact: "whether the cause of the spam placement is the email copy, the lead list or the domain reputation",
            kind: "docs",
            needed: true,
            reason: "docs_missing",
          },
          {
            area: "inboxes",
            fact: "whether email copy, lead list or domain reputation caused spam placement",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "inboxes",
            fact: "which of the lead list or the domain reputation is behind the spam placement",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "inboxes",
            fact: "which factor explains the spam placement",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "campaigns",
            fact: "whether pausing a campaign causes its leads to be removed",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "inboxes",
            fact: "what causes a managed domain to show partial status",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "inboxes",
            fact: "whether an inbox disconnect is caused by a password change",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "billing",
            fact: "whether the app shows the cause of a failed payment",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "campaigns",
            fact: "which of the campaign settings causes its leads to be removed",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "inboxes",
            fact: "whether the cause of a domain suspension is recorded",
            kind: "docs",
            reason: "docs_missing",
          },
        ],
      }),
  });
  assert.deepEqual(out?.unchecked, [
    {
      area: "campaigns",
      fact: "whether pausing a campaign causes its leads to be removed",
      kind: "docs",
    },
    {
      area: "inboxes",
      fact: "what causes a managed domain to show partial status",
      kind: "docs",
    },
    {
      area: "inboxes",
      fact: "whether an inbox disconnect is caused by a password change",
      kind: "docs",
    },
    {
      area: "billing",
      fact: "whether the app shows the cause of a failed payment",
      kind: "docs",
    },
    {
      area: "campaigns",
      fact: "which of the campaign settings causes its leads to be removed",
      kind: "docs",
    },
    {
      area: "inboxes",
      fact: "whether the cause of a domain suspension is recorded",
      kind: "docs",
    },
  ]);
});

test("what caused this workspace's deliverability result files nothing, while a cause our data should hold still files", async () => {
  // ENG-25022: run 111 of the ENG-25014 probe kept "what caused the email spam placement", the same judgement worded without "whether" or "which".
  const item = (fact: string, kind = "tool") => ({
    area: "inboxes",
    fact,
    kind,
    needed: true,
    reason: kind === "docs" ? "docs_missing" : "no_read",
  });
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          item("what caused the email spam placement"),
          item("what caused the spam placement", "docs"),
          item("what is causing the low reply rate"),
          item("what led to the drop in replies"),
          item("what caused the low open rates"),
          item("what triggered the error"),
          item("the cause of the suspension"),
          item("what caused the domain suspension"),
          item("what caused the bounces"),
          item("what causes emails to land in spam", "docs"),
        ],
      }),
  });
  assert.deepEqual(
    out?.unchecked?.map((gap) => gap.fact),
    [
      "what triggered the error",
      "the cause of the suspension",
      "what caused the domain suspension",
      "what caused the bounces",
      "what causes emails to land in spam",
    ]
  );
});

test("the prompt's own example fact files only when the write-up mentions a suspension", async () => {
  // ENG-25014: a reply about a partial domain, with nothing suspended, filed the example word for word in 3 of about 280 replays.
  const copied = {
    area: "inboxes",
    fact: "why a managed domain is suspended",
    kind: "docs",
    reason: "docs_missing",
  };
  const generate = () => Promise.resolve({ ...lenient, unchecked: [copied] });
  const partial = await extractWidgetFindings(
    {
      ...input,
      investigatorText:
        'The domain shows status "partial", which the Help Centre does not explain.',
    },
    { generate }
  );
  assert.equal(partial?.unchecked, undefined);
  const suspended = await extractWidgetFindings(
    {
      ...input,
      investigatorText:
        "The domain is suspended and no reason is recorded, so I couldn't check why.",
    },
    { generate }
  );
  assert.deepEqual(suspended?.unchecked, [
    {
      area: "inboxes",
      fact: "why a managed domain is suspended",
      kind: "docs",
    },
  ]);
  assert.match(EXTRACT_PROMPT, PROMPT_EXAMPLE);
});

test("a workspace's own Knowledge Base text or email wording files no Help Centre gap, while a product question that mentions them still does", async () => {
  // ENG-24819: a replayed reply filed these, worded as the model wrote them, as docs_missing in 8 of 40 runs.
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "campaigns",
            fact: "where the podcast-host wording in the first email came from",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "other",
            fact: "knowledge base text",
            kind: "docs",
            needed: false,
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "the knowledge base text and campaign email copy",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "whether the ai sdr uses knowledge base text when writing replies",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "what the knowledge base text limit is",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "whether reps can schedule text messages",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "what spintax does in email copy",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "length limit on knowledge base text",
            kind: "docs",
            reason: "docs_missing",
          },
        ],
      }),
  });
  assert.deepEqual(out?.unchecked, [
    {
      area: "ai-sdr",
      fact: "whether the ai sdr uses knowledge base text when writing replies",
      kind: "docs",
    },
    {
      area: "ai-sdr",
      fact: "what the knowledge base text limit is",
      kind: "docs",
    },
    {
      area: "ai-sdr",
      fact: "whether reps can schedule text messages",
      kind: "docs",
    },
    {
      area: "ai-sdr",
      fact: "what spintax does in email copy",
      kind: "docs",
    },
    {
      area: "ai-sdr",
      fact: "length limit on knowledge base text",
      kind: "docs",
    },
  ]);
});

test("a docs item asking why the workspace's own wording appeared or what its copy says files nothing, while the same fact as a tool gap still does", async () => {
  // ENG-24879: the calendar replay worded the ENG-24819 facts these ways as docs items. No widget read returns a campaign's
  // email copy, so a needed tool item for it is a real gap, and so is an unknown inbox error's source.
  const out = await extractWidgetFindings(input, {
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "campaigns",
            fact: "why the podcast-host wording in the first email was used",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "why the podcast-host wording appeared in the first email",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "campaigns",
            fact: "why the podcast-host wording in the first email came from the campaign's email copy",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "help-centre",
            fact: "what the knowledge base text and campaign email copy say",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "campaigns",
            fact: "where the podcast-host wording in the first email came from",
            kind: "tool",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "where the reconnect error text came from",
            kind: "tool",
            reason: "no_read",
          },
          {
            area: "ai-sdr",
            fact: "whether the ai sdr uses knowledge base text when writing replies",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "ai-sdr",
            fact: "why a text message was used instead of email",
            kind: "docs",
            reason: "docs_missing",
          },
        ],
      }),
  });
  assert.deepEqual(out?.unchecked, [
    {
      area: "campaigns",
      fact: "where the podcast-host wording in the first email came from",
      kind: "tool",
    },
    {
      area: "inboxes",
      fact: "where the reconnect error text came from",
      kind: "tool",
    },
    {
      area: "ai-sdr",
      fact: "whether the ai sdr uses knowledge base text when writing replies",
      kind: "docs",
    },
    {
      area: "ai-sdr",
      fact: "why a text message was used instead of email",
      kind: "docs",
    },
  ]);
});

test("a kept tool fact the customer's own messages already settle files nothing, while a failed read is never sent to that check", async () => {
  // ENG-24849: a replay filed "whether the suspended inboxes are still attached to any campaign" in 2 of 10 runs,
  // though the notice the customer pasted says we took them out of their campaigns.
  const asked: string[][] = [];
  const out = await extractWidgetFindings(input, {
    alreadySaid: ({ facts }) => {
      asked.push(facts);
      return Promise.resolve([true, false, false]);
    },
    generate: () =>
      Promise.resolve({
        ...lenient,
        unchecked: [
          {
            area: "campaigns",
            fact: "whether the suspended inboxes are still attached to any campaign",
            reason: "no_read",
          },
          {
            area: "inboxes",
            fact: "whether replies are syncing into the ai inbox",
            reason: "read_failed",
          },
          {
            area: "orders",
            fact: "why a domain order stopped",
            reason: "no_read",
          },
          {
            area: "other",
            fact: "what partial means for a domain order",
            kind: "docs",
            reason: "docs_missing",
          },
          {
            area: "inboxes",
            fact: "why the inbox is in error",
          },
        ],
      }),
  });
  assert.deepEqual(asked, [
    [
      "whether the suspended inboxes are still attached to any campaign",
      "why a domain order stopped",
      "why the inbox is in error",
    ],
  ]);
  assert.deepEqual(out?.unchecked, [
    {
      area: "inboxes",
      fact: "whether replies are syncing into the ai inbox",
      kind: "tool",
    },
    { area: "orders", fact: "why a domain order stopped", kind: "tool" },
    {
      area: "other",
      fact: "what partial means for a domain order",
      kind: "docs",
    },
    { area: "inboxes", fact: "why the inbox is in error", kind: "tool" },
  ]);
});

test("a failed or short already-said check keeps every fact, so a slip files rather than a real gap going missing", async () => {
  const unchecked = [
    {
      area: "campaigns",
      fact: "whether the suspended inboxes are still attached to any campaign",
      reason: "no_read",
    },
    { area: "orders", fact: "why a domain order stopped", reason: "no_read" },
  ];
  const kept = [
    {
      area: "campaigns",
      fact: "whether the suspended inboxes are still attached to any campaign",
      kind: "tool",
    },
    { area: "orders", fact: "why a domain order stopped", kind: "tool" },
  ];
  const generate = () => Promise.resolve({ ...lenient, unchecked });
  const failed = await extractWidgetFindings(input, {
    alreadySaid: () => Promise.reject(new Error("timeout")),
    generate,
  });
  assert.deepEqual(failed?.unchecked, kept);
  const short = await extractWidgetFindings(input, {
    alreadySaid: () => Promise.resolve([true]),
    generate,
  });
  assert.deepEqual(short?.unchecked, kept);
});

test("the already-said check is skipped when the finish has too little time left for the reply after it", async () => {
  let called = 0;
  const unchecked = [
    {
      area: "campaigns",
      fact: "whether the suspended inboxes are still attached to any campaign",
      reason: "no_read",
    },
  ];
  const extract = (roomMs: number) =>
    extractWidgetFindings(
      { ...input, roomMs: () => roomMs },
      {
        alreadySaid: () => {
          called += 1;
          return Promise.resolve([true]);
        },
        generate: () => Promise.resolve({ ...lenient, unchecked }),
      }
    );
  const short = await extract(44_000);
  assert.equal(called, 0);
  assert.deepEqual(short?.unchecked, [
    {
      area: "campaigns",
      fact: "whether the suspended inboxes are still attached to any campaign",
      kind: "tool",
    },
  ]);
  const room = await extract(60_000);
  assert.equal(called, 1);
  assert.equal(room?.unchecked, undefined);
});

const NEVER_UNCHECKED_RULE =
  /Never list in unchecked a question the investigator asked the customer[^;]*whether something will happen later[^;]*; a read that failed or timed out, a source reported as unavailable, and a product question the Help Centre does not explain \(kind docs\) are still listed when the answer needed them, even when the investigator also asked the customer to send what it could not read/;

test("unchecked never holds a question for the customer, what only they know, a future outcome, or what the investigator did not say it could not check", () => {
  // ENG-20988: "which site is meant" and "whether HTTPS works" on a domain with no public records were filed as capability gaps.
  // ENG-21513: "what the Plan section shows" and "whether renewals will go through" still were, worded as the investigator's own "can't see" or "can't confirm".
  assert.match(EXTRACT_PROMPT, NEVER_UNCHECKED_RULE);
});

const SEPARATE_RECORDS_RULE =
  /keep each record as its own fact with its date and amount, never folded into a total or a date range, and keep every amount with the date the investigator gave that record/;

test("records listed one by one stay separate facts, each amount with its own date", () => {
  // ENG-20500 and ENG-20483: grants folded into a total and a date range, and two invoices given one date.
  assert.match(EXTRACT_PROMPT, SEPARATE_RECORDS_RULE);
});
