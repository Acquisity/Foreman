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
];
