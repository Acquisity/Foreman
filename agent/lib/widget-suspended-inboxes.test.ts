import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { setEnv } from "./env.fixture.js";
import { verifiedWidgetContext as scope } from "./widget.fixture.js";
import {
  asksAboutInboxes,
  namedDomains,
  readGoogleSuspended,
  suspensionAlongside,
} from "./widget-suspended-inboxes.js";

const NOW = Date.parse("2026-12-14T12:00:00Z");
const SWEPT = "2026-12-08T20:00:00Z";

const configured = (t: TestContext) => {
  setEnv(t, "ACQUISITY_ORIGIN", "https://app.acquisity.ai");
  setEnv(t, "FOREMAN_DIAGNOSTICS_SECRET", "s".repeat(40));
};

const domain = (
  reason: string | null,
  inboxes: number,
  cancelledAt: string | null = reason ? SWEPT : null,
  name = "example.co"
) => ({
  cancellations: cancelledAt
    ? [{ createdAt: cancelledAt, domainErrorReason: reason }]
    : [],
  domain: name,
  inboxes: Array.from({ length: inboxes }, () => ({ email: "a@example.co" })),
  reason,
});

const owned = (...conditions: string[]) => ({
  inboxes: conditions.map((condition) => ({ condition, email: "b@x.co" })),
  truncated: false,
});

const answering =
  (status: number, body: unknown, seen: unknown[] = []): typeof fetch =>
  (url, init) => {
    seen.push({ body: JSON.parse(String(init?.body)), url: String(url) });
    return Promise.resolve(Response.json(body, { status }));
  };

const read = (fetcher: typeof fetch, named: ReadonlySet<string> = new Set()) =>
  readGoogleSuspended(scope, named, AbortSignal.timeout(5000), fetcher, NOW);

test("counts the domains Google suspended in the last 30 days, their inboxes, and the other inboxes in Error", async (t) => {
  configured(t);
  const seen: unknown[] = [];
  const found = await read(
    answering(
      200,
      {
        sections: {
          domains: [
            domain("google_suspended", 3),
            domain(null, 3),
            domain("google_suspended", 2, "2026-12-10T01:00:00Z"),
            domain("not_paid", 3),
            domain("google_suspended", 3, "2026-10-01T00:00:00Z"),
          ],
          ownedInboxes: owned("failing", "reconnecting", "active", "warming"),
        },
        status: "ok",
      },
      seen
    )
  );
  assert.deepEqual(found, {
    cancelled: { first: "2026-12-08", last: "2026-12-10" },
    domains: 2,
    inboxes: 5,
    named: { other: [], suspended: [] },
    otherErrors: 2,
  });
  const [call] = seen as { body: Record<string, unknown>; url: string }[];
  assert.equal(
    call?.url,
    "https://app.acquisity.ai/api/internal/foreman/inboxes"
  );
  assert.deepEqual(call?.body, {
    conversationId: scope.conversationId,
    organizationId: scope.organizationId,
    userId: scope.userId,
  });
});

test("matches the inboxes and domains the customer named, and leaves the other errors unknown when the list is cut off", async (t) => {
  configured(t);
  const named = namedDomains({
    latest: "is sam@dead.co dead? and alive.co too, see app.acquisity.ai",
  });
  assert.deepEqual([...named].sort(), [
    "alive.co",
    "app.acquisity.ai",
    "dead.co",
  ]);
  const found = await read(
    answering(200, {
      sections: {
        domains: [
          domain("google_suspended", 3, SWEPT, "Dead.co"),
          domain(null, 3, null, "alive.co"),
        ],
        ownedInboxes: { ...owned("failing"), truncated: true },
      },
      status: "ok",
    }),
    named
  );
  assert.deepEqual(found, {
    cancelled: { first: "2026-12-08", last: "2026-12-08" },
    domains: 1,
    inboxes: 3,
    named: { other: ["alive.co"], suspended: ["dead.co"] },
    otherErrors: null,
  });
  const withoutList = await read(
    answering(200, {
      sections: { domains: [domain("google_suspended", 2)] },
      status: "ok",
    })
  );
  assert.equal(withoutList?.otherErrors, null);
});

