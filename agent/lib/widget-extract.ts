import { generateObject } from "ai";
import { z } from "zod";
import { fastCallOptions, modelFor, resolveModel } from "./models.js";
import { logOpsEvent } from "./ops-log.js";
import { GAP_AREAS } from "./widget-capability-gaps.js";
import { untilAborted, within } from "./widget-deadline.js";
import { parseFindings, type WidgetFindings } from "./widget-findings.js";
import type { WidgetContext } from "./widget-scope.js";

const TICKET_ID = /^ENG-\d+$/;

/**
 * A deliberately lenient shape for the extraction model. The strict
 * findingsSchema (nested strictObjects, every field required) is hard for a
 * small model to satisfy through generateObject; asking for this loose shape
 * and normalizing it ourselves is far more reliable. The gate re-validates
 * everything downstream, so leniency here costs no safety.
 */
const extractionSchema = z.object({
  confidence: z.enum(["low", "medium", "high"]).optional(),
  facts: z
    .array(
      z.object({
        claim: z.string(),
        entityIds: z.array(z.string()).optional(),
        evidenceRef: z.string().optional(),
        evidenceTool: z.string().optional(),
      })
    )
    .optional(),
  needsHuman: z.boolean().optional(),
  needsWrite: z.string().optional(),
  recommendation: z.string().optional(),
  report: z.string().optional(),
  ticketId: z.string().optional(),
  ticketUrl: z.string().optional(),
  unchecked: z
    .array(
      z.object({
        area: z.string(),
        fact: z.string(),
        kind: z.string().optional(),
        needed: z.boolean().optional(),
        reason: z.string().optional(),
      })
    )
    .optional(),
});
type LenientFindings = z.infer<typeof extractionSchema>;
type LenientFinding = NonNullable<LenientFindings["facts"]>[number];

// In the order the model checks them. Items with a dropped reason are not a gap on our side: told only
// to leave them out, the model still listed them in 3 or 4 of 10 runs of a replayed case (ENG-21513).
// "tool" drops only a tool item, keeping a Help Centre gap whose reply also asked the customer; "any" drops either kind.
// not_said drops only a docs item: on a tool item the model also picked it for a check the write-up plainly said it couldn't make (ENG-22717).
const UNCHECKED_REASONS = [
  {
    id: "read_failed",
    means:
      "the investigator wrote that a read it ran failed, timed out or came back unavailable; never a bare not-checked line with no failed read behind it",
  },
  {
    drop: "docs",
    id: "not_said",
    means:
      "the investigator never wrote that it could not check, verify or see it: it answered it, from our data or from what the Help Centre says, or never raised it",
  },
  {
    drop: "any",
    id: "not_needed",
    means:
      "the reply answers what the customer asked without it, or nothing the customer asked depends on it, such as a side check the investigator chose to make",
  },
  {
    drop: "tool",
    id: "asked_customer",
    means:
      "only the customer has it and the investigator asked them to tell, paste, send or show it; when our own records or the Help Centre should hold it too, use no_read or docs_missing instead",
  },
  {
    drop: "tool",
    id: "customer_only",
    means:
      "only the customer can know it, such as what their screen shows or what an email they received says",
  },
  {
    drop: "tool",
    id: "future",
    means:
      "it will only be known once it happens; a record that should exist today is no_read",
  },
  {
    drop: "tool",
    id: "waiting_on_customer",
    means:
      "it could not run yet because of something the customer still has to do",
  },
  {
    drop: "tool",
    id: "person_decides",
    means: "a decision still with a person",
  },
  {
    drop: "tool",
    id: "platform_error_text",
    means:
      "the sending platform's own error text for an inbox whose saved reason is already known (such as a sending platform error), which Acquisity withholds on purpose; never an inbox whose saved reason is unknown or missing, and nothing outside inboxes",
  },
  {
    id: "docs_missing",
    means: "the investigator said the Help Centre does not explain it",
  },
  {
    id: "no_read",
    means: "our data should hold it but there was no way to read it",
  },
] as const;
// "Whether something will happen" is an outcome nobody can read yet ("when a credit will renew" is a
// stored date, so only "whether" counts); with the reasons alone, 2 of 60 replays still filed
// "whether domain renewals will go through" (ENG-21513). A needed read that failed is always kept.
const FUTURE_FACT = /\bwhether\b.*\b(will|going to)\b/iu;
// platform_error_text only drops when the write-up gave the inbox's saved reason: the model also picked it for an
// inbox whose saved reason is unknown in 18 of 20 runs, which is a real gap (ENG-24296). Write-ups also hyphenate it (ENG-24695).
const SAVED_PLATFORM_ERROR = /\bsending[ -]platform (error|refused|reported)/iu;
// With that saved reason given, an inboxes fact asking for more than it is the same withheld text whatever reason the model gives it:
// the screen-recording replay of ENG-24695 tagged it no_read in 1 of 200 probes (ENG-24861). Only "beyond" a reason or error, or a fact
// ending "beyond what is recorded", counts, so history beyond a recorded window still files, and so does a bare "why reconnect is
// unavailable", which may be another inbox in the same write-up whose reason was never recorded.
const BEYOND_SAVED_REASON =
  /\bbeyond\b.*\b(reasons?|errors?|messages?|text|status)\b|\bbeyond what (is|was) (recorded|saved)$/iu;
