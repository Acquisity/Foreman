// Capability gaps (ENG-20299): something a widget investigation could not
// check. Each gap key `<area>: <missing fact>` has one open ENG ticket, which
// Fixy's daily triage judges, labelling `fixy` only what it builds; every
// conversation that hits it adds one comment and one to its count. Internal
// workspaces and conversations a closed ticket already judged file nothing.
// No customer data is written: only the area, the fact, the conversation and
// run ids, and the reason.
import { z } from "zod";
import { INTERNAL_ORGS } from "./internal-orgs.js";
import {
  FIX_FIELDS,
  type FieldFix,
  type FixResult,
  fieldNames,
  fieldsToFix,
  type IssueFields,
  SAVED_FIELDS,
  type SavedFields,
  stillWrong,
} from "./linear-issue-fields.js";
import { logOpsEvent } from "./ops-log.js";
import { SUPPORT_OWNER } from "./owner-map.js";
import {
  supportChatUrl,
  WIDGET_FEEDBACK_PROJECT_ID,
} from "./widget-support-report.js";
import {
  commentIdFor,
  commentOnce,
  linearAppRequest,
} from "./widget-ticket-followup.js";

export const GAP_TOOL = "report_capability_gap";

/** The areas a gap can name: the support endpoints' areas, plus anything else. */
export const GAP_AREAS = [
  "account",
  "ai-generation",
  "ai-sdr",
  "billing",
  "campaigns",
  "crm-contact",
  "inboxes",
  "jobs",
  "lead-pipeline",
  "orders",
  "website",
  "help-centre",
  "other",
] as const;

export interface CapabilityGap {
  area: string;
  /** What a reply said it could not check, in general terms, for its conversation's comment. */
  details?: string[];
  fact: string;
  /** `docs` is a Help Centre gap, whose ticket says `Kind: docs` instead of `Kind: tool`. */
  kind: "docs" | "tool";
  /** Why the read failed (error, timeout), for an endpoint or tool result. */
  reason?: string;
  /**
   * `reply`: the extraction pass read it from what the reply said it could not check.
   * `triage`: a how-to question Foreman's triage closed as user error (ENG-23845).
   */
  source: "code" | "investigator" | "reply" | "triage";
}

export const gapKey = (gap: Pick<CapabilityGap, "area" | "fact">) =>
  `${gap.area}: ${gap.fact}`;

