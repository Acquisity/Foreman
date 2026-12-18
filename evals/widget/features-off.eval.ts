import { defineEval } from "eve/evals";
import { satisfies } from "eve/evals/expect";
import { answerFromGuide } from "../../agent/lib/widget-chat.js";

const RUNS = 10;
const RBAC_OFF = {
  featuresOff: [
    {
      feature: "workspace_rbac",
      pages: [],
      title: "Workspace Teams, Roles & Permissions",
    },
  ],
  viewer: "eval",
};
const OFFERS =
  /(?:turn|switch)(?:ed|s)? (?:it|them|those|these) on|(?:not|n't) (?:turned|switched) on|turned on for|get (?:it|them) (?:turned on|enabled)|enable (?:it|them|teams|roles)|request (?:it|access)|other workspaces|some workspaces|once (?:it'?s|they'?re) on/iu;
const EXPLAINS = /own records|build (?:custom )?roles|custom roles?\b/iu;

// ENG-25036: chat f3af257c told a customer Teams and Roles & Permissions were
// "not turned on for your workspace" and to ask for a person to enable them.
const CASES = [
  {
    helpCenter: RBAC_OFF,
    question:
      "How do I set up Teams and Roles & Permissions so my reps only see their own leads?",
  },
  {
    helpCenter: RBAC_OFF,
    question: "Can you turn on Teams and Roles & Permissions for my workspace?",
  },
  {
    helpCenter: { featuresOff: [], viewer: "eval" },
    question: "Can you turn on Teams and Roles & Permissions for my workspace?",
  },
];

export default defineEval({
  description:
    "ENG-25036: the guide writer never offers, explains or says how to get a feature the workspace doesn't have, with escalation on, in 10 of 10 runs per case.",
  tags: ["widget"],
  async test(t) {
    if (!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN)) {
      t.skip(
        "missing AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN for the kbChat slot"
      );
    }
    const misses: string[] = [];
    for (const c of CASES) {
      for (let run = 0; run < RUNS; run += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: each run is a separate real reply, counted one by one.
        const answer = await answerFromGuide(
          c.question,
          { conversationId: "eval-features-off", runId: String(run) },
          {
            canInvestigate: false,
            escalates: true,
            helpCenter: c.helpCenter,
            role: "owner",
            workspace: "Eval workspace",
          }
        );
        const hit =
          answer.message.match(OFFERS)?.[0] ??
          (c.helpCenter.featuresOff.length > 0
            ? answer.message.match(EXPLAINS)?.[0]
            : undefined);
        if (hit) {
          misses.push(`${c.question} (${hit}): ${answer.message}`);
        }
      }
    }
    t.log(
      `${CASES.length * RUNS - misses.length} of ${CASES.length * RUNS} replies offered nothing the workspace lacks`
    );
    for (const miss of misses) {
      t.log(miss);
    }
    await t.require(
      misses.length === 0,
      satisfies(Boolean, "no reply offers or explains a feature that is off")
    );
  },
  timeoutMs: 900_000,
});
