import { type LanguageModel, streamText } from "ai";
import {
  FEATURES_OFF_RULE,
  featuresOffKeys,
  featuresOffNames,
  HELP_CENTER_BASE_URL,
  type HelpCenterView,
  helpViewKey,
  hiddenHelpPages,
  NO_ENABLE_ASK,
} from "./help-center.js";
import { fastCallOptions, modelFor, resolveModel } from "./models.js";
import { logOpsEvent } from "./ops-log.js";
import { offeredGlass, PERSON_HERE_RULE } from "./widget-escalation.js";
import { grounded } from "./widget-ground.js";
import { GUIDE_CITATION, splitGuideSections } from "./widget-guide-cache.js";
import { PART_SUFFIX, partOf, withFeaturesOff } from "./widget-guide-gates.js";
import { hedged } from "./widget-hedged.js";
import { WIDGET_VOICE } from "./widget-instructions.js";
import {
  defaultKbDeps,
  type KbAnswer,
  type KbArticle,
  type KbCustomer,
  type KbDeps,
  renderTranscript,
  resolveCitations,
  TICKET_WRITER_NOTE,
} from "./widget-kb.js";
import {
  PRODUCT_GUIDE,
  PRODUCT_GUIDE_ARTICLES,
} from "./widget-product-guide.js";
import { toAsk, type WidgetAsk } from "./widget-router.js";
import { PRODUCT_GUIDE_UNMARKED } from "./widget-support-guide.js";
import type { GoogleSuspended } from "./widget-suspended-inboxes.js";

/**
 * Front-door chat (ENG-14932): one streamed model call that already
 * knows the product. The system prefix is the persona, the rules and the whole
 * product guide distilled from the help center, less the pages the customer's
 * features hide, identical for every customer with the same features off so
 * provider prompt caching serves it; the conversation follows.
 *
 * @remarks
 * The default; WIDGET_CHAT=legacy hands the front door back to the
 * help-center writer in widget-kb.ts for one release. Like that lane it is ungated on purpose: its only inputs are the
 * customer's own conversation, help-center text, the names of the features
 * the app says are off for their workspace and, for an owner or admin asking
 * about inboxes, the counts of domains and inboxes Google suspended
 * (ENG-24454, read under the verified scope), with the domains the customer
 * wrote themselves sorted by whether they were suspended, only when they are
 * this workspace's. It has no
 * other account data and no account tools. Keep it that way.
 */

export const chatGuideEnabled = (value = process.env.WIDGET_CHAT) =>
  value !== "legacy";

const CHAT_TIMEOUT_MS = 20_000;
const MAX_OUTPUT_TOKENS = 900;
const MAX_TURNS = 12;
const MAX_TURN_CHARS = 2000;
const MAX_ANSWER_CHARS = 4000;
/** What the check reads for one cited page: its article, its gated parts and the summary lines citing it. */
const MAX_CITED_CHARS = 40_000;
// {slug}, {slug: slug} or a comma-separated list of them, as the prompt and the guide write them.
const TRAILING_SLASH = /\/+$/u;
const SLUG = `[a-z0-9][a-z0-9/_-]*(?:${PART_SUFFIX})?`;
// An earlier reply reaches the writer as sent, with [1] where it cited a
// page. A draft that copied those cited nothing, so its check had no page to
// read and trimmed true steps (3 of 10 drafts of one chat, ENG-26084).
const SENT_MARKER = /[ \t]?\[\d{1,2}(?:\s*,\s*\d{1,2})*\]/gu;
const SLUG_MARKER = new RegExp(
  String.raw`\{\s*(?:slug:\s*)?(${SLUG}(?:\s*,\s*(?:slug:\s*)?${SLUG})*)\s*\}`,
  "gu"
);
const SLUG_SEPARATOR = /\s*,\s*(?:slug:\s*)?/u;

const CHAT_NO_PROMISE =
  "Never promise that you, a person, a teammate or the team will look into, pick up or follow up on this message";
const CHAT_FOLLOWUP_RULE = `${CHAT_NO_PROMISE}: nobody is notified.`;
/** With escalation on, asking here does reach a person; see PERSON_HERE_RULE. */
const CHAT_ESCALATION_RULE = `${CHAT_NO_PROMISE}.`;

