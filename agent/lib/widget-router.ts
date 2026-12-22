import { z } from "zod";
import { logOpsEvent } from "./ops-log.js";
import { escalatesToFixy } from "./widget-escalation.js";
import {
  askJev,
  FRONT_DOOR_JEV_MS,
  fallbackReason,
  JEV_URL,
  jevKey,
} from "./widget-next-action.js";

/**
 * Front-door intent router for the support widget, backed by TypeSafe's Jev
 * (a System One model: typed, calibrated decisions, no generated text).
 *
 * @remarks
 * Runs on the raw customer message. It never calls tools, never sees account
 * data, and never writes the reply; it only scores what the message is. It no
 * longer picks a lane (ENG-14841): only the customer's explicit "Investigate my
 * workspace" (`mode: "investigate"`), a teammate or an owner's recording starts
 * an investigation, so a message without one always ends at the front door in a
 * fixed refund or ticket redirect, the one help-center writer or, when the
 * customer asks for a person, a handoff. A missing key or a Jev failure scores
 * everything zero, which is a help-center answer, except a message that is only
 * an ask for a person (`PERSON_ASK`), which still reaches one. Inside an investigation the
 * same call decides whether the app offers its screen recording button.
 */

const TYPESAFE_MODEL = "jev-latest";
const ROUTER_TIMEOUT_MS = 5000;
// The accepted question (4,000) with up to three screenshot readings (1,500
// each) plus the full history budget and its labels (16,230 at most) fit inside this, so the cap
// never cuts anything; the latest message leads regardless.
const MAX_STATE_CHARS = 17_000;

/**
 * Below this, an explicit ask for a person was not what the customer wrote.
 * Measured 2026-10-07, five Jev runs each: explicit asks scored 0.71 to 0.97
 * ("Human agent" 0.71 to 0.73, which never handed off at 0.8), and messages
 * that only mention a person scored 0.11 to 0.45.
 */
export const HUMAN_REQUEST_SCORE = 0.6;
/** At or above this, the customer asked for a ticket. */
const TICKET_REQUEST = 0.5;
/** At or above this, the customer asked for a refund. */
const REFUND_REQUEST = 0.5;
/** At or above this, the customer asked for something Acquisity does not do (ENG-22153). Not yet measured against real asks. */
const FEATURE_REQUEST = 0.5;
/** At or above this, the customer asked to cancel their plan or account. */
const CANCEL_REQUEST = 0.5;
/** At or above this, the customer is reporting a bug, and the app asks for a screen recording. */
const BUG_REPORT = 0.7;
/** At or above this, the customer asks or offers to send a screen recording, and the app offers one. */
const RECORDING_REQUEST = 0.5;
/**
 * Below this, the customer has said nothing they need beyond a person.
 * Measured 2026-10-13: bare asks and greetings scored 0.06 to 0.16; a person
 * plus a question, a problem or an earlier problem scored 0.68 to 0.95.
 * Asking when a person is available, the hours or holiday closures scored
 * below it until the wording named them.
 */
const NEED_STATED = 0.5;

/**
 * One customer message, kept apart from the conversation around it. Every
 * front-door stage judges `latest`; `turns` exist only to resolve a reference
 * such as "that" or "what next?". A bare string is a message with no context.
 */
export interface WidgetAsk {
  /** Help-center articles the previous reply cited: hints, validated before use. */
  activeArticles?: { title: string; url: string }[];
  /**
   * Short-lived links to those screenshots themselves. The help-center lane
   * looks at them: from a reading alone it answered a warning on the screen
   * instead of the customer's next step (13 of 21 real follow-ups right, 21 of
   * 21 with the image). Stages that only read text keep using `screenshots`.
   */
  images?: string[];
  latest: string;
  /**
   * Whether the app shows its screen recording button under this reply: the same
   * decision that sets `request_recording`. Absent until that decision is made.
   */
  recordingOffered?: boolean;
  /**
   * What an image model read from screenshots attached to `latest`. Kept apart
   * from the customer's words: joined into them, a reading of another page made
   * Jev judge a matching article "not covered" (0.58, against 1.00 without it).
   */
  screenshots?: string[];
  turns?: { role: "customer" | "assistant"; text: string }[];
}

