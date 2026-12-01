import { z } from "zod";
import type { FiledTicket } from "./widget-escalation.js";
import type { WidgetFindings } from "./widget-findings.js";

// The ticket a widget investigation filed, read from its tool's own result and
// joined to the findings. Kept apart from the run coordinator (widget-investigation.ts).

/** `refund` and `feature` are ours alone: the findings contract carries only the id and url. */
const TICKET_URL =
  /^https:\/\/linear\.app\/acquisity\/issue\/(ENG-\d+)(?:[/?#]|$)/u;
const ticketOutput = z.object({
  feature: z.literal(true).optional(),
  identifier: z.string(),
  refund: z.boolean().optional(),
  url: z.string(),
});

/**
 * Of two tickets one turn filed, the one the reply and handoff are about: a
 * feature request never displaces a case or refund ticket filed beside it.
 */
export const laterTicket = (
  earlier: FiledTicket | null,
  later: FiledTicket | null
): FiledTicket | null =>
  later && !(later.feature && earlier && !earlier.feature) ? later : earlier;

/**
 * The ticket widget_file_ticket returned, read from the tool's own result. A
 * filed ticket is never left to the write-up: ENG-14067 was filed, the prose said
 * only "ticket filed", and the customer was told it could not be opened.
 */
export function filedTicketResult(result: unknown): FiledTicket | null {
  const action = result as {
    isError?: boolean;
    kind?: string;
    output?: unknown;
    toolName?: string;
  } | null;
  if (
    action?.kind !== "tool-result" ||
    action.isError ||
    action.toolName !== "widget_file_ticket"
  ) {
    return null;
  }
  const parsed = ticketOutput.safeParse(action.output);
  if (!parsed.success) {
    return null;
  }
  const { feature, identifier, refund, url } = parsed.data;
  return TICKET_URL.exec(url)?.[1] === identifier
    ? {
        id: identifier,
        url: url.slice(0, 500),
        ...(refund ? { refund } : {}),
        ...(feature ? { feature } : {}),
      }
    : null;
}

/**
 * The tool's own result outranks whatever the write-up or the model pass said
 * about a ticket: with no filed ticket, a claimed one is dropped so the customer
 * is never told one was filed. A filed refund ticket is the handoff to billing,
 * so the customer gets a reply saying so instead of a handoff to a person.
 */
export const withFiledTicket = (
  ticket: FiledTicket | null | undefined,
  findings: WidgetFindings | null
): WidgetFindings | null => {
  if (!findings) {
    return findings;
  }
  if (!ticket) {
    const { ticket: _claimed, ...unfiled } = findings;
    return unfiled;
  }
  const { feature, refund, ...filed } = ticket;
  // A feature request is no handoff: anything else the customer needs still reaches a person.
  return {
    ...findings,
    ...(refund ? { needsHuman: false } : {}),
    ticket: feature ? { ...filed, featureRequest: true } : filed,
  };
};
