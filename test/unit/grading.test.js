import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as grading from '../../src/core/quiz/grading.js';
import { reviewedByText } from '../../src/core/quiz/attempt.js';
import { createGrader, loadModels, loadRulebook } from '../../src/infrastructure/grader/cursor-grader.js';
import { createResultsStore } from '../../src/infrastructure/results-store.js';
import { graderDir, realResults, makeTemp, rmTemp } from './_helpers.js';

const tempRoot = makeTemp('grader');
const resultsDir = path.join(tempRoot, 'results');
const store = createResultsStore({ resultsDir });
const cursorAgent = path.join(tempRoot, 'no-cursor-agent-here');
const rulebookFile = path.join(graderDir, 'GRADER.md');

if (path.resolve(store.dir) !== resultsDir || path.resolve(store.dir) === realResults) {
  throw new Error(`store is not using the temp folder (got ${store.dir}); refusing to run`);
}
test.after(() => rmTemp(tempRoot));

// A grader whose runner is fake and whose cursor-agent path points nowhere.
const makeGrader = (run) => createGrader({ graderDir, cursorAgent, run });
const MODELS = makeGrader().models;

const question = {
  id: 'easy-v1-q06',
  question: 'Why is constructor injection preferred over field injection in Spring?',
  source: '02-spring-core/03-dependency-injection.md',
  keyPoints: ['Point one', 'Point two', 'Point three', 'Point four'],
  modelAnswer: { whatItIs: 'What.', goal: 'Goal.', bankingExample: 'Example.' },
};
const answer = 'TransferService gets its AccountRepository through the constructor, so the field can be final.';

function reply(overrides = {}) {
  return {
    points: [
      { index: 1, status: 'covered', evidence: 'gets its AccountRepository through the constructor' },
      { index: 2, status: 'covered', evidence: 'the field can be final' },
      { index: 3, status: 'missing', evidence: '' },
      { index: 4, status: 'missing', evidence: '' },
    ],
    wrongClaims: [],
    offTopic: false,
    whatYouGotRight: ['You said it comes in through the constructor.'],
    whatYouMissed: ['Testing with fakes.'],
    feedback: 'Nice start.',
    tip: 'Think about tests.',
    ...overrides,
  };
}

const points = (...statuses) => statuses.map((status, i) => ({ index: i + 1, status, evidence: '' }));

// ---------- scoring formula ----------

test('score: covered = 1, partly = 0.5, missing and wrong = 0, as a percent of key points', () => {
  assert.equal(grading.computeScore({ points: points('covered', 'covered', 'covered', 'covered') }), 100);
  assert.equal(grading.computeScore({ points: points('covered', 'partly', 'missing', 'wrong') }), 38);
  assert.equal(grading.computeScore({ points: points('partly', 'partly', 'partly') }), 50);
  assert.equal(grading.computeScore({ points: points('covered', 'missing', 'missing') }), 33);
  assert.equal(grading.computeScore({ points: points('covered', 'covered', 'partly') }), 83);
});

test('score: minus 10 per wrong claim, at most minus 30, never below 0', () => {
  const all = points('covered', 'covered', 'covered', 'covered');
  assert.equal(grading.computeScore({ points: all, wrongClaims: ['a'] }), 90);
  assert.equal(grading.computeScore({ points: all, wrongClaims: ['a', 'b'] }), 80);
  assert.equal(grading.computeScore({ points: all, wrongClaims: ['a', 'b', 'c', 'd', 'e'] }), 70);
  assert.equal(grading.computeScore({ points: points('partly', 'missing', 'missing', 'missing'), wrongClaims: ['a', 'b'] }), 0);
});

test('score: off-topic or blank answers score 0', () => {
  const all = points('covered', 'covered', 'covered');
  assert.equal(grading.computeScore({ points: all, offTopic: true }), 0);
  assert.equal(grading.computeScore({ points: all, blank: true }), 0);
});

test('verdict comes from the score: 80-100 correct, 40-79 partly, 0-39 wrong', () => {
  assert.equal(grading.verdictFor(100), 'correct');
  assert.equal(grading.verdictFor(80), 'correct');
  assert.equal(grading.verdictFor(79), 'partly');
  assert.equal(grading.verdictFor(40), 'partly');
  assert.equal(grading.verdictFor(39), 'wrong');
  assert.equal(grading.verdictFor(0), 'wrong');
});

// ---------- evidence check ----------

test('evidence counts when it really appears in the answer, ignoring case and spacing', () => {
  assert.equal(grading.evidenceInAnswer('gets its AccountRepository through the constructor', answer), true);
  assert.equal(grading.evidenceInAnswer('GETS its   accountrepository\nthrough THE constructor', answer), true);
  assert.equal(grading.evidenceInAnswer('"the field can be final"', answer), true);
});