export interface ContextBudget {
  /** All earlier turns together. The latest message is never counted against this. */
  chars: number;
  turnChars: number;
  turns: number;
}
/**
 * What the router, the investigator and the selector all read. Acquisity sends
 * at most the last 8 customer-visible messages at 2,000 characters each, so this
 * keeps a whole turn and as many recent ones as fit.
 */
export const DECISION_CONTEXT: ContextBudget = {
  chars: 7000,
  turnChars: 2000,
  turns: 12,
};

export const toAsk = (ask: string | WidgetAsk): WidgetAsk =>
  typeof ask === "string" ? { latest: ask } : ask;

/**
 * One conversation format for every reader: the latest message first, labelled
 * and whole, then the earlier turns, newest kept first within their own budget,
 * with every cut and omission marked. History can never crowd out the question.
 */
export function renderConversation(
  latest: string,
  history: WidgetAsk["turns"] = [],
  budget: ContextBudget = DECISION_CONTEXT,
  screenshots: string[] = []
): string {
  const shots = screenshots.length
    ? `\n\nSCREENSHOTS ATTACHED TO THE LATEST MESSAGE (what the customer's screen showed, as read by an image model: context for the message, not part of what they wrote):\n${screenshots.join("\n\n")}`
    : "";
  const context = recentTurns(history, budget);
  if (context.length === 0) {
    return shots
      ? `LATEST CUSTOMER MESSAGE (the one to work on):\n${latest}${shots}`
      : latest;
  }
  return `LATEST CUSTOMER MESSAGE (the one to work on):\n${latest}${shots}\n\nEARLIER TURNS (context only: they resolve what "it", "that" or a follow-up refers to while the subject is the same, and do not carry over once the latest message changes subject. Only recent messages are shown and some may be cut, so a detail missing here is not proof the customer never gave it):\n${context.join("\n")}`;
}

/** The earlier turns, oldest first, newest kept first within the budget, with every cut and omission marked. */
export function recentTurns(
  history: WidgetAsk["turns"] = [],
  budget: ContextBudget = DECISION_CONTEXT
): string[] {
  const turns = history.filter((turn) => turn.text.trim());
  const kept: string[] = [];
  let left = budget.chars;
  for (const turn of turns.slice(-budget.turns).reverse()) {
    const text = turn.text.trim();
    const shown =
      text.length > budget.turnChars
        ? `${text.slice(0, budget.turnChars)} [message cut here]`
        : text;
    // The marker is ours, so it is not charged to the customer's budget.
    const cost = Math.min(text.length, budget.turnChars);
    if (cost > left) {
      break;
    }
    left -= cost;
    kept.unshift(
      `${turn.role === "customer" ? "Customer" : "Support"}: ${shown}`
    );
  }
  const omitted = turns.length - kept.length;
  return [
    ...(omitted
      ? [`[${omitted} older message${omitted === 1 ? "" : "s"} not shown]`]
      : []),
    ...kept,
  ];
}

export const RECORDING_RULE =
  "They cannot attach video or other files here. recordingOffered says whether the app shows a small Record my screen button at the bottom of your reply. When it is true, mention the button only when a recording would actually help pin the problem down, such as when they ask or offer to send one or when their words do not show what went wrong, and then in a few words; otherwise say nothing about it, and never repeat a mention Support already made earlier in the conversation unless they ask or offer to send a recording again. This recording guidance takes precedence over general rules against repetition. You may still ask for the one detail you need. When it is true, never send them anywhere else to record, send or report the problem, such as another recording tool, a feedback form, email or another chat button, even when an article says to: they are already in the support chat, and the Record my screen button on your reply is the way to send it. When it is false, never mention a recording option or button, and never say a recording is impossible.";

/** The ask as the router reads it. */
export const renderAsk = (
  input: string | WidgetAsk,
  budget: ContextBudget = DECISION_CONTEXT
): string => {
  const ask = toAsk(input);
  return renderConversation(ask.latest, ask.turns, budget, ask.screenshots);
};

