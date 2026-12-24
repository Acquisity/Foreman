import assert from "node:assert/strict";
import { test } from "node:test";
import { previousSummary, previousSummaryNote } from "./widget-guide-cache.js";
import { correctionPath, summaryOutcome } from "./widget-guide-corrections.js";
import { refusedNote, summariseInBatches } from "./widget-guide-summary.js";

// Foreman#839 (head a0c0d1a9, from Acquisity 452262e72c2b) is the first
// rebuild since Acquisity#13174 made cold_email_engine a version feature: its
// gates stay in their page, so there is no `@cold_email_engine` part (ENG-25714).
const PERMISSIONS = "ai-consultant/acquisity-agent/permissions";
const BRAIN = "workspace-settings/acquisity-brain";
const SETTINGS = "cold-email-agent/settings";
const WATCH = "crm/watching-calls-live";
const ENGINE = "Only on workspaces where Cold Email Engine has been turned on.";

const FOLDED_KEEP_GOING =
  /Cold Email Engine has been turned on: Owners and Admins can change "Keep going if I'm busy"/u;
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

test("Cold Email Agent settings gets the Get here every workspace has", () => {
  assert.equal(correctionPath(SETTINGS), '"Settings" > "Cold Email Agent"');
});

test("main's lines for a part this run no longer has reach the rewrite as their page's, with the part's condition", () => {
  const main = `# Guide\n\n${summary(
    [
      `- Owners, Admins and Members can open "Agent permissions". {${PERMISSIONS}}`,
      `- Owners and Admins can change "Keep going if I'm busy". {${PERMISSIONS}@cold_email_engine}`,
    ],
    [
      `- Without what you sell saved, the cold email agent tops up and fixes your campaigns but never makes an offer up. {${BRAIN}@cold_email_engine}`,
      `- "Book straight into my Calendly" needs your Calendly connected. {${BRAIN}@calendly_integration}`,
    ]
  )}\n## Articles\n`;
  const slugs = [PERMISSIONS, BRAIN, `${BRAIN}@calendly_integration`];
  const condition = (feature: string) =>
    feature === "cold_email_engine" ? ENGINE : undefined;
  const { limits } = previousSummary(
    main,
    slugs,
    new Map(),
    undefined,
    condition
  );
  assert.deepEqual(limits.get(PERMISSIONS)?.who, [
    `- Owners, Admins and Members can open "Agent permissions". {${PERMISSIONS}}`,
    `- Only on workspaces where Cold Email Engine has been turned on: Owners and Admins can change "Keep going if I'm busy". {${PERMISSIONS}}`,
  ]);
  assert.deepEqual(limits.get(BRAIN)?.cannot, [
    `- Only on workspaces where Cold Email Engine has been turned on: Without what you sell saved, the cold email agent tops up and fixes your campaigns but never makes an offer up. {${BRAIN}}`,
  ]);
  // A part this run still has keeps its lines.
  assert.equal(limits.get(`${BRAIN}@calendly_integration`)?.cannot.length, 1);
  assert.match(previousSummaryNote(limits, [PERMISSIONS]), FOLDED_KEEP_GOING);
});

// Foreman#839's "who" lines for Agent permissions.
const PERMISSIONS_WHO = [
  `- Owners, Admins and Members can open "Agent permissions". Client users don't see it. {${PERMISSIONS}}`,
  `- The Acquisity Agent preset is each person's own. Everyone in the workspace picks theirs. {${PERMISSIONS}}`,
  `- The Cold Email Agent setting is one setting shared with your team. Only Owners and Admins can see and change it, and only they see the "Cold Email Agent" tab. {${PERMISSIONS}}`,
  `- "All agents" leaves the Cold Email Agent alone when it isn't set up yet, is off or paused, isn't in your plan, or you're a Member (only Owners and Admins can change it). {${PERMISSIONS}}`,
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

test("Watch Calls Live's gate line names Power Dialer, with My Day or without it", () => {
  const cannot = (line: string) =>
    missing(WATCH, WATCH_WHO, [WATCH_CANNOT, line]).filter((m) =>
      m.includes('("cannot")')
    );
  for (const right of [
    `- Watching live calls ("Calling now") is only on workspaces where Power Dialer and "My Day" have been turned on. {${WATCH}}`,
    `- Watching live calls is only on workspaces where Power Dialer has been turned on, and "Calling now" opens from "My Day". {${WATCH}}`,
    `- Watching live calls is only on workspaces where it has been turned on. {${WATCH}}`,
  ]) {
    assert.deepEqual(cannot(right), [], right);
  }
  // My Day alone leaves out the page's own gate.
  assert.notDeepEqual(
    cannot(
      `- Watching live calls ("Calling now") is only on workspaces where "My Day" has been turned on. {${WATCH}}`
    ),
    []
  );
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
