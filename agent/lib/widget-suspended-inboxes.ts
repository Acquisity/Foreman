import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { readContextBody } from "./acquisity-origin.js";
import { postScopedAppRoute } from "./widget-app-diagnostics.js";
import { WIDGET_ENDPOINT_MANIFEST } from "./widget-endpoint-manifest.js";
import type { WidgetAsk } from "./widget-router.js";
import type { WidgetContext } from "./widget-scope.js";

/**
 * Domains Acquisity cancelled in the last 30 days because Google suspended
 * their inboxes, and those inboxes. `otherErrors` counts the other inboxes in
 * Error now, null when that list could not be read whole. `named` holds the
 * domains the customer wrote, in the order they wrote them, that are this
 * workspace's: those suspended and the others.
 */
export interface GoogleSuspended {
  /** The first and last day (UTC, YYYY-MM-DD) Acquisity cancelled them, so newer domains are told apart. */
  cancelled: { first: string; last: string };
  domains: number;
  inboxes: number;
  named: { other: string[]; suspended: string[] };
  otherErrors: number | null;
}

const INBOXES = WIDGET_ENDPOINT_MANIFEST.endpoints.find(
  (entry) => entry.name === "inboxes"
);
const READ_TIMEOUT_MS = 6000;
const READ_MAX_BYTES = 1024 * 1024;
/** How long a finished guide draft waits for the read before it is sent as is. */
const DRAFT_GRACE_MS = 2000;
/** As long as Acquisity shows the workspace its red suspension alert. */
const RECENT_MS = 30 * 24 * 60 * 60 * 1000;
const NAMED_DOMAIN = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/giu;
const INBOX_WORDS =
  /\b(?:inbox|inboxes|mailbox|mailboxes|sending|email accounts?|reconnect\w*|suspen\w*|disconnect\w*|errors?)\b/iu;

const SUSPENDED = "google_suspended";
const inboxesResponse = z.object({
  sections: z.object({
    domains: z.array(
      z.object({
        cancellations: z
          .array(
            z.object({
              createdAt: z.string(),
              domainErrorReason: z.string().nullable(),
            })
          )
          .optional(),
        domain: z.string(),
        inboxes: z.array(z.unknown()).optional(),
        reason: z.string().nullable().optional(),
      })
    ),
    ownedInboxes: z
      .object({
        inboxes: z.array(z.object({ condition: z.string() })),
        truncated: z.boolean(),
      })
      .optional(),
  }),
  status: z.literal("ok"),
});

const customerText = (ask: WidgetAsk) => [
  ask.latest,
  ...(ask.turns ?? [])
    .filter((turn) => turn.role === "customer")
    .map((turn) => turn.text),
];

export const asksAboutInboxes = (ask: WidgetAsk) =>
  customerText(ask).some((text) => INBOX_WORDS.test(text));

/** An earlier reply already gave the notice, whose fact googleSuspendedRule words this way. */
const SAID = /\bGoogle suspended the inboxes on\b/u;
export const toldSuspension = (ask: WidgetAsk) =>
  (ask.turns ?? []).some(
    (turn) => turn.role === "assistant" && SAID.test(turn.text)
  );

/** The domains of the addresses and domains the customer wrote, matched only in Foreman and never sent. */
export const namedDomains = (ask: WidgetAsk) =>
  new Set(
    customerText(ask).flatMap((text) =>
      [...text.matchAll(NAMED_DOMAIN)].map(([name]) => name.toLowerCase())
    )
  );

/**
 * The workspace's domains Acquisity cancelled as `google_suspended` in the
 * last 30 days (the 8 Dec 2026 sweep, ENG-23557), from its inboxes endpoint,
 * so the front door can say so instead of sending the customer to Reconnect
 * (ENG-24454). Inboxes still in Error for any other reason are counted apart,
 * because Reconnect may fix those. Null when there are none or the read
 * fails, so the reply is the guide's as before.
 */
export async function readGoogleSuspended(
  scope: WidgetContext,
  named: ReadonlySet<string>,
  signal: AbortSignal,
  request: typeof fetch = fetch,
  now = Date.now()
): Promise<GoogleSuspended | null> {
  if (!INBOXES) {
    return null;
  }
  const scoped = AbortSignal.any([
    signal,
    AbortSignal.timeout(READ_TIMEOUT_MS),
  ]);
  const response = await postScopedAppRoute(
    scope,
    INBOXES.path,
    {},
    scoped,
    request
  );
  if (response.status !== 200) {
    response.body?.cancel().catch(() => undefined);
    return null;
  }
  const parsed = inboxesResponse.safeParse(
    await readContextBody(response, scoped, READ_MAX_BYTES)
  );
  if (!parsed.success) {
    return null;
  }
  const { domains, ownedInboxes } = parsed.data.sections;
  const recent = (domain: (typeof domains)[number]) =>
    (domain.cancellations ?? []).filter(
      (cancellation) =>
        cancellation.domainErrorReason === SUSPENDED &&
        now - Date.parse(cancellation.createdAt) <= RECENT_MS
    );
  const suspended = domains.filter(
    (domain) => domain.reason === SUSPENDED && recent(domain).length > 0
  );
  if (suspended.length === 0) {
    return null;
  }
  const days = suspended
    .flatMap(recent)
    .map((cancellation) =>
      new Date(cancellation.createdAt).toISOString().slice(0, 10)
    )
    .sort();
  const suspendedNames = new Set(
    suspended.map((domain) => domain.domain.toLowerCase())
  );
  const workspaceNames = new Set(
    domains.map((domain) => domain.domain.toLowerCase())
  );
  const namedHere = [...named].filter((name) => workspaceNames.has(name));
  return {
    cancelled: { first: days[0], last: days.at(-1) ?? days[0] },
    domains: suspended.length,
    inboxes: suspended.reduce(
      (total, domain) => total + (domain.inboxes?.length ?? 0),
      0
    ),
    named: {
      other: namedHere.filter((name) => !suspendedNames.has(name)),
      suspended: namedHere.filter((name) => suspendedNames.has(name)),
    },
    otherErrors:
      ownedInboxes && !ownedInboxes.truncated
        ? ownedInboxes.inboxes.filter(
            ({ condition }) =>
              condition === "failing" || condition === "reconnecting"
          ).length
        : null,
  };
}

/**
 * The suspension read for words about inboxes, started beside the guide
 * draft and cancelled with it. A draft that finishes first waits at most
 * DRAFT_GRACE_MS for it, so a slow read never holds an ordinary reply long.
 */
export function suspensionAlongside(
  ask: WidgetAsk,
  draft: Promise<unknown> | undefined,
  read: ((signal: AbortSignal) => Promise<GoogleSuspended | null>) | undefined,
  signal: AbortSignal,
  graceMs = DRAFT_GRACE_MS
): Promise<GoogleSuspended | null> | undefined {
  // Once said, the note is never sent again: it opened a reply three times in a row (ENG-25313).
  if (!(draft && read && asksAboutInboxes(ask)) || toldSuspension(ask)) {
    return;
  }
  return Promise.race([
    read(signal).catch(() => null),
    afterGrace(draft, graceMs, signal),
  ]);
}

async function afterGrace(
  draft: Promise<unknown>,
  graceMs: number,
  signal: AbortSignal
): Promise<null> {
  await draft.catch(() => undefined);
  await sleep(graceMs, undefined, { signal }).catch(() => undefined);
  return null;
}