// Foreman can never act on an account, so an investigation's reply may say it
// cannot make changes only when the customer asked for one.
const ASKS_FOR_ACTION = {
  instructions:
    "The customer asks the assistant to CHANGE something on their behalf: to launch, enable, turn on, fix, cancel, add, connect or set something up for them. Asking for a ticket to be opened, a bug to be reported or a refund is NOT this. Asking the assistant to check, look at, look up, verify or explain something about their account is NOT this, because reading is a question and not a change.",
  type: "noul",
} as const;

const QUESTIONS = {
  // Asked in the same request, so it costs nothing. A feature request is filed
  // for Fixy's #feature-requests grouping (ENG-22153).
  asks_for_feature: {
    instructions:
      'The latest message asks for a new feature, integration, setting or option to be added to Acquisity, or asks whether one could be built or offered in future. A question about whether Acquisity has or can do something, or how or where to do it ("is there", "can we", "can I connect", "where do I find"), is NOT this, even when the answer may be no: only a message that says they want it added counts. Also NOT this: reporting something that is broken or complaining about how a feature behaves, asking for advice about their own business, deals or pricing, thanking for or commenting on a request already passed on, asking for a refund or a ticket, or asking about a feature that is turned off for their workspace or plan.',
    type: "noul",
  },
  asks_for_human: {
    instructions:
      "The customer explicitly requests a conversation with a human support representative, or asks for their question to be escalated or passed on to a person. Asking for a bug report or ticket for engineering is not this. Asking where to find or how to use a named product feature (such as Niche Researcher or AI SDR) is not a request for a person.",
    type: "noul",
  },
  // A refund needs a look at billing and a ticket, which only an investigation
  // can do: members are pointed to their owner, owners to the toggle.
  asks_for_refund: {
    instructions:
      "The customer asks for a refund, their money back or a charge to be reversed, or the latest message continues such a request from the earlier turns, for example by saying which charge it was or why they want it back. Asking how refunds work in general, or what a charge was for, without asking for money back is NOT this.",
    type: "noul",
  },
  // Filing a ticket is the one thing Foreman can do for a customer, and only an
  // investigation does it, so an owner asking for one is pointed to the toggle.
  asks_for_ticket: {
    instructions:
      "The customer asks for a ticket to be opened, filed, raised or escalated to engineering or the technical team, or asks to report a bug.",
    type: "noul",
  },
  // Asked in the same request, so it costs nothing. A cancel goes to Fixy, as a
  // refund does (ENG-21094).
  asks_to_cancel: {
    instructions:
      "The customer asks to cancel their subscription, plan or account, or to stop being billed, or the latest message continues such a request from the earlier turns. Asking how cancelling works or what happens if they cancel, without asking to cancel, is NOT this. Switching to another paid plan is NOT this. Cancelling or pausing a campaign, sequence, inbox or other item inside the product is NOT this.",
    type: "noul",
  },
  // Asked in the same request, so it costs nothing. Like reports_bug, it only
  // decides whether an investigation offers the app's recording button.
  // "can i send a screen reco0rding" slipped past a pattern and got a Loom tip.
  offers_recording: {
    instructions:
      "The customer asks whether they can send, share or show a screen recording or video of their problem, or offers to record one. A question about how to record something inside the product, or a problem with a recording feature, is NOT this.",
    type: "noul",
  },
  // Asked in the same request, so it costs nothing. It only decides whether an
  // investigation offers a screen recording next to its reply.
  reports_bug: {
    instructions:
      "The customer reports something in the product not working as it should: an error message, a page or button that does nothing or breaks, something that fails to load, save, send or generate, or a result that is wrong. A how-to question, a billing or refund request, a request for a change, or a message that only answers a question Support just asked is NOT this.",
    type: "noul",
  },
  // Asked in the same request, and only with escalation on, where it counts as
  // a refund, so a double charge reaches Fixy before the customer has asked for
  // the money back (ENG-21231).
  reports_double_charge: {
    instructions:
      "In the latest message the customer says they were charged or billed twice, or more than once, for the same thing, or the latest message continues such a report from the earlier turns, whether or not they ask for the money back. A question about what a single charge was for is NOT this, and neither is a latest message about something else.",
    type: "noul",
  },
  // Asked in the same request, so it costs nothing. It only decides what an
  // after-hours ask for a person gets when there is nothing to act on (ENG-15262).
  states_need: {
    instructions:
      "Ignoring any request to talk to a person, the customer still asks something about the product or describes a problem, in the latest message or earlier in the conversation. Asking where to find or how to use a named feature counts, as does 'my campaign stopped', and so does asking when the team or a person is available, the support hours, or holiday closures; 'can I talk to someone' alone does not.",
    type: "noul",
  },
} as const;