// What sits inside a customer's mailboxes (spam or junk folders, messages the sending platform hasn't synced) is never read
// by Acquisity, so a tool fact naming it files nothing, even tagged read_failed (1 of 10 replays); one naming a failed event or read is a real gap.
// Matched in code, because adding it to the prompt made the model over-list other items in four replays (ENG-24363).
const MAILBOX_CONTENTS =
  /\bmailbox.*\b(spam|junk|folders?|unsynced|filtered|inside|contents|been synced)\b|\b(spam|junk|folders?|unsynced|filtered|inside|contents|been synced)\b.*\bmailbox/iu;
const FAILED_RECORD = /\b(events?|fail(ed|s|ure)?|read)\b/iu;
const mailboxContents = (fact: string) =>
  MAILBOX_CONTENTS.test(fact) && !FAILED_RECORD.test(fact);
// The prompt already says a docs item is never the workspace's own text, yet a replay still filed "knowledge base text" or "where the
// wording in the first email came from" as docs_missing in 8 of 40 runs, and more prompt wording moves other cases (ENG-24819).
// Only a fact that is just a label for that text, asks where or why its wording came from, or what its copy says, matches: anything more
// about it stays a gap. The calendar replay also worded it "why … appeared" or "what … copy say" in 6 of 220 runs (ENG-24879). A tool item
// with the same fact still files: no widget read returns a campaign's email copy, so a needed one is a real gap.
const TEXT_LABEL =
  "(the |its |their )?((campaign|campaign's|workspace's|ai sdr's|first|outreach) )?(knowledge base|emails?|messages?) (text|copy|wording)";
const WORKSPACE_TEXT_NAME = new RegExp(
  `^${TEXT_LABEL}( and ${TEXT_LABEL})?$`,
  "iu"
);
const WORDING_SOURCE =
  /\bwhere\b.*\b(wording|copy|text)\b.*\bcame from\b|\bwhy\b.*\bwording\b.*\b(came from|appeared|was used)\b|\bwhat\b.*\b(knowledge base text|email copy)\b.*\bsays?$/iu;
// Which cause is behind a result, or whether one thing caused another, is a judgement the investigator weighs from what it read,
// never a fact any record holds; the triage dismissed two such tickets (ENG-24701, ENG-24972). Matched in code, not the prompt,
// because prompt lines moved other replays (ENG-24363). "Led to", "resulted in" and a bare "is behind" also word stored relations
// (a refund, a proxy, a schedule), so they count only after "which of". A fact asking whether a cause or reason was recorded, or
// is in a log, still files. A docs item asks how the product works ("whether pausing a campaign causes its leads to be removed",
// "whether a disconnect is caused by a password change"), so it drops only when it weighs this result's cause: "whether the cause",
// "caused" with no "by", "which of … is behind" (or led to, resulted in) or "which … explains". The ENG-24990 replay tagged its judgement docs in 1 of 20 runs (ENG-25014).
const CAUSE_JUDGEMENT =
  /\b(whether|which)\b.*\b(caus(e|es|ed|ing)|contributed to)\b|\bwhich\b.*\bexplains?\b|\bwhich of\b.*\b((is|was) behind|led to|resulted in)\b/iu;
