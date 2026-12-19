/**
 * The Records & fields facts Foreman#737 dropped while it spent the section's
 * words on the ENG-25114 trigger lines (ENG-25117). Each is read near its own
 * field type, so a long types line can't meet it with another type's words.
 */
export const RECORDS_FIELDS_FACTS = [
  /\bcurrency\b[^)\n]{0,60}?(?:\brelabel|\blabels? only\b|\bonly (?:changes? )?(?:the |its )?label\b|\bwithout convert|\b(?:not|never|n['’]t) convert)/iu,
  /\bDate (?:&|and) time\b[^)\n]{0,100}?\boffset\b/iu,
  /\bMember\b[^)\n]{0,60}?\b(?:no|not|without|n['’]t)\b[^)\n]{0,40}?\bdefault[^)\n]{0,30}?\bsort/iu,
  /\bURL\b[^)\n]{0,80}?\bhttp\b[^)\n]{0,20}?\bhttps\b/iu,
  /\bStatus\b[^\n]{0,80}?(?:\bcan['’]?t|\bcannot|\bnot|\bnever|\bno)\b[^.\n]{0,40}?\b(?:delet\w*[^.\n]{0,30}?\barchiv|archiv\w*[^.\n]{0,30}?\bdelet)/iu,
  /\bSave field\b/u,
  /^(?=[^\n]*\bDo not contact\b)(?=[^\n]*\bSend Email\b)(?=[^\n]*\bSchedule Email\b)/imu,
  /^(?=[^\n]*\bDeals?\b[^\n]*\bpipeline stages?\b)(?=[^\n]*\bAppointments?\b[^\n]*\bfixed\b)/imu,
];

export const RECORDS_FIELDS_NOTE =
  'Keep each field type\'s limit: changing a Currency field\'s currency (USD, EUR, GBP, CAD, AUD) changes only the label; "Date & time" values in imports and the API need a timezone offset; a Member field has no default value or sorting; a URL field takes only http and https addresses; the Status field can\'t be added, deleted or archived. Keep "Save field" for saving a changed field, that "Do not contact" also blocks the "Send Email" and "Schedule Email" workflow steps, and that Deals use pipeline stages and Appointments have a fixed status list (ENG-25117).';

/**
 * Only one bulk send per person at a time, said of every bulk send: the
 * Help Centre says it of an AI agent or script sending with a personal access
 * token, and only the public API enforces it (ENG-25117). Summary lines only,
 * since a section may give the scope on the line before.
 */
export const ONE_BULK_SEND_UNSCOPED =
  /^(?![^\n]*\b(?:(?:personal access )?tokens?|API|MCP|(?:AI )?agents?|scripts?)\b)[^\n]*(?:\bone bulk send\b|\bbulk sends?\b[^.;\n]*\bone (?:\w+ )?at a time\b)/imu;

export const ONE_BULK_SEND_NOTE =
  "Only one bulk send per person runs at a time when an AI agent or a script sends it with a personal access token: say it with that scope, never of every bulk send (ENG-25117).";
