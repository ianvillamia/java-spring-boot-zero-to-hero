// The hand-run grader check (npm run grader-check). No real AI calls here:
// every grading goes through a fake runner, and cursor-agent points nowhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createGrader } from '../../src/infrastructure/grader/cursor-grader.js';
import { graderDir, root, realResults, makeTemp, rmTemp } from './_helpers.js';

// The check runs through the grader's own paths; keep the results folder and
// cursor-agent away from the real ones before the script is loaded.
const tempRoot = makeTemp('consistency');
const resultsDir = path.join(tempRoot, 'results');
process.env.JCLAUDE_RESULTS_DIR = resultsDir;
process.env.JCLAUDE_CURSOR_AGENT = path.join(tempRoot, 'no-cursor-agent-here');
test.after(() => rmTemp(tempRoot));

const check = await import('../../scripts/grader-check.js');
assert.notEqual(path.resolve(resultsDir), realResults);

const MODELS = createGrader({ graderDir, cursorAgent: process.env.JCLAUDE_CURSOR_AGENT }).models;
const samples = JSON.parse(fs.readFileSync(path.join(graderDir, 'samples.json'), 'utf8'));

// Builds a reply for one prompt: the number of key points is read from the prompt,
// and `statusFor(modelId, sampleAnswer)` decides how every point is judged.
function fakeRunner(statusFor, calls = []) {
  return async (modelId, prompt) => {
    calls.push({ modelId, prompt });
    const count = (prompt.match(/^\d+\. /gm) || []).length;
    const answer = prompt.slice(prompt.lastIndexOf('<answer>') + 8, prompt.lastIndexOf('</answer>')).trim();
    const status = statusFor(modelId, answer);
    const reply = {
      points: Array.from({ length: count }, (_, i) => ({
        index: i + 1,
        status,
        evidence: status === 'covered' ? answer.split(/\s+/).slice(0, 3).join(' ') : '',
      })),
      wrongClaims: [],
      offTopic: false,
      whatYouGotRight: [],
      whatYouMissed: [],
      feedback: 'ok',
      tip: 'ok',
    };
    return { code: 0, stdout: JSON.stringify(reply), stderr: '', timedOut: false };
  };
}

const byExpected = (answer) => {
  const sample = samples.find((s) => s.answer.trim() === answer);
  return { correct: 'covered', partly: 'partly', wrong: 'missing' }[sample.expected];
};

test('quiz/grader/samples.json holds 6 fixed answers: 2 correct, 2 partly, 2 wrong, each on a real question', () => {
  assert.equal(samples.length, 6);
  const counts = { correct: 0, partly: 0, wrong: 0 };
  for (const s of samples) {
    counts[s.expected] += 1;
    assert.ok(s.id && s.answer && s.answer.trim(), 'every sample has an id and an answer');
    assert.ok(check.questionById(s.questionId), `unknown question ${s.questionId}`);
  }
  assert.deepEqual(counts, { correct: 2, partly: 2, wrong: 2 });
  assert.equal(new Set(samples.map((s) => s.id)).size, 6);
});

test('every sample is graded by every model in models.json', async () => {
  const calls = [];
  const rows = await check.runConsistency({ run: fakeRunner((_m, a) => byExpected(a), calls), readLesson: () => 'lesson' });
  const models = Object.values(MODELS);
  assert.equal(calls.length, samples.length * models.length);
  assert.equal(rows.length, samples.length);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row.results), models.map((m) => m.key));
  }
  assert.deepEqual(new Set(calls.map((c) => c.modelId)), new Set(models.map((m) => m.id)));
});

test('the biggest score gap is found across models and samples', async () => {
  const opusId = MODELS.opus.id;
  // Opus marks the "partly" samples as covered, so they jump from 50 to 100.
  const statusFor = (modelId, answer) => {
    const status = byExpected(answer);
    return modelId === opusId && status === 'partly' ? 'covered' : status;
  };
  const rows = await check.runConsistency({ run: fakeRunner(statusFor), readLesson: () => 'lesson' });
  const gap = check.biggestGap(rows);
  assert.equal(gap.gap, 50);
  assert.equal(samples.find((s) => s.id === gap.sampleId).expected, 'partly');
});

test('identical judging gives identical verdicts and a gap of 0', async () => {
  const rows = await check.runConsistency({ run: fakeRunner((_m, a) => byExpected(a)), readLesson: () => 'lesson' });
  assert.equal(check.biggestGap(rows).gap, 0);
  for (const row of rows) {
    const verdicts = Object.values(row.results).map((r) => r.verdict);
    assert.ok(verdicts.every((v) => v === row.expected), `${row.sampleId}: ${verdicts} vs ${row.expected}`);
  }
});

test('a failed review shows up as an error in the table and is left out of the gap', async () => {
  const opusId = MODELS.opus.id;
  const good = fakeRunner((_m, a) => byExpected(a));
  const run = async (modelId, prompt, workspace) =>
    modelId === opusId ? { code: 0, stdout: 'no json, sorry', stderr: '', timedOut: false } : good(modelId, prompt, workspace);
  const rows = await check.runConsistency({ run, readLesson: () => 'lesson' });
  assert.ok(rows.every((r) => r.results.opus.ok === false));
  assert.equal(check.biggestGap(rows).gap, null);
  const table = check.formatTable(rows);
  assert.match(table, /error/);
});

test('the table lists every sample with each model\'s verdict and score, plus the biggest gap', async () => {
  const rows = await check.runConsistency({ run: fakeRunner((_m, a) => byExpected(a)), readLesson: () => 'lesson' });
  const table = check.formatTable(rows);
  for (const s of samples) assert.ok(table.includes(s.id), `table is missing ${s.id}`);
  for (const m of Object.values(MODELS)) assert.ok(table.includes(m.label), `table is missing ${m.label}`);
  assert.match(table, /correct 100/);
  assert.match(table, /partly 50/);
  assert.match(table, /wrong 0/);
  assert.match(table, /Biggest score gap: 0/);
});

test('the check writes nothing to the results folder', async () => {
  await check.runConsistency({ run: fakeRunner((_m, a) => byExpected(a)), readLesson: () => 'lesson' });
  assert.equal(fs.existsSync(resultsDir), false);
  const source = fs.readFileSync(path.join(root, 'scripts', 'grader-check.js'), 'utf8');
  assert.ok(!source.includes('results-store'), 'the check must not load the results store');
});

test('npm run grader-check starts the script, and npm test never does', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['grader-check'], 'node scripts/grader-check.js');
  assert.ok(!pkg.scripts.test.includes('grader-check.js'));
});
