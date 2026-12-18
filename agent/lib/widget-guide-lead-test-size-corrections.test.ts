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

const SCRAPE_LEADS =
  "cold-email-agent/campaigns/managing-campaigns/scrape-leads";
const VALIDATE_NICHE =
  "niche-researcher/faq/how-do-i-validate-whether-my-niche-can-actually-pay";

/** Every article that gives the 2,000-2,500 lead test size, with its own sentence at Acquisity 8f1980805b72. */
const SOURCES: Record<string, string> = {
  "cold-email-agent/best-practices":
    "**A 50-100 lead test is not enough to learn from.** For a quick campaign test, start with at least **1,000-1,500 leads**. If you already know the niche you want to target, **2,000-2,500 leads** is the better starting point.",
  [SCRAPE_LEADS]:
    "- **Use enough volume to learn.** For a quick test, import **1,000-1,500 leads**. If you already know the niche is worth testing, **2,000-2,500 leads** is better. Avoid going above **5,000 leads** in one campaign.",
  "cold-email-agent/concepts/email-methods":
    "Test two methods head-to-head. Write emails with both Podcast and Direct, then run campaigns with enough volume to learn. Use **1,000-1,500 leads** for a quick test, or **2,000-2,500 leads** when you already know the niche you want to target.",
  "cold-email-agent/faq/lead-search/how-do-lead-credits-work-when-are-they-consumed-during-setup":
    "- For campaign performance learning, use enough volume to learn from: 1,000-1,500 leads for a quick test, or 2,000-2,500 when you already know the niche is worth testing",
  "cold-email-agent/faq/sequences-and-variants/how-many-email-variants-should-i-use-per-campaign-for-ab-testing":
    "For a quick learning test, use at least 1,000-1,500 leads. If you already know the niche is worth testing, 2,000-2,500 leads gives variants a better chance to reach meaningful volume. Larger campaigns can support 3 variants in the initial email.",
  [VALIDATE_NICHE]:
    "No research replaces real outreach data. If steps 1-3 look good, run a campaign with enough volume to learn from: 1,000-1,500 leads for a quick test, or 2,000-2,500 if you already know the niche is worth testing.",
};

const claims = (slug: string, ...lines: string[]) =>
  wrongClaims(slug, section(slug, ...lines));

// Foreman#693's scrape-leads tip, which drops "already know" (ENG-25016).
const PR_693_TIP =
  "- Tips (advice): start broad, then narrow. For a test, import 1,000-1,500 leads (2,000-2,500 if the niche is worth testing). Avoid going above 5,000 in one campaign.";

test("Foreman#693's scrape-leads tip is refused for dropping that you already know the niche", () => {
  assert.equal(claims(SCRAPE_LEADS, PR_693_TIP).length, 1);
});

test("the bigger test size without its condition is refused in every article that gives it", () => {
  const wrong = [
    "- Test 1,000-1,500 leads (2,000-2,500 if sure): pricing pushback means reprice.",
    "- For a test, import 1,000-1,500 leads, or 2,000-2,500 for a niche worth testing.",
    "- Use 2,000-2,500 leads per campaign.",
    "- Import 2000-2500 leads if the niche looks good.",
    "- Bigger test: 2,000 to 2,500 leads.",
    "- Use 1,000-1,500 leads for a quick test or 2k-2.5k for a better read.",
    "- If you know your offer, test 1,000-1,500 leads; use 2,000–2,500 when the niche is worth testing.",
    "- If you know your offer, test 1,000-1,500 leads, or 2,000-2,500 when the niche is worth testing.",
    "- We already know our offer, so use 2,000-2,500 leads.",
    "- Once your list is validated, import 2,000-2,500 leads for this niche.",
  ];
  for (const slug of Object.keys(SOURCES)) {
    for (const line of wrong) {
      assert.equal(claims(slug, line).length, 1, `${slug}: ${line}`);
    }
  }
});

