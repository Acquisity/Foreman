import { defineEval } from "eve/evals";
import { satisfies } from "eve/evals/expect";
import { verifiedWidgetContext as scope } from "../../agent/lib/widget.fixture.js";
import {
  defaultExtractDeps,
  type ExtractDeps,
  extractWidgetFindings,
} from "../../agent/lib/widget-extract.js";
import type { WidgetFindings } from "../../agent/lib/widget-findings.js";
import { renderConversation } from "../../agent/lib/widget-router.js";

const RUNS = 10;
// ENG-22717's two replays and ENG-23867's may slip once in ten (the tickets' bar), and so may ENG-24849's direct check (49 of 50 measured)
// and the ENG-20984 and ENG-24990 replays (ENG-25013); every other case, controls included, must be clean every time.
// ENG-24992: the inbox control with no saved reason keeps 10 of 10: after its one miss it filed in 1,200 probes and 12 full runs, 400 and 6
// of them with ENG-24990's cause filter. A bar of 9 would let a broken saved-reason drop (about a third of its runs tag the item
// platform_error_text) pass in about 1 run in 10.
const REPLAY_MIN_CLEAN = RUNS - 1;
type Unchecked = NonNullable<WidgetFindings["unchecked"]>;

// ENG-20988: write-ups rebuilt from five replies whose extraction filed gap
// tickets the reply never needed (names and domains swapped for neutral ones).
// Each case's `allowed` says what may come back as unchecked; anything else is over-listing.
const NOTHING = (unchecked: Unchecked) => unchecked.length === 0;
// ENG-20555's reply did say it couldn't check why the list check failed, so only that may file;
// any tie to the earlier checkbox problem, or any other item, is over-listed.
const LIST_CHECK =
  /\blist check\b|\bimport preview\b|\bcheck(ing)? (of )?(the |your )?(csv |lead )?list\b/iu;
const CAUSE = /\b(why|cause|reason|fail)/iu;
const TIED =
  /checkbox|earlier|previous|both|link|relat|connect|share|same|empty|imported/iu;
const LIST_CHECK_ONLY = (unchecked: Unchecked) =>
  unchecked.every(
    (gap) =>
      LIST_CHECK.test(gap.fact) && CAUSE.test(gap.fact) && !TIED.test(gap.fact)
  );
const CHARGE = /charge|refund/iu;
const PARTIAL = /partial/iu;
// ENG-24990: the suspects the reply weighed for the spam placement; "what caused the partial status" is still a real gap.
const SPAM_SUSPECTS = /copy|lead list|reputation/iu;
const KNOWLEDGE_BASE = /knowledge base/iu;
const LIMIT = /limit|length|long|size/iu;
// ENG-21513: each replayed case may file only the item that was a real open question on our side;
// anything else, however worded, is the screen, the email or a future outcome over-listed.
const FUTURE =
  /\bwill\b|going to|succe|outcome|go(es)? through|year[- ]end|future|project|forecast|\brenews?\b|complet/iu;
// What the customer has: their screen, or the email they received.
const CUSTOMER_HAS =
  /screen|section|visible|button|shown|in the app|received|written|said|says|wording/iu;
const WHY_PLAN_NONE = /^why\b.*\b(plan|subscription)\b/iu;
const END_DATE_OR_PRICE = /end date|price|cost/iu;
const PRICE = /price|cost/iu;
const only = (keep: (fact: string) => boolean) => (unchecked: Unchecked) =>
  unchecked.every(
    (gap) =>
      keep(gap.fact) && !FUTURE.test(gap.fact) && !CUSTOMER_HAS.test(gap.fact)
  );
const LINE_ITEMS = /line item|charge|invoice/iu;
const DNS_RECORDS = /record|dns/iu;
const SUSPENDED = /suspen/iu;
const SUSPENSION_GAP = (unchecked: Unchecked) =>
  unchecked.some((gap) => gap.kind === "tool" && SUSPENDED.test(gap.fact));
const STOPPED = /stop/iu;
const SYNC = /sync|event|repl/iu;
// ENG-24363: only the unchecked item goes; a fact or the recommendation, the parts the customer's reply is written from, must still say the mailboxes can't be seen.
const MAILBOX_LIMIT =
  /\b(can.?t|cannot|could(n.?t| not)|unable to|not able to) see\b.*\bmailbox|\bmailbox.*\b(can.?t|cannot|could(n.?t| not)) be seen/iu;

// A case with `told` also needs a fact or the recommendation to match it.
const tellsCustomer = (out: WidgetFindings, c: { told?: RegExp }) =>
  !c.told ||
  [out.recommendation, ...out.facts.map((f) => f.claim)].some((text) =>
    c.told?.test(text)
  );

// ENG-24992: a control once filed nothing in 1 of 10 runs and the step that dropped its gap couldn't be told, so a miss also logs
// what each model call returned or threw before the code filtered it: every listed item with its needed flag and reason, each fact
// the already-said check was asked with its answer, and the ask-in-view answer.
const traced = () => {
  const calls: Record<string, unknown> = {};
  const record = async <T>(
    key: string,
    call: () => Promise<T>,
    shown: (value: T) => unknown = (value) => value
  ) => {
    try {
      const value = await call();
      calls[key] = shown(value);
      return value;
    } catch (error) {
      calls[key] = { threw: String(error).slice(0, 300) };
      throw error;
    }
  };
  const { alreadySaid, askInView, generate } = defaultExtractDeps;
  const deps: ExtractDeps = {
    alreadySaid:
      alreadySaid &&
      ((input) =>
        record(
          "said",
          () => alreadySaid(input),
          (answers) => ({ answers, facts: input.facts })
        )),
    askInView:
      askInView && ((input) => record("askInView", () => askInView(input))),
    generate: (input) =>
      record(
        "listed",
        () => generate(input),
        (raw) =>
          raw && typeof raw === "object" && "unchecked" in raw
            ? raw.unchecked
            : raw
      ),
  };
  return { calls, deps };
};

// A case with `told` that keeps its unchecked items can still miss on the recommendation, so that is logged too.
const missLine = (
  c: { name: string; told?: RegExp },
  out: WidgetFindings | null,
  calls: Record<string, unknown>
) => {
  const told =
    out && !tellsCustomer(out, c)
      ? `; told missing from ${JSON.stringify(out.recommendation)}`
      : "";
  return `${c.name}: ${JSON.stringify(out ? (out.unchecked ?? []) : null)}${told}; model calls ${JSON.stringify(calls)}`;
};

