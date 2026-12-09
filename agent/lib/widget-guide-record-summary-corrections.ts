import type { GuideCorrection } from "./widget-guide-correction-data.js";

const BILLED_FOR = String.raw`\b(?:billed|pays? for)\b`;

/**
 * A summary line pricing a Record Summary with no word of where it's billed
 * (ENG-21503). A failing summary line is only dropped, so this never stops a
 * run; reading costing no credit and Dialer summaries costing one too are true.
 */
const RECORD_SUMMARY_CREDIT_UNSCOPED = new RegExp(
  String.raw`^(?![^\n]*${BILLED_FOR})[^\n]*(?<!\b(?:never|not|no|without|also) (?:\w+ )?)\b(?:1|one|an) AI credits?\b(?![^\n.;]*\b(?:too|also)\b)`,
  "imu"
);
const RECORD_SUMMARY_FACTS = [
  new RegExp(
    String.raw`^(?=[^\n]*${BILLED_FOR})(?=[^\n]*\bAI credits?\b)`,
    "imu"
  ),
  /Out of date/u,
  /Could not make a new summary/u,
  /^(?=[^\n]*(?:Dialer|AI summary))(?=[^\n]*(?:\bbackground\b|\bsituation\b|\bfewer\b|\bdiffer))/imu,
  /\bcompan(?:y|ies)\b[^\n]*\bdeals?\b/iu,
  /\b2 seconds\b/u,
  /\b(?:can['’]?t|cannot|not allowed to) read everything\b/iu,
];

/**
 * The Help Centre facts the Record Summary section dropped, and its credit
 * line's billing condition (ENG-21503).
 */
export const RECORD_SUMMARY_CORRECTIONS: GuideCorrection[] = [
  {
    keepWords: 40,
    note: 'A new summary uses 1 AI credit only where the workspace is billed for AI credits: say "where the workspace is billed for AI credits" with the credit. Keep the yellow "Out of date" line (how many new activities came in since, or "record details changed since", with "Regenerate"), and "Could not make a new summary": the older summary stays with its age, and "Try again" after a few minutes. The Power Dialer\'s "AI summary" line in the "Lead brief" shows only the points about the person\'s background and situation, so it can differ from the record card. Keep that company and deal records have the same card, that a summary starts by itself after about 2 seconds, and that a role that can\'t read everything it uses sees no card and no message.',
    rejectSummary: [RECORD_SUMMARY_CREDIT_UNSCOPED],
    require: RECORD_SUMMARY_FACTS,
    slugs: ["crm/record-summary"],
  },
];
