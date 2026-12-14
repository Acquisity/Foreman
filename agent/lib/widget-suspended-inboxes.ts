import { z } from "zod";
import { readContextBody } from "./acquisity-origin.js";
import { postScopedAppRoute } from "./widget-app-diagnostics.js";
import { WIDGET_ENDPOINT_MANIFEST } from "./widget-endpoint-manifest.js";
import type { WidgetAsk } from "./widget-router.js";
import type { WidgetContext } from "./widget-scope.js";

/** Domains Acquisity cancelled because Google suspended their inboxes, and those inboxes. */
export interface GoogleSuspended {
  domains: number;
  inboxes: number;
}

const INBOXES = WIDGET_ENDPOINT_MANIFEST.endpoints.find(
  (entry) => entry.name === "inboxes"
);
const READ_TIMEOUT_MS = 6000;
const READ_MAX_BYTES = 1024 * 1024;
const INBOX_WORDS =
  /\b(?:inbox|inboxes|mailbox|mailboxes|sending accounts?|email accounts?|reconnect\w*|suspend\w*|disconnect\w*|errors?)\b/iu;

const domainsResponse = z.object({
  sections: z.object({
    domains: z.array(
      z.object({
        inboxes: z.array(z.unknown()).optional(),
        reason: z.string().nullable().optional(),
      })
    ),
  }),
  status: z.literal("ok"),
});

/** Whether the customer's own words in this conversation are about their inboxes. */
export const asksAboutInboxes = (ask: WidgetAsk) =>
  [
    ask.latest,
    ...(ask.turns ?? [])
      .filter((turn) => turn.role === "customer")
      .map((turn) => turn.text),
  ].some((text) => INBOX_WORDS.test(text));

/**
 * The workspace's domains whose `reason` is `google_suspended` on Acquisity's
 * inboxes endpoint (the 8 Dec 2026 sweep, ENG-23557), so the front door can
 * say so instead of sending the customer to Reconnect (ENG-24454). Null when
 * there are none or the read fails, so the reply is the guide's as before.
 */
export async function readGoogleSuspended(
  scope: WidgetContext,
  signal: AbortSignal,
  request: typeof fetch = fetch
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
  const parsed = domainsResponse.safeParse(
    await readContextBody(response, scoped, READ_MAX_BYTES)
  );
  if (!parsed.success) {
    return null;
  }
  const suspended = parsed.data.sections.domains.filter(
    (domain) => domain.reason === "google_suspended"
  );
  if (suspended.length === 0) {
    return null;
  }
  return {
    domains: suspended.length,
    inboxes: suspended.reduce(
      (total, domain) => total + (domain.inboxes?.length ?? 0),
      0
    ),
  };
}