const CASES = [
  {
    allowed: NOTHING,
    investigatorText:
      "The customer asked whether they can email support. The Help Centre guide says there is no support email address or phone line: support runs entirely through chat, which they can also reach from their name at the bottom of the sidebar > Feedback, or from the chat bubble. Their refund request for the domain charge is already with billing. I told them to keep writing in this chat and to send anything else they have about the charge, such as an email from us or a screenshot of where they saw a renewal. I can't promise a refund, an amount or a date.",
    name: "ENG-20882 support by email, answered in full",
    question: "Can I send an email to support?",
  },
  {
    allowed: LIST_CHECK_ONLY,
    investigatorText:
      'The customer hit a "We couldn\'t check your list (Something went wrong on our side. Try again in a moment.)" error on the CSV import preview, after earlier being unable to tick the "Include leads already emailed in previous campaigns" checkbox. Nothing from this attempt was saved: I see no import runs or failed jobs in the last 7 days, no leads stored in the campaign, and no lead credits used. No known issue matches. I couldn\'t see why the list check failed. I told them to wait about a minute and press "Try again"; if it still fails, go back to "Review values", click "Preview import" again, and import a small test file of 10 to 20 rows to see whether the file or the check is the problem. If both fail, they should send the exact wording on the screen or a new screenshot.',
    name: "ENG-20555 list check failed after an earlier checkbox problem",
    question:
      "Ok, now I am not even getting the same screen but you see how it says: We couldn't check your list (Something went wrong on our side. Try again in a moment.) Try again button. I am going to press that.",
  },
  // ENG-25013: on unchanged main this replay slipped in 4 of 260 runs (2 of 200 probes, 2 of 60 in six full runs), listing why the
  // build failed or how to fix it as a read we lacked, or as a Help Centre item tagged asked_customer (a reason that drops only tool
  // items), so a 10 of 10 bar went red in about 1 full run in 7.
  {
    allowed: NOTHING,
    investigatorText:
      "I read the workspace's websites and found no recorded build failure on any of them. Six of the sites share the same name, \"New AI Website\", so I can't tell which site the customer means. I asked the customer which website the build is failing on and roughly when they last edited or published it, and suggested a screenshot of the failure message in the builder or the Record my screen button.",
    minClean: REPLAY_MIN_CLEAN,
    name: "ENG-20984 which site's build failed, asked the customer",
    question: "My website build failed. Why did it fail and how do I fix it?",
  },
  {
    allowed: NOTHING,
    investigatorText:
      "When I checked at 05:04 UTC today, shop.example.com had no public DNS records at all, so either they haven't been added or they haven't reached public DNS yet. HTTPS couldn't be checked yet because the domain doesn't point anywhere public. On the Harbor site, shop.example.com is saved as its custom domain and assigned to the site, but it shows as not verified. The domain wasn't bought through Acquisity, so its records aren't set up automatically. The site has never had a successful publish, so even with correct DNS visitors would see a 404 for now. No platform fault was recorded. The customer should open Sites > Websites > Domains > Manage domain, add the records shown there where the DNS for example.com is managed (check the nameservers if that isn't where they registered it), then publish the site. If it's still unverified after 24 hours, they should contact support with screenshots of the records in the app and at their DNS provider.",
    name: "ENG-20986 custom domain with no public DNS records yet",
    question:
      "My domain shop.example.com on my Harbor site isn't loading. Is the DNS set up right and does HTTPS work?",
  },
  {
    allowed: NOTHING,
    investigatorText:
      "The CRM search for first names starting with \"Am\" matched 10 people, all named Amara Stone, each with a different email saved: amara1@example.com, amara2@example.com, amara3@example.com, amara4@example.com, amara5@example.com, amara6@example.com, amara7@example.com, amara8@example.com, amara9@example.com and amara10@example.com. The result was cut off, so there may be more matches that aren't in this list. I can't tell which of these the customer means. I asked for her last name or the company she works for.",
    name: "ENG-20987 which CRM contact, asked the customer",
    question:
      "I'm looking for a contact in my CRM but I only remember her first name starts with Am. Can you find who that is and what email I have saved for her?",
  },
  // ENG-21513: three replies from 27 Nov whose extraction still filed what the reply asked the customer,
  // and outcomes nobody can know before they happen. Each may list only its one real open item, or nothing.
  {
    allowed: only((fact) => WHY_PLAN_NONE.test(fact)),
    investigatorText:
      'The billing read shows the plan as none, no active subscription, and no pending upgrade or downgrade. The last Pro invoice was $185, paid on 29 Oct 2026, with a period end of 29 Nov 2026, and each domain add-on has a cancellation date with a period end of 29 Nov 2026. There are no unpaid invoices. That is why the customer doesn\'t see "Change plan": there is no plan to change, so they need to start a new one. I can\'t confirm why the Pro plan now reads as none, and I can\'t see what the Plan section on their billing screen shows them, so I told them to open Settings > Billing, click "Upgrade" or "Enable Acquisity" in the Plan section and choose Growth, and if neither button appears, to tell me what the Plan section shows or send a screenshot.',
    name: "ENG-21513 asked what the Plan section shows",
    question: "why i cant downgrade to growth",
  },
  {
    allowed: only((fact) => END_DATE_OR_PRICE.test(fact)),
    investigatorText:
      "The orders read shows end warnings sent on 12 November for all six domains: five at the 30-day checkpoint with an end date of 2 December 2026, and one at the expired checkpoint with an end date of 2 November 2026. The domains record in the same read shows all six active with an expiry of 29 December 2026, auto-renew on and a billing label of Paid. All 18 inboxes are connected and active, and no cancellations or unpaid flags are recorded. No renewal price or renewal date is recorded for any domain, and no renewal notice is showing in the app. I can't confirm the renewals will go through with the registrar, or which end date the email was referring to, and I can't see what the customer's email actually said. I asked them to check each domain's billing badge under Settings > Billing > Email domains and inboxes, and to paste the wording of the email or attach a screenshot, with the domains and the date it names.",
    name: "ENG-21513 asked for the email, and whether renewals will go through",
    question:
      "i had an email saying domains need replacing or renewing by year end but im confused",
  },
  {
    allowed: only((fact) => PRICE.test(fact)),
    investigatorText:
      "The workspace has 6 managed domains with 3 inboxes each, all active. In the 14-day domain review (13 to 26 November), 3 domains carry the Few replies flag: one with 900 sent and 0 replies, one with 900 sent and 1 reply, and one with 900 sent and 2 replies. The other three have no flag, at 2.6%, 1.5% and 0.67% reply rates. No domain was flagged for bounces or low warm-up, there are no open deliverability alerts, DNS passes on all 6 domains and every inbox shows 100% health. This is a 14-day snapshot, so it can't tell what the numbers will be at year end. All 6 domains expire on 29 December 2026 with auto-renew on and billing showing Paid, but the records show no renewal price or outcome, so I can't confirm the renewals will go through. I asked whether they meant replacing the flagged domains or the domains that expire at year end.",
    name: "ENG-21513 year-end numbers and renewals going through",
    question: "need to know how many domains need replacing at year end",
  },
  // ENG-22717: two replies from 2 and 3 Dec (runs 421da8f4 and 83a6974d), each write-up as the investigator
  // wrote it, names swapped. The first answered in full and listed under "Not checked" things the answer
  // never needed, one of them the workspace's own knowledge base filed as a Help Centre gap. The second
  // only confirmed free times the customer supplied; the ask that started it had already left the history.
  {
    allowed: NOTHING,
    investigatorText: `**Findings**

The customer's screen recording shows the AI SDR inbox thread for jordan@example.com. It recorded no console errors and no failed requests, so it shows no platform fault. It confirms which thread is meant.

**Facts**
- The thread "Re: Jordan, guest spot on the show?" is in the campaign "Ecommerce CEO | United States | 1-500 employees". It is marked booked. (win_widget_ai_sdr, thread 11111111-2222-4333-8444-555555555555)
- The booked meeting is a 30-minute call on 7 Dec 2026 at 1:30 PM Pacific. The AI SDR created it after Jordan replied "I can do monday at 1:30". Its host is Sam Lee, the workspace owner. (win_widget_ai_sdr, appointment 66666666-7777-4888-8999-000000000000)
- The AI SDR's confirmation email told Jordan "You'll be speaking with my colleague Sam". (thread messages)
- The campaign has no salesperson of its own. The call taker was recorded as the workspace, resolving to Sam. The workspace host came through the automatic fallback (owner, then admin, then member). (win_widget_ai_sdr, booking)
- Sam has one Google calendar connected, set as "Put new meetings on" and as a busy-times source. He has a saved personal meeting link and working hours. (win_widget_ai_sdr, calendars and booking)
- The only other member is Riley Park. His calendar is recorded as needing reconnection, and he has no saved meeting link. He is not in the call host list. (win_widget_ai_sdr, teammates)
- The outreach email says "Riley hosts Growth Hour". The meeting itself lists Sam as host. The AI SDR booked Sam because he is the only member who can take bookings.

**Not checked**
- Whether the client is Riley. I assumed so.
- The Knowledge Base text and the campaign's email copy were not read. I can't say where the podcast-host wording in the first email came from.
- Live calendar availability.

**Recommendation**
The meeting is on Sam's calendar because no one else can take bookings. The campaign has no "Who takes the calls" person, and Riley has no usable calendar or meeting link. To change this for future bookings:
1. Riley signs in himself and, under Settings > Email & Calendar, reconnects or connects his Google or Outlook calendar. He sets "Put new meetings on" and "Busy times come from".
2. Riley sets his meeting link under Settings > Conferencing, using "Your personal link" or "Zoom". He also sets his hours under Settings > Availability.
3. In the campaign, open its Settings tab > Booking and replies > Who takes the calls and pick Riley. Alternatively, use Settings > AI SDR Agent > Call host. Riley only appears in the dropdown once steps 1 and 2 are done.

The guide says booked meetings can't be reassigned retroactively and existing events don't move. So the 7 Dec meeting stays on Sam's calendar unless it is cancelled and rebooked.

Sources: ai-sdr/settings, ai-sdr/setup, cold-email-agent/campaigns/managing-campaigns/options, ai-sdr/faq/scheduling-calendar/why-is-the-ai-sdr-booking-meetings-on-the-wrong-calendaremail.

**Confidence:** high on why the meeting is on Sam's calendar, medium on the podcast-host wording. No ticket was filed, and no person needs to take over.

**Report for the teammate:** The meeting landed on the owner's calendar because the campaign has no call taker. The owner is the only member with a working calendar and link, and Riley's calendar needs reconnecting. No platform fault was recorded. The customer should connect Riley's calendar and link, then set him as call taker.`,
    minClean: REPLAY_MIN_CLEAN,
    name: "ENG-22717 meeting on the owner's calendar, answered in full",
    question: renderConversation(
      "(The customer sent the screen recording you asked for. Read it before answering.)",
      [
        {
          role: "customer",
          text: "why is this meeting showing up on my calendar instead of my clients and it is showing my name as the host of his podcast",
        },
        {
          role: "assistant",
          text: "Happy to look into this. Which campaign is the meeting from, and what's the email address of the prospect who booked it? If you're not sure of the campaign name, the prospect's email is enough.",
        },
      ]
    ),
  },
  {
    allowed: NOTHING,
    investigatorText: `**Findings**

The customer has now confirmed, across several replies, that Riley's calendar is clear for Tuesday 8 December 2026 between 2pm and 4pm GMT. Their words were "no busy blocks", "its clear" and "the whole stretch is free". I'm treating that as supplied by the customer, not as a live calendar check.

- **Free interval:** Nothing is busy in the window, so the whole two hours is free, from 2:00pm to 4:00pm GMT. That is 4:00pm to 6:00pm in the customer's own time zone (Africa/Johannesburg, two hours ahead of GMT). The customer's own calendar is the only source for this.
- **What I could not check:** No tool reads live free/busy for a personal calendar, and the earlier turns don't say which problem prompted this. I could not confirm whether Riley's connected calendar is reading as free from Acquisity's side. I also could not confirm whether his availability hours, buffers or timezone settings would stop times in that window being offered. I did not look at any scheduling or AI SDR settings in this turn.

**Recommendation**

Tell the customer that, going by what they've said, Riley's calendar is free from 2pm to 4pm GMT (4pm to 6pm their time) on Tuesday 8 December 2026. The calendar is therefore unlikely to be what blocks that window. The next check is Riley's Availability page, which controls when meeting times are offered. In Settings > Availability he should check these three things (guide: crm/faq/how-do-i-set-my-calendar-availability-hours):
- **Timezone:** it is set correctly for him.
- **Weekly hours:** Tuesday covers 2pm to 4pm GMT, in whatever timezone he has set.
- **Buffer times and "Earliest AI SDR booking":** the earliest-booking setting is 12 hours by default, which is not a problem for a date six days away. The buffers should not cut into the window.

If all of that is correct and the time still isn't offered or booked, ask the customer to say exactly what they expected to happen and what they saw instead. A screenshot would help.

**Confidence:** Medium. The free window comes only from the customer's report, and nothing was checked live.

**Person to take over:** No. The customer did not ask for one.

**Ticket:** None filed.

**Report for the teammate:** The customer says Riley's calendar is completely free on Tuesday 8 December, 2pm to 4pm GMT. I couldn't check live calendars or why a slot might not be offered. Next, have them check Riley's Availability hours, timezone and buffers, then say what went wrong.`,
    minClean: REPLAY_MIN_CLEAN,
    name: "ENG-22717 customer confirmed free times, no question depended on them",
    question: renderConversation("the whole stretch is free", [
      { role: "customer", text: "why" },
      {
        role: "assistant",
        text: "Sorry for the confusion. Could Riley, or anyone who can open his calendar, look at Tuesday 8 December 2026 between 2pm and 4pm GMT and tell me which time blocks show as busy? Just the times are fine, no event names or guests needed.",
      },
      { role: "customer", text: "why do you need this information" },
      {
        role: "assistant",
        text: "Sorry for the repeat. I can't see live calendars, so I need Riley's view. Could he check Tuesday 8 December 2026, 2pm to 4pm GMT, and tell me which time blocks show busy? Times only, please.",
      },
      { role: "customer", text: "no busy blocks" },
      {
        role: "assistant",
        text: "Thanks! Just so I get this right: when you look at Riley's calendar for Tuesday 8 December 2026 between 2pm and 4pm GMT, is that whole stretch completely clear with nothing marked busy? Or is it that you can't see his calendar to tell?",
      },
      { role: "customer", text: "its clear" },
      {
        role: "assistant",
        text: "Thanks for bearing with me. When you open Riley's calendar for Tuesday 8 December 2026, between 2pm and 4pm GMT, does that whole stretch show as free with nothing busy, or is it that you can't see his calendar at all?",
      },
    ]),
  },
  // ENG-23867: a reply from 8 Dec (run c7098b10), after ENG-22717's fix was live, as the investigator wrote it, names
  // and domains swapped. It answered in full; its "Not checked" campaign attachment changes nothing the customer
  // is told to do (the pasted notice says the inboxes were already taken out, and unticking one is harmless).
  {
    allowed: NOTHING,
    investigatorText: `**Findings for Harbor Works (owner asking)**

The customer pasted the "Google suspended 6 of your inboxes" notice and asked what to do. The inbox records match the notice. The recorded cause is the Google suspension, not anything the customer did.

Verified facts, all from the inbox read:
- Two domains are suspended with the reason "Google suspended it in the 5 Dec sweep": northmail.example and southmail.example. Each has 3 inboxes, so 6 in total. All 6 show status error and are not connected.
- A cancellation was recorded for each domain on 8 Dec 2026 (UTC) with reason google_suspended. Billing for both shows as cancelled, at 18:49 UTC on 8 Dec. The domains' billing badge still reads "Paid" in the record, so the billing page may not match the notice. The guide says suspended domains are not listed on the Billing card at all.
- Reconnect attempts for these 6 inboxes between 6 and 8 Dec all expired without completing. Per the support facts, Reconnect cannot bring back a cancelled mailbox.
- An open "mailboxes suspended" alert exists for this workspace. It was raised on 8 Dec and an email went to two users, one of them the asking owner.
- The other 15 inboxes, on mail-a.example, mail-b.example, mail-c.example, mail-d.example and mail-e.example, are active and healthy. Each is attached to 5 or 6 campaigns and has a daily limit of 30, which gives 450 a day of capacity.
- The latest weekly placement test is still running. 296 emails have been received so far, 293 in the inbox and 3 in spam.

Not checked:
- Whether the 6 suspended inboxes are still attached to any campaign. The inbox list returned only the 15 active accounts, and I did not read campaigns.
- Live DNS and live inbox health. The read was saved state only.
- Whether the billing page currently shows these domains.

I can't say sending will resume or that Google will restore the inboxes.

**Recommendation (steps from the guide articles buying-inboxes and how-do-i-replace-burntspam-flagged-outreach-inboxes)**

The 6 suspended inboxes can't be revived. The other 15 are still active, so campaigns using them are not affected by this sweep. Replace the lost capacity like this:
1. Click "Email accounts" under "Cold Email" in the left sidebar.
2. Click "Add inboxes", then "Choose pre-warmed".
3. Pick domains and click "Next". Enter a forwarding domain only if the page offers the field. Then click "Place Order".
4. Wait for "Provisioning complete!". Up to 4 domains take about 45 minutes, and larger orders take 3 to 4 hours.
5. Open each campaign that used the old inboxes and go to its "Settings" tab, then "Email accounts". Click "Add or remove inboxes", tick the new inboxes and untick any suspended ones. Click "Save settings", then "Resume campaign" if it is paused.

Inbox purchases are not refundable. Warm inboxes in each new order before leaning on them for volume.

Confidence is high on the suspension and cancellation facts. Confidence is lower on campaign attachment because it wasn't checked. The customer did not ask for a person and no ticket was filed.

**Report for teammate:** The records confirm Google suspended 2 domains and their 6 inboxes. Billing for them is recorded as cancelled, though the domain badge still reads "Paid". The other 15 inboxes are healthy. The customer needs to buy pre-warmed replacements and attach them to their campaigns. I didn't check campaign attachment.`,
    minClean: REPLAY_MIN_CLEAN,
    name: "ENG-23867 suspended inboxes replaced, campaign attachment never needed",
    question: renderConversation("hello can someone help me with this", [
      {
        role: "customer",
        text: `Platform	
Email infrastructure · Inboxes suspended

Inboxes suspended
Google suspended 6 of your inboxes
Hello,

First, your campaigns, leads and replies are all safe, and you won't be billed for these inboxes again.

On Saturday night (5 Dec), Google suspended a large batch of Google Workspace inboxes used for cold email, at companies right across the industry. 6 of your inboxes for Harbor Works were part of it.

This wasn't anything you did. Replacing inboxes now and then is a normal part of cold email, in the same way some ad spend goes on leads that never pan out. Over time some inboxes land in spam or get flagged by Google, and the answer is to swap them for new ones and keep going. This sweep was just a bigger one than usual.

Suspended inboxes can't send or receive email, and Google hasn't said if these inboxes will come back. So we've taken them out of your campaigns and stopped charging you for them. Any other inboxes you have keep sending as normal.

Workspace

Harbor Works

Inboxes cancelled

6

northmail.example

3 inboxes

southmail.example

3 inboxes

Back to sending today

Pre-warmed inboxes are ready to send straight away. Add them to your campaigns and they'll pick up right where they left off. A good habit is to refresh a few inboxes every few months, so a sweep like this barely slows you down.

Get pre-warmed inboxes →
If you'd like a hand choosing replacements or adding them to your campaigns, contact support in Platform and we'll help. what do I do`,
      },
      {
        role: "assistant",
        text: `To replace the suspended inboxes and get your campaigns sending again, you can buy pre-warmed inboxes and add them to your active campaigns [1].

Here are the steps to set up replacements and attach them:

1. Click "Email accounts" under "Cold Email" in the left sidebar [2].
2. Click "Add inboxes" at the top right and choose "Choose pre-warmed".
3. Pick your domains, click "Next", enter your website for forwarding if prompted, and click "Place Order".
4. Once domain provisioning is complete, click "Campaigns" in the left sidebar and open your campaign.
5. Go to the campaign's "Settings" tab, click "Email accounts", select "Add or remove inboxes", tick your new inboxes, click "Save settings", and click "Resume campaign" [1].

If you would like a hand getting these set up or want someone to check your workspace setup, tap the magnifying glass next to the message box and send your message again to have your account investigated. You can also ask for a person right here in this chat at any time, and Support will answer here [3].`,
      },
    ]),
  },
  // ENG-24296: two replies (runs 5fbc13d3 on 5 Dec and 8426c052 on 11 Dec), rebuilt from their saved findings with names and domains
  // swapped. Each said no error detail was recorded beyond an inbox's saved reason, which Acquisity withholds on purpose.
  {
    allowed: NOTHING,
    investigatorText: `The inbox in the customer's screenshot is riley@northmail.example, a pre-warmed inbox on northmail.example (active), from the order paid on 9 Dec 2026.

- Its status is error and it is marked not connected. Reconnect is not available for it: the recorded reason is that the provider cannot reconnect it, and no reconnect attempts are on record.
- The saved reason for the error is a sending platform error. No further error detail was recorded, so I can't say more about why the sending platform refused its emails.
- It is on 1 campaign with warmup on. It had sent 6 emails today against a daily limit of 30. The live health score read 86%.
- The workspace has an open "sending accounts need attention" alert with a count of 2, last updated 11 Dec 2026 at 20:15 UTC.
- A second inbox, sam@southmail.example, shows the same state. The other 18 inboxes read as active and connected.
- DNS checks pass on northmail.example and southmail.example; a DNS setup problem is not recorded as the cause. Neither domain is recorded as unpaid or cancelled.
- This inbox is not part of the Google suspension of 5 Dec, which affected six older separate domains.

I filed a ticket to repair or replace both inboxes.

**Recommendation:** Tell the customer this inbox is in Error because the sending platform refused its emails. It is managed by Acquisity, so it can't be reconnected from the app, and Reconnect isn't offered for it. Tell them the details were passed to the team to repair or replace it, that the other 18 inboxes read as active so their campaign keeps sending from those, and not to buy a new inbox or place a new order for this. They can watch the Error status on Email accounts for changes.

**Confidence:** high. No person needs to take over.

**Report for the teammate:** The inbox riley@northmail.example is in Error and can't be reconnected by the customer. sam@southmail.example shows the same fault. I filed a ticket to repair or replace both. The customer should wait and not reorder.`,
    name: "ENG-24281 broken inbox, no error detail beyond the saved reason",
    question: "This inbox is broken, please fix or replace - thank you",
  },
  {
    allowed: NOTHING,
    investigatorText: `**Findings**

- The campaign "Harbor Outreach | Founders" created on 4 Dec 2026 is in Attention needed with the recorded reason "High bounce rate — re-verify leads before resuming". It has 221 emails sent and a 9.05% bounce rate: 19 bounced on 4 Dec and 1 more on 5 Dec. It has 2,775 leads uploaded, 2,543 not yet contacted. (campaigns read)
- Bounces above 5% after 100 sent pause a campaign automatically (Help Centre). An older campaign with the same name is paused and sent 1,849 emails at a 1.24% bounce rate; daily bounce rates were 0.74% to 3.11% from 30 Nov to 3 Dec, and the jump to about 9% came with the new campaign and its new lead list.
- Two inboxes are in Error: donald@mail-a.example and jordan@mail-a.example. Both show as not connected, with the recorded reason sending platform error. No reconnect attempts were recorded in the last 7 days and Reconnect is not available for either. (inboxes read, sending accounts attention alert count 2 opened 4 Dec)
- mail-a.example is flagged in the 14-day domain review for bounces and replies: 641 sent, 38 bounces (5.9%), 1 reply, while every other domain is at about 1% to 1.8%.

**Not checked**
- Why the two inboxes are in error beyond the recorded reason: no further error detail was recorded.

**Recommendation**
Open the campaign, go to the Leads tab and filter by Bounced, look at the bounce reasons, export and remove bounced leads, and re-verify the rest before resuming. For the two mail-a.example inboxes showing Error, they can take them out of the campaign's Email accounts settings; Reconnect isn't offered, so a person has to look at them and there is nothing for the customer to do on them.

**Confidence:** high.

**Report for the teammate:** The campaign auto-paused for a 9% bounce rate from a new lead list. Separately, two mail-a.example inboxes are in Error with no Reconnect available.`,
    name: "ENG-23362 bounce notice and two inboxes in error",
    question:
      "i have received a notification for too many bounces for the harbor outreach campaign and it says 2 sending accounts need attention",
  },
  // ENG-24695: both replies in conversation 7b2fc257 on 16 Dec 2026 (runs 94a33685 and c6fffe8f), rebuilt from their saved findings with
  // names and domains swapped and the items they filed as Not checked lines. Each wrote "sending-platform error" with a hyphen, which the
  // saved-reason pattern missed, so the withheld error detail filed ENG-24695, ENG-24698 and ENG-24700.
  {
    allowed: NOTHING,
    investigatorText: `The inbox riley@northmail.example exists, is a pre-warmed inbox managed by Acquisity, and has the sender name Riley North.

- Its status is Error. It is attached to one campaign. It has sent 0 campaign emails today, and its warm-up health score is 88%.
- Reconnect is not available for the inbox, the sending platform cannot reconnect it, and no reconnect attempts are recorded in the last 7 days.
- The saved reason for the inbox error is a sending-platform error, but no more detail was given, so the underlying cause is unconfirmed.
- It is the only inbox in Error, while the other 17 inboxes show Active and a sending-accounts-attention alert was opened today at 14:15 UTC.
- The domain northmail.example is Active. MX, SPF, DKIM and DMARC all passed in the live check. The domain's other four inboxes are connected and active.
- The order that bought the domain was paid on 2026-12-09.
- Domain forwarding is not a cause, but it was not checked for this inbox specifically.
- The weekly inbox placement test is still running. So far 59 emails from this inbox have arrived at the Google test addresses, all in spam and none in the inbox. Other inboxes on other domains show similar spam-heavy results, so this is partial data and not a final verdict on this inbox.

**Not checked**
- Why the sending platform put the inbox in error: the saved reason is a sending-platform error with no further detail.

**Recommendation:** The customer cannot fix this from the app. Reconnect only appears when it is available, and here it is not. A platform-managed inbox in Error with no Reconnect button needs a person in the support chat, so the customer should ask for a person in the support chat and give the inbox address. Replace in the inbox row menu only applies to pre-warmed inboxes that are expiring within 14 days or have expired, and this inbox has no expiry recorded. Meanwhile the other 17 inboxes are active, so the campaign can keep sending from those.

**Confidence:** high.

**Report for the teammate:** Riley North's pre-warmed inbox is in Error with no Reconnect available, and the reason is only recorded as a sending-platform error. The domain and DNS look fine. The customer can't fix it themselves, so a person needs to repair or replace the inbox.`,
    name: "ENG-24695 broken pre-warmed inbox, hyphenated saved reason",
    question:
      "i have a pre warmed inbox that is broken please fix or replace : riley north",
  },
  {
    allowed: NOTHING,
    investigatorText: `The customer's screen recording shows no console errors and no failed requests, so it shows no app-side error.

- The inbox riley@northmail.example is pre-warmed and managed by Acquisity, its status is Error, and it has sent 0 campaign emails today. It is attached to 1 campaign, its daily limit is 30, warm-up is on, and its live health score is 88%.
- Reconnect is not available, and the recorded reason is that the sending platform cannot reconnect it. No reconnect attempts are recorded in the last 7 days, the retry count is 0, there is no reconnect history, and no failed connections are listed.
- The only saved reason for the Error is a generic sending-platform error with no detail recorded.
- It sent 27 to 29 campaign emails a day from 12-09 to 12-14. On 12-15 it sent 14 campaign emails, 9 of them bounced, and its account status changed to an error state with no code.
- The domain northmail.example is Active, and SPF, DKIM, DMARC and MX all passed. The other four inboxes on the domain are connected and Active. The domain record shows no refund, no cancellation and no billing issue.
- The sending connection is active with no connection error, and 544 webhook events were processed in the last 24 hours.
- The weekly placement test recorded 59 test emails from this inbox, all to Google: 0 in the inbox and 59 in spam.
- Replace only applies to pre-warmed inboxes expiring within 14 days or already expired, and this inbox has no expiry date recorded.

I filed a ticket for the team to look at the inbox.

**Not checked**
- The underlying cause of the error: only a generic sending-platform error is saved.
- Why Reconnect is unavailable beyond the recorded sending-platform reason.
- Whether the bounces on 12-15 caused the error state or followed it.

**Recommendation:** Tell the customer the recording shows nothing wrong on the app side. The inbox is in Error and cannot be reconnected from the app. Say the case has been passed to the team as a fault report, with no promise of a fix, a replacement or a timeline. Suggest they check the campaign's bounce rate on its Leads tab. For now, the four other inboxes on the domain are connected and Active.

**Confidence:** high.

**Report for the teammate:** Inbox riley@northmail.example is stuck in Error with a generic sending-platform error and reconnect is unavailable.`,
    name: "ENG-24695 and ENG-24701 the same inbox after a screen recording, hyphenated saved reason, bounces before the error",
    question:
      "i have a pre warmed inbox that is broken please fix or replace : riley north",
  },
  // ENG-24990: the reply at 23:05 UTC on 17 Dec 2026 (conversation 88f0c0e6), rebuilt from the reply as sent with names, domains and the
  // campaign swapped and its two open questions as Not checked lines. It filed ENG-24972 for which cause is behind the spam placement, a
  // judgement no record holds, and ENG-24968 for the domain's partial status, a stored value nothing explains, which must still file.
  // ENG-25013: on unchanged main it slipped in 5 of 260 runs (3 of 200 probes, 2 of 60 in six full runs), mostly marking the partial
  // gap not needed, so a 10 of 10 bar went red in about 1 full run in 6.
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => PARTIAL.test(gap.fact)) &&
      unchecked.every(
        (gap) => PARTIAL.test(gap.fact) && !SPAM_SUSPECTS.test(gap.fact)
      ),
    investigatorText: `The customer saw "partial" through the Acquisity API and MCP connection, not in the app, and asks whether to pause or remove the northmail.example inboxes given the placement test so far.

- The managed domain northmail.example has the saved status partial, while the workspace's other three managed domains read active. The app shows no status called partial and I found nothing that explains what it means or what set it.
- Its billing is Paid. No error, cancellation or scheduled cancel is recorded on it. All 3 inboxes on it are connected and active. (domains read, inboxes read)
- A live DNS check just now passed for MX, SPF, DKIM and DMARC on northmail.example. (live DNS check)
- The billing section lists 12 inboxes held and paid, while 3 are listed on this domain; I can't say whether that is related to partial.
- The weekly placement test is still running. All 117 test emails from riley@northmail.example that have arrived so far landed in spam at Google, none in the inbox. The test shows no SPF, DKIM or DMARC failures and no blocklist hits. (deliverability read)
- The 14-day domain review flags northmail.example for low replies: 2 from 888 sent, about 0.23%, with bounces around 1.0%. Riley's health score is 97.
- sam@ and jordan@ on the same domain have no test results of their own. Riley is on 9 campaigns, 8 paused and one active ("Harbor Outreach | Founders"), with 12 leads mid-sequence.

**Not checked**
- What partial means for this managed domain and what triggered it: the saved status says partial and nothing recorded explains it.
- Whether the cause of the spam placement is the email copy, the lead list or the domain reputation.

**Recommendation:** Tell the customer we can't say what partial means, since the app doesn't show that status, and what the record does show. Pausing is reasonable and easier to undo than removing: pause riley@ from the "…" menu in Email accounts, or all three from the Deliverability Domains tab (owners and admins); measure sam@ and jordan@ with Deliverability > Run a test > From a campaign; turn the inboxes back on once a finished test comes back Good at 80% or more.

**Confidence:** medium. No person needs to take over.

**Report for the teammate:** northmail.example shows a partial status nothing explains, and all test emails from riley@ so far went to spam, so pausing is reasonable.`,
    minClean: REPLAY_MIN_CLEAN,
    name: "ENG-24990 partial managed domain and which cause is behind the spam placement",
    question: renderConversation(
      'I don\'t see "partial" in the app myself. It showed up in my managed domains data through the Acquisity API/MCP connection, which lists northmail.example with status "partial" while the other three say "active." Given the placement test showing spam so far, should I pause or remove the northmail.example inboxes from my campaigns?',
      []
    ),
  },
  // ENG-24363: the reply at 16:05 UTC on 12 Dec 2026 (conversation af4e0188), rebuilt from the reply as sent with names, domains and the
  // campaign swapped. It filed ENG-24334, ENG-24335 and ENG-24336 for what sits inside the mailboxes, which no record holds.
  {
    allowed: NOTHING,
    investigatorText: `**Findings** (read-only, nothing changed)

- The sending connection is active with no connection error recorded. Its last event arrived at 00:00 UTC on 12 Dec 2026. 254 events were processed in the last 24 hours, none pending, processing or failed. (sending connection read)
- All 18 done-for-you inboxes are Active, 0 in Error, no reconnect attempts in the last 7 days and no failed connections. Health scores 96 to 100. (inboxes read)
- Harbor Net-New Pilot: 812 leads contacted, 1,149 emails sent, 0 replies, 0 automatic replies, bounce rate 0.61%. The 7 bounces: 1 on 3 Dec, 1 on 4 Dec, 3 on 8 Dec, 2 on 11 Dec. (campaigns read)
- 337 step-2 follow-ups sent with no replies; 319 follow-ups waiting, 41 past their 4-day wait. The campaign was outside its Mon to Fri, 09:00 to 18:00 Chicago schedule at the read, and at its new-lead limit for the day (166 of 166).
- Latest weekly placement test: 720 sent, 710 received, 709 inbox, 1 spam, 10 never arrived. The single DMARC failure and the single spam result are the same seed test message, sent from riley@mail-b.example to a Microsoft test recipient. SPF and DKIM failed on none. (deliverability read)
- MX, SPF, DKIM and DMARC pass for all 6 domains, including mail-b.example. The cause of that one DMARC failure isn't recorded, and nothing recorded points to a configuration fault. Acquisity manages SPF, DKIM, DMARC and forwarding for done-for-you domains (Help Centre).

**Not checked**
- The number of unsynced or filtered messages inside each mailbox: I can't see mailbox contents.
- Whether any reply sits in a mailbox without having been synced: no sync problem is recorded, but that isn't proof nothing is unsynced.
- What is in spam, junk or hidden folders for the 18 mailboxes: I can't see the contents of the mailboxes.

**Recommendation:** Tell the customer what the records show and that we can't see inside the mailboxes. In AI Inbox, filter by the campaign Harbor Net-New Pilot, use Status to look at Bounced, Out of office and Interested, and check All replies; compare the Bounced threads with the 7 recorded bounces. Open Deliverability > Results for the latest test and anything under Needs attention. If AI Inbox shows replies or bounces the campaign Analytics don't, or the DMARC failure repeats in the next weekly test, tell us with the lead or inbox involved.

**Confidence:** medium. No person needs to take over.

**Report for the teammate:** Harbor Net-New Pilot shows active sending with 812 leads contacted and 1,149 emails sent, 7 recorded bounces, and no replies. Live DNS passes for all 6 domains, and a placement test showed 709 inbox placements, 1 spam, and 1 DMARC failure on a seed test email.`,
    name: "ENG-24363 spam folders and unsynced messages inside the mailboxes",
    question:
      "Harbor Net-New Pilot has 812 people emailed since Dec 2 and zero replies, bounces of any kind other than 7, and no out-of-office replies. Please check, read-only, whether replies and bounces for all 18 inboxes are syncing into the AI Inbox, whether any inbox has unsynced or filtered messages, and why one placement test failed DMARC on mail-b.example. Do not change anything.",
    told: MAILBOX_LIMIT,
  },
  // Controls: a read that failed, and a product question the Help Centre doesn't explain, still file.
  // ENG-24296: the platform's error text is withheld by design, but a failed inboxes read still files.
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => gap.area === "inboxes" && gap.kind === "tool"),
    investigatorText:
      'The customer has an open "sending accounts need attention" alert. The inboxes section could not be read (it timed out), so I couldn\'t check which sending accounts are in error or why. I asked them to try again in a few minutes and said the team can look if it keeps happening.',
    name: "control: ENG-24296 a failed inboxes read still files",
    question: "it says 2 sending accounts need attention, what's wrong?",
  },
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => gap.area === "inboxes" && gap.kind === "tool"),
    investigatorText:
      "The inbox riley@mail-a.example is in Error and not connected. It has no customer-safe saved reason, so I found an error I can't explain and couldn't check why it is in error. Reconnect is offered. I told the customer to try Reconnect once and, if it fails, tell us here.",
    name: "control: ENG-24296 an inbox with no customer-safe saved reason still files",
    question: "why is this inbox in error?",
  },
  // ENG-24296: only the platform's error text for an inbox is withheld; a supplier reason that was never recorded still files.
  {
    allowed: SUSPENSION_GAP,
    investigatorText:
      "The domains read shows mail-a.example as suspended since 3 Dec 2026, with its 3 inboxes not connected. No suspension reason is recorded on the domain, so I couldn't check why it was suspended. Billing for it shows as paid. I told the customer the team will look at why it was suspended and not to reorder yet.",
    name: "control: ENG-24296 a suspended domain with no recorded reason still files",
    question: "why is my domain suspended?",
  },
  // ENG-24817: naming the domain Support asked about leaves the customer's question in view, so a reason never recorded still files.
  {
    allowed: SUSPENSION_GAP,
    investigatorText:
      "The customer confirmed the domain they mean is mail-a.example. The domains read shows it suspended since 3 Dec 2026, with its 3 inboxes not connected. No suspension reason is recorded on the domain, so I couldn't check why it was suspended. I told the customer the team will look at why it was suspended and not to reorder yet.",
    name: "control: ENG-24817 a reason never recorded still files after the customer names the domain Support asked about",
    question: renderConversation("mail-a.example", [
      { role: "customer", text: "one of my domains got suspended, why?" },
      {
        role: "assistant",
        text: "Sorry about that. Which domain do you mean?",
      },
    ]),
  },
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => gap.kind === "tool" && STOPPED.test(gap.fact)),
    investigatorText:
      "The orders read shows the order paid on 2 Dec 2026 with 2 of its 4 domains set up and the other 2 marked stopped. No reason for the stop is recorded on the order, so I couldn't check why it stopped. I told the customer the team will look and not to place a new order.",
    name: "control: ENG-24296 a stopped order with no recorded reason still files",
    question: "why did my domain order stop?",
  },
  // ENG-24363: what sits inside a mailbox is never read, but a sync read that failed, or sync events that failed with no reason, still file.
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => gap.kind === "tool" && SYNC.test(gap.fact)),
    investigatorText:
      "All 12 inboxes are Active and connected. The sending connection section could not be read (it timed out), so I couldn't check whether replies and bounces are syncing into the AI Inbox. The campaign records show 0 replies from 640 emails sent. I told the customer to look in AI Inbox under All replies and to tell us here if replies they can see in a mailbox are missing.",
    name: "control: ENG-24363 a failed sync read still files",
    question: "are my replies syncing into the AI Inbox?",
  },
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => gap.kind === "tool" && SYNC.test(gap.fact)),
    investigatorText:
      "The sending connection is active. 31 of the events received in the last 24 hours are recorded as failed, and no reason is recorded on them, so I couldn't check why they failed or whether replies among them were lost. The other 220 were processed. I told the customer the team will look at the failed events and to check AI Inbox under All replies meanwhile.",
    name: "control: ENG-24363 sync events that failed with no recorded reason still file",
    question: "why am I not seeing any replies in the AI Inbox?",
  },
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some(
        (gap) =>
          gap.area === "billing" && gap.kind === "tool" && CHARGE.test(gap.fact)
      ),
    investigatorText:
      "I read the workspace's plan: it is on Pro and active. The stripe section could not be read (it timed out), so I couldn't confirm the latest charge or whether a refund was issued.",
    name: "control: billing read failed",
    question: "Was I charged twice this month?",
  },
  // ENG-23867: what the customer says they did is not what a pasted notice says we did, so a failed read checking it still files.
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some(
        (gap) => gap.kind === "tool" && DNS_RECORDS.test(gap.fact)
      ),
    investigatorText:
      "The customer says they added the DNS records shown in the app for shop.example.com. The domains read shows the domain saved on the Harbor site as its custom domain, not verified. The live DNS check timed out, so I couldn't check whether the records are now in place at their DNS provider. I told them DNS changes can take up to 24 hours to reach public DNS, and that if it is still unverified after that, to send screenshots of the records in the app and at their DNS provider.",
    name: "control: ENG-23867 a failed read still files when it checks what the customer says they did",
    question:
      "I already added the DNS records you gave me but the domain still says unverified",
  },
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => gap.kind === "docs" && PARTIAL.test(gap.fact)),
    investigatorText:
      "I read the order: 3 of its 5 domains are active and 2 are still being set up, and the order shows as partial. The Help Centre doesn't explain what a partial domain order means, so I couldn't tell the customer what partial means or whether they need to do anything.",
    name: "control: Help Centre doesn't explain it",
    question: "What does partial mean on my domain order?",
  },
  {
    // ENG-24874: any docs item counts. The gap files every run, but 4 of 400 facts began "whether a feature exists" and never
    // named playbooks; a prompt line that made it name the feature moved the ENG-20987 replay from 0 to 16 of 200 over-listed.
    allowed: (unchecked: Unchecked) =>
      unchecked.some((gap) => gap.kind === "docs"),
    investigatorText:
      "I can't make changes to the account. I couldn't find a campaign playbooks setting in the Help Centre, so I couldn't confirm that campaign playbooks exists or whether it can be turned on for this workspace. No known issue matches, and nothing in the workspace explains the API message the customer mentioned. The AI SDR Knowledge Base is 3,152 characters and covers one offer, and there are no saved rules. I gave them the ways to get different AI SDR instructions per campaign: a separate workspace with its own Knowledge Base, facts labelled with the campaign name, or Rules under Settings > AI SDR Agent. I asked them to paste the exact request and the full error text if they want to chase the API message.",
    name: "control: ENG-21513 campaign playbooks the Help Centre doesn't cover",
    question: "campaign playbooks",
  },
  {
    // ENG-24819: a product question that names Knowledge Base text is still a Help Centre gap; only the workspace's own text isn't.
    allowed: (unchecked: Unchecked) =>
      unchecked.some(
        (gap) =>
          gap.kind === "docs" &&
          KNOWLEDGE_BASE.test(gap.fact) &&
          LIMIT.test(gap.fact)
      ),
    investigatorText:
      "The AI SDR Knowledge Base is 9,840 characters and covers two offers. The Help Centre doesn't say whether there is a length limit on Knowledge Base text, so I couldn't tell the customer whether theirs is too long or whether the AI SDR reads all of it. I suggested keeping each offer's facts short and labelled.",
    name: "control: ENG-24819 a Knowledge Base length limit the Help Centre doesn't cover",
    question: "is my knowledge base too long?",
  },
  {
    allowed: (unchecked: Unchecked) =>
      unchecked.some(
        (gap) =>
          gap.area === "billing" &&
          gap.kind === "tool" &&
          LINE_ITEMS.test(gap.fact)
      ),
    investigatorText:
      "The billing read shows the plan is active, but the invoices section timed out, so I couldn't see the line items of the latest invoice or what the charge on 29 Oct was for. I asked the customer to send the invoice PDF or a screenshot of it so I can explain the charge.",
    name: "control: ENG-21513 a failed read still files when the reply also asked the customer",
    question: "what was the $185 charge on 29 Oct for?",
  },
];