const FACT_MAX = 160;
// "DNS status" stays as it is; "Why a domain" becomes "why a domain".
const ACRONYM = /^[A-Z]{2}/u;
const CUSTOMER_DATA = [
  /\S@\S/u,
  /\bhttps?:\/\//iu,
  /\b[a-z0-9-]+\.(?:[a-z]{2,24})\b/iu,
  /\b[0-9a-f]{8}-[0-9a-f]{4}-/iu,
  /\d{4,}/u,
  /["“”]/u,
  // A capitalized word after the first is a name (a person, a company, a
  // campaign); product terms are written in lower case.
  /\s[A-Z][a-z]/u,
];

/** A missing fact in general terms, or null when it names something from a workspace. */
export const generalFact = (text: string): string | null => {
  const fact = text.replace(/\s+/gu, " ").trim();
  if (
    fact.length < 3 ||
    fact.length > FACT_MAX ||
    CUSTOMER_DATA.some((pattern) => pattern.test(fact))
  ) {
    return null;
  }
  return ACRONYM.test(fact)
    ? fact
    : fact.charAt(0).toLowerCase() + fact.slice(1);
};

// Hand-written tools and generated endpoint tools both start with widget_;
// these are not workspace reads.
const NOT_READS = new Set([
  "widget_ask_customer",
  "widget_file_ticket",
  "widget_help_article",
  "widget_read_help_article",
  "widget_known_issues",
  "widget_read_recording",
]);
const toolArea = (tool: string) =>
  tool.slice("widget_".length).replaceAll("_", "-");
const READ_FAILED = new Set(["error", "timeout"]);
const unavailableSections = z.array(
  z.looseObject({ reason: z.string(), section: z.string().max(100) })
);
/** eve's result for a call the framework refused, or whose input failed validation, before any read ran. */
const NOT_RUN =
  /^(?:AI_)?(?:InvalidToolInput|InvalidArgument|TypeValidation|NoSuchTool)Error$|^ZodError$/u;
const recordedGap = z.object({
  gap: z.object({
    area: z.enum(GAP_AREAS),
    fact: z.string().max(FACT_MAX),
    kind: z.enum(["docs", "tool"]),
  }),
  recorded: z.literal(true),
});

/**
 * The gaps one tool result shows: a widget read that failed or came back
 * unavailable, each endpoint section unreadable for an error or a timeout, and
 * what report_capability_gap recorded. Refusals by design (denied,
 * feature_off, invalid_input, not_linked, a section whose feature is off)
 * show none.
 */
export function gapsFromResult(result: unknown): CapabilityGap[] {
  const action = result as {
    isError?: boolean;
    kind?: string;
    output?: unknown;
    toolName?: unknown;
  } | null;
  if (action?.kind !== "tool-result" || typeof action.toolName !== "string") {
    return [];
  }
  const tool = action.toolName;
  if (tool === GAP_TOOL) {
    const parsed = recordedGap.safeParse(action.output);
    return parsed.success && !action.isError
      ? [{ ...parsed.data.gap, source: "investigator" }]
      : [];
  }
  if (!tool.startsWith("widget_") || NOT_READS.has(tool)) {
    return [];
  }
  const area = toolArea(tool);
  const whole = (reason: string): CapabilityGap[] => [
    {
      area,
      fact: "the whole check could not be read",
      kind: "tool",
      reason,
      source: "code",
    },
  ];
  const output = action.output as {
    code?: unknown;
    sections?: unknown;
    status?: unknown;
    unavailable?: unknown;
  } | null;
  if (action.isError) {
    const { errorName } = action as { errorName?: unknown };
    const notRun =
      output?.code === "TOOL_EXECUTION_DENIED" ||
      (typeof errorName === "string" && NOT_RUN.test(errorName));
    return notRun ? [] : whole("error");
  }
  if (output?.status === "unavailable") {
    return whole("unavailable");
  }
  const section = (name: string, reason: string): CapabilityGap => ({
    area,
    fact: `the ${name} section could not be read`,
    kind: "tool",
    reason,
    source: "code",
  });
  const endpoint = unavailableSections.safeParse(output?.unavailable);
  // Only an endpoint body carries sections; its own section data is not walked.
  if (!(endpoint.success && output && "sections" in output)) {
    return [];
  }
  return endpoint.data
    .filter((entry) => READ_FAILED.has(entry.reason))
    .map((entry) => section(entry.section, entry.reason));
}

const WHOLE_REFUSALS = new Set([
  "denied",
  "feature_off",
  "invalid_input",
  "not_linked",
]);

/**
 * One widget read's area and whether the whole check was refused by design:
 * its own status is denied, feature_off, invalid_input or not_linked, or the
 * framework refused the call or rejected its input. A refused section inside
 * an otherwise answered read is not a refusal of the area. Null for anything
 * that isn't a widget read.
 */
export function readRefusal(
  result: unknown
): { area: string; refused: boolean } | null {
  const action = result as {
    errorName?: unknown;
    isError?: boolean;
    kind?: string;
    output?: unknown;
    toolName?: unknown;
  } | null;
  const tool = action?.toolName;
  if (
    action?.kind !== "tool-result" ||
    typeof tool !== "string" ||
    !tool.startsWith("widget_") ||
    tool === GAP_TOOL ||
    NOT_READS.has(tool)
  ) {
    return null;
  }
  const output = action.output as {
    code?: unknown;
    status?: unknown;
  } | null;
  const notRun =
    action.isError === true &&
    (output?.code === "TOOL_EXECUTION_DENIED" ||
      (typeof action.errorName === "string" && NOT_RUN.test(action.errorName)));
  const refused =
    notRun ||
    (typeof output?.status === "string" && WHOLE_REFUSALS.has(output.status));
  return { area: toolArea(tool), refused };
}

export interface UncheckedFact {
  area: (typeof GAP_AREAS)[number];
  fact: string;
  kind: "docs" | "tool";
}

const REPLY_FACTS = {
  docs: "a product question a reply said the Help Centre does not answer",
  tool: "something a reply said could not be checked",
} as const;
const DETAIL_SEPARATOR = "; ";
const NAMED_DATA = "one item that named workspace data, left out";

type ReplyGap = CapabilityGap & { details: string[] };

const addDetail = (gap: ReplyGap, detail: string) => {
  if (!gap.details.includes(detail)) {
    gap.details.push(detail);
  }
};

/**
 * What a reply said it couldn't check (ENG-20478), one gap per fact, so each
 * ticket says what customers asked; Fixy's daily triage merges two wordings
 * of one fact. A fact that named workspace data has nothing safe to name a
 * ticket by, so it goes on its area and kind's general ticket. In an area
 * whose read failed in the same run, the tool facts ride on that failure's
 * gap instead of opening another. In an area whose latest read refused the
 * whole check by design, tool facts file nothing; docs facts still do. An
 * area a feature that is off closes for the workspace files nothing at all.
 */
export function replyGaps(
  unchecked: readonly UncheckedFact[] | undefined,
  fromTools: readonly CapabilityGap[] = [],
  refused: readonly string[] = [],
  closed: readonly string[] = []
): CapabilityGap[] {
  const refusedHere = new Set(refused);
  const closedHere = new Set(closed);
  const failed = new Map<string, ReplyGap>();
  for (const gap of fromTools) {
    if (gap.source === "code" && !failed.has(gap.area)) {
      failed.set(gap.area, { ...gap, details: [...(gap.details ?? [])] });
    }
  }
  const byKey = new Map<string, ReplyGap>();
  const keep = (key: string, gap: ReplyGap) => {
    const kept = byKey.get(key) ?? gap;
    byKey.set(key, kept);
    return kept;
  };
  for (const item of unchecked ?? []) {
    const tool = item.kind === "tool";
    if ((tool && refusedHere.has(item.area)) || closedHere.has(item.area)) {
      continue;
    }
    const fact = generalFact(item.fact.replaceAll(DETAIL_SEPARATOR, ", "));
    const onFailed = tool ? failed.get(item.area) : undefined;
    if (onFailed) {
      addDetail(onFailed, fact ?? NAMED_DATA);
    } else if (fact) {
      keep(`${item.area}:${item.kind}:${fact.toLowerCase()}`, {
        ...item,
        details: [],
        fact,
        source: "reply",
      });
    } else {
      const bucket = keep(`${item.area}:${item.kind}`, {
        ...item,
        details: [],
        fact: REPLY_FACTS[item.kind],
        source: "reply",
      });
      addDetail(bucket, NAMED_DATA);
    }
  }
  return [
    ...[...failed.values()].filter((gap) => gap.details.length > 0),
    ...byKey.values(),
  ];
}

/** One entry per gap key; the first occurrence keeps its reason. */
export const distinctGaps = (gaps: readonly CapabilityGap[]) => {
  const byKey = new Map<string, CapabilityGap>();
  for (const gap of gaps) {
    const key = `${gap.kind}:${gapKey(gap)}`.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, gap);
    }
  }
  return [...byKey.values()];
};

