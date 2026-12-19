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

/**
 * The What's New page gained "Important updates that open by themselves"
 * (Acquisity 5d8f3ef580f2), and Foreman#745's rewrite left it out and tied
 * the weekly issue to a partner turning the page off (ENG-25142).
 */
export const WHATS_NEW_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 45,
    note: "Keep the important updates that open by themselves: one opens on its own, on top of the page, the next time Acquisity loads; each opens only once (closing it, or clicking one of its buttons or links, stops it opening again); it never opens over a call, and waits until the call ends; some are only for workspace owners and admins; and each can still be read on the What's New page. The weekly issue never shows in partner workspaces, whether What's New is on or off: say that on its own line. A partner chooses whether What's New is on, and when it's off there is no card or page. A past version left the important updates out and said the weekly issue goes only when a partner turns What's New off.",
    reject: [NO_ISSUE_ONLY_WHEN_OFF],
    require: [
      /\bonce\b(?!\s+(?:a|per|each|every)\s+week)/iu,
      /\b(?:never|not|won['’]t|doesn['’]t)\b[^.;\n]*\bcalls?\b|\bwaits?\b[^.;\n]*\bcalls?\b[^.;\n]*\bends?\b/iu,
      /\bowners?\b[^\n]*\badmins?\b/iu,
      new RegExp(PARTNER_RULE, "iu"),
    ],
    slugs: ["whats-new"],
  },
];
