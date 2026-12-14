import { z } from "zod";
import { mcpResultText } from "./executor/mcp-result.js";

/** MCP content is data; reject incomplete or unrecognized status rather than guessing. */
export function providerData(data: unknown): unknown {
  const envelope = z
    .object({
      content: z
        .array(z.object({ text: z.string().optional(), type: z.string() }))
        .optional(),
      isError: z.boolean().optional(),
      structuredContent: z.unknown().optional(),
    })
    .passthrough()
    .parse(data);
  if (envelope.isError) {
    throw new Error("Provider could not complete this read.");
  }
  if (envelope.structuredContent) {
    return envelope.structuredContent;
  }
  if (envelope.content) {
    return JSON.parse(mcpResultText(envelope) ?? "");
  }
  return envelope;
}