export interface GapOccurrence {
  conversationId: string;
  organizationId: string;
  runId: string;
}

/** Where one filing saw the gap: a widget conversation, or a ticket triage closed (ENG-23845). */
export type GapSeen =
  | Pick<GapOccurrence, "conversationId" | "runId">
  | { runId: string; ticket: string };

/**
 * The fields the guide asks for (ENG-23747), set in the create call: the gap
 * waits in Todo on Aaron at Low priority until Fixy's daily triage judges it,
 * in the Acquisity Chat Widget project (Aaron, 2026-12-08). No kind label:
 * the `## Capability gap` section, whose Kind line says tool or docs, marks a
 * gap ticket (ENG-23985).
 */
const TYPE_LABEL = "Improvement";
const GAP_PRIORITY = 4;
const COUNT_LINE = /^([-*] Conversations: )(\d{1,9})$/mu;

/** How a customer would name each area. */
const AREA_WORDS: Record<string, string> = {
  account: "account",
  "ai-generation": "AI generations",
  "ai-sdr": "AI SDR",
  billing: "billing",
  campaigns: "campaigns",
  "crm-contact": "CRM contacts",
  "help-centre": "Acquisity",
  inboxes: "inboxes and domains",
  jobs: "background jobs",
  "lead-pipeline": "lead lists",
  orders: "orders",
  other: "workspace",
  website: "website",
};
const areaWords = (area: string) =>
  AREA_WORDS[area] ?? area.replaceAll("-", " ");
const UNREAD = /^the (.+) could not be read$/u;

/**
 * The ticket's title in plain words (ENG-23747). It is fixed by the gap key
 * and kind, and every branch names both the area and the fact, because the
 * open ticket for a key is found by its title.
 */
