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
 */
export const SHARED_DOMAIN_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 35,
    note: "Keep that a domain a workspace on another billing account still sends from keeps running when the plan ends, its billing doesn't stop on its own, and support can move that billing. A past version said cancelling both stops all billing and left this out. Say a single inbox can't be cancelled on its own because it's billed with its domain, so cancelling its domain cancels it, or pausing it stops it sending but not billing. A past version said only \"One inbox can't be cancelled.\", which reads as if an inbox can never be stopped.",
    reject: [INBOX_NEVER_CANCELLED],
    require: [
      /\b(?:another|other|different|separate)\b[^\n]*\bbilling\b[^\n]*\b(?:keeps?|still|continu\w*|doesn['’]t stop|not stop)\b/iu,
      INBOX_GOES_WITH_DOMAIN,
    ],
    slugs: ["workspace-settings/cancel"],
  },
];