const RECORDED_CAUSE =
  /\b(causes?|reasons?)\b.*\b(recorded|saved|logged|stored|in the [a-z ]*log)\b|\b(recorded|saved|logged|stored) (causes?|reasons?)\b/iu;
const WEIGHED_CAUSE =
  /\bwhether the cause\b|\bcaused\b(?! by)|\bwhich of\b.*\b((is|was) behind|led to|resulted in)\b|\bwhich\b.*\bexplains?\b/iu;
// "What caused" also words causes our data holds ("what caused the suspension", "what caused the reply to fail"), so without
// "whether" or "which" a cause question drops only when the whole fact asks what caused, or why, a deliverability result no record
// explains: spam or junk placement, replies, reply or open rates. Anything more ("… according to the log", "… to fail") still files,
// and so do bounces, whose reason can be recorded. The ENG-24990 replay kept "what caused the email spam placement" in 1 of 200
// runs and "why the spam placement is occurring" in 1 of 30 (ENG-25022).
const DELIVERABILITY_CAUSE =
  /^(what (caused|is causing|was causing|led to)|why) (the |its |their |this )?((drop|fall|decline) in (the )?)?((low|poor) )?((test |seed )?emails?'? )?(spam( or junk)? placement|junk placement|placement in (spam|junk)|reply rates?|replies|open rates?)( (is|was|are|were) (occurring|happening|(so )?low))?$/iu;
const causeJudgement = (fact: string) =>
  CAUSE_JUDGEMENT.test(fact) && !RECORDED_CAUSE.test(fact);
const workspaceText = (fact: string) =>
  WORKSPACE_TEXT_NAME.test(fact) || WORDING_SOURCE.test(fact);
const noRecordHolds = (kind: string, fact: string) =>
  kind === "tool"
    ? mailboxContents(fact) ||
      causeJudgement(fact) ||
      DELIVERABILITY_CAUSE.test(fact)
    : workspaceText(fact) ||
      (causeJudgement(fact) && WEIGHED_CAUSE.test(fact)) ||
      DELIVERABILITY_CAUSE.test(fact);
const droppedFor = (kinds: string[]) =>
  new Set<string>(
    UNCHECKED_REASONS.filter((r) => "drop" in r && kinds.includes(r.drop)).map(
      (r) => r.id
    )
  );
const DROPPED_DOCS = droppedFor(["any", "docs"]);
const DROPPED_TOOL = droppedFor(["any", "tool"]);

// The model copied the example below as a gap on a reply about a partial domain, where nothing was suspended, in 3 of about 280
// replays (ENG-25014). Swapping the example for another made the model echo that one on other replays, so the prompt keeps it and a
// copy drops unless the write-up itself mentions a suspension.
const PROMPT_EXAMPLE_FACT = "why a managed domain is suspended";
const SUSPENSION = /\bsuspen/iu;

export const EXTRACT_PROMPT = `You convert an internal support investigator's free-form findings into a structured object. You receive the customer's question and the investigator's written findings. Keep each fact to one independently useful finding. When the investigator lists records one by one, keep each record as its own fact with its date and amount, never folded into a total or a date range, and keep every amount with the date the investigator gave that record. Write every claim in plain words a customer would use, never as a tool's field names, booleans or codes: write "not connected" for connected:false, "none of the 3 sending accounts are healthy" for healthyCount 0 of 3, and "no reason for not sending was recorded" for notSendingReason null. Do not bundle a customer-facing diagnosis with ancillary provider hostnames or identifiers: for example, keep observed versus recommended DNS addresses and their mismatch in a separate fact from nameserver hostnames, so filtering a provider reference cannot remove the diagnosis. For each concrete finding, produce a fact with: claim (the finding), evidenceTool (the tool or record it came from, if named), evidenceRef (any reference/id string it cited), and entityIds (identifiers it named). Also produce: recommendation (what to do), confidence (low, medium or high), needsHuman (true only when the customer explicitly asked to talk to a person, or the investigator concluded it cannot give any useful answer at all, e.g. no usable findings; a billing dispute, a refund request, an order with unconfirmed payment or incomplete delivery, and a documented step the customer already tried that failed are filed as a ticket, not handed to a person, so needsHuman stays false for them, every fact is kept and the unresolved questions go in recommendation; do NOT set it merely because one detail could not be verified while the main question was still answered; when the customer already tried the documented step and it failed, for example their recent reconnect attempts all failed, the recommendation states what failed and never tells them to repeat that step or wait it out), needsWrite (a change that was needed but could not be made), ticketId/ticketUrl only if the investigator says it created an ENG-#### ticket during this investigation (never for an existing or related ticket it merely mentions), and report (the investigator's plain-English summary for a teammate, kept to one or two short sentences and 40 words at most; shorten it if the investigator ran long, and never make it more certain than the facts: what the facts leave unconfirmed stays unconfirmed, never paid, unpaid, working or lost). Always include, as its own fact, anything the investigator said it could not check or verify, because the customer must be told what remains uncertain; word it as what remains unknown about the customer's workspace, using only what the investigator said, never as the internal source (a run trace, a log, a telemetry feed, step detail) that could not be read. A tool status of ok or normal means the read worked, never that the thing is healthy, and nothing recorded is never "no action is needed": when the investigator wrote that no action is needed or nothing needs changing while also saying something could not be checked, leave that phrase out of recommendation and report and keep what was and was not recorded. Copy faithfully; never invent a fact, id, reference, link or ticket the investigator did not state. Also list in unchecked each thing the investigator said it could not check, verify or see because of something on our side (a read that failed, timed out or was unavailable, something our data should hold that it had no way to read, or a product question the Help Centre does not explain), except a refusal by design (another workspace, card details, internal tickets, a feature that is off for the workspace, or why the sending platform refused an inbox's emails or put it in error beyond a saved reason other than unknown, since Acquisity withholds the platform's own error text on purpose): area is the product area it belongs to (${GAP_AREAS.join(", ")}; other when none fits: inboxes covers sending inboxes and their domains, DNS, warmup and sending health; website covers sites, funnels and their custom domains; orders covers inbox and domain orders; billing covers charges, credits and refunds), fact is the missing fact in general terms, the same for any customer, in lower case, with no names, emails, domains, ids, numbers, dates or quotes from this workspace, under 160 characters (for example "${PROMPT_EXAMPLE_FACT}"), needed is false when the reply answers what the customer asked without it or nothing the customer asked depends on it (a side check the investigator chose to make, or a latest message that only gives Support what it asked for and asks nothing itself, or whether something the customer's own messages already say happened or was done, such as a notice they pasted saying items were removed), otherwise true, kind is docs only when the Help Centre does not explain a question about how the product works, never for the workspace's own content (its knowledge base, rules, email copy or settings), otherwise tool, and reason is the first of these that fits it: ${UNCHECKED_REASONS.map(({ id, means }) => `${id} (${means})`).join(", ")}. List an item only when the investigator itself wrote that it could not check it; something the write-up never mentions as unchecked is not an item, and one it lists under not checked that the answer never needed has needed false. Before listing an item, ask whether a read of our data or the Help Centre could have answered it at the time; if only the customer could answer it or act on it first, leave it out. Never list in unchecked a question the investigator asked the customer or something it asked them to tell us (which site, contact, domain or campaign they mean, which of the matches in a cut-off list, what a page, screen or section of the app shows them, since we read their data and never their screen, or what an email or message they received says), something only the customer can know (what they clicked, saw or meant, whether two things they saw are linked, how their outside providers are set up), whether something will happen later or what a number will be at a future date (such as a renewal going through, or performance numbers at year end), which no data can know until it happens, a check that could not run yet only because of something the customer still has to do (such as HTTPS on a domain with no public records yet, or a site that was never published), a decision still with a person (such as whether a refund will be approved), or anything the investigator did not itself say it could not check; a read that failed or timed out, a source reported as unavailable, and a product question the Help Centre does not explain (kind docs) are still listed when the answer needed them, even when the investigator also asked the customer to send what it could not read. If the investigator only asked the customer a clarifying question, or simply replied to a message that needed nothing looked up, that is a normal reply and not a failure: return an empty facts array, needsHuman false, and put what it said to the customer into recommendation and report. If instead the investigator could not produce any useful answer, return an empty facts array, needsHuman true, and put whatever was said into recommendation and report.`;

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.slice(0, max) : "";

const strArr = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === "string" && x.length > 0)
        .map((x) => x.slice(0, maxLen))
        .slice(0, maxItems)
    : [];

