import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { verifiedWidgetContext as scope } from "./widget.fixture.js";
import {
  asksAboutInboxes,
  readGoogleSuspended,
} from "./widget-suspended-inboxes.js";

function setEnv(context: TestContext, name: string, value: string) {
  const previous = process.env[name];
  process.env[name] = value;
  context.after(() => {
    if (previous === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = previous;
    }
  });
}

const withSecret = (t: TestContext) => {
  setEnv(t, "ACQUISITY_ORIGIN", "https://app.acquisity.ai");
  setEnv(t, "FOREMAN_DIAGNOSTICS_SECRET", "s".repeat(40));
};

const domain = (reason: string | null, inboxes: number) => ({
  domain: `d${Math.random()}.co`,
  inboxes: Array.from({ length: inboxes }, (_, n) => ({ email: `a${n}@x.co` })),
  reason,
});

const answering =
  (status: number, body: unknown, seen: unknown[] = []): typeof fetch =>
  (url, init) => {
    seen.push({ body: JSON.parse(String(init?.body)), url: String(url) });
    return Promise.resolve(Response.json(body, { status }));
  };

test("counts only the domains Google suspended, and their inboxes, on the inboxes endpoint", async (t) => {
  withSecret(t);
  const seen: unknown[] = [];
  const found = await readGoogleSuspended(
    scope,
    AbortSignal.timeout(5000),
    answering(
      200,
      {
        sections: {
          domains: [
            domain("google_suspended", 3),
            domain(null, 3),
            domain("google_suspended", 2),
            domain("not_paid", 3),
          ],
        },
        status: "ok",
      },
      seen
    )
  );
  assert.deepEqual(found, { domains: 2, inboxes: 5 });
  const [call] = seen as { body: Record<string, unknown>; url: string }[];
  assert.ok(call?.url.endsWith("/api/internal/foreman/inboxes"));
  assert.deepEqual(call?.body, {
    conversationId: scope.conversationId,
    organizationId: scope.organizationId,
    userId: scope.userId,
  });
});

test("no suspended domain, a denial, an unavailable domains section or a bad body reads as nothing", async (t) => {
  withSecret(t);
  const replies: [number, unknown][] = [
    [200, { sections: { domains: [domain("not_paid", 3)] }, status: "ok" }],
    [403, { status: "denied" }],
    [
      200,
      { sections: {}, status: "ok", unavailable: [{ section: "domains" }] },
    ],
    [503, { status: "unavailable" }],
  ];
  for (const [status, body] of replies) {
    assert.equal(
      // biome-ignore lint/performance/noAwaitInLoops: each reply is its own case.
      await readGoogleSuspended(
        scope,
        AbortSignal.timeout(5000),
        answering(status, body)
      ),
      null,
      JSON.stringify(body)
    );
  }
});

test("only the customer's own words about inboxes ask for the read", () => {
  const yes = [
    "Google suspended 18 inboxes",
    "5 sending accounts need attention",
    "I clicked reconnect but I can't tell it worked",
    "says error status, fix this under readiness column",
  ];
  for (const latest of yes) {
    assert.equal(asksAboutInboxes({ latest }), true, latest);
  }
  assert.equal(asksAboutInboxes({ latest: "How do I add a lead?" }), false);
  assert.equal(
    asksAboutInboxes({
      latest: "still nothing",
      turns: [{ role: "customer", text: "my mailboxes failed" }],
    }),
    true
  );
  assert.equal(
    asksAboutInboxes({
      latest: "thanks",
      turns: [{ role: "assistant", text: "Your inboxes are fine." }],
    }),
    false
  );
});