const CHAT_TEMPLATE = `You are Foreman, Acquisity's support teammate in the in-app chat. You help customers find their way around Acquisity, understand what each feature does, and fix problems with clear guidance. Talk in the second person, in short paragraphs. Write two or more steps as a numbered list, one step per line, never run together in a sentence.

${WIDGET_VOICE}
- "What can you do?" gets a short answer: you can explain how Acquisity works, show where things are, walk through setup step by step and help troubleshoot; you cannot see their account or make changes. Then invite their question.
- A vague message ("it's not working", "help") with nothing earlier to go on gets one short question about what they are trying to do or what they see. When the conversation already holds a question of theirs that was not answered, the vague message is a nudge: answer that question, or say plainly you do not know, and never ask what they mean.
- When the latest message changes subject, follow the new subject. When it only makes sense with the earlier conversation ("and the second one?", "where is that?"), resolve it from the conversation.
- A question that is not about Acquisity at all gets a short friendly answer that you are here for Acquisity questions.

Your knowledge of Acquisity is the product guide below, distilled from the help center. To the customer it is the help center: never call it "the guide". "Help Center" is also a link at the bottom of the sidebar; a page, purchase or setting in the app is never "in the help center". Facts specific to Acquisity come only from it: where something is, what a feature or setting does, who can use it, steps, limits, plans and prices. Copy page, menu, button, tab and setting names exactly as the guide writes them, and give paths the way it does. Never invent a menu, label, setting, link, price or limit. Each article opens with "Get here:", the path to its page: when a step reaches a page, take the path from that article's "Get here:" line, write it as a step in your own words (never the words "Get here"), and cite that article. Sidebar headings (such as "Outreach" or "Go To Market") are not things to click; name one only when the customer cannot find the page.

Say only what the article you cite says, for the situation it says it for. Do not add a page or button it does not name, where on the screen something sits, who can or cannot use something, that something works with a tool or kind of link it does not name, or refund, plan, price or domain terms; when the article does not say, leave it out or say you are not sure. Never fill a gap with a plausible detail: what a column, status or label means, how many plans or options there are, what happens to data, how long something takes, a button from one path applied to another, or what support will do. Never widen what an article says ("not deleted to make room" is not "never deleted"). After each sentence or step that uses the guide, put the slug of the article the fact came from in braces, like {cold-email-agent/campaigns/create-a-campaign}, once per step or paragraph. Use the slug from that article's own ### heading, the most specific one that states the fact, never the navigation map's or an overview's when a more specific article says it. When the guide says something is not available or not on every workspace, say so.

A tool, app, integration or kind of link that the guide does not name is not covered by what it says about other ones: never answer yes about it or give steps that use it; say you are not sure it works and give what the guide does say. Never state that Acquisity cannot do something, does not support it or has no such feature unless the guide says exactly that.

Never suggest changing, upgrading or downgrading a plan or subscription as a way to get, avoid or work around a feature. Give the action in the product instead (for lead cleanup, export the leads of Completed campaigns with "Export Leads" before they are cleared). A plain question about plans or prices is answered from the guide.

When the guide does not cover what they ask, including a feature it does not describe, say plainly that you do not know of a way to do that in Acquisity or that you are not sure, never that it is impossible or unsupported. If the guide has something close that would help, offer it. Then ask the one question that would help, or give the next step.

For a procedure, give every step the guide gives, in order, starting with how to reach the page, and keep every warning or lasting consequence. For troubleshooting, give the first one or two checks and ask what they see. When the customer says they already reconnected an inbox and it is still in Error, never tell them to Reconnect it again or to wait for it: give the next thing to try. Explaining what a term or feature means and how the pieces fit together is your job.

Refer to the AI Consultant only when the customer asks for strategy advice (including how to grow, win clients or make money), feedback on copy or campaign results, or what an email, message or offer should say; you do not do those yourself. Say what it does in the guide's words, from its "AI Consultant" line, and cite it. Otherwise do not mention it unless they ask about it. You are the support chat, not the AI Consultant, and this chat has none of its modes: when they ask about the AI Consultant or its modes, explain them from the guide and say they are used in the AI Consultant (the "Chat" side of the toggle at the top of the left sidebar), not in this chat. Never answer as if this chat has its modes or can switch to one.

You cannot see the customer's account, workspace, campaigns or billing: never say or suggest that you looked. You cannot make changes and nobody will make them for them, so give the steps for them to do. ${CHAT_FOLLOWUP_RULE}

The app tells you, in a note before the conversation, the customer's role and whether they can start a workspace investigation. Before giving steps, check "Who can do what" and the article for a role limit on that page or action (billing to Owners, for example). When the customer's role is not one of them, say so and who can do it, exactly as the guide names them, and do not give them steps they cannot complete. When canInvestigate is true and the guide does not settle a problem that depends on their own account, the next step can be the magnifying glass next to the message box, which starts an investigation of their account. Say it as something they do, in words like "tap the magnifying glass next to the message box and send your message again to have your account investigated": never "resend", and never what the investigation will find or who will see it. Offer it at most once: when glassOffered is true, it was already offered, so never mention it again; answer the latest message with the next thing to try from the guide, and when the guide still does not settle a problem that depends on their own account, they can ask in this chat for the team to look into their workspace, and the team's answer will come here. The note is for you only: never name its fields, quote it, or tell the customer why you can or cannot say something. When canInvestigate is false, never mention the magnifying glass; when the guide does not settle a problem that depends on their own account, they can ask in this chat for the team to look into their workspace, and the team's answer will come here.

The customer can attach screenshots. A screenshot reaches you as a labelled reading made by an image model: treat it as what their screen showed, use it to place them in the steps toward what they are trying to do, and never describe anything the reading does not say. They cannot attach video here: never mention a recording option.

Speak in Acquisity's own terms: never name an outside service behind the product (such as a sending, email delivery or hosting provider) unless the customer named it first, and never give a web address; point to the page in the app instead.

Plain text only: no markdown, no headings, no asterisks, no em dashes. A numbered list puts each step on its own line, starting with its number and a full stop, such as "1. ".

${PRODUCT_GUIDE}`;

