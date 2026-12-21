import { CLAUSE, IN_CLAUSE } from "./widget-guide-clause.js";
import type { GuideCorrection } from "./widget-guide-correction-data.js";

/**
 * A workspace said to have one Owner, where the Help Centre says at least
 * one: Foreman#787 wrote "A workspace always has one Owner." and main's
 * section "Always one Owner." (ENG-25334). Refused on every page, since no
 * page limits a workspace to one Owner; "the only Owner" and "a sole Owner"
 * describe one person's case and pass.
 */
export const OWNER_COUNT_NARROWED =
  /\b(?:(?:has|have|always|only|just|exactly)\s+)+(?:one|a single|1)\s+owner\b/iu;

const OFFER_AGENTS =
  IN_CLAUSE(String.raw`\bCold Email Agent\b`) +
  IN_CLAUSE(String.raw`\bAI SDR\b`);

/**
 * The offer page's two agents said to be the only ones reading the offer or
 * the Brain, as Foreman#787 wrote: the page's table lists them without
 * "only", and the AI Consultant reads the Brain too (ENG-25334). "View-only"
 * results are not a claim about readers.
 */
export const OFFER_READERS_ONLY = new RegExp(
  CLAUSE +
    OFFER_AGENTS +
    IN_CLAUSE(String.raw`(?<!-)\bonly\b`) +
    IN_CLAUSE(String.raw`\bread`),
  "imu"
);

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
];