const { reports_double_charge: _onlyEscalating, ...WITHOUT_DOUBLE_CHARGE } =
  QUESTIONS;

const responseSchema = z.object({
  answers: z.object({
    asks_for_feature: z.object({ noul: z.number().min(0).max(1) }).optional(),
    asks_for_human: z.object({ noul: z.number().min(0).max(1) }),
    asks_for_refund: z.object({ noul: z.number().min(0).max(1) }).optional(),
    asks_for_ticket: z.object({ noul: z.number().min(0).max(1) }).optional(),
    asks_to_cancel: z.object({ noul: z.number().min(0).max(1) }).optional(),
    offers_recording: z.object({ noul: z.number().min(0).max(1) }).optional(),
    reports_bug: z.object({ noul: z.number().min(0).max(1) }).optional(),
    reports_double_charge: z
      .object({ noul: z.number().min(0).max(1) })
      .optional(),
    states_need: z.object({ noul: z.number().min(0).max(1) }).optional(),
  }),
});

export interface WidgetRoute {
  asksForHuman: number;
  /** The customer is reporting a bug, so an investigation offers a screen recording. */
  bug?: boolean;
  /** The customer asked to cancel their plan or account, which goes to Fixy. */
  cancel?: boolean;
  /** Why Jev gave no route, for the log: a fixed code and the time it took. */
  failure?: string;
  /** The customer asked for something Acquisity does not do, which is filed as a feature request. */
  feature?: boolean;
  /** Scored and below the bar: the customer has said nothing they need beyond a person. */
  noNeed?: boolean;
  /** A message in the turn is only an ask for a person (`PERSON_ASK`), whatever Jev scored. */
  personAsk?: boolean;
  /** The customer asks or offers to send a screen recording, so an investigation offers one. */
  recording?: boolean;
  /** The customer asked for a refund, which only an investigation can file. */
  refund?: boolean;
  source: "jev" | "fallback";
  /** The customer asked for a ticket, which only an investigation can file. */
  ticket?: boolean;
}

/** Everything scored zero: a help-center answer, never an investigation or a handoff. */
const FALLBACK: WidgetRoute = { asksForHuman: 0, source: "fallback" };

