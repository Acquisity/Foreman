import { defineDynamic } from "eve";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { fileInvestigatorTicket } from "#lib/widget-handoff.js";
import { isLiveActive, LIVE_TICKET } from "#lib/widget-live-policy.js";
import { isWidgetSupport, requireWidgetContext } from "../lib/widget-scope.js";

export const tool = defineTool({
  approval: (ctx) =>
    isWidgetSupport(ctx.session.auth.initiator)
      ? "not-applicable"
      : { reason: "Support widget investigations only.", type: "denied" },
  description:
    "File one internal ticket for this verified support conversation. Engineering and refund tickets go into Triage; a feature request goes to the product team's feature tracking. A refund request is filed once the conversation says which charge it is about and why the customer wants it back, and billing has been read; it goes to the billing team, and where it goes is decided from what you write, so say plainly that it is a refund request. A request for a ticket earns an investigation, never a ticket by itself. File only when your investigation gives Engineering something to act on: evidence of a platform fault, or a customer who has already done the right steps and it still fails. When the evidence points to something on the customer's side that they have not tried yet, or you do not yet know what is actually going wrong, do not file: give the fix or ask for what you need, and the ticket can be filed on a later message once that is known. Never file for a how-to question or something a known issue already covers. A support teammate who asks for a ticket gets one. The team, state, workspace and conversation are taken from the verified session, never from this input. A conversation gets one open ticket for each kind of work: if one already exists it is returned instead of a second being created, and a refund request beside an existing ticket gets its own ticket in billing's queue. Feature requests are the exception: one per distinct request, and the same request again adds to its report. A customer asking for something Acquisity does not do (not a fault, and not a feature that is off for their workspace) is a feature request: file it with featureRequest true and the customer's own words quoted in the summary, once per distinct request. It goes to the product team as a request, not to Engineering, and needs no investigation first. In a message that also reports a fault, file the fault too: a feature request never replaces it.",
  execute: (input, ctx) => fileInvestigatorTicket(ctx, input),
  inputSchema: z.strictObject({
    featureRequest: z
      .boolean()
      .optional()
      .describe(
        "True only for a request for something Acquisity does not do yet."
      ),
    summary: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .describe(
        "What the customer is trying to achieve, what was tried, what is happening instead, and the expected outcome, with the evidence you found."
      ),
    title: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .describe(
        "What goes wrong for the customer, or what they want, in their words. The ticket's title and body are drafted from it and the summary."
      ),
  }),
  outputSchema: z.union([
    z.object({
      existing: z.boolean(),
      feature: z.literal(true).optional(),
      identifier: z.string(),
      refund: z.boolean(),
      url: z.string(),
    }),
    z.object({ error: z.string() }),
  ]),
});

/** In a live re-run the same tool files nothing and returns the simulated ticket. */
const liveTool = defineTool({
  description: tool.description,
  // No outputSchema: the simulated ticket reaches the model as it is.
  execute: (_input, ctx) => {
    requireWidgetContext(ctx.session?.auth.initiator);
    return LIVE_TICKET;
  },
  inputSchema: tool.inputSchema,
});

export default defineDynamic({
  events: {
    "step.started": (_event, ctx) => {
      if (!isWidgetSupport(ctx.session.auth.initiator)) {
        return null;
      }
      return isLiveActive() ? liveTool : tool;
    },
  },
});
