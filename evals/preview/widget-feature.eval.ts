import { defineEval } from "eve/evals";
import { satisfies } from "eve/evals/expect";
import {
  marker,
  previewBuild,
  requireQa,
  supportClient,
  supportReply,
} from "./helpers.js";

// The front door files a feature request beside its answer and says so in a fixed line (ENG-22153).
const LOGGED = /passed this to our product team as a feature request/iu;
const ASK =
  "Could Acquisity send me a text message whenever a lead replies to a campaign? That would be a great feature to have.";

export default defineEval({
  description:
    "W9: a plain feature ask in ordinary chat files a Feature Request + Needs grouping report and the customer is told it was passed to the product team. The ENG report is logged in Linear for manual cancellation.",
  tags: ["preview-ticket"],
  async test(t) {
    const env = requireQa(t, "QA_ACQUISITY_URL", "QA_ORCA_PAGE");
    await previewBuild(t);
    const support = await supportClient(env.QA_ACQUISITY_URL, env.QA_ORCA_PAGE);
    const messageId = await support.send(`${marker()} ${ASK}`);
    const reply = await supportReply(support, messageId, t.signal);
    t.log("a feature report was filed for this chat: cancel it in Linear");
    await t.require(
      LOGGED.test(reply?.text ?? ""),
      satisfies(
        Boolean,
        "the customer is told it was passed to the product team"
      )
    );
  },
  timeoutMs: 600_000,
});
