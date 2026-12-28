import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";

/**
 * A done-for-you inbox said to be kept out of a live campaign, campaign
 * sending or launch, which the Help Centre says it can join while it warms up
 * (ENG-22613). A paused or other status named before the restriction exempts
 * it. "They" or "it" counts in a clause that names no other status.
 */
const DFY_WORDS = String.raw`\b(?:DFY|done-for-you|warming[- ]up)\b`;
const OTHER_STATUS = String.raw`\b(?:paus|error|verif|unknown|disconnect)`;
const KEPT_OUT = String.raw`\b(?:can[’']?t|cannot|can not|unable|not able|aren[’']?t|isn[’']?t|won[’']?t|never|not allowed|do not|does not|don[’']?t|doesn[’']?t)\b(?!\s+(?:need|have to|wait|prevent|stop|block|only|just)\b)[^.;,\n]*(?:\b(?:live|running|active|launched) campaigns?\b|\bcampaigns? (?:that[’']?s|that is|that are) (?:already )?(?:live|running)\b|\bsend (?:any )?campaign|\blaunch)`;
/**
 * Support for an inbox still in "Error" is after the 48 hours a reconnect can
 * take, not "up to 48 hours" for the reconnect itself (ENG-25920).
 */
const STILL_IN_ERROR = String.raw`\b(?:still|persist|remain)`;
const AFTER_48_HOURS = String.raw`(?<!\bup to )\b48 hours\b`;
/**
 * The page gives 48 hours as a reconnect's outer limit and says most finish
 * much faster; "up to 48 hours" alone has customers expect a two-day wait
 * (ENG-25924). The speed and the 48 hours share a line with no other toast
 * between them, and "well before 48 hours" isn't under "Reconnect requested",
 * so that toast's minutes don't pass for the OAuth reconnect.
 */
const SPEED = String.raw`(?:(?<!\b(?:no|not|never) )\b(?:faster|sooner|quicker)\b|\b(?:usually|typically|most)\b[^.;\n]{0,30}?\b(?:seconds|minutes|less)\b)`;
const SAME_TOAST =
  '(?:(?!"(?:Reconnect requested|OAuth reconnect initiated)).)*?';
const MOST_RECONNECTS_FASTER = new RegExp(
  String.raw`^(?:(?:.*"OAuth reconnect initiated)?(?:(?!"Reconnect requested).)*?\bwell (?:before|under|within) 48 hours\b|.*?(?:\b48 hours\b${SAME_TOAST}${SPEED}|${SPEED}${SAME_TOAST}\b48 hours\b))`,
  "imu"
);

const DFY_KEPT_OUT = [
  new RegExp(
    CLAUSE +
      IN_CLAUSE(DFY_WORDS) +
      String.raw`(?=(?:(?!${OTHER_STATUS})[^.;\n])*?${KEPT_OUT})`,
    "imu"
  ),
  new RegExp(
    CLAUSE +
      String.raw`(?![^.;\n]*${OTHER_STATUS})` +
      IN_CLAUSE(String.raw`\b(?:they|it)\b`) +
      IN_CLAUSE(KEPT_OUT),
    "imu"
  ),
  new RegExp(
    CLAUSE +
      IN_CLAUSE(DFY_WORDS) +
      IN_CLAUSE(
        String.raw`(?:\blaunch(?:es|ing)? (?:is |are )?blocked\b|(?<!(?:\bnot|\bnever|n[’']t)\s)\bblock(?:s|ed)? (?:the )?launch)`
      ),
    "imu"
  ),
];

/**
 * A new done-for-you inbox shows "Warming up" for its first 2 weeks and can
 * send campaign emails throughout, so on every page (ENG-25964) a clause
 * naming a DFY inbox, or the quoted status, may not say it can't be used,
 * isn't ready, must finish or wait out warm-up, or is needed in that status
 * before a launch. Foreman#882 wrote "a Done-For-You inbox is not ready until
 * its two weeks of "Warming up" are over" on "Your first campaign", a page
 * with no DFY correction. Bare "warming up" doesn't count, since a customer's
 * own inbox warms up too, and neither does a clause about another status or
 * a cancelled, expired or pre-warmed inbox. A clause saying the inbox can
 * send passes. DFY_KEPT_OUT stays on its two pages: its "they"/"it" pattern
 * refuses true lines elsewhere, such as "won't send until you launch it".
 */