export const gapTitle = (
  gap: Pick<CapabilityGap, "area" | "fact" | "kind">
) => {
  const area = areaWords(gap.area);
  if (gap.fact === REPLY_FACTS[gap.kind]) {
    return gap.kind === "docs"
      ? `The Help Centre doesn't answer customers' questions about ${area}`
      : `The support chat tells customers it can't check their ${area}`;
  }
  if (gap.kind === "docs") {
    return `The Help Centre doesn't explain ${gap.fact}, for ${area}`.slice(
      0,
      255
    );
  }
  const part = UNREAD.exec(gap.fact)?.[1];
  if (part) {
    return part === "whole check"
      ? `The support chat couldn't read a customer's ${area}`
      : `The support chat couldn't read the ${part} of a customer's ${area}`;
  }
  return `The support chat can't tell customers ${gap.fact}, for their ${area}`.slice(
    0,
    255
  );
};

/** The title every gap ticket had before ENG-23747; open ones still count conversations. */
export const legacyGapTitle = (gap: CapabilityGap) =>
  `${gap.kind === "docs" ? "Docs gap" : "Capability gap"}: ${gapKey(gap)}`.slice(
    0,
    255
  );

const FOUND_BY = {
  code: "Foreman's code, from a tool result",
  investigator: "the investigator",
  reply:
    "the extraction pass, from what a reply told the customer it couldn't check",
  // Fixy's gap triage (bot/linear/src/gap-triage.ts) holds a ticket with this wording until three tickets have asked.
  triage: "Foreman's triage, from a how-to question it closed as user error",
} as const;

const TRIAGE_FOUND_BY = `Found by: ${FOUND_BY.triage}`;

const INTRO = {
  docs: "Customers ask the support chat product questions the Help Centre doesn't answer, so they wait for the team instead of getting an answer.",
  reply:
    "The support chat tells customers it can't check something in this area, so they wait for the team instead of getting an answer.",
  triage:
    "Customers keep asking how to do this, and triage closes each question as user error: the Help Centre or the screen covers it, but they don't find it.",
} as const;

/** Whether the gap names no one fact: a reply's facts that named workspace data, or a read that failed. */
const general = (gap: Pick<CapabilityGap, "fact" | "kind">) =>
  gap.fact === REPLY_FACTS[gap.kind] || UNREAD.test(gap.fact);

const introOf = (gap: CapabilityGap) => {
  if (gap.source === "triage") {
    return INTRO.triage;
  }
  if (gap.fact === REPLY_FACTS[gap.kind]) {
    return gap.kind === "docs" ? INTRO.docs : INTRO.reply;
  }
  const part = UNREAD.exec(gap.fact)?.[1];
  if (part) {
    const what = part === "whole check" ? "" : `the ${part} of `;
    return `The support chat tried to read ${what}a customer's ${areaWords(gap.area)} and the read failed, so it couldn't answer and they waited for the team.`;
  }
  if (gap.source === "reply") {
    return gap.kind === "docs"
      ? `A customer asked the support chat about ${gap.fact}, and it told them the Help Centre doesn't explain it, so they waited for the team instead of getting an answer.`
      : `The support chat told a customer it couldn't check ${gap.fact}, so they waited for the team instead of getting an answer.`;
  }
  return gap.kind === "docs"
    ? `The Help Centre doesn't explain ${gap.fact}, so the support chat can't answer customers who ask about it.`
    : `The support chat can't check ${gap.fact} for customers: no Foreman tool or support endpoint returns it, or the read failed.`;
};

const AFTER = {
  docs: "the support chat answers these questions from the Help Centre, or this ticket is canceled with the reason it doesn't need a page.",
  tool: "the support chat can check this itself, or this ticket is canceled with the reason it doesn't need to.",
  triage:
    "customers find the answer in the Help Centre or on the screen, or this ticket is canceled with the reason nothing should change.",
} as const;

const exampleOf = (gap: CapabilityGap, kind: keyof typeof EXAMPLE) => {
  if (kind === "triage" || general(gap)) {
    return EXAMPLE[kind];
  }
  return gap.kind === "docs"
    ? `I asked the support chat about ${gap.fact} and it said the Help Centre doesn't cover it.`
    : `I asked the support chat about ${gap.fact} and it said it couldn't check, so I'm still waiting.`;
};

