import assert from "node:assert/strict";
import { test } from "node:test";
import { section } from "./widget-guide-corrections.fixture.js";
import { correctionNotes, failedChecks } from "./widget-guide-corrections.js";

const KB = "ai-sdr/knowledge-base";
const TARGET_CHECK = /3,\?500/u;
const NOTE_TARGET = /under about 3,500 characters/u;
const NOTE_NOT_ALONE = /never the 6,000 alone/u;

const KEPT = [
  "- Replies from a Gmail or Outlook mailbox you connected yourself aren't read for suggestions.",
  '- "Teach it something new" saves one sentence to your Brain; the AI SDR follows it from its next reply.',
  "- If you changed that part in Brain yourself, Brain keeps your version and offers the new text for you to accept.",
];

const missing = (line: string) =>
  failedChecks(KB, section(KB, line, ...KEPT))
    .filter((c) => c.kind === "missing")
    .map((c) => String(c.pattern));

// Foreman#795's line at 8ab6302e (ENG-25421): the prompt's 3,500 target dropped.
const PROMPT_WITHOUT_TARGET =
  "- Paste the article's prompt into Claude or ChatGPT. It asks one round of questions, then writes the Knowledge Base in the template format. It stays within 250 to 600 words (under about 6,000 characters) and doesn't invent details.";

// Main's line at ddbe1829, and the Help Centre's prompt at Acquisity ed7ace986ebe.
const PROMPT_WITH_TARGET = [
  "- It also gives a prompt to paste into Claude or ChatGPT that asks at most two rounds of questions and writes the Knowledge Base under about 3,500 characters.",
  "- The prompt for Claude or ChatGPT aims for 250 to 600 words (about 1,500 to 3,500 characters) and never goes past about 6,000.",
];

test("a Knowledge Base section whose AI-writing prompt keeps only the 6,000 ceiling lacks its 3,500 target", () => {
  assert.equal(missing(PROMPT_WITHOUT_TARGET).length, 1);
  assert.match(missing(PROMPT_WITHOUT_TARGET)[0] ?? "", TARGET_CHECK);
});

test("a Knowledge Base section that names the prompt's 3,500 target passes", () => {
  for (const line of PROMPT_WITH_TARGET) {
    assert.deepEqual(missing(line), [], line);
  }
});

test("the Knowledge Base note asks for the 3,500 target with the 6,000 ceiling on the prompt", () => {
  const [note = ""] = correctionNotes(KB);
  assert.match(note, NOTE_TARGET);
  assert.match(note, NOTE_NOT_ALONE);
});
