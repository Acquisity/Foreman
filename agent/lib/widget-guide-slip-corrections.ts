import type { GuideCorrection } from "./widget-guide-correction-data.js";

const CHAT_OWNER_ONLY =
  /\bOwners?(?: and | or |\/)Admins?\b[^.;\n]*\b(?:can['’]?t|cannot|don['’]?t|do not)\b[^.;\n]*\bopen\b/iu;
const AUTOMATIC_NUMBERS_US_ONLY =
  /\bAutomatic numbers\b(?:(?!\b(?:buy|bought|purchas|spare|reuse))[^.;,\n])*\b(?:are|is|works?)\s+(?:only\s+)?(?:(?:available|limited)\s+(?:in|to)\s+|in\s+)?(?:the\s+)?(?:US|United States)\b/iu;
const ADMINS_ONLY_ASSIGN =
  /(?<!\bowners? (?:and|or|&) )(?<!\bowners?\/)\bAdmins:?\s+(?:assign|give|hand|"Numbers")/iu;

/**
 * The Acquisity Brain parts that sit in the page's acquisity_agent gate, off
 * for most workspaces (ENG-23163). Elsewhere every role opens the Brain and
 * saves changes, so a role line naming one of them must keep its condition.
 * Case-sensitive, so the tab names don't match "your business" in a sentence.
 */
const BRAIN_AGENT_LAYOUT = String.raw`\b(?:Your business|Just you|Just for you|Waiting for you|Let your own AI|Details|(?:three )?[Tt]abs?|connected AI|couldn['’]?t answer|older (?:cold email )?setup|(?:business )?mailbox|Teach Acquisity|Custom memories)\b`;
const BRAIN_ROLE = String.raw`\b(?:[Oo]wners?|[Aa]dmins?|[Mm]embers?|[Aa]nyone|[Ee]veryone(?! else))\b`;
const BRAIN_CONDITION = String.raw`[^\n]*(?:\b[Ww]here\b[^\n]{0,60}?\bturned on\b|\bAcquisity Agent layout\b|\b[Ww]ith(?:out)? the Acquisity Agent,)`;

/**
 * A line about the kind of campaign or an agent-built campaign's start that
 * drops the Agent mode version it belongs to (ENG-22370).
 */
const AGENT_MODE_ONLY =
  /^(?![^\n]*\bAgent mode\b)[^\n]*(?:\bKind of campaign\b|\bagent-built\b|\bcampaigns? the agent builds\b)/iu;

/**
 * Corrections for the Help Centre facts the guide reviews from 29 Nov to
 * 4 Dec 2026 found dropped or garbled (ENG-23810's sub-issues). Each has a
 * note, and a check only where one can catch the wrong claim alone.
 */
