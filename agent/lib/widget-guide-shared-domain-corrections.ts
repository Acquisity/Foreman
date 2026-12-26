import type { GuideCorrection } from "./widget-guide-correction-type.js";

const INBOX = String.raw`\binbox(?:es)?\b`;
const ONE = String.raw`(?:(?:a|an|one|the|single|individual|only|just)\s+)*`;
const CANT = String.raw`\b(?:can['’]?t|cannot|can not|not able to|unable to)`;
const ALONE = String.raw`\b(?:on (?:its|their) own|by (?:itself|themselves)|alone|separately|individually)\b`;
const ITS_DOMAIN = String.raw`(?:(?:its|their|the(?: whole)?) )?domains?\b`;
/**
 * Words in the inbox's own clause that tie it to its domain: "on its own",
 * "without (cancelling) its domain", "and keep the domain", "except with its
 * domain".
 */
const WITH_ITS_DOMAIN = String.raw`(?:${ALONE}|\bwithout (?:cancell?ing )?${ITS_DOMAIN}|\b(?:(?:and|but) keep|while keeping) ${ITS_DOMAIN}|\b(?:only|except) (?:with|along with|together with|by cancell?ing) ${ITS_DOMAIN})`;
/** One clause: up to the next full stop, semicolon, comma or colon. */
const CLAUSE = String.raw`[^.;,:\n]*`;
/** An inbox said not to cancel, with nothing in its clause tying it to its domain. */
const UNTIED = String.raw`(?![^.;,:\n]*${WITH_ITS_DOMAIN})`;
const NOT_CANCELLABLE = String.raw`(?:${CANT} be cancell?ed\b|\b(?:is|are)(?:n['’]t| not) cancell?able\b)`;
const CANT_CANCEL = String.raw`(?:${CANT}|\bno way to|\bnot possible to) cancel ${ONE}${INBOX}`;

/**
 * An inbox said not to cancel with nothing in its clause tying it to its
 * domain: read alone it says an inbox can never be stopped, though cancelling
 * its domain does it (ENG-25807). The inbox as subject comes a few words
 * before its verb, so "Cancel your plan, domains or inboxes", including what
 * to do when something can't be cancelled" isn't read as one. An inbox said
 * to cancel on its own is refused too.
 */
const INBOX_NEVER_CANCELLED = new RegExp(
  String.raw`${INBOX}${UNTIED}[^.;,:"\n]{0,20}?${NOT_CANCELLABLE}|${CANT_CANCEL}${UNTIED}|\b(?:can|may)\s+(?:be\s+cancell?ed\b|cancel ${ONE}${INBOX})${CLAUSE}${ALONE}`,
  "iu"
);

/**
 * The section's line naming the domain, with a clause saying an inbox
 * doesn't cancel and what ties it to its domain, or that it cancels only with
 * its domain.
 */
const INBOX_GOES_WITH_DOMAIN = new RegExp(
  String.raw`^(?=[^\n]*\bdomain)[^\n]*?(?:^|[.;,:])(?:(?=${CLAUSE}${INBOX})(?=${CLAUSE}(?:${NOT_CANCELLABLE}|${CANT_CANCEL}))(?=${CLAUSE}${WITH_ITS_DOMAIN})|${CLAUSE}${INBOX}${CLAUSE}\bcan only be cancell?ed (?:with|along with|together with|by cancell?ing) ${ITS_DOMAIN})`,
  "imu"
);

/** One sentence, from its start. */
const SENTENCE_START = String.raw`(?:^|(?<=[.!?]\s))`;
const SENTENCE = String.raw`[^.\n]*`;
/** Cancelling both the plan and its domains, in the words the guide uses for it. */
const BOTH = String.raw`(?:\bcancel\w*\s+(?:both\b|(?:the |your )?plan and\b)|\bboth\s+(?:the |your )?plan\b|\bplan and (?:its |your |the |email )*domains\b)`;
const STOPS_BILLING = String.raw`(?<!n['’]t |\bnot |\bnever )\b(?:stop|end)\w*\s+(?:(?:all|being|the)\s+)?(?:billing|billed|charges?)\b`;
const NOW = String.raw`\b(?:now|immediately|right away|straight away|at once|today)\b`;

