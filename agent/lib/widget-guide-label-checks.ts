/**
 * Lines Foreman#725's guide got wrong against the Help Centre and the app
 * (ENG-25111).
 */

/**
 * The Help Centre's heading quoted as a label: the campaign's section is
 * titled with the agent that runs it.
 */
export const AGENT_MODE_HEADING_AS_LABEL = /"Agent mode on this campaign"/u;

export const AGENT_MODE_NOTE =
  '"Agent mode on this campaign" is the Help Centre\'s heading, not a label in the app: never quote it. On the campaign\'s "Settings" tab the section is titled "Cold Email Agent" ("Acquisity Agent" when that agent runs the campaign). Only workspace owners and admins can see and change it; other members see a note saying so: say both in the role summary.';

/** The members' note in the Agent mode part's role summary. */
export const MEMBERS_SEE_NOTE = /\bmembers?\b[^\n]*\bnote\b/iu;

/** "Only" before the buyer's details, which turns the rule around. */
export const ONLY_BUYER_NEVER_ADDED = /\bonly the buyer['’]s name\b/iu;

/** A "Not available to buy yet" label: the app says "High-volume calling isn't available to buy yet." */
export const NOT_FOR_SALE_LABEL = /"Not available to buy yet"/iu;

/** An email held by Do not contact shown under "Scheduled": it shows under "Failed". */
export const DO_NOT_CONTACT_UNDER_SCHEDULED =
  /\bDo not contact\b[^.\n]*\bshows? (?:under|in) "Scheduled"/iu;

export const DO_NOT_CONTACT_NOTE =
  'An email to a person marked Do not contact after it was scheduled doesn\'t go out and shows under "Failed": name "Failed", never "Scheduled".';
