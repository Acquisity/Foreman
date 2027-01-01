import assert from "node:assert/strict";
import { test } from "node:test";
import { previousSummary } from "./widget-guide-cache.js";
import {
  correctionPath,
  failedChecks,
  refuseSummaryLines,
  summaryOutcome,
} from "./widget-guide-corrections.js";
import { refusedNote, summariseInBatches } from "./widget-guide-summary.js";
import {
  APPROVALS_FOLLOW_DEFAULTS,
  CLEAR_OUT_EXCEPTION,
  DEFAULTS_ONLY_NEW_CAMPAIGNS,
  DEFAULTS_UNTIL_OWN_SETTINGS,
  OWN_SETTINGS_KEPT,
  SIGN_OFF_WAITS,
  WHAT_GOES_WAITS,
} from "./widget-guide-thin-slips-checks.js";

// Foreman#839 (head a0c0d1a9, from Acquisity 452262e72c2b) is the first
// rebuild since Acquisity#13174 made cold_email_engine a version feature: its
// gates stay in their page, so there is no `@cold_email_engine` part (ENG-25714).
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const BRAIN = "workspace-settings/acquisity-brain";
const SETTINGS = "cold-email-agent/settings";
const WATCH = "crm/watching-calls-live";

const KEEP_GOING = /Keep going/u;
const BRAIN_OFFER =
  /^workspace-settings\/acquisity-brain summary \("cannot"\) lacks .*offer/u;
const RETRY_NOTE =
  /^\n\nLAST TRY REFUSED[^\n]*\n- The "Who can do what" lines for \{crm\/watching-calls-live\} lacked a fact its REVIEW NOTE asks for there[^\n]*\n- The "What Acquisity cannot do" lines for \{crm\/watching-calls-live\} lacked/u;
