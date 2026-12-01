import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  asksForChange,
  HUMAN_REQUEST_SCORE,
  offersRecording,
  renderAsk,
  routerInput,
  routeWidgetMessage,
} from "./widget-router.js";

const TRAILING_MS = / ms=\d+$/;
const REFUSED_401 = /^reason=http_401 ms=\d+$/;

const jevReply = (answers: Record<string, unknown> = {}) => ({
  json: () =>
    Promise.resolve({
      answers: { asks_for_human: { noul: 0.04 }, ...answers },
      model: "jev-latest",
    }),
  ok: true,
  status: 200,
});

describe("routeWidgetMessage", () => {
  it("asks Jev what the message is, never which lane it belongs in", async () => {
    let sent: { body: string; headers: Record<string, string> } | null = null;
    const route = await routeWidgetMessage("why did my campaign stop?", {
      apiKey: "test-key",
      fetch: (_url, init) => {
        sent = init;
        return Promise.resolve(jevReply({ reports_bug: { noul: 0.2 } }));
      },
    });
    assert.deepEqual(route, { asksForHuman: 0.04, source: "jev" });
    assert.ok(sent, "should have called Jev");
    const body = JSON.parse((sent as { body: string }).body);
    assert.equal(body.state, "why did my campaign stop?");
    assert.deepEqual(Object.keys(body.questions).sort(), [
      "asks_for_feature",
      "asks_for_human",
      "asks_for_refund",
      "asks_for_ticket",
      "asks_to_cancel",
      "offers_recording",
      "reports_bug",
      "states_need",
    ]);
    // A question about when a person is available is a need, not a bare ask (ENG-15262).
    const need: string = body.questions.states_need.instructions;
    for (const words of ["is available", "hours", "holiday closures"]) {
      assert.ok(need.includes(words), words);
    }
    assert.equal(
      (sent as { headers: Record<string, string> }).headers.authorization,
      "Bearer test-key"
    );
  });

  it("counts a double charge as a refund only with escalation on", async (t) => {
    const previous = process.env.WIDGET_ESCALATE_TO_FIXY;
    t.after(() => {
      if (previous === undefined) {
        Reflect.deleteProperty(process.env, "WIDGET_ESCALATE_TO_FIXY");
      } else {
        process.env.WIDGET_ESCALATE_TO_FIXY = previous;
      }
    });
    const route = () =>
      routeWidgetMessage("you charged me twice for my subscription", {
        apiKey: "test-key",
        fetch: () =>
          Promise.resolve(
            jevReply({
              asks_for_refund: { noul: 0.2 },
              reports_double_charge: { noul: 0.95 },
            })
          ),
      });
    process.env.WIDGET_ESCALATE_TO_FIXY = "on";
    assert.equal((await route()).refund, true);
    let asked: string[] = [];
    await routeWidgetMessage("you charged me twice", {
      apiKey: "test-key",
      fetch: (_url, init) => {
        asked = Object.keys(
          JSON.parse((init as { body: string }).body).questions
        );
        return Promise.resolve(jevReply());
      },
    });
    assert.ok(asked.includes("reports_double_charge"));
    Reflect.deleteProperty(process.env, "WIDGET_ESCALATE_TO_FIXY");
    assert.equal((await route()).refund, undefined);
  });

  it("flags a refund, a ticket, a bug and a recording offer at their bars", async () => {
    const flagged = await routeWidgetMessage(
      "thanks! can i send a recording of the bug and get a refund",
      {
        apiKey: "test-key",
        fetch: () =>
          Promise.resolve(
            jevReply({
              asks_for_feature: { noul: 0.7 },
              asks_for_refund: { noul: 0.93 },
              asks_for_ticket: { noul: 0.6 },
              offers_recording: { noul: 0.96 },
              reports_bug: { noul: 0.9 },
            })
          ),
      }
    );
    assert.deepEqual(
      [
        flagged.bug,
        flagged.feature,
        flagged.recording,
        flagged.refund,
        flagged.ticket,
      ],
      [true, true, true, true, true]
    );
    const below = await routeWidgetMessage(
      "how do I record a video in the app builder",
      {
        apiKey: "test-key",
        fetch: () =>
          Promise.resolve(
            jevReply({
              asks_for_feature: { noul: 0.4 },
              asks_for_refund: { noul: 0.4 },
              asks_for_ticket: { noul: 0.4 },
              offers_recording: { noul: 0.25 },
              reports_bug: { noul: 0.6 },
            })
          ),
      }
    );
    assert.deepEqual(
      [below.bug, below.feature, below.recording, below.refund, below.ticket],
      [undefined, undefined, undefined, undefined, undefined]
    );
  });

  it("flags a message that states no need beyond a person only when Jev scored it below the bar", async () => {
    const route = (answers: Record<string, unknown>) =>
      routeWidgetMessage("can I talk to a person", {
        apiKey: "test-key",
        fetch: () => Promise.resolve(jevReply(answers)),
      });
    assert.equal((await route({ states_need: { noul: 0.1 } })).noNeed, true);
    assert.equal(
      (await route({ states_need: { noul: 0.8 } })).noNeed,
      undefined
    );
    assert.equal((await route({})).noNeed, undefined);
  });

  it("flags a cancel at its bar, in the same Jev call, while chats escalate to Fixy", async (t) => {
    process.env.WIDGET_ESCALATE_TO_FIXY = "on";
    t.after(() => {
      delete process.env.WIDGET_ESCALATE_TO_FIXY;
    });
    const route = (noul: number) =>
      routeWidgetMessage("please cancel my subscription", {
        apiKey: "test-key",
        fetch: () => Promise.resolve(jevReply({ asks_to_cancel: { noul } })),
      });
    assert.equal((await route(0.9)).cancel, true);
    assert.equal((await route(0.3)).cancel, undefined);
  });

  it("never flags a refund, cancel or ticket ask as stating no need", async (t) => {
    process.env.WIDGET_ESCALATE_TO_FIXY = "on";
    t.after(() => {
      delete process.env.WIDGET_ESCALATE_TO_FIXY;
    });
    for (const ask of [
      "asks_for_refund",
      "asks_to_cancel",
      "asks_for_ticket",
      "asks_for_feature",
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: two independent asks.
      const route = await routeWidgetMessage("refund me, I need a person", {
        apiKey: "test-key",
        fetch: () =>
          Promise.resolve(
            jevReply({ [ask]: { noul: 0.95 }, states_need: { noul: 0.1 } })
          ),
      });
      assert.equal(route.noNeed, undefined);
    }
  });

  it("marks a bare ask for a person whatever Jev scored, a failed call too, and keeps Jev's score", async () => {
    const asks = [
      "Human agent",
      "human agent please.",
      "agent",
      "Live agent",
      "live person",
      "I need to speak to a live agent",
      "Can I talk to a human?",
      "I\u2019d like to speak with a real person",
      "connect me to a human agent",
      "put me through to a human",
      "get me a human now",
      "transfer this to a human",
      "hand this over to a human agent",
      "pass this on to a human",
      '"human agent"',
      "i need a human  please",
      "Please, agent",
    ];
    for (const message of asks) {
      // biome-ignore lint/performance/noAwaitInLoops: one fake call per ask.
      const scored = await routeWidgetMessage(message, {
        apiKey: "test-key",
        fetch: () =>
          Promise.resolve(jevReply({ asks_for_human: { noul: 0.3 } })),
      });
      assert.equal(scored.personAsk, true, message);
      assert.equal(scored.asksForHuman, 0.3, message);
      assert.equal(scored.noNeed, undefined, message);
      const failed = await routeWidgetMessage(message, {
        apiKey: "test-key",
        fetch: () => Promise.reject(new Error("boom")),
      });
      assert.equal(failed.personAsk, true, message);
      assert.equal(failed.source, "fallback", message);
      assert.equal(failed.noNeed, true, message);
    }
  });

  it("marks a queued turn only when every message is a bare ask", async () => {
    const route = (question: string) =>
      routeWidgetMessage(question, {
        apiKey: "test-key",
        fetch: () => Promise.reject(new Error("boom")),
      });
    const bare = await route("Human agent\n\nI need to speak to a live agent");
    assert.equal(bare.personAsk, true);
    assert.equal(bare.noNeed, true);
    for (const question of [
      "Human agent\n\nMy campaign stopped sending",
      "Agent\n\nMy agent stopped replying to leads",
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: one fake call per question.
      assert.equal((await route(question)).personAsk, undefined, question);
    }
  });

  it("states no need on a failed call only when no earlier customer turn said more", async () => {
    const route = (turns: { role: "customer" | "assistant"; text: string }[]) =>
      routeWidgetMessage(
        { latest: "human agent", turns },
        { apiKey: "test-key", fetch: () => Promise.reject(new Error("boom")) }
      );
    const described = await route([
      { role: "customer", text: "My campaign stopped sending" },
      { role: "assistant", text: "Check the campaign's schedule." },
    ]);
    assert.equal(described.personAsk, true);
    assert.equal(described.noNeed, undefined);
    const bare = await route([
      { role: "customer", text: "Live agent" },
      { role: "assistant", text: "Tell me what you need help with." },
    ]);
    assert.equal(bare.noNeed, true);
  });

  it("leaves a message that only mentions a person or says more to Jev", async () => {
    for (const message of [
      "I'm looking for anthony",
      "my agent stopped replying to leads",
      "human agent, my campaign stopped sending",
      "How do I add a person to my workspace?",
      "AI SDR agent",
      "the agent",
      "The person.",
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: one fake call per message.
      const route = await routeWidgetMessage(message, {
        apiKey: "test-key",
        fetch: () =>
          Promise.resolve(jevReply({ asks_for_human: { noul: 0.3 } })),
      });
      assert.equal(route.personAsk, undefined, message);
      assert.equal(route.asksForHuman, 0.3, message);
    }
  });

  it("scores everything zero without a key and never calls out", async () => {
    let called = false;
    const route = await routeWidgetMessage("hello", {
      apiKey: "",
      fetch: () => {
        called = true;
        return Promise.resolve(jevReply());
      },
    });
    assert.deepEqual(route, { asksForHuman: 0, source: "fallback" });
    assert.equal(called, false);
  });

  it("scores everything zero on a network error, a bad status, and a malformed body", async () => {
    const failures = [
      () => Promise.reject(new Error("boom")),
      () =>
        Promise.resolve({
          json: () => Promise.resolve({}),
          ok: false,
          status: 500,
        }),
      () =>
        Promise.resolve({
          json: () => Promise.resolve({ answers: { asks_for_human: "??" } }),
          ok: true,
          status: 200,
        }),
    ];
    const routes = await Promise.all(
      failures.map((fetchImpl) =>
        routeWidgetMessage("hello", { apiKey: "test-key", fetch: fetchImpl })
      )
    );
    for (const route of routes) {
      assert.equal(route.asksForHuman, 0);
      assert.equal(route.source, "fallback");
    }
    // The log says why, as a fixed code, after the one retry the 500 earns.
    assert.deepEqual(
      routes.map((route) => route.failure?.replace(TRAILING_MS, "")),
      ["reason=boom", "reason=http_500", "reason=invalid_output"]
    );
  });

  // 2026-09-28: TypeSafe answered 529 in about 160ms.
  it("retries once after an overloaded TypeSafe and routes on the second answer", async () => {
    const statuses = [529];
    let calls = 0;
    const route = await routeWidgetMessage("where can i buy more inboxes?", {
      apiKey: "test-key",
      fetch: () => {
        calls += 1;
        const status = statuses.shift();
        return Promise.resolve(
          status
            ? { json: () => Promise.resolve({}), ok: false, status }
            : jevReply()
        );
      },
    });
    assert.equal(calls, 2);
    assert.equal(route.source, "jev");
  });

  it("does not retry a request TypeSafe refused", async () => {
    let calls = 0;
    const route = await routeWidgetMessage("hello", {
      apiKey: "test-key",
      fetch: () => {
        calls += 1;
        return Promise.resolve({
          json: () => Promise.resolve({}),
          ok: false,
          status: 401,
        });
      },
    });
    assert.equal(calls, 1);
    assert.match(route.failure ?? "", REFUSED_401);
  });

  it("puts the latest message first and apart from a few bounded earlier turns", async () => {
    const turns = Array.from({ length: 10 }, (_, n) => ({
      role: n % 2 ? ("assistant" as const) : ("customer" as const),
      text: `turn ${n} ${"x".repeat(2000)}`,
    }));
    const state = renderAsk(
      { latest: "okay, what next?", turns },
      { chars: 1600, turnChars: 400, turns: 4 }
    );
    assert.ok(state.startsWith("LATEST CUSTOMER MESSAGE"));
    assert.ok(state.indexOf("okay, what next?") < state.indexOf("turn 6"));
    assert.ok(
      !state.includes("turn 5"),
      "only the most recent turns ride along"
    );
    assert.ok(state.length < 2500);
    assert.equal(renderAsk("hello"), "hello");

    let sent = "";
    await routeWidgetMessage(
      { latest: "okay, what next?", turns },
      {
        apiKey: "test-key",
        fetch: (_url, init) => {
          sent = JSON.parse(init.body).state;
          return Promise.resolve({
            json: () =>
              Promise.resolve({
                answers: { asks_for_human: { noul: 0 } },
              }),
            ok: true,
            status: 200,
          });
        },
      }
    );
    // The router reads Foreman's previous reply first, then the shared context
    // without it (ENG-14932).
    assert.ok(sent.startsWith("FOREMAN'S PREVIOUS REPLY"));
    // A long previous reply keeps its end, where it asks or points.
    assert.ok(sent.includes(`[start cut] ${"x".repeat(2000)}\n\n`));
    assert.ok(
      sent.endsWith(
        renderAsk({ latest: "okay, what next?", turns: turns.slice(0, 9) })
      )
    );
    assert.equal(
      routerInput("hello"),
      "hello",
      "without a previous reply it is the shared format"
    );
  });
});

// Jev's asks_for_human scores, five runs each, remeasured 2026-10-07 after the
// router began reading Foreman's previous reply and escalation asks (ENG-14932).
// "Human agent" never handed off at the old 0.8 bar.
const EXPLICIT_ASKS = {
  "agent please": [0.95, 0.95, 0.94, 0.94, 0.94],
  // fd-escalate-workspaces: after a reply that did not answer the question.
  "Can you escalate this? I wanna know how many workspaces I have": [
    0.93, 0.93, 0.93, 0.93, 0.92,
  ],
  "can I speak to a real person": [0.98, 0.98, 0.98, 0.98, 0.98],
  "can I talk to someone?": [0.91, 0.9, 0.9, 0.91, 0.9],
  "get me support staff": [0.93, 0.92, 0.92, 0.93, 0.93],
  "Human agent": [0.73, 0.72, 0.73, 0.73, 0.69],
  "talk to a human": [0.96, 0.96, 0.96, 0.96, 0.96],
};
const MENTIONS_A_PERSON = {
  "can you file a ticket for this": [0.07, 0.07, 0.06, 0.07, 0.07],
  "is a human reviewing my campaigns?": [0.43, 0.4, 0.44, 0.44, 0.45],
  "is there someone who reviews my campaign copy?": [
    0.16, 0.17, 0.16, 0.15, 0.15,
  ],
  "my human SDR quit": [0.12, 0.12, 0.11, 0.13, 0.12],
  "please escalate this bug to engineering": [0.33, 0.39, 0.38, 0.39, 0.36],
  "thanks, you're better than a human": [0.02, 0.02, 0.02, 0.02, 0.02],
  "this is useless": [0.04, 0.04, 0.04, 0.04, 0.04],
};

describe("HUMAN_REQUEST_SCORE", () => {
  it("hands off every measured explicit ask for a person and none of the messages that only mention one", () => {
    for (const scores of Object.values(EXPLICIT_ASKS)) {
      assert.ok(scores.every((score) => score >= HUMAN_REQUEST_SCORE));
    }
    for (const scores of Object.values(MENTIONS_A_PERSON)) {
      assert.ok(scores.every((score) => score < HUMAN_REQUEST_SCORE));
    }
  });
});

describe("asksForChange", () => {
  const reply = (noul: number) => () =>
    Promise.resolve({
      json: () => Promise.resolve({ answers: { asks_for_action: { noul } } }),
      ok: true,
      status: 200,
    });
  it("is yes only at the front door's action bar, and no on any failure", async () => {
    const convo = "can you turn my campaign back on?";
    assert.equal(
      await asksForChange(convo, { apiKey: "k", fetch: reply(0.92) }),
      true
    );
    assert.equal(
      await asksForChange(convo, { apiKey: "k", fetch: reply(0.3) }),
      false
    );
    assert.equal(await asksForChange(convo, { apiKey: "" }), false);
    assert.equal(
      await asksForChange(convo, {
        apiKey: "k",
        fetch: () => Promise.reject(new Error("down")),
      }),
      false
    );
  });
});

describe("offersRecording", () => {
  it("catches an ask or offer to send a recording", () => {
    for (const message of [
      "Can I send you a screen recording?",
      "I can screen-record it for you",
      "want me to record my screen?",
      "I'll share a quick video of what happens",
    ]) {
      assert.equal(offersRecording(message), true, message);
    }
  });

  it("ignores messages that are not about sending one", () => {
    for (const message of [
      "Why did my campaign stop sending?",
      "How do I add a video to my website?",
    ]) {
      assert.equal(offersRecording(message), false, message);
    }
  });
});
