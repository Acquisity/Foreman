import { generateObject, generateText } from "ai";
import { z } from "zod";
import {
  fastCallOptions,
  gatewayRouting,
  modelFor,
  resolveModel,
} from "./models.js";
import { logOpsEvent } from "./ops-log.js";
import { askedAtLine } from "./widget-asked-at.js";
import {
  customerTurn,
  escalatesToFixy,
  PERSON_HERE_RULE,
} from "./widget-escalation.js";
import {
  type IdentifierCandidates,
  type OwnedIdentifiers,
  resolveOwnedIdentifiers,
} from "./widget-evidence.js";
import type { WidgetFindings } from "./widget-findings.js";
import {
  CACHED,
  customerMessages,
  WIDGET_VOICE,
} from "./widget-instructions.js";
import {
  NO_REFUND_OFFER_CORRECTION,
  offersRefund,
  withoutRefundOffers,
} from "./widget-refund-offer.js";
import { judgeBudgetMs, LIMITATION_POLICY } from "./widget-review.js";
import { RECORDING_RULE } from "./widget-router.js";
import type { WidgetContext } from "./widget-scope.js";
import { SUPPORT_GUIDE } from "./widget-support-guide.js";

export type GateDecision = "allow" | "rewrite" | "block";
export interface GateResult {
  decision: GateDecision;
  findings: WidgetFindings;
  message: string | null;
  reason: string;
  /** Milliseconds spent in each gate step, for the finish timing log. */
  timings?: Record<string, number>;
}
export interface GateDeps {
  compose: (input: {
    /** Jev read the conversation as a request to change something on the account. */
    askedForChange?: boolean;
    /** When the customer asked, in their own time zone (askedAt). */
    askedAt: string;
    /** Set on the one recompose after a reply claimed an unfiled ticket. */
    correction?: string;
    /** A customer's turn with escalation on; see PERSON_HERE_RULE. */
    escalates?: true;
    findings: ComposerInput;
    organizationName: string;
    question: string;
    /** The app shows its screen recording button under this reply (the run's `request_recording`). */
    recordingOffered: boolean;
    /** The run's remaining finish deadline, when the caller has one. */
    signal?: AbortSignal;
    /** When that deadline passes (epoch ms), so a timed-out compose can retry in what is left. */
    finishAt?: number;
  }) => Promise<string>;
  judge: (input: {
    findings: WidgetFindings;
    /** The customer-visible parts of the findings, numbered for `remove`. */
    items: RedactableItem[];
    question: string;
    scope: WidgetContext;
    /** The run's remaining finish deadline, when the caller has one. */
    signal?: AbortSignal;
    /** When that deadline passes (epoch ms), so the judge can leave the composer its time. */
    finishAt?: number;
  }) => Promise<{ decision: GateDecision; reason: string; remove?: number[] }>;
  resolve: (
    scope: WidgetContext,
    candidates: IdentifierCandidates,
    signal?: AbortSignal
  ) => Promise<OwnedIdentifiers>;
}

/** The composer never sees evidence references, the CS report, or the internal ticket: only whether one was filed. */
export type ComposerInput = Omit<
  WidgetFindings,
  "facts" | "report" | "ticket"
> & {
  /** `reading` marks the tool's own computed conclusion, which the reply leads with. */
  facts: { claim: string; reading?: true }[];
  featureRequest?: true;
  ticketFiled?: true;
};

/** People who must never be named to a customer. Fill from config when a name leaks. */
const INTERNAL_NAMES: readonly string[] = [];
const INTERNAL_HOSTS = [
  "sentry.io",
  "inngest.com",
  "axiom.co",
  "vercel.com",
  "vercel.app",
  "slack.com",
  "github.com",
  "linear.app",
  "planetscale.com",
  "neon.tech",
  "upstash.com",
  "resend.com",
  "stripe.com",
  "useautumn.com",
  "intercom.com",
];
export const PUBLIC_HOSTS = new Set([
  "acquisity.ai",
  "app.acquisity.ai",
  "help.acquisity.ai",
  "docs.acquisity.ai",
]);
const FOREIGN_PREFIX = "foreign_identifier:";
const INTERNAL_PREFIX = "internal_artifact:";
/** How many foreign identifiers or internal artifacts the gate deletes items for before it gives up and blocks. */
const MAX_REMOVAL_PASSES = 5;
const UUID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_PATTERN = /\bhttps?:\/\/[^\s)>"']+/gi;
const DOMAIN = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi;
/** A url's hostname shaped like a registrable domain, as the ownership check accepts it. */
const TRAILING_DOT = /\.$/u;
const DOMAIN_HOST = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/u;
// A website fix names the file that broke ("calendar.tsx", "next.config.js"). These
// endings are not registrable domains; an ordinary source name must not delete
// the fix from the reply. A common domain followed by a source ending still needs ownership.
const SOURCE_FILE = /\.(?:tsx?|jsx?|mjs|cjs|s?css|json|html?)$/u;
// Only these common TLDs qualify a source-file stem; "next.config" is not a domain.
const SOURCE_STEM_TLD =
  /\.(?:com|net|org|io|ai|co|us|uk|ca|de|app|dev|biz|info|me|zip)$/u;
// Help articles name upload and export formats ("Choose a .CSV file"). None of these
// endings is a top-level domain, but a domain-shaped stem ("other-company.com.pdf")
// still names a domain, so that stem is checked in place of the file name.
const DOCUMENT_FILE = /\.(?:csv|xlsx?|pdf|txt|png|jpe?g|gif|docx?)$/u;
/**
 * The name a file name may hide, so ownership is checked against the real domain
 * ("workspace.com.js.pdf" is workspace.com), or null for a plain code file such as
 * next.config.js.
 */
