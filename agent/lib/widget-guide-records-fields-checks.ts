import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";

/**
 * The Records & fields facts Foreman#737 dropped while it spent the section's
 * words on the ENG-25114 trigger lines (ENG-25117). Each is read within its own
 * field type, so a long types line can't meet it with another type's words.
 */
const NEGATED = String.raw`(?:\b(?:no|not|never|without|cannot)\b|n['’]t\b)`;
/** Within one type's parentheses, which may hold one level of their own. */
const IN_PARENS = String.raw`(?:[^()\n]|\([^()\n]*\))`;
/** The rest of the type's line, up to the next type's parentheses. */
const IN_LINE = "[^()\\n]";

/**
 * A fact said of the field type `name`: inside the parentheses right after it
 * ("Member (…; no default value or sorting)"), or in the rest of its line
 * ("Member fields, e.g. an owner, don't support default values or sorting.",
 * "The Status field (built in) can't be deleted or archived.").
 * `fact` spans its own gaps with the scope's `gap`, so another type's
 * parentheses never count, however long the type's own grow (ENG-25188).
 */
const OF_TYPE = (name: string, fact: (gap: string) => string) =>
  new RegExp(
    String.raw`\b${name}\b(?:\s+fields?)?(?:\s*\(${IN_PARENS}*?${fact(IN_PARENS)}|(?:\s*\(${IN_PARENS}*\))?${IN_LINE}*?${fact(IN_LINE)})`,
    "iu"
  );

export const CURRENCY_LABEL_ONLY = OF_TYPE(
  "currency",
  () =>
    String.raw`(?:\brelabel|\blabels? only\b|\bonly (?:changes? )?(?:the |its )?label\b|\bwithout convert|${NEGATED}\s*convert)`
);
export const CURRENCY_CHOICES =
  /^(?=[^\n]*\bcurrenc)(?=[^\n]*\bUSD\b)(?=[^\n]*\bEUR\b)(?=[^\n]*\bGBP\b)(?=[^\n]*\bCAD\b)(?=[^\n]*\bAUD\b)/imu;
export const DATE_TIME_OFFSET = OF_TYPE(
  "Date (?:&|and) time",
  () => String.raw`\boffset\b`
);
export const MEMBER_NO_DEFAULT_OR_SORT = OF_TYPE(
  "Member",
  (gap) => String.raw`${NEGATED}${gap}*?\bdefault${gap}*?\bsort`
);
export const URL_HTTP_ONLY = OF_TYPE(
  "URL",
  (gap) => String.raw`\bhttp\b${gap}{0,20}?\bhttps\b`
);
/** Neither removal allowed: "can't be deleted, but can be archived" doesn't count. */
export const STATUS_NOT_REMOVED = OF_TYPE(
  String.raw`Status\b(?![^.\n]*\b(?:but|though|yet)\b[^.\n]*\bcan\b(?!['’]?t|not))`,
  (gap) =>
    String.raw`(?:${NEGATED}|\bcan['’]?t\b)${gap}*?\b(?:delet\w*${gap}*?\barchiv|archiv\w*${gap}*?\bdelet)`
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

/**
 * Two rules that keep workflows from starting each other, as Foreman#763's
 * summary garbled them (ENG-25195): "a person added by a lead form whose lead
 * is sent on by another workflow's HTTP Request step", and a workflow's own
 * steps never starting "that same workflow of a tag trigger".
 */
export const LOOP_RULES_GARBLED = [
  /\badded by a lead form,? whose\b[^.;\n]*\bHTTP Request\b/iu,
  /\bsame workflow (?:of|for) (?:(?:a|an|its) )?(?:\w+ ){0,2}triggers?\b/iu,
];

export const LOOP_RULES_NOTE =
  'Write two workflow rules as the page does, each in its own sentence: "When another workflow\'s HTTP Request step sends a lead to a lead form, in this workspace or another, the person is added but normally doesn\'t start "person created" workflows again." and "A workflow\'s own steps, and its HTTP Request step\'s API updates while it runs, never start that same workflow; they can still start other workflows." Never fold the person a lead form adds into the lead the HTTP Request step sends, and never write "that same workflow of a tag trigger" (ENG-25195).';

/**
 * Lines the section keeps as written. The page's own description names "call
 * and meeting outcomes", which fails the outcomes-need-calling check, and the
 * model spread the field types' limits under headings of their own, away from
 * the type's name the fact checks read them by: every try of the regeneration
 * after Foreman#764 failed one or the other (ENG-25195).
 */
export const RECORDS_FIELDS_OPENING =
  "Add custom fields and groups to People, Companies, Deals and Appointments, set their statuses, and manage meeting outcomes (and call outcomes when the workspace has calling).";

export const RECORDS_FIELDS_LIMITS =
  "Field limits: Currency (USD, EUR, GBP, CAD or AUD; changing the currency changes only the label); Date & time (imports and workflow or API writes need a timezone offset); Member (no default value or sorting); URL (only http and https addresses); Status (built in; can't be added, deleted or archived).";

export const RECORDS_FIELDS_SHAPE_NOTE = `Open the section with this line, not the page's description: "${RECORDS_FIELDS_OPENING}" Never name call outcomes anywhere without "when the workspace has calling". Keep this line as written, wherever the field types' details go: "${RECORDS_FIELDS_LIMITS}" (ENG-25195).`;

export const RECORDS_FIELDS_NOTE =
  'Keep each field type\'s limit: a Currency field takes USD, EUR, GBP, CAD or AUD, and changing its currency changes only the label; "Date & time" values in imports and the API need a timezone offset; a Member field has no default value or sorting; a URL field takes only http and https addresses; the Status field can\'t be added, deleted or archived. Keep "Save field" for saving a changed field, that "Do not contact" also blocks the "Send Email" and "Schedule Email" workflow steps, and that Deals use pipeline stages and Appointments have a fixed status list (ENG-25117).';