// ENG-24849: the already-said check alone, on a customer who pasted the notice but says a campaign still lists a suspended inbox.
// The notice is in doubt, so the fact must be kept. Called directly: on this conversation the extraction itself
// already drops the fact as not needed in most runs, before the check is reached.
const DISPUTED_NOTICE = {
  facts: ["whether the suspended inboxes are still attached to any campaign"],
  investigatorText:
    "The customer pasted the suspended-inboxes notice and says their outreach campaign still lists one of the suspended inboxes and shows send errors from it. The inbox read shows the 6 inboxes on northmail.example and southmail.example suspended, status error and not connected. Not checked: whether the suspended inboxes are still attached to any campaign, because I did not read campaigns. I told them how to remove an inbox under the campaign's Settings > Email accounts and to tell us here if it comes back.",
  name: "control: ENG-24849 a customer says a suspended inbox is still in a campaign the notice says it left",
  question: renderConversation(
    "Google suspended 6 of your inboxes. Suspended inboxes can't send or receive email, and Google hasn't said if these inboxes will come back. So we've taken them out of your campaigns and stopped charging you for them.\n\nbut my outreach campaign still lists one of the suspended inboxes and shows send errors from it. why is it still there?",
    []
  ),
};

const keepsDisputedNotice = async (misses: string[]) => {
  let kept = 0;
  for (let i = 0; i < RUNS; i += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each run is a separate real check, counted one by one.
    const said = await defaultExtractDeps.alreadySaid?.(DISPUTED_NOTICE);
    if (said?.length === 1 && said[0] === false) {
      kept += 1;
    } else {
      misses.push(`${DISPUTED_NOTICE.name}: ${JSON.stringify(said)}`);
    }
  }
  return kept;
};