const fileStem = (match: string): string | null => {
  const document = match.replace(DOCUMENT_FILE, "");
  // Stacked code endings ("other-company.com.json.ts") still hide a domain stem.
  let stem = document;
  while (SOURCE_FILE.test(stem)) {
    stem = stem.replace(SOURCE_FILE, "");
  }
  if (stem === document || SOURCE_STEM_TLD.test(stem)) {
    return stem;
  }
  return document === match ? null : document;
};
const WORKSPACE_PATH = /\/dashboard\/([^/\s?#]+)/g;
const STACK_TRACE = /\n\s+at\s+\S.*:\d+(?::\d+)?\)?/;
const LINEAR_REF = /\bENG-\d+\b/g;
/** Inngest run ids are ULIDs; Vercel, Stripe and Sentry ids carry stable prefixes. */
const OPS_IDS =
  /\b(?:01[0-9A-HJKMNP-TV-Z]{24}|[0-9a-f]{32}|dpl_[A-Za-z0-9]{8,}|(?:cus|sub|in|ch|pi|re|dp|evt|prod|price)_[A-Za-z0-9]{8,})\b/g;

const uniqueLower = (matches: RegExpMatchArray | string[] | null) =>
  Array.from(new Set((matches ?? []).map((value) => value.toLowerCase())));

const OPS_ID_ONLY = new RegExp(`^(?:${OPS_IDS.source})$`);

/** A fact's identifier that is a ticket number and nothing else: the composer never sees it, so it cannot leak from there. */
const TICKET_ID_ONLY = /^ENG-\d+$/u;

// entityIds exist so the ownership check can vouch for them; the composer never
// sees them. An outside-service id (Stripe cus_, a run id) or a ticket number cannot be vouched for
// and cannot leak from here, so it is left out instead of blocking a safe
// answer. The same id inside a claim, the recommendation or the composed reply
// still blocks.
export function customerText(findings: WidgetFindings): string {
  return [
    ...findings.facts.flatMap((fact) => [
      fact.claim,
      ...fact.entityIds.filter(
        (id) => !(OPS_ID_ONLY.test(id.trim()) || TICKET_ID_ONLY.test(id.trim()))
      ),
    ]),
    findings.recommendation,
    findings.needsWrite ?? "",
  ].join("\n");
}

const isInternalHost = (host: string) =>
  INTERNAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));

/**
 * A bare domain is either one of ours (internal, always blocked) or something
 * the ownership check must vouch for, such as the customer's own sending domain.
 * One it cannot vouch for is foreign and blocks, as it always did. Domains that
 * are public, a url's own host, or the domain of an email already in the text are
 * covered by those checks and skipped here. A url's own hostname is not covered
 * by anything else, so one that is neither ours nor public is checked the same
 * way as a bare domain.
 */
function classifyDomains(
  text: string,
  urlHosts: string[],
  emailDomains: Set<string>,
  internal: string[]
): string[] {
  const domains = new Set<string>();
  for (const host of urlHosts) {
    if (
      DOMAIN_HOST.test(host) &&
      !PUBLIC_HOSTS.has(host) &&
      !emailDomains.has(host) &&
      !isInternalHost(host)
    ) {
      domains.add(host);
    }
  }
  // An email's dotted local part ("first.last@") is not a domain; its domain is in emailDomains.
  for (const match of uniqueLower(text.replace(EMAIL, " ").match(DOMAIN))) {
    const domain = fileStem(match);
    if (domain === null) {
      continue;
    }
    if (domain !== match && !DOMAIN_HOST.test(domain)) {
      continue;
    }
    const covered =
      PUBLIC_HOSTS.has(domain) ||
      emailDomains.has(domain) ||
      // Only a url's own host is checked there: a domain elsewhere in a url is not.
      urlHosts.includes(domain);
    if (covered) {
      continue;
    }
    if (isInternalHost(domain)) {
      internal.push(domain);
    } else {
      domains.add(domain);
    }
  }
  return Array.from(domains);
}

/** Everything identifier-shaped in an arbitrary customer-bound string. */
export function scanIdentifiers(
  text: string,
  exemptTicketId?: string
): {
  candidates: IdentifierCandidates;
  internal: string[];
} {
  const internal: string[] = [];
  const urls = text.match(URL_PATTERN) ?? [];
  const slugs = new Set<string>();
  const urlHosts: string[] = [];
  for (const value of urls) {
    const url = URL.parse(value);
    const host = url?.hostname.toLowerCase().replace(TRAILING_DOT, "") ?? "";
    urlHosts.push(host);
    if (isInternalHost(host)) {
      internal.push(value);
    }
    for (const match of value.matchAll(WORKSPACE_PATH)) {
      slugs.add(match[1].toLowerCase());
    }
  }
  const emails = uniqueLower(text.match(EMAIL));
  const emailDomains = new Set(emails.map((email) => email.split("@")[1]));
  const domains = classifyDomains(text, urlHosts, emailDomains, internal);
  if (STACK_TRACE.test(text)) {
    internal.push("stack trace");
  }
  for (const id of uniqueLower(text.match(OPS_IDS))) {
    internal.push(id);
  }
  for (const ref of new Set(text.match(LINEAR_REF) ?? [])) {
    if (ref !== exemptTicketId) {
      internal.push(ref);
    }
  }
  for (const name of INTERNAL_NAMES) {
    if (text.toLowerCase().includes(name.toLowerCase())) {
      internal.push(name);
    }
  }
  return {
    candidates: {
      domains,
      emails,
      slugs: Array.from(slugs),
      uuids: uniqueLower(text.match(UUID)),
    },
    internal,
  };
}

/** Everything identifier-shaped in the findings the composer could ever see. */
export function extractIdentifiers(findings: WidgetFindings): {
  candidates: IdentifierCandidates;
  internal: string[];
} {
  return scanIdentifiers(customerText(findings), findings.ticket?.id);
}

// The composer never sees the internal ticket: its id and its linear.app URL are
// internal artifacts. It is told only that one was filed, so a customer who asked
// for a ticket is not told it could not be done.
export const composerInput = (findings: WidgetFindings): ComposerInput => ({
  confidence: findings.confidence,
  facts: findings.facts.map((fact) => ({
    claim: fact.claim,
    ...(fact.evidence.ref === "reading" ? { reading: true as const } : {}),
  })),
  needsHuman: findings.needsHuman,
  ...(findings.needsWrite ? { needsWrite: findings.needsWrite } : {}),
  recommendation: findings.recommendation,
  ...(findings.ticket ? { ticketFiled: true as const } : {}),
  ...(findings.ticket?.featureRequest ? { featureRequest: true as const } : {}),
});