export const HELP_CENTRE_SLIP_CORRECTIONS: GuideCorrection[] = [
  {
    path: '"Chat" in the "Home" / "Chat" toggle at the top of the left sidebar',
    slugs: ["ai-consultant/acquisity-agent/answer-cards"],
  },
  {
    note: "Memories need Acquisity Brain, which comes with the Cold Email Agent: without it the agent saves no memories. Say so.",
    require: [/\bCold Email Agent\b/iu],
    slugs: ["ai-consultant/acquisity-agent/memories"],
  },
  {
    note: 'A draft whose words and numbers aren\'t in its source isn\'t saved, except a "Tone of voice" draft, which may reword its source: only its numbers and any currency beside them must be there. A summary line about drafts and their source says that exception. A draft campaign made through the public API needs only who you sell to and what you sell, not your job title: say so next to the job-title rule. AI SDR replies never sign with your job title; the owner\'s title is used only to name them as the host of a call. Never call that an exception to signing. Only the three tabs, "Waiting for you", "Let your own AI fill this in", memories and drafts belong to the Acquisity Agent layout; "Proof and how you sound" and "How it books calls" are each turned on separately, so never put them under the Acquisity Agent layout. Most workspaces don\'t have that layout, and there Owners, Admins and Members all open the Brain and save changes, so start every role line about one of its parts (the tabs, "Your business", "Just you", "Waiting for you", "Let your own AI fill this in", the connected AI, the AI SDR\'s unanswered questions, mailbox drafts, the older-setup draft) with "Where turned on", and say "Everyone sees and edits the same Brain" only of workspaces without it. The older-setup draft runs only if the workspace finished the older cold email setup and its Brain is still empty. The AI SDR\'s unanswered questions also show in "Teach Acquisity about your business", not only when you ask the Acquisity Agent. What you paste from your own AI waits as suggestions, but what a connected AI saves goes into "Your business" right away. Only the AI SDR knowledge base parts copied in are knowledge, not rules; a memory written as a rule, such as "Never offer discounts", is a rule to the AI SDR, and a "Use when" line makes a memory a rule only when it tells an agent what to do.',
    rejectSummary: [
      /^(?![^\n]*\bTone of voice\b)[^\n]*\bwords and numbers\b[^\n]*\b(?:isn['’]?t|is not|not|never) saved\b/iu,
      /\bdon['’]?t sign with\b[^\n]*\bexcept(?:ion)?\b/iu,
      new RegExp(
        String.raw`^(?!${BRAIN_CONDITION})(?=[^\n]*${BRAIN_ROLE})[^\n]*${BRAIN_AGENT_LAYOUT}`,
        "u"
      ),
      new RegExp(
        String.raw`^(?!${BRAIN_CONDITION})[^\n]*\bedits? the same\b`,
        "iu"
      ),
      /^(?![^\n]*\bknowledge[- ]base\b)[^\n]*\bmemor(?:y|ies)\b[^\n]*\bknowledge,? not rules\b/iu,
      /^(?![^\n]*\b(?:past(?:e|ed|ing)|connected)\b)[^\n]*\bown AI\b[^\n]*\bnever\b[^\n]*\bstraight into use\b/iu,
    ],
    requireSummary: {
      cannot: [/\bpublic API\b[^\n]*\bneeds only\b/iu],
      who: [
        new RegExp(
          String.raw`^(?=${BRAIN_CONDITION})(?=[^\n]*\bYour business\b)[^\n]*\bMembers\b`,
          "mu"
        ),
      ],
    },
    slugs: ["workspace-settings/acquisity-brain"],
  },
  {
    note: '"Agent mode" is also on "Settings" > "Agent permissions", on its "Cold Email Agent" tab; its "All agents" tab sets one preset for the Cold Email Agent and the Acquisity Agent together. Keep these as "What Acquisity cannot do" lines: "Email sending" shows only for workspaces that send through, or can connect, their own sending account; only custom thresholds and "What goes in your emails" need "Save changes"; "Sending schedule" keeps at least one day and needs the end time after the start; with "Agent mode", "Kind of campaign" keeps one kind on. "Kind of campaign", and an agent-built campaign starting only once the AI SDR knows it, are only on the Agent mode version of the page: say "Agent mode" on every line about either.',
    rejectSummary: [AGENT_MODE_ONLY],
    require: [/\bCold Email Agent[*"' ]{0,4}tab\b/iu, /\bAll agents\b/iu],
    requireSummary: { cannot: [/\bEmail sending\b/iu] },
    slugs: ["cold-email-agent/settings"],
  },
  {
    note: 'The weekly test is switched on for you: by default it runs every Monday at 09:00 Dubai time, and you can change the days, time and time zone. It sends to real work addresses at Google and Microsoft; personal Gmail addresses aren\'t used in the weekly test. Say "by default" and the recipients.',
    require: [/\bby default\b/iu, /\bGoogle\b[^.;\n]*\bMicrosoft\b/iu],
    slugs: ["cold-email-agent/deliverability"],
  },
  {
    note: "Unused time isn't credited: a domain you stop renewing keeps sending until its renewal date, and an inbox that stops part-way through a month isn't charged less for that month. Say both, in the section and as a \"What Acquisity cannot do\" line.",
    require: [/\bunused\b/iu],
    slugs: ["cold-email-agent/settings/billing"],
  },
  {
    keepWords: 30,
    note: "Start with the callout: a workspace that sends through its own sending account follows the other article, not this one. Keep the last step: if you are blocked and can't safely clear space, ask for a person in the support chat.",
    require: [
      /\bown sending account\b/iu,
      /\bask for a person\b|\bsupport chat\b/iu,
    ],
    slugs: [
      "cold-email-agent/faq/campaigns/why-did-my-campaign-stall-at-200-emails",
    ],
  },
  {
    note: "Write the automatic limit as full sentences: inboxes ramp up after initial warmup; a campaign with few leads left gets just what it needs today and the rest is shared; if we can't tell how many emails a campaign needs today, it keeps an even share.",
    reject: [/\bget need\b/iu],
    require: [
      /\bafter (?:the )?(?:initial )?warm-?up\b/iu,
      /\b(?:can['’]?t|cannot) (?:tell|work out)\b|\bsame day as (?:the|its) first\b/iu,
    ],
    slugs: [
      "cold-email-agent/faq/email-accounts/how-do-i-distribute-volume-across-multiple-inboxes-and-campaigns",
    ],
  },
  {
    keepWords: 75,
    note: 'Say on the first line that every workspace has the "Campaign brief" tab unless campaign briefs or the AI SDR have been turned off for it. Keep the standard answers part: the podcast brief asks for the show name, link and host; the interview brief asks who runs it, what it\'s for, what people get and whether it\'s free; direct campaigns have no card. Keep "Only you can answer these", that the fee answer is "Free" by default, and the "Don\'t use this line" and "Use it again" buttons.',
    require: [
      /\bturned off\b/iu,
      /Only you can answer these/u,
      /\bFree\b[^\n]*\bby default\b|\bby default\b[^\n]*\bFree\b/u,
    ],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/campaign-brief"],
  },
  {
    note: 'The AI SDR doesn\'t tell a guest it\'s free unless "Guests never pay" is on or your knowledge base says so; the podcast brief\'s "Free" default counts as saying so. "Always invite" changes future bookings and replacement invitations. "Backup call host" is a switch, not a person.',
    rejectSummary: [
      /^(?![^\n]*\bpodcast)[^\n]*\bnever tells?\b[^\n]*\bguest[^\n]*\bfree\b/iu,
    ],
    slugs: ["ai-sdr/settings"],
  },
  {
    note: 'Write the section as "- " bullets. A picture goes in "Follow-up 1" or "Follow-up 2": say you pick which.',
    require: [/\bpicture\b[^\n]*\bFollow-up [12]\b/iu, /^- /mu],
    slugs: ["ai-sdr/follow-up-resources"],
  },
  {
    keepWords: 50,
    note: '"Business notes" needs at least: company basics, who you help, a pricing ballpark, a timeline, 3 to 5 objection responses and escalation rules. Keep the first-week check the article gives.',
    require: [/\bobjection/iu, /\bfirst week\b/iu],
    slugs: ["ai-sdr/faq/configuration/how-do-i-set-up-the-ai-sdr-from-scratch"],
  },
  {
    note: 'Only the person who started a chat can rename or delete it; that needs no confirmation. Confirming is about a change the agent asks to make: only the person who asked for it confirms it. Keep the two rules on separate lines. Chats are "Personal" by default: only the person who started a chat can open it, even from a link, and Owners and Admins can\'t open it either, until an Owner or Admin switches "Chat sharing" to "Shared with your team".',
    rejectSummary: [
      /\b(?:renam|delet)[^\n]*?(?<!\b(?:no|not|without)\s(?:\w+\s)?)\bconfirm|(?<!\b(?:no|not|without)\s(?:\w+\s)?)\bconfirm[^\n]*\b(?:renam|delet)/iu,
    ],
    require: [CHAT_OWNER_ONLY],
    slugs: ["ai-consultant/acquisity-agent/chats"],
  },
  {
    keepWords: 40,
    note: 'Keep: "Add task" at the top of the page; "Today" follows your own time zone; if your role lets you see your team, a picker at the top opens one teammate\'s day. "Calling now" lists each rep who has the Power Dialer open, for owners and admins. Keep the "Action queue" row: priority follow-ups, such as someone who just bought or a call to confirm.',
    require: [/\bAdd task\b/u, /\btime zone\b/iu, /\bAction queue\b/u],
    slugs: ["crm/my-day"],
  },
  {
    note: 'Owners and admins both give reps numbers on the "Numbers" tab: "Assign member", "Reassign member" when the number already has a member, or "Hand over" when that member has left. Never say only admins do.',
    reject: [ADMINS_ONLY_ASSIGN],
    rejectSummary: [ADMINS_ONLY_ASSIGN],
    require: [/Reassign member/u, /Hand over/u],
    slugs: ["crm/calling-from-your-own-number"],
  },
  {
    note: 'A Do not contact entry is a real opt-out: leave the contact on the list unless you added them by mistake, and only then remove them. After setting "Meeting booked" on a greyed stage, click "Turn off AI SDR" again to keep handling the thread yourself.',
    require: [/\bmistake\b/iu, /Turn off AI SDR/u],
    slugs: ["ai-sdr/faq/inbox-replies/how-do-i-manually-mark-a-call-as-booked"],
  },
  {
    note: 'Members can connect too: only copying the address from "API Keys" is for Owners and Admins, so a Member gets it from one of them. At sign-in you choose one workspace or "All my workspaces".',
    require: [/All my workspaces/u],
    slugs: ["ai-consultant/acquisity-agent/connect-claude-or-chatgpt"],
  },
  {
    note: "Allowed Emails approval is no longer needed for normal signup: never say signup isn't supported.",
    reject: [/\b(?:isn['’]t|is not|not|no longer) supported\b/iu],
    slugs: [
      "workspace-settings/faq/members-roles/how-do-i-activate-my-main-business-email-for-login-allowed-emails",
    ],
  },
  {
    note: "Changing \"Who takes the calls\" only moves future bookings: a meeting already booked stays on the old salesperson's calendar, and you reassign it yourself in your calendar tool. Never say booked meetings can't be moved at all.",
    require: [/\bcalendar tool\b/iu],
    slugs: ["cold-email-agent/campaigns/managing-campaigns/options"],
  },
  {
    path: 'In the left sidebar, click "Campaigns", then start a new campaign or add leads to one.',
    slugs: ["cold-email-agent/faq/lead-search/can-i-search-by-city-or-state"],
  },
  {
    note: 'A deal import adds any pipeline or stage in the file\'s "Pipeline" and "Stage" columns that the CRM doesn\'t have yet, so a misspelling ("Proposall") adds a second stage next to "Proposal": say to check the spelling first. Capitals and spaces at either end don\'t matter.',
    require: [/\b(?:spelling|misspel|typo)/iu],
    slugs: ["crm/importing"],
  },
  {
    note: "A number's daily limit on new people is the smaller of the workspace limit (50 a day unless changed, at most 75) and the number's warm-up limit (20, 35 and 50 in its first three weeks). Only buying a new number is US only: outside the US a spare number is reused when there is one. Never say automatic numbers are US only.",
    rejectSummary: [AUTOMATIC_NUMBERS_US_ONLY],
    slugs: ["crm/phone-numbers"],
  },
  {
    keepWords: 60,
    note: 'Keep: "Save any changes first" to the saved view before "Power dialler"; on the start screen, check the Caller ID and the ring time before "Start calling". In another browser tab the next call waits until you come back, unless you turn on "Keep calling when I switch tabs", your own setting, off to begin with; typing, an open pop-up or an open text still hold it.',
    require: [
      /\bsave (?:any |your )?changes first\b/iu,
      /\bCaller ID\b/iu,
      /\bring time\b/iu,
      /Keep calling when I switch tabs/u,
      /\btab\b[^\n]*\bwaits?\b|\bwaits?\b[^\n]*\btab\b/iu,
    ],
    slugs: ["crm/calling-a-list"],
  },
  {
    keepWords: 80,
    note: 'Say "Queues" and "Outcomes" in one phrase that both show only when the Power Dialer is on. Keep: team ringing ("Ring available teammates") works for teams of up to 11 people; the four "Confirmation" settings ("Text people to confirm their booked call", "Send the text", "Call people who haven\'t replied by", "The text"); the "Team" picker, with "Change for this team only" and "Go back to workspace settings"; texts sent by a Sequence follow the text hours in Sequences settings.',
    require: [
      /\bQueues"? and "?Outcomes\b[^\n]*\bPower Dialer\b/iu,
      /\bup to 11\b/iu,
      /Text people to confirm their booked call/u,
      /Call people who haven['’]t replied by/u,
      /Change for this team only/u,
      /Go back to workspace settings/u,
      /\bSequences?\b[^\n]*\btext hours\b|\btext hours\b[^\n]*\bSequences?\b/iu,
    ],
    slugs: ["crm/contact-hours-and-calling-settings"],
  },
];