const WHITESPACE = /\s+/gu;
const uncheckedArea = z.enum(GAP_AREAS).catch("other");
const uncheckedKind = z.enum(["docs", "tool"]).catch("tool");

// The extraction pass marked a fact the customer's own messages already settle (a pasted notice saying we took the
// suspended inboxes out of their campaigns) as needed in about 1 of 8 replays, though its prompt already says not to (ENG-24849).
// A second small call asks only that question of each kept tool fact other than a failed read, which always files.
// It fails open: a failed call, or an answer of the wrong length, keeps every fact, so a slip files.
async function settledByCustomer<
  T extends { fact: string; kind: string; reason: string },
>(
  items: T[],
  input: ExtractInput,
  alreadySaid: ExtractDeps["alreadySaid"]
): Promise<Set<T>> {
  const asked = items.filter(
    (item) => item.kind === "tool" && item.reason !== "read_failed"
  );
  if (
    !(alreadySaid && asked.length) ||
    (input.roomMs?.() ?? Number.POSITIVE_INFINITY) < ALREADY_SAID_ROOM_MS
  ) {
    return new Set();
  }
  try {
    const said = await alreadySaid({
      facts: asked.map((item) => item.fact),
      investigatorText: input.investigatorText,
      question: input.question,
      signal: input.signal,
    });
    if (said.length !== asked.length) {
      throw new Error(`answered ${said.length} of ${asked.length} facts`);
    }
    return new Set(asked.filter((_, i) => said[i]));
  } catch (error) {
    logOpsEvent(
      "widget.extract.already_said_failed",
      {
        conversationId: input.scope.conversationId,
        message:
          error instanceof Error ? error.message.slice(0, 300) : "unknown",
        outcome: "error",
      },
      console.warn
    );
    return new Set();
  }
}

