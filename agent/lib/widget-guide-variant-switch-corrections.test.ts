import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import {
  correctionKeyInputs,
  refuseSummaryLines,
} from "./widget-guide-corrections.js";

const ANALYTICS = "cold-email-agent/campaigns/managing-campaigns/analytics";
const BEST_PRACTICES = "cold-email-agent/best-practices";

/** The "Use the On switch" bullets at Acquisity af97ce19ba63. */
const ON_SWITCH_SOURCE = [
  "- **Use the On switch** to stop or restart new leads getting a variant. You're asked to confirm before a variant turns off. Client users don't see the switch.",
  "  - **An email with one variant:** you can turn that variant off, and new leads stop getting the email. In a draft, turning it off removes the email instead, unless it's the sequence's only email, which has to stay.",
  "  - **An email with several variants:** you can turn variants off until one is left on. To turn off that last one, turn on another variant of the email first.",
];

/** Foreman#703's Analytics section line, which says the rule right. */
const PR_703_SECTION =
  '- Variant "On" switch (not shown to Client users): with one variant, off stops new leads getting the email; in a draft it removes the email unless it\'s the only one. With several, turn off until one is left on; to turn off the last, turn another on first.';

const claims = (slug: string, ...lines: string[]) =>
  wrongClaims(slug, section(slug, ...lines));

test("Foreman#703's and main's campaign-wide variant rules are refused", () => {
  const wrong = [
    // Foreman#703's summary line (ENG-25031).
    '- In the Analytics variant "On" switch, a campaign with several variants can\'t have all of them off: turn off variants until one is left on, and to turn off the last one, turn another on first.',
    // Main's summary line and section line.
    '- In the Analytics variant "On" switch, one variant must stay on.',
    '- Variant "On" switch: one must stay on; Client users don\'t see it.',
    "- A campaign must keep at least one variant on.",
    "- You can't turn all variants off.",
    "- Each email keeps one variant on.",
  ];
  for (const line of wrong) {
    assert.notDeepEqual(claims(ANALYTICS, line), [], line);
  }
});

test("the Help Centre's bullets and Foreman#703's section pass", () => {
  assert.deepEqual(claims(ANALYTICS, ...ON_SWITCH_SOURCE), []);
  assert.deepEqual(claims(ANALYTICS, PR_703_SECTION), []);
  const right = [
    "- An email with several variants keeps one on: turn off variants until one is left on.",
    "- In a campaign, an email with several variants can't have all of them off.",
    "- With multiple variants on an email, one must stay on.",
    "- An email with one variant can turn it off; new leads stop getting that email.",
    "- A campaign auto-pauses when the bounce rate is above 5% after 100 emails.",
  ];
  for (const line of right) {
    assert.deepEqual(claims(ANALYTICS, line), [], line);
  }
});

test("an Analytics section that drops the one-variant case is asked again", () => {
  assert.deepEqual(
    missingFacts(ANALYTICS, section(ANALYTICS, PR_703_SECTION)),
    []
  );
  assert.equal(
    missingFacts(
      ANALYTICS,
      section(
        ANALYTICS,
        '- Variant "On" switch: turn off until one is left on; Client users don\'t see it.'
      )
    ).length,
    1
  );
});

test("a summary line on the variant rule must say it is per email", () => {
  const wrong = `- With several variants, turn off variants until one is left on. {${ANALYTICS}}`;
  const right = `- An email with several variants keeps one on; one with a single variant can be turned off. {${ANALYTICS}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [wrong, right], who: [] }).refused,
    [wrong]
  );
});

test("Direct said to work only with proof is refused, and the Help Centre's line passes", () => {
  const wrong = [
    // Foreman#703's summary line, and main's section line.
    "- Direct works best only with strong proof: at least one real case study with specific numbers (case studies are optional).",
    "- Podcast is almost always the best default. Use Direct only with strong proof: at least one real case study with specific numbers.",
    "- Direct is advised only with strong proof: at least one real case study with specific numbers.",
    "- Direct requires a real case study with numbers.",
  ];
  for (const line of wrong) {
    assert.notDeepEqual(claims(BEST_PRACTICES, line), [], line);
  }
  const right = [
    "- **Direct** — pitching your service or product directly. **It works best when you have strong proof**, such as at least one real case study with specific numbers. Case studies are optional, but without proof, Direct sounds like every other sales email.",
    "- Direct works best with strong proof: at least one real case study with specific numbers (case studies are optional).",
    "- Direct: give a specific core offer and case studies with company, result and timeframe.",
    "- One Direct campaign under 1% isn't automatically broken.",
  ];
  for (const line of right) {
    assert.deepEqual(claims(BEST_PRACTICES, line), [], line);
  }
});

test("Best Practices keeps its lead test size check", () => {
  assert.equal(
    claims(BEST_PRACTICES, "- Use 2,000-2,500 leads per campaign.").length,
    1
  );
  const [key] = correctionKeyInputs(BEST_PRACTICES);
  assert.ok(key?.includes("already know the niche"));
  assert.ok(key?.includes("works best with strong proof"));
});

test("the correction goes into the Analytics cache key, so the next run redoes it", () => {
  const [key] = correctionKeyInputs(ANALYTICS);
  assert.ok(key?.includes("per email"));
});
