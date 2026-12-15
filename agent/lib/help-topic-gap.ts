// A how-to question Foreman answers is counted on its topic's Docs gap ticket
// (ENG-23845), so a page or screen that keeps confusing customers reaches
// Fixy's daily gap triage once three tickets have asked. The front door
// answers a how-to and hands it to Fixy as a question (hand_to_fixy); the
// triage skill closes one as User Error (route_ticket).
import { z } from "zod";
import { isTriageReplay } from "./triage-replay/mode.js";
import {
  type CapabilityGap,
  fileCapabilityGap,
  GAP_AREAS,
  generalFact,
} from "./widget-capability-gaps.js";

export const helpTopicSchema = z.object({
  area: z.enum(GAP_AREAS),
  question: z
    .string()
    .trim()
    .min(3)
    .max(160)
    .describe(
      "What the customer wanted to do, in general lower-case words starting 'how to', with no names, addresses, links or numbers, product names in lower case too, such as 'how to change the booking link in emails'. Reuse an open how-to Docs gap's words exactly when it is the same question."
    ),
});

export type HelpTopic = z.infer<typeof helpTopicSchema>;

const CLOSED = new Set(["Canceled", "Done"]);
const NOT_COUNTED = "helpTopic was not counted:";

/** route_ticket's count: only a User Error how-to the route closed. */
export function fileHelpTopic(
  topic: HelpTopic | undefined,
  classification: string | null | undefined,
  routed: { identifier: string; state?: string; warnings: string[] },
  runId: string,
  signal: AbortSignal,
  file: typeof fileCapabilityGap = fileCapabilityGap
): Promise<{ helpGap?: string }> {
  if (
    topic &&
    (classification !== "User Error" || !CLOSED.has(routed.state ?? ""))
  ) {
    routed.warnings.push(
      `${NOT_COUNTED} only a how-to that triage decided as User Error and this call closed Canceled or Done is counted.`
    );
    return Promise.resolve({});
  }
  return countHelpTopic(topic, routed, runId, signal, file);
}

/**
 * Counts the ticket's how-to topic on its Docs gap, in the ticket's own team
 * so a SAN test never counts on ENG, and returns that gap, or adds a warning
 * saying why it wasn't counted. Only a cancelled turn throws. A triage replay
 * checks the topic but writes nothing.
 */
export async function countHelpTopic(
  topic: HelpTopic | undefined,
  routed: { identifier: string; warnings: string[] },
  runId: string,
  signal: AbortSignal,
  file: typeof fileCapabilityGap = fileCapabilityGap
): Promise<{ helpGap?: string }> {
  if (!topic) {
    return {};
  }
  const fact = generalFact(topic.question);
  if (!fact) {
    routed.warnings.push(
      `${NOT_COUNTED} the question must be general, lower-case words with no names, addresses, links or numbers.`
    );
    return {};
  }
  if (isTriageReplay()) {
    return {};
  }
  const gap: CapabilityGap = {
    area: topic.area,
    fact,
    kind: "docs",
    source: "triage",
  };
  const [team] = routed.identifier.split("-");
  const filed = await file(
    gap,
    { runId, ticket: routed.identifier },
    signal,
    undefined,
    team
  ).catch((error: unknown) => {
    if (signal.aborted) {
      throw error;
    }
    return {
      outcome: "failed" as const,
      reason: error instanceof Error ? error.message : "error",
    };
  });
  if (filed.outcome === "failed") {
    routed.warnings.push(`${NOT_COUNTED} ${filed.reason}`);
    return {};
  }
  return { helpGap: filed.identifier };
}