/** Each unchecked fact the answer needed that the extractor did not put on the customer, the future or a person, and every such Help Centre gap; replyGaps decides what may be filed. */
async function uncheckedFacts(
  raw: LenientFindings["unchecked"],
  input: ExtractInput,
  askInView: boolean,
  alreadySaid: ExtractDeps["alreadySaid"]
): Promise<Pick<WidgetFindings, "unchecked">> {
  const savedPlatformError = SAVED_PLATFORM_ERROR.test(input.investigatorText);
  const unchecked = (raw ?? [])
    .map((item) => ({
      area: uncheckedArea.parse(item.area),
      fact: item.fact.replace(WHITESPACE, " ").trim().slice(0, 160),
      kind: uncheckedKind.parse(item.kind),
      needed: item.needed !== false,
      reason: item.reason?.trim().toLowerCase() ?? "",
    }))
    .filter(({ area, fact, kind, needed, reason }) => {
      // The flag and the not_needed reason ask the same thing on purpose: each alone missed a replayed case (ENG-22717).
      // A Help Centre gap the investigator named keeps filing when the flag alone says unneeded: it dropped a real one in 4 of 100 runs.
      const helpCentreGap = kind === "docs" && reason === "docs_missing";
      if (!(needed || helpCentreGap)) {
        return false;
      }
      // With no ask in view nothing the customer asked can depend on an item, as the needed rule says; asked per item, the
      // model still marked a replayed case's items needed in 4 of 20 runs (ENG-24817). A needed failed read still files.
      if (!(askInView || reason === "read_failed" || helpCentreGap)) {
        return false;
      }
      if (
        noRecordHolds(kind, fact) ||
        (fact.toLowerCase() === PROMPT_EXAMPLE_FACT &&
          !SUSPENSION.test(input.investigatorText))
      ) {
        return false;
      }
      if (
        reason === "read_failed" ||
        (reason === "platform_error_text" && !savedPlatformError)
      ) {
        return true;
      }
      if (kind === "docs") {
        return !DROPPED_DOCS.has(reason);
      }
      return !(
        DROPPED_TOOL.has(reason) ||
        FUTURE_FACT.test(fact) ||
        (savedPlatformError &&
          area === "inboxes" &&
          BEYOND_SAVED_REASON.test(fact))
      );
    })
    .filter((item) => item.fact.length >= 3)
    .slice(0, 10);
  const settled = await settledByCustomer(unchecked, input, alreadySaid);
  const kept = unchecked
    .filter((item) => !settled.has(item))
    .map(({ needed: _needed, reason: _reason, ...item }) => item);
  return kept.length ? { unchecked: kept } : {};
}

