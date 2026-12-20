import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";

/**
 * The Records & fields facts Foreman#737 dropped while it spent the section's
 * words on the ENG-25114 trigger lines (ENG-25117). Each is read near its own
 * field type, so a long types line can't meet it with another type's words.
 */
const NEGATED = String.raw`(?:\b(?:no|not|never|without|cannot)\b|n['’]t\b)`;

export const CURRENCY_LABEL_ONLY = new RegExp(
  String.raw`\bcurrency\b[^)\n]{0,60}?(?:\brelabel|\blabels? only\b|\bonly (?:changes? )?(?:the |its )?label\b|\bwithout convert|${NEGATED}\s*convert)`,
  "iu"
);
export const CURRENCY_CHOICES =
  /^(?=[^\n]*\bcurrenc)(?=[^\n]*\bUSD\b)(?=[^\n]*\bEUR\b)(?=[^\n]*\bGBP\b)(?=[^\n]*\bCAD\b)(?=[^\n]*\bAUD\b)/imu;
export const DATE_TIME_OFFSET =
  /\bDate (?:&|and) time\b[^)\n]{0,100}?\boffset\b/iu;
export const MEMBER_NO_DEFAULT_OR_SORT = new RegExp(
  String.raw`\bMember\b[^)\n]{0,60}?${NEGATED}[^)\n]{0,40}?\bdefault[^)\n]{0,30}?\bsort`,
  "iu"
);
export const URL_HTTP_ONLY =
  /\bURL\b[^)\n]{0,80}?\bhttp\b[^)\n]{0,20}?\bhttps\b/iu;
/** Neither removal allowed: "can't be deleted, but can be archived" doesn't count. */
export const STATUS_NOT_REMOVED = new RegExp(
  String.raw`\bStatus\b(?![^.\n]*\b(?:but|though|yet)\b[^.\n]*\bcan\b(?!['’]?t|not))[^\n]{0,80}?(?:${NEGATED}|\bcan['’]?t\b)[^.\n]{0,40}?\b(?:delet\w*[^.\n]{0,30}?\barchiv|archiv\w*[^.\n]{0,30}?\bdelet)`,
  "iu"
);
export const SAVE_FIELD = /\bSave field\b/u;
export const DO_NOT_CONTACT_WORKFLOW_STEPS =
  /^(?=[^\n]*\bDo not contact\b)(?=[^\n]*\bSend Email\b)(?=[^\n]*\bSchedule Email\b)/imu;
export const DEALS_PIPELINE_STAGES = /\bDeals?\b[^\n]*\bpipeline stages?\b/iu;
export const APPOINTMENTS_FIXED = /\bAppointments?\b[^\n]*\bfixed\b/iu;

export const RECORDS_FIELDS_FACTS = [
  CURRENCY_LABEL_ONLY,
  CURRENCY_CHOICES,
  DATE_TIME_OFFSET,
  MEMBER_NO_DEFAULT_OR_SORT,
  URL_HTTP_ONLY,
  STATUS_NOT_REMOVED,
  SAVE_FIELD,
  DO_NOT_CONTACT_WORKFLOW_STEPS,
  DEALS_PIPELINE_STAGES,
  APPOINTMENTS_FIXED,
];

const RUN = String.raw`\bruns?\b`;
const LIMIT = String.raw`\b2,?000\b`;
const CUT_WORD = String.raw`\b(?:cut|truncat\w*|capped|caps?|trimmed|shortened|limit(?:s|ed)?|max(?:imum)?|at most|up to)\b`;
/** "custom field text", "text fields", "the field itself"; not "Custom Field Changed" or "a field's value". */
const FIELD_TEXT = String.raw`\b(?:(?:custom |text )fields?\b(?!['’]s| Changed)|fields? text|fields? itself)`;
/** "no 2,000-character limit", "not limited to 2,000", "aren't capped". */
const NEGATED_LIMIT = String.raw`(?![^.;\n]*(?:\b(?:no|not|never)\b|n['’]t\b)\s+(?:[\w,-]+\s+){0,2}?(?:${LIMIT}|${CUT_WORD}))`;
const CUT_CLAUSE =
  CLAUSE + IN_CLAUSE(LIMIT) + IN_CLAUSE(CUT_WORD) + NEGATED_LIMIT;
/** The Help Centre's lead-in, which scopes the clause after it to the run. */
const AFTER_RUN_CARRIES = String.raw`\bcarr(?:y|ies)\b[^.;\n]*\bvalues?\s*`;

/**
 * Only the old and new value a Custom Field Changed run carries is cut at
 * 2,000 characters, never the field (ENG-25182). A clause saying the field or
 * its text is cut is wrong whatever else it says; any other cut clause needs
 * "run" in it, or the Help Centre's "Each run carries the old and new value."
 * just before it.
 */
export const CUSTOM_TEXT_CUT_UNSCOPED = [
  new RegExp(CUT_CLAUSE + IN_CLAUSE(FIELD_TEXT), "imu"),
  new RegExp(
    String.raw`(?<!${AFTER_RUN_CARRIES})${CUT_CLAUSE}(?![^.;\n]*${RUN})`,
    "imu"
  ),
];

export const CUSTOM_TEXT_CUT_IN_RUN = new RegExp(
  String.raw`${LIMIT}[^.;\n]*${RUN}|${RUN}[^.;\n]*${LIMIT}|${AFTER_RUN_CARRIES}[.;]\s*[^.;\n]*${LIMIT}`,
  "iu"
);

export const CUSTOM_TEXT_CUT_NOTE =
  'A Custom Field Changed run cuts a text value longer than 2,000 characters to 2,000, so an Old value or New value rule on it then only checks whether it is empty. Write it as "In a Custom Field Changed run, a text value longer than 2,000 characters is cut to 2,000, so an Old value or New value rule on it only checks whether it is empty." The field itself has no 2,000-character limit: never say a field or its text is cut, capped or limited to 2,000 (ENG-25182).';

export const RECORDS_FIELDS_NOTE =
  'Keep each field type\'s limit: a Currency field takes USD, EUR, GBP, CAD or AUD, and changing its currency changes only the label; "Date & time" values in imports and the API need a timezone offset; a Member field has no default value or sorting; a URL field takes only http and https addresses; the Status field can\'t be added, deleted or archived. Keep "Save field" for saving a changed field, that "Do not contact" also blocks the "Send Email" and "Schedule Email" workflow steps, and that Deals use pipeline stages and Appointments have a fixed status list (ENG-25117).';
