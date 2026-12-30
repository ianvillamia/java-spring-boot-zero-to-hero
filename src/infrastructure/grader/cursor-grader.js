// The quiz reviewer: fills the GRADER.md prompt, runs a model through cursor-agent,
// and scores the reply with the fixed formula in core/quiz/grading.js.
// Every model gets the same rulebook, lesson text, timeout and JSON format;
// only the --model value changes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseModels, parseRulebook, buildPrompt, extractJson, normalize, friendlyFailure, blankResult } from '../../core/quiz/grading.js';
import { runCursorAgent } from './cursor-agent.js';

export const TIMEOUT_MS = 120_000;

export function loadModels(file) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`quiz/grader/models.json (${file}): could not be read as JSON (${error.message})`);
  }
  return parseModels(data, `quiz/grader/models.json (${file})`);
}

export function loadRulebook(file) {
  return parseRulebook(fs.readFileSync(file, 'utf8'), file);
}

// run(modelId, prompt, workspace) can be swapped for a fake in tests.
export function createGrader({ graderDir, cursorAgent, timeoutMs = TIMEOUT_MS, run }) {
  const modelsFile = path.join(graderDir, 'models.json');
  const rulebookFile = path.join(graderDir, 'GRADER.md');
  const { models, defaultKey } = loadModels(modelsFile);
  const runner = run || ((modelId, prompt, workspace) => runCursorAgent({ program: cursorAgent, modelId, prompt, workspace, timeoutMs }));

  const modelFor = (key) => models[key] || models[defaultKey];
  const rulebook = () => loadRulebook(rulebookFile);

  async function gradeOne({ template, graderVersion, question, answer, lessonText, modelKey }) {
    const model = modelFor(modelKey);
    if (template === undefined || graderVersion === undefined) {
      const book = rulebook();
      if (template === undefined) template = book.template;
      if (graderVersion === undefined) graderVersion = book.version;
    }
    const stamp = { graderVersion, graderModel: { ...model } };
    if (!String(answer || '').trim()) return { ok: true, result: { ...blankResult(question, graderVersion), ...stamp }, seconds: 0 };
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'jclaude-review-'));
    const startedAt = Date.now();
    try {
      const prompt = buildPrompt(template, question, answer, lessonText);
      const result = await runner(model.id, prompt, workspace);
      const seconds = Math.round((Date.now() - startedAt) / 100) / 10;
      if (result.code === 0 && !result.timedOut) {
        const raw = extractJson(result.stdout);
        if (raw) {
          try {
            return { ok: true, result: { ...normalize(raw, question, answer), ...stamp }, seconds };
          } catch {
            /* fall through to the friendly error */
          }
        }
      }
      return { ok: false, error: friendlyFailure(result), seconds };
    } finally {
      fs.rm(workspace, { recursive: true, force: true }, () => {});
    }
  }

  return { models, defaultModel: defaultKey, timeoutMs, modelsFile, rulebookFile, modelFor, rulebook, gradeOne };
}