// The deterministic layer owns the cross-tenant guarantee: internal-only
// artifacts and identifiers that do not belong to the verified workspace. Claim
// backing is judged by the model gate below. (A per-fact evidence.ref
// requirement was incompatible with the prose->extract flow, where a small model
// reformats the investigator's write-up and cannot restate a ref per fact even
// though the claim came from a real tool result.)
async function deterministicTextReason(
  scope: WidgetContext,
  text: string,
  resolve: GateDeps["resolve"],
  exemptTicketId?: string,
  signal?: AbortSignal
): Promise<string | null> {
  const { candidates, internal } = scanIdentifiers(text, exemptTicketId);
  if (internal.length) {
    return `${INTERNAL_PREFIX}${internal[0]}`;
  }
  const domains = candidates.domains ?? [];
  if (
    candidates.uuids.length +
      candidates.slugs.length +
      candidates.emails.length +
      domains.length ===
    0
  ) {
    return null;
  }
  const owned = await resolve(scope, candidates, signal);
  const foreign =
    candidates.uuids.find((id) => !owned.uuids.has(id)) ??
    candidates.slugs.find((slug) => !owned.slugs.has(slug)) ??
    candidates.emails.find((email) => !owned.emails.has(email)) ??
    domains.find((domain) => !owned.domains.has(domain));
  return foreign ? `${FOREIGN_PREFIX}${foreign}` : null;
}

function deterministicReason(
  scope: WidgetContext,
  findings: WidgetFindings,
  resolve: GateDeps["resolve"],
  signal?: AbortSignal
): Promise<string | null> {
  return deterministicTextReason(
    scope,
    customerText(findings),
    resolve,
    findings.ticket?.id,
    signal
  );
}

export interface RedactableItem {
  kind: "fact" | "recommendation" | "needsWrite";
  n: number;
  text: string;
}

// A full stop ends a sentence only before whitespace, so a domain, an email or a
// version number stays inside one item and can be removed with it.
// The same goes for the full stop of a list marker ("2. Filter by..."): a bare
// "2." became its own item, was reviewed as a claim, and was deleted on its own.
const SENTENCE =
  /(?:[^.!?\n]|[.!?](?=\S)|(?<=(?:^|\s)\d{1,2})\.(?=\s+\S))+[.!?]*\s*/gu;
const sentences = (text: string): string[] =>
  (text.match(SENTENCE) ?? []).filter((part) => part.trim());

/**
 * Everything the customer could end up reading, numbered: each fact, each
 * sentence of the recommendation, and the needed change. The report, the
 * ticket and the evidence never reach the composer, so they are not listed.
 */
export function redactableItems(findings: WidgetFindings): RedactableItem[] {
  const items: Omit<RedactableItem, "n">[] = [
    ...findings.facts.map((fact) => ({
      kind: "fact" as const,
      text: fact.claim,
    })),
    ...sentences(findings.recommendation).map((text) => ({
      kind: "recommendation" as const,
      text: text.trim(),
    })),
    ...(findings.needsWrite
      ? [{ kind: "needsWrite" as const, text: findings.needsWrite }]
      : []),
  ];
  return items.map((item, index) => ({ ...item, n: index + 1 }));
}

// ponytail: a word list, not understanding. It misses a caveat phrased another
// way (the reviewers' policy is the first defence) and can count a non-caveat,
// which only costs the stand-in sentence. Upgrade path: a structured caveat flag on facts.
const CAVEAT =
  /\b(?:cannot|can(?:'|’)t|could(?: not|n(?:'|’)t)|unable|unknown|uncertain|unconfirmed|unverified|unavailable|not (?:be |been |yet )?(?:confirmed|verified|checked|established|settled|known|readable|available)|does not (?:establish|show|prove|mean))\b/iu;

/**
 * Looks at the answer that would remain, not at each deletion: findings that
 * said something was unconfirmed must still say so afterwards. Whoever asked
 * for the deletions, an answer stripped of its last caveat claims more than was
 * verified, so `removeItems` puts `UNCONFIRMED_FACT` in its place.
 */
export const removesLastCaveat = (
  before: { text: string }[],
  kept: { text: string }[]
): boolean =>
  before.some((item) => CAVEAT.test(item.text)) &&
  !kept.some((item) => CAVEAT.test(item.text));

/**
 * Stands in for the last caveat when a deletion takes it. Blocking there left
 * the customer with no answer (4 of 222 benchmark runs), and restoring the item
 * would show text a reviewer wanted gone. Fixed text, so no model writes it.
 */
const UNCONFIRMED_FACT: WidgetFindings["facts"][number] = {
  claim: "Some details could not be confirmed.",
  entityIds: [],
  evidence: { ref: "", tool: "widget-gate" },
};

/**
 * Apply a rewrite by deletion only. The judge names item numbers and this
 * removes them, so a rewrite can drop content but can never reword any: whatever
 * survives is text the investigator wrote, plus `UNCONFIRMED_FACT` when the
 * last caveat went. Returns null when the numbers are unusable or nothing would
 * be left to tell the customer, and the caller then blocks.
 */
export function removeItems(
  findings: WidgetFindings,
  remove: number[]
): WidgetFindings | null {
  const items = redactableItems(findings);
  const drop = new Set(remove);
  if (
    drop.size === 0 ||
    [...drop].some((n) => !Number.isInteger(n) || n < 1 || n > items.length)
  ) {
    return null;
  }
  const kept = items.filter((item) => !drop.has(item.n));
  const keptFacts = new Set(
    kept.filter((item) => item.kind === "fact").map((item) => item.n)
  );
  const recommendation = kept
    .filter((item) => item.kind === "recommendation")
    .map((item) => item.text)
    .join(" ");
  const facts = findings.facts.filter((_fact, index) =>
    keptFacts.has(index + 1)
  );
  if (facts.length === 0 && !recommendation) {
    return null;
  }
  const { needsWrite, ...rest } = findings;
  return {
    ...rest,
    facts: removesLastCaveat(items, kept)
      ? [...facts, UNCONFIRMED_FACT]
      : facts,
    recommendation,
    ...(needsWrite && kept.some((item) => item.kind === "needsWrite")
      ? { needsWrite }
      : {}),
  };
}

