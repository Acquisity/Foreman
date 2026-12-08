// A how-to question triage closes as User Error is counted on its topic's
// Docs gap ticket (ENG-23845), so a page or screen that keeps confusing
// customers reaches Fixy's daily gap triage once three tickets have asked.
import { isTriageReplay } from "./triage-replay/mode.js";
import {
  type CapabilityGap,
  fileCapabilityGap,
  type GAP_AREAS,
  generalFact,
} from "./widget-capability-gaps.js";

export interface HelpTopic {
  area: (typeof GAP_AREAS)[number];
  question: string;
}

const CLOSED = new Set(["Canceled", "Done"]);
const NOT_COUNTED = "helpTopic was not counted:";

/**
 * Counts the routed ticket's how-to topic on its Docs gap, in the ticket's own
 * team so a SAN test never counts on ENG, and returns that gap, or adds a
 * warning saying why it wasn't counted. Only a cancelled turn throws. A triage
 * replay checks the topic but writes nothing.
 */
export async function fileHelpTopic(
  topic: HelpTopic | undefined,
  classification: string | null | undefined,
  routed: { identifier: string; state?: string; warnings: string[] },
  runId: string,
  signal: AbortSignal,
  file: typeof fileCapabilityGap = fileCapabilityGap
): Promise<{ helpGap?: string }> {
  if (!topic) {
    return {};
  }
  if (classification !== "User Error" || !CLOSED.has(routed.state ?? "")) {
    routed.warnings.push(
      `${NOT_COUNTED} only a how-to that triage decided as User Error and this call closed Canceled or Done is counted.`
    );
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