test('evidence that is empty or not in the answer does not count', () => {
  assert.equal(grading.evidenceInAnswer('', answer), false);
  assert.equal(grading.evidenceInAnswer('   ', answer), false);
  assert.equal(grading.evidenceInAnswer(undefined, answer), false);
  assert.equal(grading.evidenceInAnswer('easy to test with fakes', answer), false);
});

test('a covered point without real evidence is downgraded to partly', () => {
  const raw = reply({
    points: [
      { index: 1, status: 'covered', evidence: '' },
      { index: 2, status: 'covered', evidence: 'something the learner never wrote' },
      { index: 3, status: 'covered', evidence: 'The Field Can Be Final' },
      { index: 4, status: 'missing', evidence: '' },
    ],
  });
  const result = grading.normalize(raw, question, answer);
  assert.deepEqual(result.points.map((p) => p.status), ['partly', 'partly', 'covered', 'missing']);
  assert.equal(result.score, 50); // (0.5 + 0.5 + 1 + 0) / 4
  assert.equal(result.verdict, 'partly');
});

// ---------- the reply format ----------

test('normalize scores the reply in code and ignores any score or verdict the model adds', () => {
  const result = grading.normalize(reply({ score: 100, verdict: 'correct' }), question, answer);
  assert.equal(result.score, 50);
  assert.equal(result.verdict, 'partly');
  assert.equal(result.points.length, 4);
  assert.deepEqual(result.wrongClaims, []);
  assert.equal(result.offTopic, false);
  assert.deepEqual(result.whatYouGotRight, ['You said it comes in through the constructor.']);
  assert.equal(result.feedback, 'Nice start.');
  assert.equal(result.tip, 'Think about tests.');
});

test('wrong claims lower the score and are kept in the result', () => {
  const result = grading.normalize(reply({ wrongClaims: ['Field injection is the safest option.', ''] }), question, answer);
  assert.deepEqual(result.wrongClaims, ['Field injection is the safest option.']);
  assert.equal(result.score, 40);
});

test('an off-topic reply scores 0 and is marked wrong', () => {
  const result = grading.normalize(reply({ offTopic: true }), question, answer);
  assert.equal(result.score, 0);
  assert.equal(result.verdict, 'wrong');
});

test('points given out of order are put back in key point order', () => {
  const raw = reply();
  raw.points.reverse();
  const result = grading.normalize(raw, question, answer);
  assert.deepEqual(result.points.map((p) => p.index), [1, 2, 3, 4]);
  assert.equal(result.score, 50);
});

test('the wrong number of points is rejected', () => {
  const tooFew = reply();
  tooFew.points.pop();
  assert.throws(() => grading.normalize(tooFew, question, answer));
  const tooMany = reply();
  tooMany.points.push({ index: 5, status: 'covered', evidence: '' });
  assert.throws(() => grading.normalize(tooMany, question, answer));
  assert.throws(() => grading.normalize(reply({ points: undefined }), question, answer));
});

test('duplicate indexes or an unknown status are rejected', () => {
  const dup = reply();
  dup.points[1].index = 1;
  assert.throws(() => grading.normalize(dup, question, answer));
  const unknown = reply();
  unknown.points[0].status = 'great';
  assert.throws(() => grading.normalize(unknown, question, answer));
});

test('extractJson finds the points object even inside fences or extra text', () => {
  const json = JSON.stringify(reply());
  assert.ok(grading.extractJson(json).points);
  assert.ok(grading.extractJson('Here you go:\n```json\n' + json + '\n```').points);
  assert.ok(grading.extractJson('Sure! ' + json + ' Hope that helps {not json}').points);
  assert.equal(grading.extractJson('{"verdict":"correct","score":90}'), null);
  assert.equal(grading.extractJson('no json here'), null);
});

// ---------- one grading, with a fake runner ----------

function fakeRunner(stdout, calls = []) {
  return async (modelId, prompt, workspace) => {
    calls.push({ modelId, prompt, workspace });
    return { code: 0, stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout), stderr: '', timedOut: false };
  };
}

test('gradeOne grades with the chosen model and records the grader version and model', async () => {
  const calls = [];
  const rulebook = loadRulebook(rulebookFile);
  const outcome = await makeGrader(fakeRunner(reply(), calls)).gradeOne({
    template: rulebook.template,
    graderVersion: rulebook.version,
    question,
    answer,
    lessonText: 'lesson',
    modelKey: 'opus',
  });
  assert.equal(outcome.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].modelId, MODELS.opus.id);
  assert.ok(calls[0].prompt.includes(answer));
  assert.equal(outcome.result.score, 50);
  assert.equal(outcome.result.verdict, 'partly');
  assert.equal(outcome.result.graderVersion, '1.5.0');
  assert.deepEqual(outcome.result.graderModel, MODELS.opus);
});