const DFY_INBOX = String.raw`(?:\b(?:DFY|done-for-you)\b|"Warming up")`;
const ABOUT_ANOTHER_INBOX = String.raw`(?:${OTHER_STATUS}|\b(?:cancel|expir|remov|delet|suspend|pre-warmed|connected|your own))`;
const NEGATED = String.raw`(?:\b(?:not|never|no)|n[’']t)\s+(?:\w+\s+){0,3}`;
const CONDITIONAL = String.raw`\b(?:before|until|once|after)\s+(?:\w+\s+){0,2}`;
const SAYS_IT_SENDS = String.raw`(?:(?<!${NEGATED}|${CONDITIONAL})\b(?:can (?:already |still )?(?:send|be used|be added|go into|join|launch)|usable|works|straight away|right away|immediately|already send|still send)\b|\bno need to wait\b|\bwithout waiting\b|\b(?:doesn[’']?t|does not|don[’']?t|do not) (?:need|have) to wait\b)`;
const WARM_UP_ENDING = String.raw`\b(?:warm|two weeks|2 weeks|14 days|finish)`;
const USE = String.raw`\b(?:ready|use[ds]?|usable|send\w*|launch\w*|campaigns?|add(?:ed)?)\b`;
const CANT_USE = String.raw`\b(?:can[’']?t|cannot|can not|unable to|not able to)\s+(?:be\s+)?(?:used?|send|added|launch\w*|join)\b`;
const NOT_READY = String.raw`(?:\b(?:is|are)\s+not|\b(?:isn|aren)[’']?t|\bnever)\s+(?:yet\s+)?(?:ready|usable)\b`;
const MUST_FINISH = String.raw`\b(?:must|has to|have to|needs? to)\s+(?:first\s+)?(?:finish|complete|wait)\b`;
const WAIT_FOR_IT = String.raw`\b(?:wait|hold off)\b[^.;\n]*\b(?:until|before|for)\b`;
const UNTIL_IT_ENDS = String.raw`\buntil\b[^.;\n]*\b(?:over|done|finish(?:es|ed)?|ends?|ended|completes?|completed)\b`;
const LAUNCH_BLOCKED = String.raw`(?:\blaunch(?:es|ing)? (?:is |are )?blocked\b|(?<!${NEGATED})\b(?:blocks? (?:the )?launch|(?:blocked|kept out) (?:from|of) (?:the |a |any )?(?:launch\w*|send\w*|campaigns?)\b))`;
const NEEDED_WHILE_WARMING = String.raw`\b(?:needs?|requires?|must have)\b(?!\s+(?:no|nothing)\b)`;

/** A clause naming a DFY inbox, about no other inbox, that never says it can send. */
const dfyClause = (claim: string, ...more: string[]) =>
  new RegExp(
    CLAUSE +
      IN_CLAUSE(DFY_INBOX) +
      `(?![^.;\\n]*(?:${ABOUT_ANOTHER_INBOX}|${SAYS_IT_SENDS}))` +
      more.map(IN_CLAUSE).join("") +
      IN_CLAUSE(claim),
    "imu"
  );

export const DFY_USABLE_WHILE_WARMING = [
  dfyClause(
    `(?:${CANT_USE}|${NOT_READY}|${MUST_FINISH}|${WAIT_FOR_IT}|${UNTIL_IT_ENDS}|${LAUNCH_BLOCKED})`,
    WARM_UP_ENDING,
    USE
  ),
  dfyClause(
    String.raw`(?<!\bor\b[^.;\n]*)\bwarming up\b`,
    NEEDED_WHILE_WARMING
  ),
];

/** The note for each page that says what inbox a campaign needs, or when one is ready. */
export const WARMING_UP_CAN_SEND =
  'A new done-for-you inbox showing "Warming up" can go into a campaign straight away: say so wherever you say what inbox a campaign needs or when an inbox is ready, never that it must finish warming up first (ENG-25964).';

export const DFY_CORRECTIONS: GuideCorrection[] = [
  {
    note: 'A done-for-you inbox can send campaign emails straight away, while it warms up: you can add it to a campaign and launch, or add it to a campaign that\'s already live. Never say a DFY inbox, warming up or not, can\'t join a live campaign or send campaign emails. With no "Reconnect", ask in the support chat straight away. After clicking "Reconnect", ask there if the inbox is still in "Error" 48 hours later: keep "48 hours" on that support line itself, not only on the reconnect (ENG-25920). "OAuth reconnect initiated" means up to 48 hours, but that is the outer limit: on the same line, say "Most reconnects finish much faster" (ENG-25924).',
    reject: DFY_KEPT_OUT,
    rejectSummary: [
      new RegExp(
        String.raw`^(?=.*${STILL_IN_ERROR})(?=.*\bError\b)(?=.*\bsupport\b)(?!.*${AFTER_48_HOURS})`,
        "imu"
      ),
    ],
    require: [
      new RegExp(
        CLAUSE +
          IN_CLAUSE(STILL_IN_ERROR) +
          IN_CLAUSE(String.raw`\bError\b`) +
          IN_CLAUSE(AFTER_48_HOURS) +
          IN_CLAUSE(String.raw`\bsupport\b`),
        "imu"
      ),
      MOST_RECONNECTS_FASTER,
    ],
    slugs: ["cold-email-agent/email-accounts/dfy-warmup-and-reconnect-errors"],
  },
  { reject: DFY_KEPT_OUT, slugs: ["cold-email-agent/faq/email-accounts"] },
  {
    note: WARMING_UP_CAN_SEND,
    slugs: ["onboarding/faq/what-are-the-steps-to-launch-my-first-campaign"],
  },
];
