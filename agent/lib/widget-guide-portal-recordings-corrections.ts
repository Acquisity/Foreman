import type { GuideCorrection } from "./widget-guide-correction-data.js";
import {
  BARE_PORTAL_URL,
  PORTAL_CHAT_SHARED,
  PORTAL_PREVIEW_ADDRESS,
  RECORDINGS_ACCESS,
  RECORDINGS_ROLE_UNCONDITIONED,
  RECORDINGS_ROLE_WITH_RBAC,
  RECORDINGS_SHARING,
} from "./widget-guide-roles-portal-checks.js";

/**
 * Clients said to see only the deals they own or that have no owner, or only
 * their own tasks: client-portal/index.mdx:8 says they can change only those
 * (ENG-25087, ENG-25096). "Deals" or "tasks" must be what they see, within a
 * few plain words, and the clause must name the ownership limit, so a true
 * "see only" about chats or "Cash Collected" next to a deal isn't refused.
 */
const CLIENTS_SEE_ONLY_OWN_RECORDS =
  /\bClients?\b[^.;{\n]*\b(?:(?:can )?(?:see|view)s? only|only (?:see|view)s?)(?=[^.;{\n]*\b(?:own|owns|owner|unowned|created|assigned)\b)\s+(?:[\w'’-]+\s+){0,4}?(?:deals?|tasks?)\b/iu;

export const RECORDINGS_NOTE =
  'Owners and Admins see every call recording and transcript. Others need a role that allows it only when Roles & Permissions is on: say "with Roles & Permissions on" in the same sentence as any line saying others need a role for recordings, and in "Who can do what" put it on its own line citing only the Roles & Permissions part (ENG-21549). While communication sharing is on, anyone who can see the linked person or deal can play its recordings, whatever their role says, but never Clients: keep that on the recordings line (ENG-24687).';

/** The Client Portal and call recordings articles' corrections (ENG-24687). */
export const PORTAL_RECORDINGS_CORRECTIONS: readonly GuideCorrection[] = [
  {
    keepWords: 30,
    note: 'Clients lose only workspace settings, "Members", "Billing" and credits. They keep personal settings (Profile, Appearance, Security, Availability, Email & Calendar, Conferencing), so say "workspace settings", never just "settings", and list personal settings whenever you list what Clients see. When campaigns are shared, the AI Account Manager\'s placeholder reads "Ask me about your campaigns, meetings, or strategy..." and its help cards are "Campaign Progress", "Meetings & Next Steps" and "Strategic Consultation": keep the placeholder and all three cards, as well as the placeholder for unshared campaigns (ENG-24677). Owners and Admins preview the portal at the workspace address followed by /client-portal: say "workspace address followed by /client-portal" every time, never a bare /client-portal (ENG-24687). In the CRM, Clients can change only deals they own or that have no owner, and only tasks they created or that are assigned to them; they can still see the rest. Say "change" on any line about those deals or tasks, never that Clients see only them (ENG-25087, ENG-25096).',
    path: 'In the left sidebar, click "Client Portal" (Owners and Admins: your workspace address followed by /client-portal)',
    reject: [
      BARE_PORTAL_URL,
      CLIENTS_SEE_ONLY_OWN_RECORDS,
      /\b(?:never|no|not|can[’']?t|cannot|don[’']?t|doesn[’']?t)(?: (?:see|open|change|access|use|get|have))?(?: access to)?(?: (?:any|the))? "?settings\b/iu,
      /^(?!#)(?![^{\n]*\bpersonal)[^{\n]*(?:\b(?:sees?|gets?) only\b|\bonly (?:sees?|gets?)\b)[^.;{\n]*"[^.;{\n]*,.*$/imu,
    ],
    require: [...PORTAL_CHAT_SHARED, PORTAL_PREVIEW_ADDRESS],
    requireSummary: { who: [PORTAL_PREVIEW_ADDRESS] },
    slugs: ["client-portal"],
  },
  {
    note: RECORDINGS_NOTE,
    reject: [RECORDINGS_ROLE_UNCONDITIONED],
    require: RECORDINGS_ACCESS,
    requireSummary: { who: [RECORDINGS_SHARING] },
    requireSummaryInPart: {
      workspace_rbac: { who: [RECORDINGS_ROLE_WITH_RBAC] },
    },
    slugs: ["crm/call-recordings-and-call-log"],
  },
];