/** Build the strict WidgetFindings from the lenient model output, filling required fields. */
async function normalize(
  raw: LenientFindings,
  input: ExtractInput,
  askInView: boolean,
  alreadySaid: ExtractDeps["alreadySaid"]
): Promise<WidgetFindings | null> {
  const { question } = input;
  const facts = (Array.isArray(raw.facts) ? raw.facts : [])
    .map((f: LenientFinding) => ({
      claim: str(f.claim, 2000),
      entityIds: strArr(f.entityIds, 50, 200),
      evidence: {
        ref: str(f.evidenceRef, 500),
        tool: str(f.evidenceTool, 200) || "investigation",
      },
    }))
    .filter((f) => f.claim.length > 0)
    .slice(0, 50);

  const modelRec = str(raw.recommendation, 4000);
  const modelReport = str(raw.report, 1000);
  // Nothing usable — let the caller hand the raw investigator prose to a human
  // instead of a hollow default-filled note.
  if (facts.length === 0 && !modelRec && !modelReport) {
    return null;
  }
  const recommendation =
    modelRec ||
    modelReport ||
    "The investigator did not record a recommendation.";
  const report =
    modelReport ||
    str(raw.recommendation, 1000) ||
    `No summary was produced for: ${question}`.slice(0, 1000);
  const confidence =
    raw.confidence === "medium" || raw.confidence === "high"
      ? raw.confidence
      : "low";
  // A handoff is an explicit conclusion, never a fallback. Having no facts is
  // normal when the investigator asked a clarifying question or just replied, so
  // it no longer forces a human; the gate still hands off when the investigator
  // did ask for one and there is nothing to tell the customer.
  const needsHuman = raw.needsHuman === true;

  const candidate: WidgetFindings = {
    confidence,
    facts,
    needsHuman,
    recommendation,
    report,
    ...(str(raw.needsWrite, 2000)
      ? { needsWrite: str(raw.needsWrite, 2000) }
      : {}),
    ...(typeof raw.ticketId === "string" &&
    TICKET_ID.test(raw.ticketId) &&
    typeof raw.ticketUrl === "string"
      ? { ticket: { id: raw.ticketId, url: raw.ticketUrl.slice(0, 500) } }
      : {}),
    ...(await uncheckedFacts(raw.unchecked, input, askInView, alreadySaid)),
  };
  return parseFindings(candidate);
}

export interface ExtractInput {
  investigatorText: string;
  question: string;
  /** Time left before the run's finish cutoff, when the caller has one. */
  roomMs?: () => number;
  scope: WidgetContext;
  /** The run's remaining finish deadline, when the caller has one. */
  signal?: AbortSignal;
}
type AlreadySaidInput = Omit<ExtractInput, "roomMs" | "scope"> & {
  facts: string[];
};
export interface ExtractDeps {
  /** For each fact, whether the customer's own messages already settle it. None, a throw or an answer of the wrong length keeps every fact. */
  alreadySaid?: (input: AlreadySaidInput) => Promise<boolean[]>;
  /** Whether any customer message in view says what they want help with; left out, one always does. */
  askInView?: (input: ExtractInput) => Promise<boolean>;
  generate: (input: ExtractInput) => Promise<unknown>;
}

