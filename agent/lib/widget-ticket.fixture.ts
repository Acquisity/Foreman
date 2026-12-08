import type { LinkedTicket } from "./widget-support-report.js";
import type { WidgetTicketInput } from "./widget-ticket.js";

/** Shared by the widget ticket filer's test files. */
export const ask = (summary: string): WidgetTicketInput => ({
  body: summary,
  entry: "handoff",
  report: ["## Conversation (oldest first)", `- Customer: ${summary}`],
  summary,
  title: "Support",
});

export const linkedTicket = (
  identifier: string,
  kind: LinkedTicket["kind"],
  stateType = "started"
): LinkedTicket => ({
  identifier,
  kind,
  stateType,
  url: `https://linear.app/acquisity/issue/${identifier}/x`,
});

export const created = (identifier: string) => () =>
  Promise.resolve({
    data: {
      id: identifier,
      url: `https://linear.app/acquisity/issue/${identifier}/x`,
    },
    ok: true as const,
  });
