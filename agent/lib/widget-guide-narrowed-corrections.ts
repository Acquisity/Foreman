import { CLAUSE, IN_CLAUSE, NOT } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";

/**
 * A workspace said to have one Owner, where the Help Centre says at least
 * one: Foreman#787 wrote "A workspace always has one Owner." and main's
 * section "Always one Owner." (ENG-25334). Refused on every page, since no
 * page limits a workspace to one Owner; "the only Owner" and "a sole Owner"
 * describe one person's case and pass.
 */
export const OWNER_COUNT_NARROWED =
  /\b(?:has|have|always)\s+(?:(?:only|just|exactly)\s+)?(?:one|a single|1)\s+owner\b/iu;

/**
 * The offer page's two agents said to be the only ones reading the offer or
 * the Brain, as Foreman#787 wrote: the page's table lists them without
 * "only", and the AI Consultant reads the Brain too (ENG-25334). Only an
 * exclusive-reader phrase counts, so "read your offer only when connected"
 * passes.
 */
export const OFFER_READERS_ONLY = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bread`) +
    IN_CLAUSE(
      String.raw`(?:\bonly (?:by )?(?:the )?(?:Cold Email Agent|AI SDR)\b|\bthe only (?:agents?|ones?)\b|\bonly (?:these|those|the) two\b|\bonly they\b)`
    ),
  "imu"
);

/**
 * Changing a login email said to need support, as Foreman#787 wrote
 * "Changing a login email isn't self-service": customers change it in
 * "Profile" > "Update your email" (ENG-25334).
 */
export const LOGIN_EMAIL_NOT_SELF_SERVE = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bemail\b`) +
    IN_CLAUSE(
      String.raw`(?:${NOT}[^.;\n]*\bself-serv|\b(?:can['’]?t|cannot|can not) (?:be )?(?:chang|updat))`
    ),
  "imu"
);

/**
 * The page's troubleshooting step without its condition: ask support only if
 * you changed your email recently and still can't get in (ENG-25334).
 */
export const CHANGED_EMAIL_UNCONDITIONED = new RegExp(
  CLAUSE +
    IN_CLAUSE(String.raw`\bchang\w* (?:(?:your|a|login) )*email\b`) +
    IN_CLAUSE(String.raw`\b(?:ask|contact)\b`) +
    String.raw`(?![^.;\n]*(?:\brecent|\bstill\b|\bcan['’]?t (?:get|log) in\b|\bcannot (?:get|log) in\b))`,
  "imu"
);

/**
 * High-volume calling called a tab: it is a section at the bottom of the
 * "Team calls" tab (Acquisity's phone-calling.tsx renders it there). The
 * page's own troubleshooting line says "the High-volume calling tab", and
 * Foreman#787 wrote "Only owners and admins see the "High-volume calling"
 * tab" (ENG-25337).
 */
export const HIGH_VOLUME_TAB = /\bHigh-volume calling"?\s+tab\b/iu;

/**
 * The CRM on the meeting-link page, which never mentions it: Foreman#787
 * wrote that "Settings" > "Members" is where an admin checks access "when
 * the CRM is missing" (ENG-25337). The page's own "crm/" slug passes.
 */
export const MEETING_LINK_CRM = /\bCRM\b(?!\/)/iu;

/**
 * A short project told to budget one period, where the Help Centre says at
 * least one full billing period: Foreman#888's guide has "budget a full
 * period", and the page's table bills a 5-week project for two months
 * (ENG-26047). A clause that says "at least" or "minimum" passes.
 */
const BUDGET_ONE_PERIOD =
  /\bbudget\b(?![^.;\n]*\b(?:at least|minimum)\b)[^.;\n]*\b(?:a|one|1)\s+(?:full\s+)?(?:billing\s+)?(?:period|month|cycle)\b/iu;

/** The page's minimum, kept in its section. */
const AT_LEAST_ONE_PERIOD =
  /\b(?:at least|a minimum of)\s+(?:one|1)\s+(?:full\s+)?(?:billing\s+)?(?:period|month|cycle)\b/iu;

/**
 * The role-change page carries the guide-wide Owner check as its own too, so
 * its cache keys change and its stored section ("Always one Owner.") is
 * written again (ENG-25334).
 */
export const NARROWED_CORRECTIONS: GuideCorrection[] = [
  {
    note: 'A workspace must always have at least one Owner, and can have more. Write "at least one Owner"; never write that a workspace has one Owner, only one Owner or always one Owner.',
    reject: [OWNER_COUNT_NARROWED],
    slugs: [
      "workspace-settings/faq/members-roles/how-do-i-change-my-workspace-role-from-membereditor-to-owner",
    ],
  },
  {
    note: 'The person who takes the calls ("Call host", or a campaign\'s "Who takes the calls") must be a workspace member, invited from "Settings" > "Members" if they aren\'t in yet. The page says nothing about the CRM: never add a CRM check or say what to do when the CRM is missing (ENG-25337).',
    reject: [MEETING_LINK_CRM],
    slugs: ["crm/faq/which-meeting-link-should-i-configure-mine-or-my-clients"],
  },
  {
    note: 'For a short project, budget for at least one full billing period, even if you finish early: a project that runs past the first month pays for a second, which bills as soon as the first ends. Write "at least one full billing period"; never "budget a full period" or "one month".',
    reject: [BUDGET_ONE_PERIOD],
    require: [AT_LEAST_ONE_PERIOD],
    slugs: [
      "workspace-settings/faq/billing-subscriptions/can-i-pay-monthly-for-a-short-project",
    ],
  },
];