/** Part of the finish budget in widget-egress: a stall hands the write-up to a person instead of holding the reply. */
const EXTRACT_TIMEOUT_MS = 25_000;

// Its own call because asked inside the extraction, as the needed rule or a schema field, the model's answer drifted
// between batches (a replayed case at 6 to 10 of 10), and the same sentence in EXTRACT_PROMPT cut an unrelated replay
// from 26 to 17 of 30. Alone, with the write-up, on the kbChat slot it said no only for that replay: 30 of 30 there in
// two batches, 0 of 390 runs of 28 other turns, including a customer naming the domain or charge Support asked about.
// On the kb slot it said no for the named domain in 9 and 11 of 30 runs of later batches (ENG-24817).
const ASK_IN_VIEW_PROMPT =
  "You read a support chat and the support investigator's findings for its latest turn. Answer one question: do the customer's messages in view say what they want help with? Answer askInView false only when every customer message in view just answers Support's own questions, asks why Support needs something, or is a bare \"why\" with nothing in view it refers to, so neither you nor the investigator can tell what problem they want solved. Answer true whenever any customer message in view asks a question, reports a problem or asks for something, even when the latest message only answers a question Support asked about it.";
const askInViewSchema = z.object({ askInView: z.boolean() });
// The rendered conversation's earlier-turns block (renderConversation in widget-router.ts); without it the customer's own message is in view.
const EARLIER_TURNS = "\nEARLIER TURNS (";

/** Also in the finish budget, and only run when a tool fact survives: it answered in 0.7 to 1.6s in 15 calls, and a stall keeps every fact. */
const ALREADY_SAID_TIMEOUT_MS = 5000;
/** Skipped with less left before the finish cutoff, so the gate's review and the 25s composer after it keep their time. */
const ALREADY_SAID_ROOM_MS = 45_000;

// Two answers, never one: asked only "already said?", the model also said yes for a customer who pasted the notice and wrote
// that a campaign still lists the inbox (14 of 20 calls); split into said and doubted, it kept that fact and dropped ENG-23867's in 20 of 20.
// Without the dispute example under doubted it still dropped the eval's disputed notice in 2 of 40 calls, and 5 of 30 in full runs; with it, 40 of 40 kept.
const ALREADY_SAID_PROMPT = `You get a support conversation (question: the customer's messages and Support's earlier replies), an internal investigator's written findings, and facts: things the investigator said it could not check. Answer two questions for each fact, in order, as one item per fact. said: true only when the customer's own messages, including anything they pasted such as a notice or an email from us, state that this exact thing already happened or was done (for example a pasted notice saying the inboxes were taken out of their campaigns, for a fact asking whether those inboxes are still in a campaign); false for why something happened, something the conversation does not state, or something the customer only says they did themselves. doubted: true when the customer says, or the findings show, that it did not happen, is still there, or does not match what they see or what our records show (for example the customer pasted that notice and wrote that a campaign still lists one of those inboxes); otherwise false. A pasted notice never settles what the customer says is wrong.`;