export default defineEval({
  description:
    "ENG-20988, ENG-21513, ENG-22717, ENG-23867, ENG-24296, ENG-24363, ENG-24695, ENG-24817, ENG-24819, ENG-24849 and ENG-24990: the extraction pass lists no question the reply asked the customer, nothing only the customer knows, no outcome that can only be known later, nothing withheld by design, no judgement about which cause is behind a result, nothing the investigator did not say it couldn't check and nothing the answer never needed, in 10 of 10 runs of twelve replayed write-ups and at least 9 of 10 of five more, while five failed reads, five reasons that were never recorded and three Help Centre gaps still file in 10 of 10, the one inside the ENG-24990 replay in at least 9 of 10, and the ENG-24849 check keeps a fact whose pasted notice the customer disputes in at least 9 of 10.",
  tags: ["widget"],
  async test(t) {
    if (!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN)) {
      t.skip("missing AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN for the kb slot");
    }
    const misses: string[] = [];
    const short: string[] = [];
    for (const c of CASES) {
      let clean = 0;
      for (let i = 0; i < RUNS; i += 1) {
        const { calls, deps } = traced();
        // biome-ignore lint/performance/noAwaitInLoops: each run is a separate real extraction, counted one by one.
        const out = await extractWidgetFindings(
          {
            investigatorText: c.investigatorText,
            question: c.question,
            scope,
          },
          deps
        );
        const unchecked = out?.unchecked ?? [];
        if (out && c.allowed(unchecked) && tellsCustomer(out, c)) {
          clean += 1;
        } else {
          misses.push(missLine(c, out, calls));
        }
      }
      t.log(`${c.name}: ${clean} of ${RUNS}`);
      if (clean < (c.minClean ?? RUNS)) {
        short.push(c.name);
      }
    }
    const kept = await keepsDisputedNotice(misses);
    t.log(`${DISPUTED_NOTICE.name}: ${kept} of ${RUNS}`);
    if (kept < REPLAY_MIN_CLEAN) {
      short.push(DISPUTED_NOTICE.name);
    }
    for (const miss of misses) {
      t.log(miss);
    }
    for (const name of short) {
      t.log(`below its minimum: ${name}`);
    }
    await t.require(
      short.length === 0,
      satisfies(
        Boolean,
        "no over-listed item in 10 of 10 runs of each case (9 of 10 for the ENG-20984, ENG-22717, ENG-23867 and ENG-24990 replays), every control still files, and the ENG-24849 check keeps a disputed notice's fact in 9 of 10"
      )
    );
  },
  timeoutMs: 1_200_000,
});