test("every article's own sentence and the guide's kept wordings pass", () => {
  for (const [slug, text] of Object.entries(SOURCES)) {
    assert.deepEqual(claims(slug, text), [], slug);
  }
  const right = [
    "- Tips (advice): start broad then narrow; test with 1,000-1,500 leads (2,000-2,500 if niche proven); avoid over 5,000 per campaign.",
    "- Leads advised: 1,000-1,500 for a quick test, 2,000-2,500 for a known niche, usually under 5,000.",
    "- Test with 1,000-1,500 leads (2,000-2,500 if niche known).",
    "- Test small first; 1,000-1,500 leads for a quick test, 2,000-2,500 for a known niche.",
    "- For a test, import 1,000-1,500 leads (2,000-2,500 if you already know the niche is worth testing).",
    "- 2,000-2,500 leads once you know the niche works.",
    "- Use 2,000-2,500 leads when you already know the niche.",
    "- Use 2,000-2,500 leads for a niche you already know works.",
    "- Use 2,000-2,500 leads when the niche is already proven.",
    "- Use 2,000-2,500 leads once you know which niche works.",
    "- Use 2,000-2,500 leads if you know the target niche.",
    "- Use 2,000-2,500 leads for a niche that is proven.",
    "- Test 1,000-1,500 leads (2,000-2,500 if you already know the niche is worth testing): pricing pushback means reprice.",
    '- With "Agent mode", the agent tries a new niche only when search finds at least 2,000 fitting people.',
    "- Avoid going above 5,000 leads in one campaign.",
  ];
  for (const line of right) {
    assert.deepEqual(claims(SCRAPE_LEADS, line), [], line);
  }
});

test("the condition counts only in the size's own sentence", () => {
  assert.equal(
    claims(
      SCRAPE_LEADS,
      "- If you already know your buyer, start broad. Then import 2,000-2,500 leads."
    ).length,
    1
  );
});

test("the AI Lead Search section that drops the bigger size and its condition is asked again", () => {
  assert.deepEqual(
    missingFacts(
      SCRAPE_LEADS,
      section(SCRAPE_LEADS, SOURCES[SCRAPE_LEADS] ?? "")
    ),
    []
  );
  assert.equal(
    missingFacts(
      SCRAPE_LEADS,
      section(SCRAPE_LEADS, "- For a test, import 1,000-1,500 leads.")
    ).length,
    1
  );
});

test("a summary line giving the size without the condition is dropped", () => {
  const wrong = `- Import 2,000-2,500 leads if the niche is worth testing. {${SCRAPE_LEADS}}`;
  const right = `- Import 2,000-2,500 leads only when you already know the niche. {${SCRAPE_LEADS}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [wrong, right], who: [] }).refused,
    [wrong]
  );
});

test("the correction goes into every such article's cache key, so the next run redoes them", () => {
  for (const slug of Object.keys(SOURCES)) {
    const [key] = correctionKeyInputs(slug);
    assert.ok(key?.includes("already know the niche"), slug);
  }
});

const EMAIL_METHODS = "cold-email-agent/concepts/email-methods";

test("Email methods refuses Direct as needing proof, and keeps the article's own wording (ENG-25042)", () => {
  const wrong = [
    // Main's section line and summary line at Foreman d27bc8c8.
    "- Direct needs strong proof (a real case study with numbers). Podcast or Interview suits beginners.",
    "- Direct needs strong proof (a real case study with numbers) and extra fields: core offer, value prop, pain points, case studies.",
    "- Use Direct only with strong proof.",
    // Main's other section line: case studies as a required Direct field.
    '- Direct needs extra fields: core offer, value prop, pain points, case studies. See "What fields does the Direct method need?". Others need target and sender info.',
    "- Direct requires a core offer, pain points and case studies.",
  ];
  for (const line of wrong) {
    assert.notDeepEqual(claims(EMAIL_METHODS, line), [], line);
  }
  const right = [
    'Use **Direct**. It works best with at least one solid case study with real numbers (like "+147% demos in 6 months"). Case studies are optional, but without proof, Direct emails can feel empty.',
    "The Direct method asks for extra fields that other methods do not, such as your core offer and your prospects' pain points. Client results (case studies) are optional.",
    "| **Required fields** | Direct needs more fields. Others need fewer. | Podcast only needs target info and sender info. Direct also needs core offer, value prop and pain points. Case studies are optional for Direct. |",
    "- Direct needs extra fields: core offer, value prop, pain points, and case studies (optional).",
    "- Direct needs no case studies, though it works best with proof.",
    "- Direct requires no case study.",
    "- Direct needs a core offer; case studies are optional.",
    "- Direct works best with strong proof (a real case study with numbers); case studies are optional. Podcast or Interview suits beginners.",
  ];
  for (const line of right) {
    assert.deepEqual(claims(EMAIL_METHODS, line), [], line);
  }
  const [key] = correctionKeyInputs(EMAIL_METHODS);
  assert.ok(key?.includes("case studies are optional"));
});

test("a summary line citing Email methods that says Direct needs proof is refused", () => {
  const wrong = `- Direct needs strong proof (a real case study with numbers) and extra fields: core offer, value prop, pain points, case studies. {${EMAIL_METHODS}}`;
  const right = `- Direct works best with strong proof; case studies are optional. {${EMAIL_METHODS}}`;
  assert.deepEqual(
    refuseSummaryLines({ cannot: [wrong, right], who: [] }).refused,
    [wrong]
  );
});
