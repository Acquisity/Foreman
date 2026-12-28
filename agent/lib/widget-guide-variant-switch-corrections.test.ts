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
import { PR_882_VARIANTS, VARIANTS } from "./widget-guide-variants.fixture.js";

const ANALYTICS = "cold-email-agent/campaigns/managing-campaigns/analytics";
const BEST_PRACTICES = "cold-email-agent/best-practices";

/** The "Use the On switch" bullets at Acquisity af97ce19ba63. */
const ON_SWITCH_SOURCE = [
  "- **Use the On switch** to stop or restart new leads getting a variant. You're asked to confirm before a variant turns off. Client users don't see the switch.",
  "  - **An email with one variant:** you can turn that variant off, and new leads stop getting the email. In a draft, turning it off removes the email instead, unless it's the sequence's only email, which has to stay.",
  "  - **An email with several variants:** you can turn variants off until one is left on. To turn off that last one, turn on another variant of the email first.",
];

/** Foreman#703's Analytics section line: the rule per email, but "the only one" for the draft exception. */
const PR_703_SECTION =
  '- Variant "On" switch (not shown to Client users): with one variant, off stops new leads getting the email; in a draft it removes the email unless it\'s the only one. With several, turn off until one is left on; to turn off the last, turn another on first.';

const PR_703_SECTION_FIXED = PR_703_SECTION.replace(
  "unless it's the only one",
  "unless it's the sequence's only email"
);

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
    "- A campaign with several variants can't have them all off.",
    "- An email with one variant cannot be turned off; with several variants, keep one on.",
  ];
  for (const line of wrong) {
    assert.notDeepEqual(claims(ANALYTICS, line), [], line);
  }
});

test("Foreman#703's draft exception, \"unless it's the only one\", is refused", () => {
  assert.equal(claims(ANALYTICS, PR_703_SECTION).length, 1);
});

test("the Help Centre's bullets pass, and Foreman#703's section with the sequence's only email", () => {
  assert.deepEqual(claims(ANALYTICS, ...ON_SWITCH_SOURCE), []);
  assert.deepEqual(
    missingFacts(ANALYTICS, section(ANALYTICS, ...ON_SWITCH_SOURCE)),
    []
  );
  assert.deepEqual(claims(ANALYTICS, PR_703_SECTION_FIXED), []);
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

test("an Analytics section that drops the one-variant case or the sequence's only email is asked again", () => {
  assert.deepEqual(
    missingFacts(ANALYTICS, section(ANALYTICS, PR_703_SECTION_FIXED)),
    []
  );
  assert.equal(
    missingFacts(
      ANALYTICS,
      section(
        ANALYTICS,
        "- Variant \"On\" switch: with several, turn off until one is left on; Client users don't see it. In a draft, turning off the sequence's only email's variant isn't allowed."
      )
    ).length,
    1
  );
  assert.equal(
    missingFacts(
      ANALYTICS,
      section(
        ANALYTICS,
        "- An email with one variant can be turned off; with several, keep one on."
      )
    ).length,
    1
  );
});

test("a summary line on the variant rule must say it is per email, whatever its citation says", () => {
  const wrong = `- With several variants, turn off variants until one is left on. {${ANALYTICS}}`;
  const noStop = `- A campaign with several variants can't have all of them off {${ANALYTICS}}`;
  const right = `- An email with several variants keeps one on; one with a single variant can be turned off. {${ANALYTICS}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [wrong, noStop, right], who: [] }).refused,
    [wrong, noStop]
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
    "- Direct does not require proof, but it works best with strong proof.",
    "- Direct doesn't need a case study, though proof helps.",
    "- Direct needs a core offer, and case studies are optional.",
    "- Direct: case studies must include company, result and timeframe.",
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
  assert.ok(key?.includes("the sequence's only email"));
});

test("a Variants & A/B testing section without the manual route is asked again (ENG-25968)", () => {
  const dropped = section(VARIANTS, ...PR_882_VARIANTS);
  assert.equal(missingFacts(VARIANTS, dropped).length, 1);
  assert.deepEqual(wrongClaims(VARIANTS, dropped), []);
  const kept = [
    // Main's line at Acquisity 78a346f75cdb.
    "- Manual: toggle off or delete on the step.",
    // The Help Centre's "Manually disabling a variant" steps.
    "1. Open the step.\n2. Find the variant you want to retire.\n3. Toggle it off (or delete it).",
    '- Manually: on the "Sequence" tab, open the step and turn the variant off or delete it.',
    '- Manually disable or delete a variant: open the step on the "Sequence" tab.',
    "- Manual: open the step, disable or remove the variant.",
    "- Manual: toggle the variant off. Or delete it.",
    "- Manually, without waiting for the agent, open the step and toggle the variant off.",
    '- On the "Sequence" tab, open the step and delete the variant.',
  ];
  for (const line of kept) {
    assert.deepEqual(
      missingFacts(VARIANTS, section(VARIANTS, ...PR_882_VARIANTS, line)),
      [],
      line
    );
  }
  // The agent's route, or its "Off" setting, is not the customer's own.
  const agentOnly = [
    '- With "Off", the agent never disables or deletes variants.',
    "- The agent turns variants off or deletes them automatically.",
    "- Variants are off and deleted when optimization runs.",
  ];
  for (const line of agentOnly) {
    assert.equal(
      missingFacts(VARIANTS, section(VARIANTS, ...PR_882_VARIANTS, line))
        .length,
      1,
      line
    );
  }
  const [key] = correctionKeyInputs(VARIANTS);
  assert.ok(key?.includes("Manually disabling a variant"));
});