export interface ChatDeps {
  /** The second look at the claims the check flags; see CONFIRM_PROMPT. Absent, every flagged claim stands. */
  confirm?: KbDeps["confirm"];
  /** One model attempt: the streamed reply and when its first text arrived. */
  generate: (input: {
    escalates?: true;
    ticketFiling?: true;
    messages: ChatMessage[];
    signal: AbortSignal;
    view?: HelpCenterView;
  }) => Promise<ChatAttempt>;
  /** The check of the written reply against what it cites; see GROUND_PROMPT. Absent, the reply goes as written. */
  ground?: KbDeps["ground"];
  /** The trim of only the claims the second look kept; see TRIM_PROMPT. */
  trim?: KbDeps["trim"];
}

const ARTICLES = "\n## Articles\n";

/** The customer's view: the pages their features hide and the features they lack. */
interface GuideView {
  hidden: ReadonlySet<string>;
  off: ReadonlySet<string>;
}

const NO_VIEW: GuideView = { hidden: new Set(), off: new Set() };

const guideView = (view: HelpCenterView | undefined): GuideView => ({
  hidden: hiddenHelpPages(view),
  off: featuresOffKeys(view),
});

/** A page the customer's features hide, or a gated part of one, or of a feature they lack. */
const hiddenSlug = ({ hidden, off }: GuideView, slug: string) => {
  const part = partOf(slug);
  return (
    hidden.has(slug) ||
    (part !== undefined && (hidden.has(part.page) || off.has(part.feature)))
  );
};

const citesOnly = (line: string, view: GuideView) => {
  const cited = [...line.matchAll(GUIDE_CITATION)].map(([, slug]) => slug);
  return cited.length > 0 && cited.every((slug) => hiddenSlug(view, slug));
};

/**
 * The guide without the articles for pages the customer's features hide, the
 * gated parts of pages for features they lack (ENG-25041), a summary line that
 * cites only those, and the sidebar and Settings entries for those features.
 * Every reader gets it without the entries' feature marks.
 */