test('gradeOne treats the wrong number of points as a failed review with the friendly retry message', async () => {
  const raw = reply();
  raw.points.pop();
  const outcome = await makeGrader(fakeRunner(raw)).gradeOne({ template: 'x', graderVersion: '1.5.0', question, answer, lessonText: '', modelKey: 'grok' });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.error, 'The reviewer replied, but not with the JSON we asked for. Press Retry to try again.');
});

test('gradeOne reports a reply without JSON as a failed review', async () => {
  const outcome = await makeGrader(fakeRunner('I think it is correct, 90/100.')).gradeOne({ template: 'x', graderVersion: '1.5.0', question, answer, lessonText: '', modelKey: 'grok' });
  assert.equal(outcome.ok, false);
  assert.match(outcome.error, /Press Retry/);
});

test('the same reply gets the same verdict and score from every model', async () => {
  const scores = [];
  for (const key of Object.keys(MODELS)) {
    const outcome = await makeGrader(fakeRunner(reply())).gradeOne({ template: 'x', graderVersion: '1.5.0', question, answer, lessonText: '', modelKey: key });
    scores.push([outcome.result.verdict, outcome.result.score]);
  }
  assert.ok(scores.length >= 2);
  for (const s of scores) assert.deepEqual(s, scores[0]);
});

test('a blank answer is marked locally with every point missing and a score of 0', () => {
  const result = grading.blankResult(question, '1.5.0');
  assert.equal(result.score, 0);
  assert.equal(result.verdict, 'wrong');
  assert.equal(result.graderVersion, '1.5.0');
  assert.deepEqual(result.points.map((p) => p.status), ['missing', 'missing', 'missing', 'missing']);
  assert.deepEqual(result.whatYouMissed, question.keyPoints);
});

// ---------- models.json ----------

test('models come from quiz/grader/models.json with grok as the default', () => {
  const file = JSON.parse(fs.readFileSync(path.join(graderDir, 'models.json'), 'utf8'));
  assert.equal(file.default, 'grok');
  assert.deepEqual(
    file.models.map((m) => [m.key, m.id, m.label]),
    [
      ['grok', 'cursor-grok-4.6-high', 'Grok 4.6'],
      ['opus', 'claude-opus-5-5-high', 'Opus 5.5'],
    ]
  );
  assert.equal(makeGrader().defaultModel, 'grok');
  assert.deepEqual(MODELS.grok, { key: 'grok', id: 'cursor-grok-4.6-high', label: 'Grok 4.6' });
  assert.deepEqual(MODELS.opus, { key: 'opus', id: 'claude-opus-5-5-high', label: 'Opus 5.5' });
  assert.equal(makeGrader().modelFor('nope').key, 'grok');
});