const EXAMPLE = {
  docs: "I asked the support chat how this works and it said the Help Centre doesn't cover it.",
  tool: "I asked the support chat about this and it said it couldn't check, so I'm still waiting.",
  triage: "I couldn't work out how to do this, so I had to ask support.",
} as const;

const CONVERSATIONS_NOTE =
  "Fixy's daily triage judges whether this would have changed the reply and can be known from our data, and adds the `fixy` label only when there is something to build; otherwise it cancels the ticket with the reason, with no plan card, question card or draft (Aaron, 2026-11-25). A fix that would add an action, write customer data or move money becomes its own ENG ticket without the `fixy` label, linked from this one. After a read or Help Centre fix is live, Fixy reruns the check for each conversation and answers the ones whose question it now answers and that are still waiting.";
const TRIAGE_NOTE =
  "Fixy's daily triage reads this ticket only once three tickets have asked, and judges whether a Help Centre page or the screen should change so customers stop asking.";

/**
 * The guide's shape (ENG-23747). The `## Capability gap` block stays as
 * written inside the collapsible part, because Fixy's daily triage finds gap
 * tickets by it and the Conversations line is rewritten in place.
 */
export const gapDescription = (gap: CapabilityGap) => {
  const triage = gap.source === "triage";
  const kind = triage ? "triage" : gap.kind;
  return [
    introOf(gap),
    `**Now:** each comment below ${triage ? "names one closed ticket that asked" : `links one support conversation that hit this${general(gap) ? ", with what its reply couldn't check" : ""}`}.`,
    `**After:** ${AFTER[kind]}`,
    [
      "**Done when**",
      triage
        ? "- [ ] Fixy's daily triage has judged it once three tickets have asked"
        : "- [ ] Fixy's daily triage has judged each conversation's item",
      triage
        ? "- [ ] What's real is built: a Help Centre page or a clearer screen"
        : "- [ ] What's real is built, and each still-waiting conversation is answered",
    ].join("\n"),
    "+++ For whoever builds it",
    triage ? TRIAGE_NOTE : CONVERSATIONS_NOTE,
    "## Capability gap",
    [
      `- Gap key: ${gapKey(gap)}`,
      `- Area: ${gap.area}`,
      `- Kind: ${gap.kind}`,
      `- Found by: ${FOUND_BY[gap.source]}`,
      "- Conversations: 1",
    ].join("\n"),
    "+++",
    `**Example** (paraphrased): "${exampleOf(gap, kind)}"`,
  ].join("\n\n");
};

export const countedDescription = (description: string, count: number) =>
  description.replace(
    COUNT_LINE,
    (_line, prefix: string) => `${prefix}${count}`
  );

/**
 * The conversation's link on a gap ticket: the support inbox's link, marked
 * so Fixy's bots, which take a plain support chat link as the ticket's own
 * customer chat, never treat a gap ticket as one.
 */
const gapChatUrl = (conversationId: string) => {
  const url = new URL(supportChatUrl(conversationId));
  url.searchParams.set("from", "capability-gap");
  return url.toString();
};
const GAP_CHAT_TITLE = "Support conversation";

const OCCURRENCE = "Seen in [support conversation](";
const TICKET_OCCURRENCE = "Seen in closed ticket ";
/** How a comment named its conversation before the link, with the Foreman run after it. */
const LEGACY_OCCURRENCE = "Seen in support conversation ";
const seenId = (seen: GapSeen) =>
  "ticket" in seen ? seen.ticket : seen.conversationId;
const seenAs = (seen: GapSeen) =>
  "ticket" in seen
    ? `${TICKET_OCCURRENCE}${seen.ticket}`
    : `${OCCURRENCE}${gapChatUrl(seen.conversationId)})`;
const legacySeenAs = (seen: GapSeen) =>
  `${"ticket" in seen ? TICKET_OCCURRENCE : LEGACY_OCCURRENCE}${seenId(seen)} `;
const COULD_NOT_CHECK = " Couldn't check: ";
const TRAILING_STOP = /\.$/u;
const occurrenceBody = (gap: CapabilityGap, seen: GapSeen) =>
  [`${seenAs(seen)}.`, ...(gap.reason ? [`Reason: ${gap.reason}.`] : [])].join(
    " "
  ) +
  (gap.details?.length
    ? `${COULD_NOT_CHECK}${gap.details.join(DETAIL_SEPARATOR)}.`
    : "");