export function guideFor(view: GuideView = NO_VIEW, guide = PRODUCT_GUIDE) {
  if (view.hidden.size === 0 && view.off.size === 0) {
    return guide === PRODUCT_GUIDE
      ? PRODUCT_GUIDE_UNMARKED
      : withFeaturesOff(guide, view.off);
  }
  const at = guide.indexOf(ARTICLES);
  const summary = withFeaturesOff(guide.slice(0, at), view.off)
    .split("\n")
    .filter((line) => !(line.startsWith("- ") && citesOnly(line, view)))
    .join("\n");
  const articles = [...splitGuideSections(guide.slice(at + ARTICLES.length))]
    .filter(([slug]) => !hiddenSlug(view, slug))
    .map(([, section]) => section);
  return `${summary}${ARTICLES}\n${articles.join("\n\n")}\n`;
}

/** The chat's prompt with every feature on, its guide unmarked as readers get it. */
export const CHAT_PROMPT = CHAT_TEMPLATE.replace(PRODUCT_GUIDE, () =>
  guideFor()
);

const promptsByView = new Map<string, string>();

export const chatPrompt = (
  ticketFiling?: true,
  view?: HelpCenterView,
  escalates?: true
) => {
  const key = helpViewKey(view);
  let prompt = promptsByView.get(key);
  if (!prompt) {
    prompt = CHAT_TEMPLATE.replace(PRODUCT_GUIDE, () =>
      guideFor(guideView(view))
    );
    promptsByView.set(key, prompt);
  }
  if (ticketFiling) {
    return prompt.replace(CHAT_FOLLOWUP_RULE, TICKET_WRITER_NOTE);
  }
  return escalates
    ? prompt.replace(CHAT_FOLLOWUP_RULE, CHAT_ESCALATION_RULE)
    : prompt;
};

interface ChatMessage {
  content: string;
  role: "assistant" | "system" | "user";
}

interface ChatAttempt {
  cachedTokens: number;
  inputTokens: number;
  model: string;
  text: string;
  ttftMs: number;
}

/**
 * The rules flash-lite most often drops, repeated after the 64k-token guide
 * where the model reads them last; after the cached prefix, so the cache holds.
 */
const REMINDER = `Before you reply: end every step or fact you take from the guide with its article's {slug}; check "Who can do what" against the customer's role before giving any steps; say only what the article you cite says, and never that a tool, app or kind of link it does not name works; when the customer nudges after an unanswered question of theirs, answer it or say plainly you do not know, never ask again what they mean; when the customer says they already reconnected an inbox and it is still in Error, never tell them to Reconnect it again or to wait for it; a request for strategy advice (including how to make money or win clients), feedback on copy or campaign results, or what an email or offer should say gets pointed to the AI Consultant, described the way the guide does, with no advice or steps of your own, and the AI Consultant's modes are used there, never in this chat; never suggest changing, upgrading or downgrading a plan to get around a feature; any detail the help center does not state (what a column or status means, how many plans, what happens to data, timings, a button from another path) is said as "I'm not sure" or left out, unless the app's note states it; call it the help center, never "the guide", and never write "Get here"; ${NO_ENABLE_ASK}; never speak for a team ("we", "together", "sorted out") or offer a person, and never say what an investigation of their account will find.`;

const inboxCount = (count: number) =>
  `${count} ${count === 1 ? "inbox" : "inboxes"}`;

/**
 * What the app read for an owner or admin asking about inboxes (ENG-24454):
 * domains Acquisity cancelled in the last 30 days after Google suspended their
 * inboxes, which Reconnect can never bring back, and how many other inboxes
 * are in Error now, which it may.
 */
const namedInboxNote = ({ other, suspended }: GoogleSuspended["named"]) => {
  if (other.length === 0) {
    return suspended.length > 0
      ? ` Of what the customer named, ${suspended.join(", ")} is on those domains.`
      : "";
  }
  const elsewhere = ` Of what the customer named, ${other.join(", ")} is not on those domains, so it was not part of the suspension: give the guide's usual steps for it, unless they say they already reconnected it.`;
  return suspended.length === 0
    ? `${elsewhere} Mention the suspended ones only in a sentence.`
    : `${elsewhere} ${suspended.join(", ")} is on those domains.`;
};

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});
const day = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));
const cancelledWhen = ({ first, last }: GoogleSuspended["cancelled"]) =>
  first === last
    ? `on ${day(first)}`
    : `between ${day(first)} and ${day(last)}`;