/**
 * A sentence saying the plan and its domains must both be cancelled to stop
 * billing, with neither "now" nor that domains billed with the plan stop when
 * it ends: the page says cancelling both stops all billing now, and those
 * domains stop on their own when the plan ends, so read alone it sends a
 * customer to cancel a domain for good that needn't be (ENG-25822).
 */
const BOTH_NEEDED_TO_STOP_BILLING = new RegExp(
  String.raw`${SENTENCE_START}(?!${SENTENCE}(?:${NOW}|\bwhen (?:the |your )?(?:plan|it) ends\b|(?:don['’]t|do not|doesn['’]t) need|needn['’]t|\bno need\b))(?=${SENTENCE}${BOTH})(?=${SENTENCE}${STOPS_BILLING})`,
  "imu"
);

/** A sentence saying cancelling both stops billing now. */
const BOTH_STOPS_BILLING_NOW = new RegExp(
  String.raw`${SENTENCE_START}(?=${SENTENCE}${BOTH})(?=${SENTENCE}${STOPS_BILLING})${SENTENCE}${NOW}`,
  "imu"
);

/** One clause: up to the next full stop, semicolon, colon or comma. */
const PART = String.raw`[^.;:,\n]*`;

/**
 * The section's line saying domains billed with the plan cancel, or stop
 * billing, when it ends: a clause naming domains with a cancel or stop verb
 * and no "not", "keeps" or "still", so the shared-domain line ("keeps running
 * when the plan ends, its billing doesn't stop") doesn't stand in for it.
 */
const PLAN_END_STOPS_DOMAINS = new RegExp(
  String.raw`^(?=[^\n]*\b(?:end|ends|ended)\b)(?=[^\n]*\b(?:billed|plan|period)\b)[^\n]*?(?:^|[.;:,])(?!${PART}(?:\b(?:not|never|keeps?|still)\b|n['’]t\b))(?=${PART}\bdomains?\b)${PART}\b(?:cancel\w*|stop\w*)\b`,
  "imu"
);

/**
 * The cancel page gained that a domain a workspace on another billing account
 * still sends from keeps running and billing (Acquisity fb78b9940bd0), and
 * Foreman#859's cancel section left it out: the guide check didn't see a new
 * sentence told in words the page already used (ENG-25802). The page didn't
 * change after that, so nothing else would ask for the section again.
 *
 * The same section, and Foreman#861's summary line, said only "One inbox
 * can't be cancelled.", leaving out that it's billed with its domain and
 * cancelling the domain cancels it (ENG-25807).
 *
 * Foreman#865 then wrote "cancel both to stop billing" in the section and
 * "cancelling both is needed to stop billing" in the summary line, dropping
 * the page's "now" (ENG-25822): this note had called "cancelling both stops
 * all billing" the past mistake.
 */
export const SHARED_DOMAIN_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 50,
    note: "Say, as the page does, that to stop all billing now you cancel both the plan and its domains, and that domains and inboxes billed with the plan are cancelled and stop billing when the plan ends anyway. A past version said cancelling both is needed to stop billing, dropping \"now\", which could send a customer to cancel a domain for good that would have stopped on its own. Keep that a domain a workspace on another billing account still sends from keeps running when the plan ends, its billing doesn't stop on its own, and support can move that billing. Say a single inbox can't be cancelled on its own because it's billed with its domain, so cancelling its domain cancels it, or pausing it stops it sending but not billing. A past version said only \"One inbox can't be cancelled.\", which reads as if an inbox can never be stopped.",
    reject: [INBOX_NEVER_CANCELLED, BOTH_NEEDED_TO_STOP_BILLING],
    require: [
      BOTH_STOPS_BILLING_NOW,
      PLAN_END_STOPS_DOMAINS,
      /\b(?:another|other|different|separate)\b[^\n]*\bbilling\b[^\n]*\b(?:keeps?|still|continu\w*|doesn['’]t stop|not stop)\b/iu,
      INBOX_GOES_WITH_DOMAIN,
    ],
    requireSummary: { cannot: [BOTH_STOPS_BILLING_NOW] },
    slugs: ["workspace-settings/cancel"],
  },
];