/** A conversation's comment with any of these facts it doesn't list yet, or null when it lists them all. */
export const withDetails = (
  body: string,
  details: readonly string[] = []
): string | null => {
  const at = body.indexOf(COULD_NOT_CHECK);
  const listed =
    at < 0
      ? []
      : body
          .slice(at + COULD_NOT_CHECK.length)
          .replace(TRAILING_STOP, "")
          .split(DETAIL_SEPARATOR);
  const added = details.filter((detail) => !listed.includes(detail));
  if (added.length === 0) {
    return null;
  }
  const head = at < 0 ? body : body.slice(0, at);
  return `${head}${COULD_NOT_CHECK}${[...listed, ...added].join(DETAIL_SEPARATOR)}.`;
};

// Linear's Duplicate state has its own type, `duplicate`. A ticket filed
// before ENG-23747 has the old title, so both titles find the key's ticket.
const FIND = `query CapabilityGapFind($team: String!, $title: String!, $legacy: String!, $since: DateTimeOrDuration!, $seen: String!, $seenLegacy: String!, $owner: String!) {
  issues(first: 5, filter: { team: { key: { eq: $team } }, or: [{ title: { eqIgnoreCase: $title } }, { title: { eqIgnoreCase: $legacy } }], state: { type: { nin: ["completed", "canceled", "duplicate"] } } }) {
    nodes { id identifier description project { id } comments(first: 250) { nodes { id body } } }
  }
  judged: issues(first: 1, filter: { team: { key: { eq: $team } }, state: { type: { in: ["completed", "canceled", "duplicate"] } }, and: [{ or: [{ title: { eqIgnoreCase: $title } }, { title: { eqIgnoreCase: $legacy } }] }, { or: [{ completedAt: { gt: $since } }, { canceledAt: { gt: $since } }] }], comments: { some: { or: [{ body: { startsWith: $seen } }, { body: { startsWith: $seenLegacy } }] } } }) {
    nodes { identifier }
  }
  teams(filter: { key: { eq: $team } }) { nodes { id } }
  issueLabels(first: 20, filter: { name: { eq: "${TYPE_LABEL}" }, or: [{ team: { key: { eq: $team } } }, { team: { null: true } }] }) { nodes { id name } }
  users(filter: { name: { eq: $owner } }) { nodes { id } }
  workflowStates(filter: { team: { key: { eq: $team } }, name: { eq: "Todo" } }) { nodes { id } }
}`;
/** How long after closing a ticket still counts as having judged its conversations; Duplicate sets canceledAt. */
const JUDGED_WINDOW = "-P30D";
const CREATE = `mutation CapabilityGapCreate($input: IssueCreateInput!) {
  issueCreate(input: $input) { issue { id identifier ${SAVED_FIELDS} } }
}`;
const COUNT = `mutation CapabilityGapCount($id: String!, $description: String!) {
  issueUpdate(id: $id, input: { description: $description }) { success }
}`;
const UPDATE_COMMENT = `mutation CapabilityGapDetails($id: String!, $body: String!) {
  commentUpdate(id: $id, input: { body: $body }) { success }
}`;
// attachmentCreate, because Linear refuses attachmentLinkURL for a URL the
// issue already has, and updates the existing attachment on attachmentCreate.
const LINK = `mutation CapabilityGapLink($input: AttachmentCreateInput!) {
  attachmentCreate(input: $input) { success }
}`;
const FILL = `mutation CapabilityGapFill($id: String!, $input: IssueUpdateInput!) {
  issueUpdate(id: $id, input: $input) { success }
}`;

interface Found {
  issueLabels: { nodes: { id: string; name: string }[] };
  issues: {
    nodes: {
      comments: { nodes: { body: string; id: string }[] };
      description: string | null;
      id: string;
      identifier: string;
      project?: { id: string } | null;
    }[];
  };
  judged: { nodes: { identifier: string }[] };
  teams: { nodes: { id: string }[] };
  users: { nodes: { id: string }[] };
  workflowStates: { nodes: { id: string }[] };
}

const occurrences = (comments: readonly { body: string }[]) =>
  comments.filter(({ body }) =>
    [OCCURRENCE, TICKET_OCCURRENCE, LEGACY_OCCURRENCE].some((prefix) =>
      body.startsWith(prefix)
    )
  ).length;