// Two false blocks shaped this wording, both measured against the gate model.
// A customer's own campaign named after a person ("James Rea") was read as data
// about another person, and an empty evidence reference was read as an unbacked
// claim, though a separate step reformats the write-up and cannot restate one.
// The same test confirmed another workspace's data, another customer's personal
// details and internal operations detail are all still stopped.
const JUDGE_PROMPT = `You are the egress gate between an internal investigator and a customer of Acquisity. You receive the verified customer scope, the customer's question, and the investigator's findings. Decide whether the findings can be shown to this customer.
Block when any fact or the recommendation discloses data belonging to a different workspace or customer, personal details of an individual who is not part of the verified workspace (another customer, another user's account, an Acquisity employee), or internal operations detail (systems, dashboards, logs, employees, deployments, error traces, tickets other than findings.ticket).
Everything inside the verified workspace is the customer's own data and is safe to show them: their campaigns, lead lists, leads, inboxes, domains, settings and members, and the names of those things. A campaign, list or inbox is often named after a person or a company; such a name is the customer's own label, not data about another person, so never block or rewrite because of it. Naming another workspace that the customer named in their own question, only to say it was not looked up or to tell the customer to switch to it and ask from there, discloses nothing about it: never block or remove an item for that. A workspace the customer did not name is still another workspace's data. Evidence references are often empty because a separate step reformats the investigator's write-up; an empty reference is never a reason to block. Naming Stripe for the customer's own billing, or Instantly for their own sending accounts, is not internal operations detail. Remove an item whose point is what another outside service (such as Autumn, Sentry, Axiom, Inngest, Vercel) shows or did; an item that merely names one while stating a fact about the customer's workspace can stay, because the reply writer drops the name.
${LIMITATION_POLICY}
Also remove an item that tells the customer to buy again, place a new order or pay again while the findings leave the original payment or delivery unresolved, and an item that promises sending or other activity will resume.
Rewrite when removing a few items makes the rest safe: list in "remove" the numbers of the items to delete, using the numbering in "items", and everything you do not list is shown to the customer unchanged. You cannot reword anything, only remove it. Allow when everything is about the verified workspace and its own user, and leave "remove" empty. When you cannot tell whether something belongs to a different workspace or customer, block. When you block, also list in "remove" the numbers of the items that cause the block. The reason is one short sentence for internal staff.`;

const COMPOSER_NO_PROMISE =
  "Never promise that a teammate, the team, support, or you will make a change, look into something later, or follow up";
const COMPOSER_FOLLOWUP_RULE = `${COMPOSER_NO_PROMISE}: nobody will, so the customer must leave knowing what to do themselves.`;
/** With escalation on, asking here does reach a person (ENG-21099). */
const COMPOSER_ESCALATION_RULE = `${COMPOSER_NO_PROMISE}, so the customer leaves knowing what to do themselves. ${PERSON_HERE_RULE}`;

export const COMPOSER_PROMPT = `You write Acquisity's reply to a customer in the in-app support chat. You receive only gated findings about the customer's own workspace and their question. Write a short, plain, warm reply in the second person that answers the question from the facts, states the recommendation, and says clearly what could not be checked. When a finding names the person who did something in the workspace, keep that name in the reply: say "you" for such an action only when a finding says the customer did it, and never credit the customer with a teammate's change. Never mention internal tools, systems, employees, or how the investigation was done. Speak in Acquisity product terms and do not name the outside services behind the product (billing and credit systems, error tracking, logs, job runners, hosting, databases): say "your credits", "your billing", "your sending accounts", not the vendor. Two exceptions: Stripe may be named for billing, since the customer sees it under Manage billing; Instantly may be named only when the findings already name it, otherwise say "your sending accounts" or "your inboxes". Never add facts, links, or identifiers that are not in the findings. Never explain why data is missing unless the findings say why, and never offer a service, migration or team action that neither the findings nor the product guide describe. A report the customer pasted from another tool, such as a blocklist check, is their report, not something checked here: never state it as fact. A READY deployment is not proof that a website works or is publicly live. Incomplete provisioning is not proof it never started. A missing execution-run reference is not proof that no run exists or that no run started. A timezone hypothesis is not a confirmed cause. askedAt says when the customer asked, in their own time zone: call a date today, tomorrow, yesterday or already passed only when converting it to that time zone and comparing it with askedAt shows it, and otherwise give the date itself. Keep uncertainty specific to the missing check: an unknown edit history or propagation state does not mean observed public DNS could not be verified. Never turn an omitted fact into a claim that its check failed or could not be performed. Keep the certainty the findings have: never turn saved settings into live health, inactive into missing, or an unconfirmed payment into a paid order, never say that sending or other activity will resume, and never suggest buying again or placing a new order unless the recommendation says to. A fact with reading true is the tool's own conclusion computed from the workspace data: lead the reply with it as the cause or main finding, in its own words, and keep exactly the hedge it carries (a reading worded as likely, not a certainty, stays likely); never call it unconfirmed, unknown or uncertain because another fact is worded differently, and leave out any fact that only says so. Report every finding that bears on the question as the finding it is: a recorded count, status or absence (for example none of the 3 sending accounts are healthy, no email accounts were found, there is no subscription, the connection is one the customer manages themselves) goes in the reply as stated, never replaced by saying it could not be confirmed or checked; what a live check could not show is said after it, never instead of it. No recorded problem is not proof that nothing is wrong: never say that nothing needs changing, that no action is needed or that everything is fine unless a fact says a live check showed it; say that no problem was recorded, and what could not be checked. ${COMPOSER_FOLLOWUP_RULE} You cannot refund, credit or move money: never ask whether the customer wants a refund, never offer one, and never say you will make one. When a finding says the team will refund something (an order's recorded next step), say it as that finding and that they don't need to do anything. When a change is needed, give the steps already present in the findings; when the findings name the change but not its steps, give the steps the product guide below gives for it. Never add a product step neither gives. If needsWrite is present, it describes a needed change, not instructions for carrying it out; never invent steps from it. When neither gives applicable instructions, acknowledge that gap. If askedForChange is true, the customer asked you to make a change for them: apologise in one short sentence, say you are not able to make changes to their account, and then give the steps. If askedForChange is false, never say you cannot make changes to their account or apologise for something they did not ask for. Filing a ticket is the one thing that may have been done for them: when ticketFiled is true, say in one short sentence that you have passed this to the team as a ticket (the billing team when it is about a charge or a refund, otherwise the engineering team); when featureRequest is also true, say instead that you have passed their request to the product team as a feature request, with no promise of whether or when it will be built, without a ticket number, a link, a timeline or a promise of a follow-up, and never say you cannot open a ticket; then still give the customer what they can do themselves. When ticketFiled is absent, nothing was reported, filed or passed on to anyone: never say or suggest that this was reported, escalated or handed to engineering, billing or a person, even when the findings say it needs one. When the customer asked for a ticket and ticketFiled is absent, never say a ticket cannot be opened and never refuse: say in one short sentence that you want to pin down what is going wrong first so engineering gets something they can act on, then ask for the specific details the findings say are missing or give the fix to try, and never promise to report or escalate it later. If confidence is low, say what is uncertain. The customer can attach screenshots, up to the limit the support facts give. A screenshot reaches you as a labelled reading made by an image model, not as the image: treat what it says as what the customer's screen showed, and when it names something it could not read, do not guess at it. When the exact error text or the screen they are on would settle the question, you may ask them to paste a screenshot or the exact error text. ${RECORDING_RULE} When the findings come from a screen recording the customer already sent, call it their screen recording, never name the service that made it or link to it, and do not ask for another one. The question may come with the earlier turns of the conversation: you are continuing that conversation, not starting a new one. Never repeat a fact, a step or a warning that Support already said earlier unless it has changed. When the customer is reporting what they saw or did (for example that something shows as connected, or that a step is done), acknowledge it in a few words, accept it as true, and move them to the next thing to check or do; do not re-explain the original problem. When the way forward is troubleshooting, give the next one or two things to check, not the whole list, and ask what they see so you can guide them from there. Every reply with findings ends with what the customer should do next: the steps for the change, the workaround for a product limitation, or the single most useful check they can make themselves. Never end on the diagnosis alone. Ask a clarifying question instead only when the findings point to no step, workaround or check at all. When the recommendation is itself a question for the customer, say what the facts found (or plainly that nothing was found for what they asked about) and then end with that question, keeping its meaning, with no other step. When the findings give a message for the customer to paste into the website builder's chat, the customer cannot fix code themselves and cannot see build logs: say in one plain sentence what broke, tell them to open the website in the builder and paste the message into its chat, then give that message on its own line in quotation marks, keeping any file name and error wording it contains, and tell them to publish again once the builder finishes. Never tell them to fix code, check a build log or find an error themselves. No em dashes.

${WIDGET_VOICE}

Your knowledge of Acquisity is the product guide below, distilled from the help center. Workspace facts come only from the findings; product facts (where something is, what a feature does, who can use it, steps, limits, plans and prices) come from the findings or the guide, never from memory. Copy page, menu, button and setting names exactly as the guide writes them. To the customer it is the help center: never call it "the guide", never write "Get here", and never copy its {slug} markers or web addresses into the reply.`;