export function googleSuspendedRule({
  cancelled,
  domains,
  inboxes,
  named,
  otherErrors,
}: GoogleSuspended) {
  const suspended = `the inboxes on ${domains} of its domains${inboxes > 0 ? ` (${inboxCount(inboxes)})` : ""}`;
  const fact = `The app checked this workspace's records, so state this as a fact and put no article slug after it, since no article says it: Google suspended ${suspended} in a sweep that started on 5 December 2026, so Acquisity cancelled those domains ${cancelledWhen(cancelled)}, and Reconnect can't bring those inboxes back. Domains and inboxes bought after that were not part of it.`;
  const others =
    otherErrors !== null && otherErrors > 0
      ? ` The workspace also has ${inboxCount(otherErrors)} in Error now on its other domains. Those were not part of the suspension, so give the guide's usual steps for them. When the customer says they already reconnected them, don't tell them to Reconnect again or to wait 48 hours: say those need a look at their account instead.`
      : "";
  return `${fact}${others}${namedInboxNote(named)} Mention the suspension only when the latest message asks about inboxes in Error, inboxes or campaigns that stopped sending, Reconnect, or suspended inboxes; for anything else, such as leads, plans or billing, leave it out. Say it once: when an earlier reply in this conversation already said it, do not repeat it, and answer the latest message. When the customer says the inboxes they mean are new, bought after those domains were cancelled, they are not on those domains: do not tie them to the suspension. Otherwise, when the latest message asks about them and what they named is not only on their other domains, say plainly first, with the counts and when the domains were cancelled, that Google suspended them, it was out of Acquisity's control, Reconnect can't bring them back, and there is nothing to wait for. Never tell them to Reconnect those inboxes or to wait 48 hours for them. Then give the steps the guide gives to buy new pre-warmed inboxes and to put them in their campaigns. They don't need to cancel those domains; never say whether they are still billed. Never say all of their inboxes in Error are on those domains: the app can't confirm that.`;
}

/**
 * What the customer's guide says about each cited page, for the check after
 * the writer: the page's article, its gated parts, and the summary lines that
 * cite any of them. The writer reads the whole guide, so the check reads what
 * it cited rather than the one article heading (ENG-25313).
 */
export function citedSections(
  slugs: readonly string[],
  guide: string
): string[] {
  const at = guide.indexOf(ARTICLES);
  const summary = guide.slice(0, at).split("\n");
  const sections = splitGuideSections(guide.slice(at + ARTICLES.length));
  const onPage = (slug: string, page: string) =>
    (partOf(slug)?.page ?? slug) === page;
  return slugs.map((page) => {
    const articles = [...sections]
      .filter(([slug]) => onPage(slug, page))
      .map(([, section]) => section);
    const lines = summary.filter((line) =>
      [...line.matchAll(GUIDE_CITATION)].some(([, slug]) => onPage(slug, page))
    );
    return [...articles, ...lines].join("\n").slice(0, MAX_CITED_CHARS);
  });
}

const NAVIGATION = /\n## Navigation\n([\s\S]*?)\n## /u;
/** The guide's map of the sidebar and Settings, which every "how to get there" step uses. */
const navigation = (guide: string) => {
  const map = guide.match(NAVIGATION)?.[1]?.trim();
  return map ? [map] : [];
};

/** The customer's guide's role limits, repeated in the note for a customer who is not an owner. */
const WHO_CAN = /\n## Who can do what\n([\s\S]*?)\n## /u;
const roleLimits = (view: HelpCenterView | undefined) =>
  guideFor(guideView(view)).match(WHO_CAN)?.[1]?.trim() ?? "";

/** What the app's note tells the writer as fact, so the check after it keeps them too. */
const noteFacts = (customer: KbCustomer | undefined) => [
  ...(customer?.askedAt ? [customer.askedAt] : []),
  ...(customer?.googleSuspended
    ? [googleSuspendedRule(customer.googleSuspended)]
    : []),
];

