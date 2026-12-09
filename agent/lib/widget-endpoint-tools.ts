// Acquisity's support endpoints (ENG-20283) as widget tools. The manifest is
// Acquisity's `serializeForemanManifest()` output, copied into
// widget-endpoint-manifest.ts by scripts/widget-endpoint-tools.ts; each session
// is offered only the endpoints and sections the context route listed for the
// asking user, and the endpoint re-checks that list itself.
import type { SessionAuthContext } from "eve/context";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { readContextBody } from "./acquisity-origin.js";
import { logOpsEvent } from "./ops-log.js";
import {
  postWidgetAppRoute,
  type WidgetAppContext,
} from "./widget-app-diagnostics.js";
import { WIDGET_ENDPOINT_MANIFEST } from "./widget-endpoint-manifest.js";
import type {
  AvailableEndpoint,
  EndpointManifest,
  ManifestEndpoint,
} from "./widget-endpoint-schema.js";
import type { CheckId } from "./widget-progress.js";
import {
  isWidgetSupport,
  requireWidgetContext,
  widgetContext,
} from "./widget-scope.js";

/** Endpoints Foreman's own code calls, never offered to the model. */
export const CODE_ONLY_AREAS: ReadonlySet<string> = new Set([
  "owned-identifiers",
]);

/** The progress check each area reports as; Acquisity's check list is fixed. */
const AREA_CHECKS: Readonly<Record<string, CheckId>> = {
  account: "account",
  "ai-generation": "generation",
  "ai-sdr": "conversations",
  billing: "billing",
  campaigns: "campaigns",
  "crm-contact": "crm",
  inboxes: "inboxes",
  "lead-pipeline": "leads",
  orders: "orders",
  website: "website",
};

/**
 * The endpoint areas a workspace can't use because a feature they require is
 * off (ENG-20514): every version of the area needs at least one of them. Read
 * from the manifest, so a new endpoint or requirement needs no change here.
 */
export const areasOffFor = (
  featuresOff: readonly string[] | undefined,
  manifest: EndpointManifest = WIDGET_ENDPOINT_MANIFEST
): string[] => {
  const off = new Set(featuresOff ?? []);
  const byArea = new Map<string, boolean>();
  for (const entry of manifest.endpoints) {
    if (CODE_ONLY_AREAS.has(entry.name)) {
      continue;
    }
    const blocked = entry.requires.some((feature) => off.has(feature));
    byArea.set(entry.name, (byArea.get(entry.name) ?? true) && blocked);
  }
  return [...byArea].filter(([, blocked]) => blocked).map(([area]) => area);
};

export const endpointToolName = (area: string) =>
  `widget_${area.replaceAll("-", "_")}`;

/** Every tool name the manifest can produce, for the lane's allowlist. */
export const endpointToolNames = (
  manifest: EndpointManifest = WIDGET_ENDPOINT_MANIFEST
): ReadonlySet<string> =>
  new Set(
    manifest.endpoints
      .filter((entry) => !CODE_ONLY_AREAS.has(entry.name))
      .map((entry) => endpointToolName(entry.name))
  );
export const ENDPOINT_TOOL_NAMES = endpointToolNames();

export const endpointToolCheck = (
  toolName: string,
  manifest: EndpointManifest = WIDGET_ENDPOINT_MANIFEST
): CheckId | undefined => {
  const entry = manifest.endpoints.find(
    (candidate) => endpointToolName(candidate.name) === toolName
  );
  return entry ? AREA_CHECKS[entry.name] : undefined;
};

const RESULT_RULES =
  'A result has status "ok" with sections and unavailable. A section named in unavailable could not be read (reason error, timeout or feature_off), which is not the same as empty: say it could not be checked. ' +
  'A value shaped {"diagnosisOnly": true, "value": ...} is for your diagnosis only: never quote or paraphrase it to the customer. ' +
  "Statuses and fields not described here can appear; read them as they are. " +
  "Other statuses: feature_off (the workspace does not have that feature turned on), invalid_input (fix the input and retry once), denied and unavailable (the check could not run).";

function describe(entry: ManifestEndpoint, sections: string[]) {
  const lines = entry.sections
    .filter((section) => sections.includes(section.name))
    .map((section) => {
      const statuses = Object.entries(section.statuses)
        .filter(([, values]) => values.length > 0)
        .map(([field, values]) => ` (${field}: ${values.join(", ")})`)
        .join("");
      return `- ${section.name}: ${section.meaning}${statuses}`;
    });
  return [entry.description, "Sections:", ...lines, RESULT_RULES].join("\n");
}

export interface EndpointTool {
  area: string;
  description: string;
  inputSchema: ManifestEndpoint["inputs"];
  name: string;
  path: string;
  version: number;
}

/**
 * The tools a session is offered: per area, the highest version both the
 * generated manifest and the context route list, with only the listed
 * sections described. No list (absent or unreadable) offers nothing.
 */
export function offeredEndpointTools(
  available: readonly AvailableEndpoint[] | undefined,
  manifest: EndpointManifest = WIDGET_ENDPOINT_MANIFEST
): EndpointTool[] {
  const chosen = new Map<string, EndpointTool>();
  for (const entry of manifest.endpoints) {
    if (CODE_ONLY_AREAS.has(entry.name)) {
      continue;
    }
    const listed = available?.find(
      (candidate) =>
        candidate.name === entry.name &&
        candidate.version === entry.version &&
        candidate.path === entry.path
    );
    const current = chosen.get(entry.name);
    if (!listed || (current && current.version > entry.version)) {
      continue;
    }
    const { $schema: _schema, ...inputSchema } = entry.inputs;
    chosen.set(entry.name, {
      area: entry.name,
      description: describe(entry, listed.sections),
      inputSchema,
      name: endpointToolName(entry.name),
      path: entry.path,
      version: entry.version,
    });
  }
  return [...chosen.values()];
}

