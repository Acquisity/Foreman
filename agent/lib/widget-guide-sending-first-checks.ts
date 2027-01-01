// Since Acquisity#13449 both the pre-warmed and the done-for-you card on "Add
// inboxes" wait until sending is set up, and the buying-inboxes page says
// "Both kinds of inboxes need sending set up first". Foreman#927's summary
// gave the rule for pre-warmed alone (ENG-26303).

const DFY = String.raw`\b(?:DFY|done[- ]for[- ]you)\b`;
const SENDING_SET_UP = String.raw`\bset(?:ting)? up sending\b|\bset sending up\b|\bsending(?: \w+){0,3} set up\b`;
/** Both kinds named as the rule's subject, not only mentioned on the line. */
const BOTH_KINDS = String.raw`\b(?:both|either|neither|each) (?:kinds?|types?)\b|\bpre-warmed\W+(?:inboxes\W+)?(?:and|or|nor)\W+${DFY}|${DFY}\W+(?:inboxes\W+)?(?:and|or|nor)\W+pre-warmed\b`;
const NOT_NEEDED = String.raw`\b(?:do|does)(?:n['’]?t| not)(?: need\b|\s*(?:[.;]|$))|\bavailable without\b`;
const EXEMPT = String.raw`\b(?:stays?|remains?|is still|still) available\b|\beither way\b|${NOT_NEEDED}`;

/** A line giving the set-up-sending rule for pre-warmed inboxes alone. */
export const PRE_WARMED_ONLY_NEEDS_SENDING = new RegExp(
  String.raw`^(?=[^\n]*\bpre-warmed\b)(?=[^\n]*(?:${SENDING_SET_UP}))(?![^\n]*(?:${BOTH_KINDS}))`,
  "imu"
);

/**
 * A set-up-sending line saying done-for-you is exempt, as main's old "Choose
 * done-for-you stays available either way" did.
 */
export const DFY_EXEMPT_FROM_SENDING = new RegExp(
  String.raw`^(?=[^\n]*(?:${SENDING_SET_UP}))[^\n]*(?:${DFY}[^.;\n]*(?:${EXEMPT})|\b(?:don['’]?t|doesn['’]?t|do not|does not) need\b[^.;\n]*${DFY})`,
  "imu"
);

export const BOTH_KINDS_NEED_SENDING = new RegExp(
  String.raw`^(?=[^\n]*(?:${BOTH_KINDS}))(?=[^\n]*(?:${SENDING_SET_UP}))(?![^\n]*(?:${NOT_NEEDED}))`,
  "imu"
);
