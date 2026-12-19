import type { GuideCorrection } from "./widget-guide-correction-data.js";

/** The page's rule: the weekly issue never shows in a partner workspace. */
const PARTNER_RULE = String.raw`(?:\bweekly issue\b[^.;\n]*\b(?:never|not|doesn['’]t|isn['’]t|no)\b[^.;\n]*\bpartner workspaces?\b|\bpartner workspaces?\b[^.;\n]*\b(?:never|no|not|don['’]t|doesn['’]t)\b[^.;\n]*\bweekly issue\b|\bno weekly issue (?:in|on|for) (?:any )?partner\b)`;

/**
 * A line where the weekly issue goes only when What's New is off, as
 * Foreman#745 wrote it: "Partner may turn it off (no weekly issue)" and
 * "Partners may turn off the What's New page, in which case there is no
 * weekly issue". A line that also states the partner rule is left alone.
 */
const NO_ISSUE_ONLY_WHEN_OFF = new RegExp(
  String.raw`^(?![^\n]*${PARTNER_RULE})(?=[^\n]*\b(?:off|disabled?)\b)[^\n]*\b(?:no|without(?: the| a)?) weekly issue\b`,
  "imu"
);

/** A card stated to be there: not "no card" or "no update card". */
const NOT_NO = String.raw`(?<!\bno (?:update )?)`;
const PLACE = String.raw`(?:(?:in|on) the left[- ](?:menu|sidebar)|above \W{0,2}Help Cent(?:er|re))\b`;

/**
 * Where the update card sits, said of the card itself: Foreman#745 cut
 * "Left-menu card" to "Menu card", so the chat could no longer say where it
 * is (ENG-25142). "The card is not in the left menu" or a click path that
 * passes a card doesn't count.
 */
const CARD_PLACE = new RegExp(
  String.raw`${NOT_NO}\bleft[- ](?:menu|sidebar) card\b|${NOT_NO}\bcard (?:(?:shows|sits|appears) |is )?${PLACE}`,
  "iu"
);

/**
 * The page's order: "every product update, newest first" and "each week is
 * one entry, newest first". Foreman#746 cut "Newest first; weekly issue" to
 * "Weekly issue" (ENG-25152). The card's "newest update" isn't the order, and a
 * clause that denies it ("aren't ordered newest first") doesn't state it.
 */
const NEWEST_FIRST =
  /(?<!(?:\b(?:not|never|no)\b|n['’]t\b)[^.;,\n]*)\b(?:(?:newest|latest|most recent) first|newest to oldest)\b/iu;

/**
 * The What's New page gained "Important updates that open by themselves"
 * (Acquisity 5d8f3ef580f2), and Foreman#745's rewrite left it out and tied
 * the weekly issue to a partner turning the page off (ENG-25142).
 */
export const WHATS_NEW_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 60,
    note: 'Keep the important updates that open by themselves: one opens on its own, on top of the page, the next time Acquisity loads; each opens only once (closing it, or clicking one of its buttons or links, stops it opening again); it never opens over a call, and waits until the call ends; some are only for workspace owners and admins; and each can still be read on the What\'s New page. The weekly issue never shows in partner workspaces, whether What\'s New is on or off: say that on its own line. A partner chooses whether What\'s New is on, and when it\'s off there is no card or page. The update card sits in the left menu, above "Help Center": say "left-menu card", not "menu card". Keep "Show older weeks". Say the page lists updates newest first, and each week is one entry, newest first. A past version left the important updates out and said the weekly issue goes only when a partner turns What\'s New off; another cut "Newest first; weekly issue" to "Weekly issue".',
    reject: [NO_ISSUE_ONLY_WHEN_OFF],
    require: [
      /\bonce\b(?!\s+(?:a|per|each|every)\s+week)/iu,
      /\b(?:never|not|won['’]t|doesn['’]t)\b[^.;\n]*\bcalls?\b|\bwaits?\b[^.;\n]*\bcalls?\b[^.;\n]*\bends?\b/iu,
      /\bowners?\b[^\n]*\badmins?\b/iu,
      new RegExp(PARTNER_RULE, "iu"),
      CARD_PLACE,
      /\bShow older weeks\b/u,
      NEWEST_FIRST,
    ],
    slugs: ["whats-new"],
  },
];