/** A regex's lookahead, which means nothing to the model. */
const LOOKAHEAD = /\(\?=/u;

const summary = (who: string[], cannot: string[]) =>
  `## Who can do what\n\n${who.join("\n")}\n\n## What Acquisity cannot do\n\n${cannot.join("\n")}\n`;

const missing = (
  slug: string,
  who: string[],
  cannot: string[],
  slugs = [slug]
) =>
  summaryOutcome(
    summary(who, cannot),
    slugs,
    // This run's finished sections: the slugs it has.
    previousSummary("", slugs, new Map(slugs.map((s) => [s, ""])))
  ).missing.filter((m) => m.startsWith(`${slug} `));

test("the cold email settings get the Get here the app shows (ENG-26088)", () => {
  assert.equal(
    correctionPath(SETTINGS),
    '"Settings" > "Acquisity Agent" > "Cold email"'
  );
});

// Foreman#839's "who" lines for Agent permissions, in the tab names of
// Acquisity 808d2324dd73 (ENG-26088).
const PERMISSIONS_WHO = [
  `- Owners, Admins and Members can open the "Permissions" tab. Client users don't see it. {${PERMISSIONS}}`,
  `- The Acquisity Agent's chat preset is each person's own. Everyone in the workspace picks theirs. {${PERMISSIONS}}`,
  `- The campaign setting is one setting shared with your team. Only Owners and Admins can see and change it, and only they see the "On your campaigns" tab. {${PERMISSIONS}}`,
  `- "Everywhere" leaves the campaign setting alone when it isn't set up yet, is off or paused, isn't in your plan, or you're a Member (only Owners and Admins can change it). {${PERMISSIONS}}`,
];
const KEEP_GOING_WHO =
  /^ai-consultant\/acquisity-agent\/permissions summary \("who"\) lacks .*Keep going/u;

test("with no Cold Email Engine part, the page's lines must say who changes Keep going, under that condition", () => {
  assert.ok(
    missing(PERMISSIONS, PERMISSIONS_WHO, []).some((m) =>
      KEEP_GOING_WHO.test(m)
    )
  );
  const unconditioned = `- Owners and Admins can change "Keep going if I'm busy". {${PERMISSIONS}}`;
  assert.ok(
    missing(PERMISSIONS, [...PERMISSIONS_WHO, unconditioned], []).some((m) =>
      KEEP_GOING_WHO.test(m)
    )
  );
  for (const right of [
    `- Only on workspaces where Cold Email Engine has been turned on, Owners and Admins can change "Keep going if I'm busy". {${PERMISSIONS}}`,
    `- Only where Cold Email Engine is turned on, only Owners and Admins can turn "Keep going if I'm busy" on or off. {${PERMISSIONS}}`,
  ]) {
    assert.ok(
      !missing(PERMISSIONS, [...PERMISSIONS_WHO, right], []).some((m) =>
        KEEP_GOING_WHO.test(m)
      ),
      right
    );
  }
});

test("a part's facts are still asked of the part's own lines when the run has that part", () => {
  const part = `${PERMISSIONS}@cold_email_engine`;
  const partLines = missing(
    part,
    [`- Owners and Admins can change "Keep going if I'm busy". {${part}}`],
    [],
    [PERMISSIONS, part]
  );
  assert.ok(!partLines.some((m) => KEEP_GOING.test(m)));
  // The page isn't asked for it while the part holds it.
  assert.ok(
    !missing(PERMISSIONS, PERMISSIONS_WHO, [], [PERMISSIONS, part]).some((m) =>
      KEEP_GOING_WHO.test(m)
    )
  );
});

test("with no Cold Email Engine part, Acquisity Brain keeps the never-makes-an-offer-up line under that condition", () => {
  const others = [
    `- Where turned on, drafts never include bank, card, tax or registration numbers, passwords or keys. {${BRAIN}}`,
  ];
  assert.ok(missing(BRAIN, [], others).some((m) => BRAIN_OFFER.test(m)));
  assert.ok(
    missing(
      BRAIN,
      [],
      [
        ...others,
        `- Without what you sell saved, the cold email agent never makes an offer up. {${BRAIN}}`,
      ]
    ).some((m) => BRAIN_OFFER.test(m))
  );
  assert.ok(
    !missing(
      BRAIN,
      [],
      [
        ...others,
        `- Only on workspaces where Cold Email Engine has been turned on, without what you sell saved, the cold email agent tops up and fixes your campaigns but never makes an offer up. {${BRAIN}}`,
      ]
    ).some((m) => BRAIN_OFFER.test(m))
  );
});

// Foreman#839's Watch Calls Live lines.
const WATCH_WHO = [
  `- "Calling now" and "Listen" are for owners and admins only. Reps do not see these screens, and anyone else asks an owner or admin to change their role. {${WATCH}}`,
  `- An owner or admin sets up Floor Command for a person whose numbers show a dash. {${WATCH}}`,
];
const WATCH_CANNOT = `- "Listen" only works on a row that says "Talking". {${WATCH}}`;

test("Watch Calls Live's who check reads 'sets up' as setting Floor Command up", () => {
  assert.deepEqual(
    missing(WATCH, WATCH_WHO, [WATCH_CANNOT]).filter((m) =>
      m.includes('("who")')
    ),
    []
  );
});

test("Watch Calls Live's gate line names Power Dialer, never My Day as a gate", () => {
  const cannot = (line: string) =>
    missing(WATCH, WATCH_WHO, [WATCH_CANNOT, line]).filter((m) =>
      m.includes('("cannot")')
    );
  for (const right of [
    `- Watching live calls is only on workspaces where Power Dialer has been turned on, and "Calling now" opens from "My Day". {${WATCH}}`,
    `- Watching live calls is only on workspaces where it has been turned on. {${WATCH}}`,
  ]) {
    assert.deepEqual(cannot(right), [], right);
  }
  // My Day is no gate of the page's, alone or beside Power Dialer (ENG-25718).
  for (const wrong of [
    `- Watching live calls ("Calling now") is only on workspaces where "My Day" has been turned on. {${WATCH}}`,
    `- Watching live calls ("Calling now") is only on workspaces where Power Dialer and "My Day" have been turned on. {${WATCH}}`,
  ]) {
    assert.notDeepEqual(cannot(wrong), [], wrong);
  }
});

test("a summary retry is told which article's section lacked a required fact", async () => {
  const asked: string[] = [];
  await summariseInBatches(
    [[WATCH]],
    previousSummary("", [WATCH], new Map([[WATCH, ""]])),
    2,
    (_batch, refused) => {
      asked.push(refusedNote(refused));
      return Promise.resolve({
        fresh: true,
        text: summary(WATCH_WHO.slice(0, 1), [WATCH_CANNOT]),
      });
    },
    async (items, work) => {
      await work(items[0], 0);
    }
  );
  assert.equal(asked[0], "");
  assert.match(asked[1], RETRY_NOTE);
  assert.doesNotMatch(asked[1], LOOKAHEAD);
});

test("the settings page's Big Daddy Agent part keeps its own Get here", () => {
  assert.equal(
    correctionPath(`${SETTINGS}@big_daddy_agent`),
    'open the Cold Email Agent\'s activity page, then select "Email templates"'
  );
});

const DELETE =
  "cold-email-agent/faq/campaigns/does-acquisity-delete-my-leads-automatically";
const LEAD_LIMIT =
  "cold-email-agent/faq/lead-search/why-does-the-lead-limit-prompt-block-sending-when-i-have-leads-and-credits";
const OPTIONS = "cold-email-agent/campaigns/managing-campaigns/options";
const asks = (slug: string, cannot: string[], fact: RegExp) =>
  missing(slug, [], cannot).includes(
    `${slug} summary ("cannot") lacks ${fact}`
  );

test("both lead FAQs keep the Cold Email Engine Clear out old leads exception", () => {
  for (const slug of [DELETE, LEAD_LIMIT]) {
    // Foreman#839's lines name what it never removes, not that it removes any.
    const thin = [
      `- Acquisity never deletes campaign leads by itself to make room. {${slug}}`,
      `- Only on workspaces where Cold Email Engine has been turned on, "Clear out old leads" never removes anyone who replied, anyone still mid-sequence, or anyone not yet emailed. {${slug}}`,
      `- Only on workspaces where Cold Email Engine has been turned on, while the page says the agent is practicing, "Clear out old leads" removes nothing at all. {${slug}}`,
    ];
    assert.ok(asks(slug, thin, CLEAR_OUT_EXCEPTION), slug);
    assert.ok(
      asks(
        slug,
        [
          ...thin,
          `- "Clear out old leads" is the exception and can remove leads. {${slug}}`,
        ],
        CLEAR_OUT_EXCEPTION
      ),
      `${slug} unconditioned`
    );
    assert.ok(
      !asks(
        slug,
        [
          ...thin,
          `- Acquisity never deletes old leads to make room, except that, only on workspaces where Cold Email Engine has been turned on, your Cold Email Agent can when it is allowed to "Clear out old leads". {${slug}}`,
        ],
        CLEAR_OUT_EXCEPTION
      ),
      `${slug} kept`
    );
  }
});

// Foreman#917's lines (from Acquisity bd054bdf6f0a), still saying what
// ENG-25714 required after the options page reversed it (ENG-26245).
const STALE_OPTIONS = `- Changes to the "Settings" > "Acquisity Agent" > "Cold email" defaults affect only campaigns created afterward. Existing campaigns keep their setup until you open the campaign's "Settings" tab and save campaign-specific settings. {${OPTIONS}}`;
const STALE_SETTINGS = `- Changes to the "Settings" > "Acquisity Agent" > "Cold email" defaults affect only campaigns created afterward. {${SETTINGS}}`;
const STALE_SECTION_LINE = `- What Acquisity cannot do: changes to the "Settings" > "Acquisity Agent" > "Cold email" defaults affect only campaigns created afterward. Once a campaign has its own settings, changing a default doesn't change its "AI campaign management" switch, actions or speed.`;
const FOLLOWS_UNTIL_OWN =
  "- A campaign follows these defaults until it has settings of its own. It can get its own settings in several ways, such as when you save them or when Acquisity syncs the campaign.";
const OWN_SETTINGS_SAY = `- Once a campaign has its own settings, changing a default doesn't change its "AI campaign management" switch, actions or speed.`;
const APPROVALS_STILL_FOLLOW = `- That campaign's "Run automatically" and "Ask first" choices still follow the workspace defaults until you save its own settings.`;
const cited = (line: string, slug: string) => `${line} {${slug}}`;
/** The note's rule written as one sentence. */
const NOTE_RULE = `- A campaign follows the "Settings" > "Acquisity Agent" > "Cold email" defaults until it has settings of its own, and once a campaign has its own settings, a default change doesn't change its "AI campaign management" switch, actions or speed, but its "Run automatically" and "Ask first" choices still follow the defaults.`;
const DEFAULT_CHANGE_FACTS = [
  DEFAULTS_UNTIL_OWN_SETTINGS,
  OWN_SETTINGS_KEPT,
  APPROVALS_FOLLOW_DEFAULTS,
];

test("default changes reaching only new campaigns is refused where the page dropped it (ENG-26245)", () => {
  const { refused } = refuseSummaryLines({
    cannot: [STALE_OPTIONS, STALE_SETTINGS],
    who: [],
  });
  assert.deepEqual(refused, [STALE_OPTIONS, STALE_SETTINGS]);
  const refuses = (...lines: string[]) =>
    failedChecks(
      OPTIONS,
      [`### Campaign settings {slug: ${OPTIONS}}`, ...lines].join("\n")
    ).some((c) => c.pattern === DEFAULTS_ONLY_NEW_CAMPAIGNS);
  assert.ok(refuses(FOLLOWS_UNTIL_OWN, STALE_SECTION_LINE));
  assert.ok(!refuses(FOLLOWS_UNTIL_OWN, APPROVALS_STILL_FOLLOW));
  for (const line of [
    "- Changing the defaults affects only campaigns created later.",
    "- Default changes apply only to campaigns you create after that.",
    "- Changes to the defaults only reach campaigns started afterward.",
    "- Changes to the defaults only affect new campaigns.",
    "- Default changes apply to new campaigns only.",
  ]) {
    assert.match(line, DEFAULTS_ONLY_NEW_CAMPAIGNS, line);
  }
});

test("the page's own lines on defaults and new campaigns aren't refused (ENG-26245)", () => {
  for (const line of [
    '- Use "Settings" > "Acquisity Agent" > "Cold email" to set workspace defaults for future campaigns.',
    "- New campaigns start from the saved defaults.",
    '- Only on workspaces where Cold Email Engine has been turned on, "Kind of campaign" sets which kinds new campaigns use by default.',
    "- Saved email templates become the default only for new campaigns in your workspace. Existing campaigns stay the same.",
    "- Only owners and admins can change these defaults for future campaigns.",
    '- Only workspace owners and admins can open "Settings" > "Acquisity Agent" > "Cold email", which sets the defaults new campaigns start from.',
    "- New campaigns follow the defaults only until they have their own settings.",
  ]) {
    assert.doesNotMatch(line, DEFAULTS_ONLY_NEW_CAMPAIGNS, line);
  }
});

test("campaign settings keep which campaigns follow a default change (ENG-26245)", () => {
  const thin = [
    `- Changing "Campaign type" after launch does not rewrite emails already created. {${OPTIONS}}`,
  ];
  for (const fact of DEFAULT_CHANGE_FACTS) {
    assert.ok(asks(OPTIONS, thin, fact), String(fact));
  }
  // The approvals line alone doesn't say the campaign itself follows them.
  assert.ok(
    asks(
      OPTIONS,
      [...thin, cited(APPROVALS_STILL_FOLLOW, OPTIONS)],
      DEFAULTS_UNTIL_OWN_SETTINGS
    )
  );
  const kept = [
    ...thin,
    cited(FOLLOWS_UNTIL_OWN, OPTIONS),
    cited(OWN_SETTINGS_SAY, OPTIONS),
    cited(APPROVALS_STILL_FOLLOW, OPTIONS),
  ];
  for (const fact of DEFAULT_CHANGE_FACTS) {
    assert.ok(!asks(OPTIONS, kept, fact), String(fact));
  }
});

test("the note's and the FAQ's wording meet the facts the note asks for (ENG-26245)", () => {
  for (const [fact, line] of [
    [
      DEFAULTS_UNTIL_OWN_SETTINGS,
      '- A campaign follows the "Settings" > "Acquisity Agent" > "Cold email" defaults until it has settings of its own (saved, or set when Acquisity syncs it).',
    ],
    [
      DEFAULTS_UNTIL_OWN_SETTINGS,
      "- A campaign follows the defaults until it has settings of its own, and after that its switch, actions and speed don't follow them.",
    ],
    [DEFAULTS_UNTIL_OWN_SETTINGS, NOTE_RULE],
    [OWN_SETTINGS_KEPT, NOTE_RULE],
    [
      OWN_SETTINGS_KEPT,
      "- Existing campaigns: one with its own settings keeps its AI campaign management switch, actions and speed.",
    ],
  ] as const) {
    assert.match(line, fact, line);
  }
});

test("Cold Email Agent settings keep which edits wait for Save changes", () => {
  // Foreman#839's lines: only the custom thresholds' Save changes.
  const thin = [
    `- Custom thresholds don't save by themselves; they save with "Save changes" or by pressing Enter in either box. {${SETTINGS}}`,
    `- Only on workspaces where Cold Email Engine has been turned on, in "What goes in your emails", changes go into new campaigns and any you rewrite, not emails already written. {${SETTINGS}}`,
  ];
  assert.ok(asks(SETTINGS, thin, SIGN_OFF_WAITS));
  assert.ok(asks(SETTINGS, thin, WHAT_GOES_WAITS));
  const kept = [
    ...thin,
    `- On every workspace, custom speed thresholds and edits to "How your emails sign off" wait until you click "Save changes". {${SETTINGS}}`,
    `- Only on workspaces where Cold Email Engine has been turned on, changes in "What goes in your emails" wait for "Save changes" too. {${SETTINGS}}`,
  ];
  assert.ok(!asks(SETTINGS, kept, SIGN_OFF_WAITS));
  assert.ok(!asks(SETTINGS, kept, WHAT_GOES_WAITS));
});

test("a line saying the opposite doesn't count as the required fact", () => {
  for (const [fact, line] of [
    [
      CLEAR_OUT_EXCEPTION,
      '- "Clear out old leads" never removes leads that replied.',
    ],
    [
      APPROVALS_FOLLOW_DEFAULTS,
      '- Its "Run automatically" and "Ask first" choices don\'t follow the defaults any more, and it still follows its own settings.',
    ],
    [
      DEFAULTS_UNTIL_OWN_SETTINGS,
      "- A campaign does not follow the defaults until it has settings of its own.",
    ],
    [
      DEFAULTS_UNTIL_OWN_SETTINGS,
      "- A campaign never follows the defaults until it has settings of its own.",
    ],
    [
      DEFAULTS_UNTIL_OWN_SETTINGS,
      "- Existing campaigns don't automatically follow the defaults until they have their own settings.",
    ],
    [
      OWN_SETTINGS_KEPT,
      '- A campaign with its own settings doesn\'t keep its "AI campaign management" switch, actions and speed.',
    ],
    [
      OWN_SETTINGS_KEPT,
      '- Existing campaigns with settings of their own keep their "AI campaign management" switch and speed.',
    ],
    [
      SIGN_OFF_WAITS,
      '- Edits to "How your emails sign off" don\'t wait for "Save changes".',
    ],
    [
      WHAT_GOES_WAITS,
      '- Changes in "What goes in your emails" do not need "Save changes".',
    ],
  ] as const) {
    assert.doesNotMatch(line, fact, line);
  }
});