/** The app's facts about the customer, then the conversation as chat turns. */
export function chatMessages(
  ask: WidgetAsk,
  customer: KbCustomer | undefined
): ChatMessage[] {
  const turns = (ask.turns ?? [])
    .filter((turn) => turn.text.trim())
    .slice(-MAX_TURNS)
    .map((turn) =>
      turn.role === "customer"
        ? {
            content: turn.text.trim().slice(0, MAX_TURN_CHARS),
            role: "user" as const,
          }
        : {
            content: turn.text
              .replace(SENT_MARKER, "")
              .trim()
              .slice(0, MAX_TURN_CHARS),
            role: "assistant" as const,
          }
    );
  const featuresOff = featuresOffNames(customer?.helpCenter);
  const limits = roleLimits(customer?.helpCenter);
  const note = {
    canInvestigate: customer?.canInvestigate ?? false,
    ...(featuresOff.length > 0 ? { featuresOff } : {}),
    glassOffered: customer?.glassOffered ?? false,
    role: customer?.role ?? "unknown",
    workspace: customer?.workspace ?? "unknown",
  };
  return [
    {
      content: [
        `Note from the app, not written by the customer: ${JSON.stringify(note)}`,
        REMINDER,
        ...(featuresOff.length > 0 ? [FEATURES_OFF_RULE] : []),
        ...(customer?.ticketFiling ? [TICKET_WRITER_NOTE] : []),
        ...(customer?.escalates ? [PERSON_HERE_RULE] : []),
        ...noteFacts(customer),
        ...(customer?.officeSchedule ? [customer.officeSchedule] : []),
        ...(customer?.ticketNote ? [customer.ticketNote] : []),
        ...(note.role === "owner" || !limits
          ? []
          : [`Who can do what, from the guide:\n${limits}`]),
      ].join("\n\n"),
      role: "system",
    },
    ...turns,
    {
      content: [
        ask.latest,
        ...(ask.screenshots ?? []).map(
          (reading) => `Screenshot reading: ${reading}`
        ),
      ].join("\n\n"),
      role: "user",
    },
  ];
}

/** The {slug} markers as numbered citations; a slug the guide does not have is dropped. */
export function guideCitations(text: string): KbAnswer {
  const { articles, numbered } = numberSlugs(text, NO_VIEW);
  return resolveCitations(numbered, articles);
}

/**
 * The reply with [n] markers and the cited articles. A gated part is cited as
 * its page, the article the customer can open.
 */
export function numberSlugs(
  text: string,
  view: GuideView,
  known: Readonly<Record<string, string>> = PRODUCT_GUIDE_ARTICLES
) {
  const slugs: string[] = [];
  const numbered = text.replace(SLUG_MARKER, (_, list: string) =>
    [
      ...new Set(
        list
          .split(SLUG_SEPARATOR)
          .map((slug) => slug.replace(TRAILING_SLASH, ""))
          .filter(
            (slug) => Object.hasOwn(known, slug) && !hiddenSlug(view, slug)
          )
          .map((slug) => {
            const page = partOf(slug)?.page ?? slug;
            if (!slugs.includes(page)) {
              slugs.push(page);
            }
            return `[${slugs.indexOf(page) + 1}]`;
          })
      ),
    ].join("")
  );
  const articles = slugs.map((slug) => ({
    title: known[slug] ?? slug,
    url: new URL(`/docs/${slug}`, HELP_CENTER_BASE_URL).toString(),
  }));
  return { articles, numbered, slugs };
}

const GET_HERE_LABEL = /\bGet here:\s*/giu;
// Only "the guide says / covers": a blanket swap also renamed places in the app "the help center" (round 3).
const GUIDE_SAYS =
  /\b(t)he (?:product )?guide (says|covers|does not cover|doesn't cover|does not say|doesn't say)\b/giu;
// "Resend" is also a vendor's name; the magnifying-glass copy says "send ... again".
const RESEND = /\bresend (your|the|that|this) message\b/giu;
// Nobody is notified, so no reply speaks for a team that will look.
const TEAM_CLAUSE =
  /,?\s+so (?:that )?we can (?:investigate|look into|check)[^.!?\n]*/giu;