export const defaultExtractDeps: ExtractDeps = {
  async alreadySaid({ facts, investigatorText, question, signal }) {
    // Started before the model lookup, whose cache can expire during the 25s extraction and wait on a Blob read.
    const abortSignal = within(ALREADY_SAID_TIMEOUT_MS, signal);
    const model = await untilAborted(resolveModel("kb"), abortSignal);
    const { object } = await generateObject({
      abortSignal,
      model: modelFor(model),
      ...fastCallOptions(model),
      prompt: JSON.stringify({ facts, findings: investigatorText, question }),
      schema: z.object({
        items: z.array(z.object({ doubted: z.boolean(), said: z.boolean() })),
      }),
      system: ALREADY_SAID_PROMPT,
    });
    return object.items.map(({ doubted, said }) => said && !doubted);
  },
  async askInView({ investigatorText, question, signal }) {
    const model = await resolveModel("kbChat");
    const { object } = await generateObject({
      abortSignal: within(EXTRACT_TIMEOUT_MS, signal),
      model: modelFor(model),
      ...fastCallOptions(model),
      prompt: JSON.stringify({
        conversation: question,
        findings: investigatorText,
      }),
      schema: askInViewSchema,
      system: ASK_IN_VIEW_PROMPT,
    });
    return object.askInView;
  },
  async generate({ investigatorText, question, scope, signal }) {
    // Reformatting the investigator's prose needs no reasoning, and the gate
    // re-validates everything downstream, so this runs on the fast slot.
    const model = await resolveModel("kb");
    const { object } = await generateObject({
      abortSignal: within(EXTRACT_TIMEOUT_MS, signal),
      model: modelFor(model),
      ...fastCallOptions(model),
      prompt: JSON.stringify({
        findings: investigatorText,
        question,
        workspace: scope.organizationName,
      }),
      schema: extractionSchema,
      system: EXTRACT_PROMPT,
    });
    return object;
  },
};

// The line widget_file_ticket tells the investigator to end its write-up with.
// Read by pattern, never by a model, and only a link whose path names the same
// ticket counts, so a known issue mentioned in passing is never linked.
const FILED_TICKET =
  /^Ticket filed: (ENG-\d+) (https:\/\/linear\.app\/acquisity\/issue\/(ENG-\d+)[^\s]*)\s*$/mu;
export function filedTicket(text: string): { id: string; url: string } | null {
  const match = FILED_TICKET.exec(text);
  return match && match[1] === match[3]
    ? { id: match[1], url: match[2].slice(0, 500) }
    : null;
}

/** A conversation with no earlier turns, or a failed check, counts as an ask in view, so only the existing filters apply. */
async function checkAskInView(
  input: ExtractInput,
  deps: ExtractDeps
): Promise<boolean> {
  if (!(deps.askInView && input.question.includes(EARLIER_TURNS))) {
    return true;
  }
  try {
    return await deps.askInView(input);
  } catch (error) {
    logOpsEvent(
      "widget.extract.ask_check_failed",
      {
        conversationId: input.scope.conversationId,
        message:
          error instanceof Error ? error.message.slice(0, 300) : "unknown",
        outcome: "error",
      },
      console.warn
    );
    return true;
  }
}

/**
 * One small-model pass turns the investigator's prose into validated findings.
 * The investigator no longer emits the strict schema itself, so a normal
 * write-up can never fail the session; this step reformats it and returns null
 * when it cannot, leaving the caller to hand the prose to a human.
 */
export async function extractWidgetFindings(
  input: ExtractInput,
  deps: ExtractDeps = defaultExtractDeps
): Promise<WidgetFindings | null> {
  if (!input.investigatorText.trim()) {
    return null;
  }
  try {
    // The closing ticket line is for the pattern below alone: left in, the model
    // pass can copy its link into a fact, and the gate blocks any linear.app link.
    const stripped = {
      ...input,
      investigatorText: input.investigatorText.replace(FILED_TICKET, "").trim(),
    };
    const [raw, askInView] = await Promise.all([
      deps.generate(stripped) as Promise<LenientFindings>,
      checkAskInView(input, deps),
    ]);
    const extracted = await normalize(
      raw,
      stripped,
      askInView,
      deps.alreadySaid
    );
    // The model pass is asked for the ticket too, but a filed ticket is never left
    // to it: ENG-14067 was filed, the write-up said only "ticket filed", and the
    // customer was told it could not be opened.
    const filed = filedTicket(input.investigatorText);
    const findings =
      extracted && filed ? { ...extracted, ticket: filed } : extracted;
    if (!findings) {
      logOpsEvent(
        "widget.extract.normalize_failed",
        { conversationId: input.scope.conversationId, outcome: "error" },
        console.warn
      );
    }
    return findings;
  } catch (error) {
    logOpsEvent(
      "widget.extract.generate_failed",
      {
        conversationId: input.scope.conversationId,
        message:
          error instanceof Error ? error.message.slice(0, 300) : "unknown",
        outcome: "error",
      },
      console.warn
    );
    return null;
  }
}
