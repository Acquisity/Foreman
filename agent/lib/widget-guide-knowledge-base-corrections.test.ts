import assert from "node:assert/strict";
import { test } from "node:test";
import {
  missingFacts,
  section,
  wrongClaims,
} from "./widget-guide-corrections.fixture.js";
import { correctionNotes } from "./widget-guide-corrections.js";

const KB = "ai-sdr/knowledge-base";
const NOTE_TARGET = /under about 3,500 characters/u;
const NOTE_NOT_ALONE = /never the 6,000 alone/u;

const KEPT = [
  "- Replies from a Gmail or Outlook mailbox you connected yourself aren't read for suggestions.",
  '- "Teach it something new" saves one sentence to your Brain; the AI SDR follows it from its next reply.',
  "- If you changed that part in Brain yourself, Brain keeps your version and offers the new text for you to accept.",
];

const kb = (line: string) => section(KB, line, ...KEPT);

// Foreman#795's line at 8ab6302e (ENG-25421) drops the 3,500 target; main's
// line at ddbe1829 drops the 6,000 ceiling; the last one has 3,500 only in a
// sentence that isn't about the prompt.
const LACKING = [
  "- Paste the article's prompt into Claude or ChatGPT. It asks one round of questions, then writes the Knowledge Base in the template format. It stays within 250 to 600 words (under about 6,000 characters) and doesn't invent details.",
  "- It also gives a prompt to paste into Claude or ChatGPT that asks at most two rounds of questions and writes the Knowledge Base under about 3,500 characters.",
  "- The prompt writes 250 to 600 words and never exceeds about 6,000 characters. The Knowledge Base can hold 3,500 entries.",
];

// #795's line with the target put back, and the prompt's ceiling in the
// page's own words ("do not exceed about 6,000 characters", Acquisity
// ed7ace986ebe) and the other ways the model words it.
const RIGHT = [
  "- Paste the article's prompt into Claude or ChatGPT. It asks one round of questions, then writes the Knowledge Base in the template format. The prompt keeps it to 250 to 600 words, under about 3,500 characters, and never past about 6,000.",
  "- The prompt for Claude or ChatGPT aims for 250 to 600 words, keeps the total under about 3,500 characters and doesn't exceed about 6,000.",
  "- The prompt aims for 250 to 600 words and does not exceed about 6,000 characters; it keeps the total under about 3,500.",
  "- The prompt keeps the total under about 3,500 characters, with a maximum of about 6,000.",
];

test("a Knowledge Base section lacking the prompt's 3,500 target or 6,000 ceiling is asked again", () => {
  for (const line of LACKING) {
    assert.notDeepEqual(missingFacts(KB, kb(line)), [], line);
  }
});

test("a Knowledge Base section naming the prompt's target and ceiling passes", () => {
  for (const line of RIGHT) {
    assert.deepEqual(missingFacts(KB, kb(line)), [], line);
    assert.deepEqual(wrongClaims(KB, kb(line)), [], line);
  }
});

const LIMITS = [
  "- The knowledge base is limited to 6,000 characters. The prompt keeps it under about 3,500.",
  "- The prompt says the Knowledge Base is limited to 6,000 characters.",
  "- The prompt itself should not exceed 6,000 characters.",
];

test("6,000 as a limit on the Knowledge Base or the prompt itself is still refused", () => {
  for (const line of LIMITS) {
    assert.equal(wrongClaims(KB, kb(line)).length, 1, line);
  }
});

test("the Knowledge Base note asks for the prompt's 3,500 target with its 6,000 ceiling", () => {
  const [note = ""] = correctionNotes(KB);
  assert.match(note, NOTE_TARGET);
  assert.match(note, NOTE_NOT_ALONE);
});