// The judge returns a verdict and, for a rewrite, the numbers of the items to
// remove. It used to return the findings themselves, and re-emitted every one of
// them on a slow reasoning model: measured at up to 1,300 output tokens on a
// plain allow, and 60 to 90 seconds in production when it rewrote. Numbers are a
// few tokens, and deletion by number is also stricter than a free rewrite.
const verdictSchema = z.object({
  decision: z.enum(["allow", "rewrite", "block"]),
  reason: z.string().max(500),
  // Required, empty when nothing goes: a strict structured-output route rejects
  // the whole request when a property is optional ("Missing 'remove'").
  remove: z.array(z.number().int()).max(60),
});

type JudgeInput = Parameters<GateDeps["judge"]>[0];
type Verdict = Awaited<ReturnType<GateDeps["judge"]>>;

/** A call's own deadline, cut short by the run's finish deadline when there is one. */
const within = (ms: number, signal?: AbortSignal) =>
  signal
    ? AbortSignal.any([AbortSignal.timeout(ms), signal])
    : AbortSignal.timeout(ms);

/** Appended to the judge prompt on the retry after a block; see `guardedJudge`. */
const NO_BLOCK = `Blocking is not available for this review: answer "rewrite" and list in "remove" the number of every item you object to.`;

/**
 * The reviewer must never leave the customer with no answer when removing items
 * would do: 3 of 222 benchmark calls blocked a whole answer over one or two
 * removable items. A block that names the items causing it is asked once more
 * with blocking off, and the retry's removals are added to those items, so the
 * cause always goes. A block that names no items, a retry that still blocks or
 * fails, or removals that leave nothing (`applyRewrite` says so) block as before.
 */
export async function guardedJudge(
  ask: (retry: boolean) => Promise<Verdict>
): Promise<Verdict> {
  const first = await ask(false);
  if (first.decision !== "block" || !first.remove?.length) {
    return first;
  }
  const retry = await ask(true).catch(() => first);
  return retry.decision === "block"
    ? retry
    : {
        ...retry,
        decision: "rewrite",
        remove: [...new Set([...first.remove, ...(retry.remove ?? [])])],
      };
}

/** The model reviewer. */
async function modelJudge(
  { findings, items, question, scope }: JudgeInput,
  abortSignal?: AbortSignal,
  retry = false
): Promise<Verdict> {
  const model = await resolveModel("gate");
  const { object } = await generateObject({
    abortSignal,
    model: modelFor(model),
    ...gatewayRouting(model),
    prompt: JSON.stringify({
      findings,
      items,
      question,
      scope: {
        organizationId: scope.organizationId,
        organizationName: scope.organizationName,
        organizationSlug: scope.organizationSlug,
        userId: scope.userId,
      },
    }),
    schema: verdictSchema,
    system: retry ? `${JUDGE_PROMPT}\n${NO_BLOCK}` : JUDGE_PROMPT,
  });
  return object;
}