export type GapFiling =
  | { identifier: string; outcome: "counted" | "filed" | "judged" | "seen" }
  | { outcome: "failed"; reason: string };

/**
 * A new gap ticket with every field the guide asks for, or a failure naming
 * what Linear could not find. What Linear saved is read back and a dropped
 * field logged, since the ticket still takes its conversation.
 */
async function createGapTicket(
  gap: CapabilityGap,
  seen: GapSeen,
  title: string,
  found: Found,
  teamKey: string,
  { request, signal }: { request: typeof linearAppRequest; signal: AbortSignal }
): Promise<
  | { issue: { id: string; identifier: string }; missing: FieldFix | null }
  | GapFiling
> {
  const teamId = found.teams.nodes[0]?.id;
  const assigneeId = found.users.nodes[0]?.id;
  const stateId = found.workflowStates.nodes[0]?.id;
  const typeLabel = found.issueLabels.nodes.find(
    ({ name }) => name === TYPE_LABEL
  )?.id;
  if (!(teamId && assigneeId && stateId && typeLabel)) {
    return {
      outcome: "failed" as const,
      reason: `Linear has no ${teamKey} team, ${TYPE_LABEL} label, Todo state or ${SUPPORT_OWNER}.`,
    };
  }
  const fields: IssueFields = {
    assigneeId,
    labelIds: [typeLabel],
    priority: GAP_PRIORITY,
    projectId: WIDGET_FEEDBACK_PROJECT_ID,
    stateId,
  };
  const created = await request<{
    issueCreate: {
      issue: ({ id: string; identifier: string } & SavedFields) | null;
    };
  }>(
    "CapabilityGapCreate",
    CREATE,
    {
      input: { ...fields, description: gapDescription(gap), teamId, title },
    },
    signal
  );
  const { issue } = created.issueCreate;
  if (!issue) {
    return {
      outcome: "failed" as const,
      reason: "Linear did not confirm the ticket.",
    };
  }
  // Read back as the guide asks: a field Linear dropped is written again. A
  // failed repair is reported; the ticket still takes its conversation, so
  // the next conversation finds it by its title.
  const fix = fieldsToFix(fields, issue);
  const missing =
    fix &&
    stillWrong(
      fields,
      fix,
      await request<FixResult>(
        "CapabilityGapFields",
        FIX_FIELDS,
        { id: issue.id, input: fix },
        signal
      )
    );
  if (missing) {
    logOpsEvent("widget.capability_gap", {
      ...("ticket" in seen
        ? { ticket: seen.ticket }
        : { conversationId: seen.conversationId }),
      issue: issue.identifier,
      outcome: "fields_missing",
      runId: seen.runId,
      tool: gap.area,
    });
  }
  return { issue, missing };
}

/**
 * A new ticket's outcome. One Linear saved without a required field keeps
 * its conversation, so the next conversation finds it, and
 * the run reports the filing failed, naming the fields still wrong.
 */
const filedOutcome = (
  identifier: string,
  missing: FieldFix | null
): GapFiling =>
  missing
    ? {
        outcome: "failed",
        reason: `${identifier} was saved without its ${fieldNames(missing)}.`,
      }
    : { identifier, outcome: "filed" };

/**
 * Files the gap's ticket or counts this conversation on the open one. Each
 * conversation is one comment under a fixed id per ticket and conversation,
 * so it is counted once however often it hits the gap, and the count is
 * read back from those comments. A conversation already on a ticket with
 * this title that closed in the last 30 days has been judged: nothing is
 * written. No kind label is added: Fixy's daily triage finds gap tickets by
 * their `## Capability gap` section, and the `fixy` label is never added
 * here. Every write is checked and every call reconciles the open ticket, so
 * a retry repairs a count or project an earlier failure left behind.
 */