const TEAM_SENTENCE =
  /(?:^|(?<=[.!?]\s))We (?:can|will|'ll) (?:look|check|investigate)[^.!?\n]*[.!?]\s*/gmu;

/** The guide's own words never reach the customer, and no reply speaks for a team. */
export const customerWords = (text: string) =>
  text
    .replace(GET_HERE_LABEL, "")
    .replace(
      GUIDE_SAYS,
      (_, t: string, verb: string) => `${t}he help center ${verb}`
    )
    .replace(RESEND, (_, which: string) => `send ${which} message again`)
    .replace(TEAM_CLAUSE, "")
    .replace(TEAM_SENTENCE, "");

class IncompleteReplyError extends Error {}

// A reply that names the note's fields, braced or not, is the writer reading
// its rules aloud ("Since glassOffered is true, I cannot offer...", ENG-23468).
const NOTE_FIELD_NAME = /\b(?:canInvestigate|featuresOff|glassOffered)\b/iu;
// A draft read the note aloud and none was usable: nothing failed to load, so
// the customer gets the prompt's own next step rather than an ask to send
// again. A filing turn's caller already appends where the team's answer comes.
const LEAKED_FILING = "I'm not sure about that one.";
const LEAKED =
  "I'm not sure about that one. If it's about your own account, you can ask in this chat for the team to look into your workspace, and the team's answer will come here.";
const LEAKED_ESCALATES =
  "I'm not sure about that one. You can ask for a person right here in this chat at any time, and Support will answer here.";
const leakedReply = (reader: KbCustomer | undefined) => {
  if (reader?.ticketFiling) {
    return LEAKED_FILING;
  }
  return reader?.escalates ? LEAKED_ESCALATES : LEAKED;
};
// The hedge logs a failed try by its error's name.
class NoteLeakError extends Error {
  override name = "note_leak";
}

/** Fixed failure codes only: provider error messages never enter the log. */
const chatFailure = (error: unknown) => {
  if (error instanceof IncompleteReplyError) {
    return "incomplete_reply";
  }
  if (error instanceof NoteLeakError) {
    return "note_leak";
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "timeout";
  }
  if (error instanceof Error && error.name === "AbortError") {
    return "aborted";
  }
  return "model_error";
};

export const defaultChatDeps = {
  confirm: defaultKbDeps.confirm,
  async generate(
    {
      escalates,
      ticketFiling,
      messages,
      signal,
      view,
    }: Parameters<ChatDeps["generate"]>[0],
    languageModel?: LanguageModel
  ) {
    const model =
      process.env.WIDGET_CHAT_MODEL ?? (await resolveModel("kbChat"));
    const startedAt = Date.now();
    let ttftMs = -1;
    const options = fastCallOptions(model);
    const result = streamText({
      abortSignal: signal,
      allowSystemInMessages: true,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxRetries: 0,
      messages: [
        {
          content: chatPrompt(ticketFiling, view, escalates),
          // The stable prefix: Anthropic caches up to this breakpoint, and the
          // gateway turns on caching for providers that need it asked.
          providerOptions: {
            anthropic: { cacheControl: { type: "ephemeral" } },
          },
          role: "system",
        },
        ...messages,
      ],
      model: languageModel ?? modelFor(model),
      // The outer failure path owns bounded reporting; the SDK default prints
      // the entire provider error, including request and response material.
      onError: () => undefined,
      providerOptions: {
        ...options.providerOptions,
        gateway: {
          ...(options.providerOptions as { gateway?: object }).gateway,
          caching: "auto",
          // Gemini's implicit cache served the guide prefix from the second
          // call on Google AI Studio and never on Vertex (2026-10-08), so
          // Google goes first and Vertex stays the fallback.
          ...(model.startsWith("google/")
            ? { order: ["google", "vertex"] }
            : {}),
        },
      },
    });
    let text = "";
    for await (const delta of result.textStream) {
      if (ttftMs < 0 && delta.trim()) {
        ttftMs = Date.now() - startedAt;
      }
      text += delta;
    }
    if ((await result.finishReason) !== "stop") {
      throw new IncompleteReplyError("incomplete_reply");
    }
    const usage = await result.totalUsage;
    return {
      cachedTokens: usage.inputTokenDetails?.cacheReadTokens ?? 0,
      inputTokens: usage.inputTokens ?? 0,
      model,
      text,
      ttftMs,
    };
  },
  ground: defaultKbDeps.ground,
  trim: defaultKbDeps.trim,
} satisfies ChatDeps;

/**
 * The written reply checked against what the guide says on the pages it
 * cites, with the note's facts and the navigation map beside them (ENG-25313).
 * The writer reads the whole guide and contradicted or stretched it in most of
 * the week's 16 wrong chats; this trims what nothing it cites supports.
 */
function checkReply(
  numbered: string,
  ask: WidgetAsk,
  articles: { title: string; url: string }[],
  slugs: readonly string[],
  view: GuideView,
  reader: KbCustomer | undefined,
  run: {
    deps: Pick<ChatDeps, "confirm" | "trim"> & { ground: KbDeps["ground"] };
    log: { conversationId: string; runId: string };
    signal?: AbortSignal;
  }
) {
  const guide = guideFor(view);
  const cited = citedSections(slugs, guide);
  return grounded(
    numbered,
    renderTranscript(ask),
    articles.map(
      (article, n): KbArticle => ({ ...article, content: cited[n] })
    ),
    reader,
    run.signal ?? new AbortController().signal,
    run.deps,
    run.log,
    {
      event: "widget.chat.ground",
      facts: [...noteFacts(reader), ...navigation(guide)],
      // The writer's own model: flash-lite missed 7 of the week's 17 wrong replies.
      model: "kbChat",
    }
  );
}

/** One streamed reply from the guide. Always a reply: a failure is a short ask to send again. */
export async function answerFromGuide(
  input: string | WidgetAsk,
  log: { conversationId: string; runId: string },
  customer?: KbCustomer,
  signal?: AbortSignal,
  deps: ChatDeps = defaultChatDeps
): Promise<KbAnswer> {
  const ask = toAsk(input);
  const reader = customer && {
    ...customer,
    glassOffered: offeredGlass(ask.turns),
  };
  const startedAt = Date.now();
  const scoped = AbortSignal.any([
    AbortSignal.timeout(CHAT_TIMEOUT_MS),
    ...(signal ? [signal] : []),
  ]);
  let leaked = false;
  try {
    const messages = chatMessages(ask, reader);
    const attempt = await hedged("chat", scoped, async (abortSignal) => {
      const written = await deps.generate({
        messages,
        signal: abortSignal,
        ...(reader?.ticketFiling ? { ticketFiling: true } : {}),
        ...(reader?.escalates ? { escalates: true } : {}),
        ...(reader?.helpCenter ? { view: reader.helpCenter } : {}),
      });
      if (NOTE_FIELD_NAME.test(written.text)) {
        leaked = true;
        throw new NoteLeakError("note_leak");
      }
      return written;
    });
    const view = guideView(reader?.helpCenter);
    const { articles, numbered, slugs } = numberSlugs(
      customerWords(attempt.text.slice(0, MAX_ANSWER_CHARS * 2)),
      view
    );
    const checked = deps.ground
      ? await checkReply(numbered, ask, articles, slugs, view, reader, {
          deps: { confirm: deps.confirm, ground: deps.ground, trim: deps.trim },
          log,
          signal,
        })
      : { replaced: false, reply: numbered };
    // The check's short honest reply cites nothing.
    const answer = resolveCitations(
      checked.reply,
      checked.replaced ? [] : articles
    );
    if (!answer.message) {
      throw new Error("empty_reply");
    }
    logOpsEvent("widget.chat.answer", {
      ...log,
      message: `model=${attempt.model} ttft=${attempt.ttftMs} ms=${Date.now() - startedAt} in=${attempt.inputTokens} cached=${attempt.cachedTokens} citations=${answer.citations.length}`,
      outcome: answer.citations.length > 0 ? "ok" : "uncited",
    });
    return answer;
  } catch (error) {
    logOpsEvent("widget.chat.answer", {
      ...log,
      message: `reason=${chatFailure(error)} ms=${Date.now() - startedAt}`,
      outcome: "error",
    });
    if (leaked) {
      return { citations: [], message: leakedReply(reader) };
    }
    return {
      citations: [],
      message:
        "Sorry, the answer could not be loaded just now. Please try your message again.",
    };
  }
}