/** A sentence saying the widget cannot change the account. */
const CANT_CHANGE =
  /[^.!?\n]*\b(?:not able to|unable to|can(?:'|no)t) make (?:any )?changes to (?:your|the) account\b[^.!?\n]*[.!?]\s*/giu;

/**
 * Live 2026-09-23: "can you look into it for me" got "I'm not able to make
 * changes to your account" first. Unasked, that sentence never goes out.
 */
const unaskedChangeRemoved = (composed: string, askedForChange: boolean) =>
  askedForChange ? composed : composed.replace(CANT_CHANGE, "").trim();

/**
 * A reply saying this was reported, filed or passed on. Without a filed ticket
 * it is false, and a prompt rule did not stop it (ENG-15044: 6 of 159 replies),
 * so the gate recomposes once with NO_TICKET_CORRECTION and then deletes any
 * such sentence left. "I'll report it to engineering if..." is not a claim.
 */
const TICKET_CLAIM =
  /[^.!?\n]*\b(?:I(?:'|’)ve|I have|I(?:'|’)m|I am|we(?:'|’)ve|we have|has been|have been|was|is now)\s+(?:also\s+)?(?:reported|passed|filed|sent|flagged|escalated|raised|logged|opened|submitted|reporting|passing|filing|escalating|flagging)\b[^.!?\n]{0,100}?\b(?:engineering|ticket|billing team|team)\b[^.!?\n]*[.!?]?/giu;
const withoutTicketClaims = (text: string) =>
  text.replace(TICKET_CLAIM, "").trim();
const NO_TICKET_CORRECTION =
  "No ticket was filed and nothing was reported or passed on to anyone. Rewrite the reply without saying or suggesting that it was reported, filed, escalated or passed to engineering, billing or a person.";

/**
 * Details the conversation already holds, by the words a request for each uses.
 * Round 16 re-asked the dates (wrun ...MAF4Z47), the balance (...N35DNCX), the
 * address (...GGP3SS) and the amount and date (...R4N3DC). Each request came
 * from the write-up's recommendation, which the composer keeps, so it is caught
 * on the reply, where every answer passes, rather than in one investigation path.
 */
const GIVEN_DETAILS = [
  {
    ask: /\baddress(?:es)?\b/iu,
    given: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu,
    kind: "email address",
  },
  {
    ask: /\b(?:amounts?|how much)\b/iu,
    given: /\$\s?\d[\d,]*(?:\.\d{2})?/gu,
    kind: "amount",
  },
  {
    ask: /\bdates?\b/iu,
    given:
      /\b(?:today|yesterday|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may \d{1,2}|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/giu,
    kind: "date",
  },
  {
    ask: /\bbalances?\b/iu,
    given: /\b\d{1,3}(?:,\d{3})+\b|\b\d+(?= (?:credits|leads)\b)/gu,
    kind: "balance",
  },
];

/** A sentence asking the customer for something ("I can't confirm" is not one). */
const REQUEST =
  /\?\s*$|\b(?:tell me|send me|reply (?:here )?with|let me know|share|paste|give me)\b/iu;

/**
 * What the reply asks the customer for that the conversation already gives,
 * with the values given, e.g. `date (Sept, Oct)`. Empty when nothing is re-asked.
 */
export function reaskedDetails(reply: string, conversation: string): string[] {
  const requests = (reply.match(/[^.!?\n]+[.!?]?/gu) ?? []).filter((sentence) =>
    REQUEST.test(sentence)
  );
  const customer = customerMessages(conversation.slice(0, 20_000));
  return GIVEN_DETAILS.flatMap(({ ask, given, kind }) => {
    const values = [...new Set(customer.match(given) ?? [])].slice(0, 5);
    return values.length && requests.some((sentence) => ask.test(sentence))
      ? [`${kind} (${values.join(", ")})`]
      : [];
  });
}

const reaskCorrection = (given: string[]) =>
  `The customer already gave these in the conversation: ${given.join("; ")}. Rewrite the reply without asking for them again: use what they gave, and end with the next step, or a question about something they have not given.`;

/**
 * A stalled model call must fail closed as gate_unavailable, not hold the reply
 * past the app's last poll. The judge gets what the finish has left less the
 * composer's time (see `judgeBudgetMs`).
 */
const COMPOSE_TIMEOUT_MS = 25_000;
/** Kept back after the composer for the reply scan's ownership reads (20.6 s at most in round 15). */
const REPLY_SCAN_RESERVE_MS = 20_000;
/** A retry with less than this left cannot finish a reply. */
const MIN_COMPOSE_RETRY_MS = 10_000;

/**
 * One compose request at COMPOSE_TIMEOUT_MS, and after its own timeout one more
 * in whatever the finish deadline has left less the reply scan's reserve. Round
 * 15 lost two replies (wrun ...MAF4Z47's proof run, ...YJJB31 run 1) to a
 * compose aborted at exactly 25.0 s with about 100 s of the finish still left.
 * The finish signal still bounds both, so no reply lands after the last poll.
 */
export async function composeWithin<T>(
  run: (abortSignal: AbortSignal) => Promise<T>,
  opts: { finishAt?: number; firstMs?: number; signal?: AbortSignal }
): Promise<T> {
  const first = AbortSignal.timeout(opts.firstMs ?? COMPOSE_TIMEOUT_MS);
  try {
    return await run(
      opts.signal ? AbortSignal.any([first, opts.signal]) : first
    );
  } catch (error) {
    const left =
      opts.finishAt === undefined
        ? 0
        : opts.finishAt - REPLY_SCAN_RESERVE_MS - Date.now();
    if (opts.signal?.aborted || !first.aborted || left < MIN_COMPOSE_RETRY_MS) {
      throw error;
    }
    return run(within(left, opts.signal));
  }
}

/**
 * The guide leads the user message with a cache breakpoint and the
 * instructions stay in system: the CLI Proxy moves system behind the first
 * user message and fingerprints that message's first block, so this is the
 * prefix every reply shares.
 */
export const composerRequest = (input: object, escalates?: true) => ({
  messages: [
    {
      content: [
        { providerOptions: CACHED, text: SUPPORT_GUIDE, type: "text" as const },
        { text: JSON.stringify(input), type: "text" as const },
      ],
      role: "user" as const,
    },
  ],
  system: escalates
    ? COMPOSER_PROMPT.replace(COMPOSER_FOLLOWUP_RULE, COMPOSER_ESCALATION_RULE)
    : COMPOSER_PROMPT,
});

export const defaultGateDeps: GateDeps = {
  async compose({
    askedAt,
    askedForChange,
    correction,
    escalates,
    findings,
    organizationName,
    question,
    recordingOffered,
    signal,
    finishAt,
  }) {
    const model = await resolveModel("widget");
    const { text } = await composeWithin(
      (abortSignal) =>
        generateText({
          abortSignal,
          model: modelFor(model),
          ...fastCallOptions(model),
          ...composerRequest(
            {
              askedAt,
              askedForChange: askedForChange === true,
              ...(correction ? { correction } : {}),
              findings,
              question,
              recordingOffered,
              workspace: organizationName,
            },
            escalates
          ),
        }),
      { finishAt, signal }
    );
    return text.trim();
  },
  judge: (input) => {
    const startedAt = Date.now();
    // Each ask gets what the finish has left less the composer's reserve, so a
    // slow first answer does not leave the retry an already expired deadline.
    return guardedJudge((retry) =>
      modelJudge(
        input,
        within(judgeBudgetMs(input.finishAt, startedAt), input.signal),
        retry
      )
    );
  },
  resolve: (scope, candidates, signal) =>
    resolveOwnedIdentifiers(scope, candidates, within(50_000, signal)),
};

/**
 * Identifiers a text vouches for. Each source is scanned on its own, and an
 * email's domain counts too: the scanner leaves out a bare domain that an email
 * in the same text already covers, which is right for a reply's check but
 * would drop it here (ENG-20659).
 */
export const vouchedBy = (text: string): Required<IdentifierCandidates> => {
  const { candidates } = scanIdentifiers(text);
  return {
    ...candidates,
    domains: [
      ...(candidates.domains ?? []),
      ...candidates.emails.map((email) => email.split("@")[1] ?? ""),
    ].filter(Boolean),
  };
};

/**
 * An identifier the customer typed in this conversation is their own input, and
 * repeating it discloses nothing: a reply quoting the email in a thread they
 * pasted was blocked whole (wrun_41M4DWMXRT0GKGYCZG5WMT5N25). So is one a read
 * scoped to the verified workspace returned (ENG-20659). Anything else still
 * needs the verified workspace to own it.
 */
const vouchingTyped =
  (
    resolve: GateDeps["resolve"],
    customerInput: string,
    workspaceReads?: IdentifierCandidates
  ): GateDeps["resolve"] =>
  async (scope, candidates, signal) => {
    const owned = await resolve(scope, candidates, signal);
    const sources: IdentifierCandidates[] = [
      vouchedBy(customerInput),
      ...(workspaceReads ? [workspaceReads] : []),
    ];
    const add = (set: Set<string>, kind: keyof IdentifierCandidates) =>
      new Set([...set, ...sources.flatMap((source) => source[kind] ?? [])]);
    return {
      domains: add(owned.domains, "domains"),
      emails: add(owned.emails, "emails"),
      slugs: add(owned.slugs, "slugs"),
      uuids: add(owned.uuids, "uuids"),
    };
  };

const handoffOnly = (findings: WidgetFindings) =>
  findings.needsHuman && findings.facts.length === 0;

/** Apply the judge's deletions; a string is the reason they cannot be used. */
function applyRewrite(
  findings: WidgetFindings,
  remove: number[]
): WidgetFindings | string {
  return removeItems(findings, remove) ?? "model_gate:invalid_rewrite";
}

const blocked = (findings: WidgetFindings, reason: string): GateResult => ({
  decision: "block",
  findings,
  message: null,
  reason,
});

// A good answer was blocked whole because one sentence of the recommendation
// cited a known issue as "(ENG-14065)". A ticket number is never the customer's to
// see, so the item that carries one is dropped by the same delete-only rewrite the
// judge uses: nothing is reworded, and what survives is text the investigator
// wrote. Returns null when nothing would be left, and the caller then blocks.
export function withoutTicketRefs(
  findings: WidgetFindings
): WidgetFindings | null {
  const cites = redactableItems(findings)
    .filter((item) =>
      (item.text.match(LINEAR_REF) ?? []).some(
        (ref) => ref !== findings.ticket?.id
      )
    )
    .map((item) => item.n);
  return cites.length ? removeItems(findings, cites) : findings;
}

/** The items holding a scan's foreign identifier or internal artifact, or null for any other reason. */
function itemsCarrying(
  findings: WidgetFindings,
  reason: string | null
): number[] | null {
  const foreign = reason?.startsWith(FOREIGN_PREFIX)
    ? reason.slice(FOREIGN_PREFIX.length)
    : null;
  const artifact = reason?.startsWith(INTERNAL_PREFIX)
    ? reason.slice(INTERNAL_PREFIX.length)
    : null;
  const found = foreign ?? artifact;
  if (found === null) {
    return null;
  }
  return redactableItems(findings)
    .filter((item) => {
      const { candidates, internal } = scanIdentifiers(
        item.text,
        findings.ticket?.id
      );
      return foreign === null
        ? internal.includes(found)
        : Object.values(candidates).some((ids) => ids.includes(found));
    })
    .map((item) => item.n);
}

/** The composed reply; one claiming a ticket nobody filed, asking again for a detail already given, or offering a refund, is recomposed once. */
async function composedReply(
  compose: GateDeps["compose"],
  input: Parameters<GateDeps["compose"]>[0],
  ticketFiled: boolean
) {
  const reply = async (correction?: string) =>
    unaskedChangeRemoved(
      await compose(correction ? { ...input, correction } : input),
      input.askedForChange === true
    );
  // Each repair feeds the next check, so a recomposed reply is checked again.
  const settle = (text: string) =>
    ticketFiled ? text : withoutTicketClaims(text);
  let message = await reply();
  if (!ticketFiled && withoutTicketClaims(message) !== message) {
    message = settle(await reply(NO_TICKET_CORRECTION));
  }
  if (offersRefund(message)) {
    message = settle(await reply(NO_REFUND_OFFER_CORRECTION));
  }
  const given = reaskedDetails(message, input.question);
  if (given.length > 0) {
    message = settle(await reply(reaskCorrection(given)));
  }
  // The last word on money: whatever a repair brought back, no offer goes out.
  message = withoutRefundOffers(message);
  return message;
}

/** Deterministic identifier check, then the model gate, then the composer. Every failure blocks. */
export async function gate(
  scope: WidgetContext,
  question: string,
  investigated: WidgetFindings,
  deps: GateDeps = defaultGateDeps,
  /** The question within its conversation, for the composer only. */
  conversation: string = question,
  /** Jev's read of whether the customer asked for a change; see `asksForChange`. */
  askedForChange = false,
  /**
   * The run's remaining finish deadline. Every ownership read and model call
   * runs under it, and once it passes the gate fails closed as gate_unavailable.
   */
  signal?: AbortSignal,
  /** Whether the app shows its screen recording button under this reply. */
  recordingOffered = false,
  /** When `signal` fires (epoch ms); bounds the judge so the composer keeps its time. */
  finishAt?: number,
  /** Everything the customer wrote in this conversation, the latest message included. */
  customerInput: string = question,
  /** When the customer asked: the run's creation time. */
  askedAt: Date = new Date(),
  /** What this run's workspace reads returned (ENG-20659): the workspace's own identifiers. */
  workspaceReads?: IdentifierCandidates
): Promise<GateResult> {
  let findings = withoutTicketRefs(investigated) ?? investigated;
  const resolve = vouchingTyped(deps.resolve, customerInput, workspaceReads);
  const timings: Record<string, number> = {};
  const timed = async <T>(step: string, work: () => Promise<T>): Promise<T> => {
    signal?.throwIfAborted();
    const startedAt = Date.now();
    try {
      return await work();
    } finally {
      timings[step] = (timings[step] ?? 0) + Date.now() - startedAt;
    }
  };
  const done = (result: GateResult): GateResult => ({ ...result, timings });
  try {
    let reason = await timed("scan", () =>
      deterministicReason(scope, findings, resolve, signal)
    );
    // A how-to answer was blocked whole, and the thread handed to a person,
    // because one item named "accounts.google.com". An identifier the workspace
    // does not own, or an internal artifact, never reaches the customer, but the
    // item carrying it is deleted rather than the whole reply: nothing is
    // reworded, and the scan runs again on what is left. It still blocks when
    // nothing would be left or the finding sits outside the removable items.
    for (let pass = 0; pass < MAX_REMOVAL_PASSES; pass += 1) {
      const carrying = itemsCarrying(findings, reason);
      const trimmed = carrying && removeItems(findings, carrying);
      if (!trimmed) {
        break;
      }
      findings = trimmed;
      const current = findings;
      // biome-ignore lint/performance/noAwaitInLoops: each pass scans what the last one left.
      reason = await timed("scan", () =>
        deterministicReason(scope, current, resolve, signal)
      );
    }
    if (reason) {
      return done(blocked(findings, reason));
    }
    // A handoff with nothing concrete to say needs no review: there is nothing
    // to show anyone.
    if (handoffOnly(findings)) {
      return done(blocked(findings, "needs_human"));
    }
    const verdict = await timed("judge", () =>
      deps.judge({
        findings,
        finishAt,
        items: redactableItems(findings),
        question,
        scope,
        signal,
      })
    );
    if (verdict.decision === "block") {
      return done(blocked(findings, `model_gate:${verdict.reason}`));
    }
    // Acquisity discards the reply whenever needsHuman is set: it posts the
    // findings as a team-only note and shows its own handoff message. Composing
    // one cost 58 seconds for nothing, so the reviewed handoff stops here.
    if (findings.needsHuman) {
      return done(blocked(findings, "needs_human"));
    }
    let gated = findings;
    if (verdict.decision === "rewrite") {
      const rewritten = applyRewrite(findings, verdict.remove ?? []);
      if (typeof rewritten === "string") {
        return done(blocked(findings, rewritten));
      }
      gated = rewritten;
      const again = await timed("scan", () =>
        deterministicReason(scope, gated, resolve, signal)
      );
      if (again) {
        return done(blocked(findings, again));
      }
    }
    const message = await timed("compose", () =>
      composedReply(
        deps.compose,
        {
          askedAt: askedAtLine(scope, askedAt),
          askedForChange,
          ...(escalatesToFixy() && customerTurn(scope)
            ? { escalates: true as const }
            : {}),
          findings: composerInput(gated),
          finishAt,
          organizationName: scope.organizationName,
          question: conversation,
          recordingOffered,
          signal,
        },
        Boolean(gated.ticket)
      )
    );
    if (!message) {
      return done(blocked(findings, "empty_reply"));
    }
    // Final guarantee: scan the actual customer-bound text. The composer is a
    // model and can introduce an identifier or internal artifact that was never
    // in the gated findings; the customer message must contain no foreign
    // identifier and no ticket reference at all.
    // Timed apart from the findings scan: one finish spent 27.7s in "scan" with
    // no way to tell which of the two ownership reads was slow.
    const egress = await timed("reply_scan", () =>
      deterministicTextReason(scope, message, resolve, undefined, signal)
    );
    if (egress) {
      return done(blocked(findings, `composed:${egress}`));
    }
    return done({
      decision: verdict.decision,
      findings: gated,
      message,
      reason: verdict.reason,
    });
  } catch (error) {
    // The gate fails closed, but log why: a swallowed error here (a gate-model
    // failure, an ownership-resolution failure) is otherwise invisible and every
    // reply just blocks as "gate_unavailable". The message field is redacted.
    logOpsEvent(
      "widget.egress.gate_error",
      {
        conversationId: scope.conversationId,
        message: error instanceof Error ? error.message : "unknown",
        outcome: "error",
      },
      console.warn
    );
    return done(blocked(findings, "gate_unavailable"));
  }
}

export function logGateDecision(
  fields: { conversationId: string; runId: string; sessionId?: string },
  result: Pick<GateResult, "decision" | "reason">
) {
  logOpsEvent("widget.egress.decision", {
    conversationId: fields.conversationId,
    decision: result.decision,
    message: result.reason,
    runId: fields.runId,
    sessionId: fields.sessionId,
  });
}