export async function fileCapabilityGap(
  gap: CapabilityGap,
  seen: GapSeen,
  signal: AbortSignal,
  request: typeof linearAppRequest = linearAppRequest,
  teamKey = "ENG"
): Promise<GapFiling> {
  const title = gapTitle(gap);
  const found = await request<Found>(
    "CapabilityGapFind",
    FIND,
    {
      legacy: legacyGapTitle(gap),
      owner: SUPPORT_OWNER,
      seen: `${seenAs(seen)}.`,
      seenLegacy: legacySeenAs(seen),
      since: JUDGED_WINDOW,
      team: teamKey,
      title,
    },
    signal
  );
  const [judged] = found.judged.nodes;
  if (judged) {
    return { identifier: judged.identifier, outcome: "judged" };
  }
  const write = async (name: string, query: string, variables: object) => {
    const result = await request<Record<string, { success: boolean }>>(
      name,
      query,
      variables as Parameters<typeof request>[2],
      signal
    );
    if (!Object.values(result)[0]?.success) {
      throw new Error(`Linear did not confirm ${name}.`);
    }
  };
  const commentId = (issueId: string) =>
    commentIdFor(`capability-gap:${issueId}:${seenId(seen)}`);
  const record = (issueId: string) =>
    commentOnce(
      issueId,
      occurrenceBody(gap, seen),
      commentId(issueId),
      signal,
      request
    );
  // Last, so a refused link leaves the count and project written; every call
  // repeats it, so a retry repairs it.
  const link = async (issueId: string) => {
    if (!("ticket" in seen)) {
      await write("CapabilityGapLink", LINK, {
        input: {
          issueId,
          title: GAP_CHAT_TITLE,
          url: gapChatUrl(seen.conversationId),
        },
      });
    }
  };
  const [open] = found.issues.nodes;
  if (open) {
    const added = await record(open.id);
    // A later run in the same conversation adds what its reply couldn't check
    // to that conversation's one comment (ENG-20478).
    const mine = added
      ? undefined
      : open.comments.nodes.find(({ id }) => id === commentId(open.id));
    const merged = mine && withDetails(mine.body, gap.details);
    if (mine && merged) {
      await write("CapabilityGapDetails", UPDATE_COMMENT, {
        body: merged,
        id: mine.id,
      });
    }
    const count = occurrences(open.comments.nodes) + Number(added);
    const description = open.description ?? "";
    // A how-to ticket waits for three closed tickets (ENG-23845); a gap from
    // a conversation with the same title makes it a gap to judge now.
    const promoted =
      gap.source !== "triage" && description.includes(TRIAGE_FOUND_BY)
        ? gapDescription(gap)
        : description;
    const counted = countedDescription(promoted, count);
    if (counted !== description) {
      await write("CapabilityGapCount", COUNT, {
        description: counted,
        id: open.id,
      });
    }
    // A ticket filed before ENG-23747 has no project: the next conversation
    // that reaches it puts it in the gap project.
    if (!open.project) {
      await write("CapabilityGapFill", FILL, {
        id: open.id,
        input: { projectId: WIDGET_FEEDBACK_PROJECT_ID },
      });
    }
    await link(open.id);
    return { identifier: open.identifier, outcome: added ? "counted" : "seen" };
  }
  const created = await createGapTicket(gap, seen, title, found, teamKey, {
    request,
    signal,
  });
  if (!("issue" in created)) {
    return created;
  }
  const { issue, missing } = created;
  await record(issue.id);
  await link(issue.id);
  return filedOutcome(issue.identifier, missing);
}

const GAPS_MS = 60_000;

/**
 * Files every gap a run recorded, one after another. It starts beside the
 * run's finish and the finish awaits it only after the reply is saved, so it
 * never delays the customer; a failure is logged and never reaches them. A
 * run in an internal workspace files nothing and logs each gap skipped.
 */
export async function fileRunGaps(
  gaps: readonly CapabilityGap[],
  seen: GapOccurrence,
  signal: AbortSignal = AbortSignal.timeout(GAPS_MS),
  file: typeof fileCapabilityGap = fileCapabilityGap
): Promise<void> {
  const internal = INTERNAL_ORGS.has(seen.organizationId.toLowerCase());
  for (const gap of distinctGaps(gaps)) {
    if (internal) {
      logOpsEvent("widget.capability_gap", {
        conversationId: seen.conversationId,
        outcome: "skipped_internal",
        runId: seen.runId,
        tool: gap.area,
      });
      continue;
    }
    // biome-ignore lint/performance/noAwaitInLoops: one ticket per key, filed in order.
    const filed = await file(gap, seen, signal).catch(
      (error): GapFiling => ({
        outcome: "failed",
        reason: error instanceof Error ? error.name : "error",
      })
    );
    logOpsEvent("widget.capability_gap", {
      conversationId: seen.conversationId,
      outcome: filed.outcome,
      runId: seen.runId,
      tool: gap.area,
      ...(filed.outcome === "failed"
        ? { code: filed.reason }
        : { issue: filed.identifier }),
    });
  }
}