type FetchLike = (
  input: string,
  init: {
    body: string;
    headers: Record<string, string>;
    method: "POST";
    signal: AbortSignal;
  }
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** How much of Foreman's previous reply the router reads: its end, where it asks or points. */
const PREVIOUS_REPLY_CHARS = 2000;
/** How much of the latest message the router reads: its start, where the ask usually is. */
const LATEST_CHARS = 4000;

/**
 * The router's input, after Fin's feedback classifier (ENG-14932): Foreman's
 * previous reply, then the customer's latest message as the answer to it, so
 * "Can you escalate this?" after a reply that did not help reads as the ask it
 * is. The other turns follow as usual, so a refund named earlier still
 * continues. Without a previous reply it is the shared format.
 */
export function routerInput(input: string | WidgetAsk): string {
  const ask = toAsk(input);
  const turns = ask.turns ?? [];
  const last = turns.map((turn) => turn.role).lastIndexOf("assistant");
  if (last < 0) {
    return renderAsk(ask);
  }
  const previous = turns[last].text.trim();
  const latest =
    ask.latest.length > LATEST_CHARS
      ? `${ask.latest.slice(0, LATEST_CHARS)} [message cut here]`
      : ask.latest;
  const rest = renderConversation(
    latest,
    turns.filter((_, n) => n !== last),
    DECISION_CONTEXT,
    ask.screenshots
  );
  return `FOREMAN'S PREVIOUS REPLY, which the latest message answers:\n${previous.length > PREVIOUS_REPLY_CHARS ? `[start cut] ${previous.slice(-PREVIOUS_REPLY_CHARS)}` : previous}\n\n${rest.startsWith("LATEST CUSTOMER MESSAGE") ? rest : `LATEST CUSTOMER MESSAGE (the one to work on):\n${rest}`}`;
}

/**
 * A message that is only an ask for a person ("human agent", "live agent",
 * "I need to speak to a live agent"). Jev scored bare "human agent" under the
 * bar in 19 of 83 chats in the 30 days to 27 Nov 2026 (ENG-21230), and a
 * failed call scores it zero, so this match routes it whatever Jev says. A
 * bare "the agent" needs a verb, since it can answer Foreman's own question.
 */
const PERSON_ASK =
  /^(?:(?:hi|hello|hey)[\s,.!]+)?(?:please[\s,]+)?(?:(?:can|could|may) (?:i|you) |i(?: want| need| would like|['’]d like) )?(?:(?:(?:to )?(?:speak|talk|chat)(?: to| with)?|(?:connect|get|put|transfer|pass|send|hand) (?:me|this)(?: off| over| through| on)?(?: to| with)?) (?:an? |the )?|(?:an? )?)(?:live |human |real )?(?:agent|person|human|representative|rep)(?:[\s,]+please)?(?: now)?[\s.!?]*$/i;

const SPACES = /\s+/g;
const OUTER_QUOTES = /^["'“‘]|["'”’]$/g;
const QUEUED_MESSAGES = /\n\s*\n/;

const bareAsk = (message: string) =>
  PERSON_ASK.test(
    message.replace(SPACES, " ").trim().replace(OUTER_QUOTES, "")
  );

interface RouteOptions {
  apiKey?: string;
  fetch?: FetchLike;
  signal?: AbortSignal;
}

/**
 * Jev's route, plus `personAsk` when the turn is nothing but asks for a person
 * (queued messages are joined by blank lines, so each part must be one). A
 * fallback route has no need score, so it states no need only when no earlier
 * customer turn says more than such an ask either.
 */
export async function routeWidgetMessage(
  ask: string | WidgetAsk,
  opts?: RouteOptions
): Promise<WidgetRoute> {
  const route = await scoreWidgetMessage(ask, opts);
  const { latest, turns = [] } = toAsk(ask);
  const onlyAsks = (text: string) =>
    text
      .split(QUEUED_MESSAGES)
      .filter((part) => part.trim())
      .every(bareAsk);
  if (!(latest.trim() && onlyAsks(latest))) {
    return route;
  }
  const saidMore = turns.some(
    (turn) => turn.role === "customer" && !onlyAsks(turn.text)
  );
  return {
    ...route,
    personAsk: true,
    ...(route.source === "fallback" && !saidMore ? { noNeed: true } : {}),
  };
}

async function scoreWidgetMessage(
  ask: string | WidgetAsk,
  opts?: RouteOptions
): Promise<WidgetRoute> {
  const apiKey = opts?.apiKey ?? jevKey();
  if (!apiKey) {
    return FALLBACK;
  }
  const startedAt = Date.now();
  try {
    const response = await askJev(
      escalatesToFixy() ? QUESTIONS : WITHOUT_DOUBLE_CHARGE,
      routerInput(ask).slice(0, MAX_STATE_CHARS),
      apiKey,
      {
        fetch: opts?.fetch,
        signal: opts?.signal,
        timeoutMs: FRONT_DOOR_JEV_MS,
      }
    );
    const { answers } = responseSchema.parse(response);
    const flag = (score: number | undefined, bar: number) =>
      (score ?? 0) >= bar;
    const refund =
      flag(answers.asks_for_refund?.noul, REFUND_REQUEST) ||
      (escalatesToFixy() &&
        flag(answers.reports_double_charge?.noul, REFUND_REQUEST));
    const ticket = flag(answers.asks_for_ticket?.noul, TICKET_REQUEST);
    const feature = flag(answers.asks_for_feature?.noul, FEATURE_REQUEST);
    // With escalation off a cancel changes nothing, so the old person-ask
    // invitation still stands.
    const cancel =
      escalatesToFixy() && flag(answers.asks_to_cancel?.noul, CANCEL_REQUEST);
    return {
      asksForHuman: answers.asks_for_human.noul,
      source: "jev",
      ...(flag(answers.reports_bug?.noul, BUG_REPORT) ? { bug: true } : {}),
      ...(cancel ? { cancel: true } : {}),
      ...(feature ? { feature: true } : {}),
      // A refund, cancel, ticket or feature ask is a need, whatever states_need scored.
      ...(answers.states_need &&
      !(
        refund ||
        cancel ||
        ticket ||
        feature ||
        flag(answers.states_need.noul, NEED_STATED)
      )
        ? { noNeed: true }
        : {}),
      ...(flag(answers.offers_recording?.noul, RECORDING_REQUEST)
        ? { recording: true }
        : {}),
      ...(refund ? { refund: true } : {}),
      ...(ticket ? { ticket: true } : {}),
    };
  } catch (error) {
    return {
      ...FALLBACK,
      failure: `reason=${fallbackReason(error)} ms=${Date.now() - startedAt}`,
    };
  }
}

/** At or above this, the customer asked for a change on their account (the front door's action bar). */
const CHANGE_REQUEST = 0.8;
const changeSchema = z.object({
  answers: z.object({ asks_for_action: z.object({ noul: z.number() }) }),
});

/**
 * Jev's one question at the finish of an investigation: did the customer ask
 * us to change something for them? Only then may the reply say it cannot make
 * changes. Any failure is "no", so the reply never says it unasked.
 */
export async function asksForChange(
  conversation: string,
  opts?: { apiKey?: string; fetch?: FetchLike; signal?: AbortSignal }
): Promise<boolean> {
  const apiKey = opts?.apiKey ?? jevKey();
  if (!apiKey) {
    return false;
  }
  const doFetch = (opts?.fetch ?? fetch) as unknown as FetchLike;
  const timeout = AbortSignal.timeout(ROUTER_TIMEOUT_MS);
  try {
    const response = await doFetch(JEV_URL, {
      body: JSON.stringify({
        model: TYPESAFE_MODEL,
        questions: { asks_for_action: ASKS_FOR_ACTION },
        state: conversation.slice(0, MAX_STATE_CHARS),
      }),
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      method: "POST",
      signal: opts?.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
    });
    if (!response.ok) {
      return false;
    }
    const { answers } = changeSchema.parse(await response.json());
    return answers.asks_for_action.noul >= CHANGE_REQUEST;
  } catch {
    return false;
  }
}

const RECORDING_OFFER =
  /\bscreen[\s-]?(?:record|cast|capture)|\brecord(?:ing)?\s+(?:of\s+)?(?:my|the)\s+screen|\b(?:send|share|upload|attach|record|show)\b[^.?!]{0,40}\b(?:video|loom|jam)\b/i;

/** A cheap extra trigger beside Jev's offers_recording, which is what catches typos and rewordings. */
export const offersRecording = (message: string) =>
  RECORDING_OFFER.test(message.slice(0, 4000));

export function logRouteDecision(
  fields: { conversationId: string; runId: string },
  route: WidgetRoute
) {
  logOpsEvent("widget.router.decision", {
    conversationId: fields.conversationId,
    decision: route.source,
    message: `human=${route.asksForHuman.toFixed(2)}${route.refund ? " refund" : ""}${route.cancel ? " cancel" : ""}${route.feature ? " feature" : ""}${route.ticket ? " ticket" : ""}${route.bug ? " bug" : ""}${route.recording ? " recording" : ""}${route.noNeed ? " no_need" : ""}${route.personAsk ? " person_ask" : ""}${route.failure ? ` ${route.failure}` : ""}`,
    runId: fields.runId,
  });
}