const RESPONSE_MAX_BYTES = 128 * 1024;
// Sections run in parallel under Acquisity's 20 s default each.
const ENDPOINT_TIMEOUT_MS = 45_000;
// Acquisity's handler answers each of these with a JSON status body.
const ANSWERED = new Set([200, 400, 401, 403, 503]);

const LEAD_PIPELINE_TOOL = endpointToolName("lead-pipeline");
const campaignRows = z.array(
  z.looseObject({ campaignId: z.string().nullish() })
);
// A section that could not be read is left out of sections, so each one the
// choice rests on must be present.
const workspaceLeadRead = z.looseObject({
  sections: z.looseObject({
    failureReason: campaignRows,
    inProgressCampaigns: z.looseObject({
      campaigns: campaignRows,
      standaloneSources: z.tuple([]),
      truncated: z.literal(false),
    }),
    searches: z.looseObject({
      searches: campaignRows,
      truncated: z.literal(false),
    }),
  }),
  status: z.literal("ok"),
});

/**
 * ENG-23934: lead-pipeline's campaign sections (upload skips, lead check, leads
 * not pushed) are null when the call names no campaign. When everything the
 * workspace-wide read lists belongs to one campaign, with no search outside a
 * campaign, that is the campaign the customer means.
 */
const soleCampaign = (input: Record<string, unknown>, body: unknown) => {
  if (input.campaignId || input.campaignName || input.scrapeRunId) {
    return null;
  }
  const read = workspaceLeadRead.safeParse(body);
  if (!read.success) {
    return null;
  }
  const { failureReason, inProgressCampaigns, searches } = read.data.sections;
  const ids = new Set(
    [
      ...searches.searches,
      ...failureReason,
      ...inProgressCampaigns.campaigns,
    ].map((row) => row.campaignId ?? null)
  );
  const [only] = ids;
  return ids.size === 1 && only ? only : null;
};

/**
 * Calls one support endpoint for the verified chat and returns its body as it
 * came, so a status or field Foreman has never seen reaches the model instead
 * of failing the read. Refusals come back as results, never throws. A
 * lead-pipeline read that names no campaign is read again for the one campaign
 * it found, when it found exactly one.
 */
export async function callWidgetEndpoint(
  ctx: WidgetAppContext,
  tool: { name: string; path: string },
  input: Record<string, unknown>,
  request: typeof fetch = fetch
): Promise<Record<string, unknown>> {
  const body = await readEndpoint(ctx, tool, input, request);
  const campaignId =
    tool.name === LEAD_PIPELINE_TOOL ? soleCampaign(input, body) : null;
  if (!campaignId) {
    return body;
  }
  const campaign = await readEndpoint(
    ctx,
    tool,
    { ...input, campaignId },
    request
  );
  return campaign.status === "ok" ? campaign : body;
}

async function readEndpoint(
  ctx: WidgetAppContext,
  tool: { name: string; path: string },
  input: Record<string, unknown>,
  request: typeof fetch
): Promise<Record<string, unknown>> {
  const { conversationId } = requireWidgetContext(ctx.session?.auth.initiator);
  let outcome = "error";
  try {
    const { response, signal } = await postWidgetAppRoute(
      ctx,
      tool.path,
      input,
      ENDPOINT_TIMEOUT_MS,
      request
    );
    if (!ANSWERED.has(response.status)) {
      response.body?.cancel().catch(() => undefined);
      throw new Error(`Support endpoint answered ${response.status}.`);
    }
    const body = z
      .looseObject({ status: z.string().max(100) })
      .parse(await readContextBody(response, signal, RESPONSE_MAX_BYTES));
    outcome = body.status;
    return body;
  } catch (error) {
    if (ctx.abortSignal.aborted) {
      throw error;
    }
    return {
      message: "This check could not be read right now.",
      status: "unavailable",
    };
  } finally {
    logOpsEvent("widget.endpoint.call", {
      conversationId,
      outcome,
      tool: tool.name,
    });
  }
}

/**
 * The session's endpoint tools, keyed by tool name, or null when it has none
 * (agent/tools/widget_endpoints.ts resolves it at every step).
 */
export function endpointToolSet(
  initiator: SessionAuthContext | null,
  manifest: EndpointManifest = WIDGET_ENDPOINT_MANIFEST
) {
  const offered = offeredEndpointTools(
    widgetContext(initiator)?.endpoints,
    manifest
  );
  if (offered.length === 0) {
    return null;
  }
  return Object.fromEntries(
    offered.map((entry) => [
      entry.name,
      defineTool({
        approval: (toolCtx) =>
          isWidgetSupport(toolCtx.session.auth.initiator)
            ? "not-applicable"
            : {
                reason: "Support widget investigations only.",
                type: "denied",
              },
        description: entry.description,
        execute: (input: Record<string, unknown>, toolCtx) =>
          callWidgetEndpoint(
            toolCtx,
            { name: entry.name, path: entry.path },
            input
          ),
        inputSchema: entry.inputSchema,
      }),
    ])
  );
}