test("no recent suspended domain, a denial, an unavailable domains section or a bad body reads as nothing", async (t) => {
  configured(t);
  const replies: [number, unknown][] = [
    [200, { sections: { domains: [domain("not_paid", 3)] }, status: "ok" }],
    [
      200,
      {
        sections: {
          domains: [domain("google_suspended", 3, "2026-11-01T00:00:00Z")],
        },
        status: "ok",
      },
    ],
    [403, { status: "denied" }],
    [
      200,
      { sections: {}, status: "ok", unavailable: [{ section: "domains" }] },
    ],
    [503, { status: "unavailable" }],
  ];
  const results = await Promise.all(
    replies.map(([status, body]) => read(answering(status, body)))
  );
  assert.deepEqual(
    results,
    replies.map(() => null)
  );
});

test("the customer's own words about inboxes, suspension or sending ask for the read", () => {
  const yes = [
    "Google suspended 18 inboxes",
    "Was I affected by the Google suspension?",
    "5 sending accounts need attention",
    "my campaigns stopped sending",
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

const found = {
  cancelled: { first: "2026-12-08", last: "2026-12-08" },
  domains: 1,
  inboxes: 3,
  named: { other: [], suspended: [] },
  otherErrors: 0,
};
const never = new Promise<never>(() => undefined);

test("a read that lands while the draft is still writing is used; a finished draft waits only its grace", async () => {
  const ask = { latest: "my inboxes are in error" };
  const { signal } = new AbortController();
  assert.deepEqual(
    await suspensionAlongside(ask, never, () => Promise.resolve(found), signal),
    found
  );
  const started = Date.now();
  assert.equal(
    await suspensionAlongside(ask, Promise.resolve(), () => never, signal, 50),
    null
  );
  assert.ok(Date.now() - started < 1000);
  assert.equal(
    await suspensionAlongside(
      ask,
      never,
      () => Promise.reject(new Error("app down")),
      signal
    ),
    null
  );
});

test("no read starts for other words or without a draft, and cancelling the draft cancels the read", () => {
  const { signal } = new AbortController();
  let reads = 0;
  const counting = () => {
    reads += 1;
    return Promise.resolve(found);
  };
  assert.equal(
    suspensionAlongside(
      { latest: "How do I add a lead?" },
      never,
      counting,
      signal
    ),
    undefined
  );
  assert.equal(
    suspensionAlongside({ latest: "my inboxes" }, undefined, counting, signal),
    undefined
  );
  assert.equal(reads, 0);
  const drafting = new AbortController();
  let readSignal: AbortSignal | undefined;
  const pending = suspensionAlongside(
    { latest: "my inboxes" },
    never,
    (given) => {
      readSignal = given;
      return never;
    },
    drafting.signal
  );
  drafting.abort();
  assert.equal(readSignal?.aborted, true);
  pending?.catch(() => undefined);
});

test("no read starts once an earlier reply already gave the suspension notice", () => {
  const { signal } = new AbortController();
  let reads = 0;
  const counting = () => {
    reads += 1;
    return Promise.resolve(found);
  };
  const told = {
    latest: "These are new domains and mailboxes I added last Friday",
    turns: [
      {
        role: "customer" as const,
        text: "One of the mailboxes shows Error status",
      },
      {
        role: "assistant" as const,
        text: "Google suspended the inboxes on 3 of your domains (9 inboxes) in a sweep that started on 5 December 2026.",
      },
    ],
  };
  assert.equal(suspensionAlongside(told, never, counting, signal), undefined);
  assert.equal(reads, 0);
  assert.notEqual(
    suspensionAlongside(
      { ...told, turns: [told.turns[0]] },
      never,
      counting,
      signal
    ),
    undefined
  );
  assert.equal(reads, 1);
});