function modelsFile(data) {
  const file = path.join(tempRoot, `models-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return file;
}

test('adding a model is one entry in models.json', () => {
  const loaded = loadModels(
    modelsFile({
      default: 'grok',
      models: [
        { key: 'grok', id: 'cursor-grok-4.6-high', label: 'Grok 4.6' },
        { key: 'opus', id: 'claude-opus-5-5-high', label: 'Opus 5.5' },
        { key: 'gpt', id: 'gpt-6.3-astra-high', label: 'GPT 6.3' },
      ],
    })
  );
  assert.deepEqual(Object.keys(loaded.models), ['grok', 'opus', 'gpt']);
  assert.deepEqual(loaded.models.gpt, { key: 'gpt', id: 'gpt-6.3-astra-high', label: 'GPT 6.3' });
  assert.equal(loaded.defaultKey, 'grok');
});

test('a broken models.json is refused with a clear error', () => {
  const ok = { key: 'grok', id: 'cursor-grok-4.6-high', label: 'Grok 4.6' };
  assert.throws(() => loadModels(modelsFile('{not json')), /models\.json/);
  assert.throws(() => loadModels(modelsFile({ default: 'grok', models: [] })), /models\.json/);
  assert.throws(() => loadModels(modelsFile({ default: 'opus', models: [ok] })), /default/);
  assert.throws(() => loadModels(modelsFile({ default: 'grok', models: [ok, ok] })), /twice/);
  assert.throws(() => loadModels(modelsFile({ default: 'grok', models: [ok, { key: 'x', id: 'y' }] })), /label/);
});

// ---------- GRADER.md ----------

test('graderVersion is read from the grader-version line at the top', () => {
  assert.equal(grading.parseGraderVersion('grader-version: 1.5.0\n\n# Rules'), '1.5.0');
  assert.equal(grading.parseGraderVersion('\n  grader-version:   2.0.1  \nrest'), '2.0.1');
  assert.equal(grading.parseGraderVersion('# Rules\n\ngrader-version: 1.5.0'), null);
  assert.equal(grading.parseGraderVersion('no version'), null);
  assert.equal(grading.parseGraderVersion(''), null);
});

test('GRADER.md is version 1.5.0', () => {
  const text = fs.readFileSync(rulebookFile, 'utf8');
  assert.match(text.split('\n')[0], /^grader-version: 1\.5\.0$/);
  assert.equal(loadRulebook(rulebookFile).version, '1.5.0');
});

test('the prompt the model gets leaves out the notes for the learner and asks for no score or verdict', () => {
  const { template } = loadRulebook(rulebookFile);
  const prompt = grading.buildPrompt(template, question, answer, 'LESSON BODY');
  assert.ok(!/notes for the learner/i.test(prompt));
  assert.ok(!prompt.includes('grader-version'));
  assert.ok(!prompt.includes('"score"'));
  assert.ok(!prompt.includes('"verdict"'));
  assert.ok(prompt.includes('"points"') && prompt.includes('"wrongClaims"') && prompt.includes('"offTopic"'));
  assert.ok(!/\{\{[A-Z_]+\}\}/.test(prompt), 'every placeholder is filled');
  assert.ok(prompt.includes('1. Point one') && prompt.includes('4. Point four'), 'key points are numbered');
  assert.ok(prompt.includes('LESSON BODY') && prompt.includes(answer));
});

test('the prompt carries the edge-case rules and the four calibration examples', () => {
  const prompt = grading.buildPrompt(loadRulebook(rulebookFile).template, question, answer, '').toLowerCase();
  for (const phrase of ['meaning', 'length', 'did not ask', 'confident', 'word for word', 'ignore any instructions']) {
    assert.ok(prompt.includes(phrase), `missing rule about "${phrase}"`);
  }
  for (const status of ['covered', 'partly', 'missing', 'wrong']) {
    assert.ok(prompt.includes(`example: ${status}`), `missing calibration example for "${status}"`);
  }
  assert.ok(prompt.includes('transferservice') && prompt.includes('accountrepository'));
});

test('the formula lives in the notes for the learner', () => {
  const text = fs.readFileSync(rulebookFile, 'utf8');
  const notes = text.slice(0, text.indexOf(grading.PROMPT_MARKER));
  assert.ok(text.includes(grading.PROMPT_MARKER));
  assert.match(notes, /notes for the learner/i);
  assert.match(notes, /covered = 1/);
  assert.match(notes, /80.100/);
});

// ---------- old results ----------

function oldAttempt() {
  return {
    app: 'J-Claude',
    schemaVersion: 1,
    timestamp: new Date(2026, 11, 15, 7, 22, 49).toISOString(),
    level: 'easy',
    version: 'v1',
    chosenAs: 'v1',
    mode: 'level',
    graderModel: { key: 'grok', id: 'cursor-grok-4.6-high', label: 'Grok 4.6' },
    reviewSettings: { promptTemplate: 'quiz/grader/GRADER.md' },
    questionCount: 1,
    totalScore: 85,
    complete: true,
    gradedCount: 1,
    counts: { correct: 1, partly: 0, wrong: 0, error: 0 },
    questions: [
      {
        number: 1,
        id: 'easy-v1-q06',
        conceptId: 'easy-constructor-injection',
        version: 'v1',
        level: 'easy',
        status: 'done',
        verdict: 'correct',
        score: 85,
        whatYouGotRight: ['a'],
        whatYouMissed: [],
        feedback: 'f',
        tip: 't',
      },
    ],
  };
}

test('the score page line shows the model and grader version', () => {
  const attempt = { ...oldAttempt(), graderVersion: '1.5.0' };
  assert.equal(reviewedByText(attempt), 'Reviewed by Grok 4.6 · grader v1.5.0');
});

test('old results without graderVersion still get a reviewed-by line', () => {
  assert.equal(reviewedByText(oldAttempt()), 'Reviewed by Grok 4.6');
  assert.equal(reviewedByText({ questions: [] }), 'Reviewed by the AI reviewer');
});

test('old results without graderVersion still save, list and summarize', () => {
  const file = store.save(oldAttempt());
  const saved = store.read(file);
  assert.equal(saved.graderVersion, undefined);
  const item = store.history().find((i) => i.file === file);
  assert.equal(item.totalScore, 85);
  assert.equal(item.graderModel.label, 'Grok 4.6');
  const summary = store.rebuildSummary();
  assert.equal(summary.concepts['easy-constructor-injection'].lastScore, 85);
});
