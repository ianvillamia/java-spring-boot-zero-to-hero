// Quiz service: loading, the mistakes quiz, and a whole review with a fake grader.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createQuizService } from '../../src/application/quiz-service.js';
import { createQuestionBank } from '../../src/infrastructure/content-banks.js';
import { createResultsStore } from '../../src/infrastructure/results-store.js';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createGrader } from '../../src/infrastructure/grader/cursor-grader.js';
import { questionsDir, learningDir, graderDir, realResults, makeTemp, rmTemp } from './_helpers.js';

const tempRoot = makeTemp('quiz-service');
test.after(() => rmTemp(tempRoot));

const questionBank = createQuestionBank({ dir: questionsDir });
const course = createCourseRepository({ learningDir });
const realGrader = createGrader({ graderDir, cursorAgent: path.join(tempRoot, 'no-cursor-agent-here') });
const q = (id) => questionBank.questionById(id);

// A fake grader object: no model is ever called. Answers containing "good" get 100, others 40.
function fakeGrader(calls = []) {
  return {
    models: realGrader.models,
    defaultModel: realGrader.defaultModel,
    timeoutMs: 120_000,
    modelFor: realGrader.modelFor,
    rulebook: () => ({ template: 'TEMPLATE', version: '1.5.0' }),
    async gradeOne(args) {
      calls.push(args);
      const good = args.answer.includes('good');
      return {
        ok: true,
        seconds: 0.1,
        result: {
          points: args.question.keyPoints.map((_, i) => ({ index: i + 1, status: good ? 'covered' : 'partly', evidence: '' })),
          wrongClaims: [],
          offTopic: false,
          score: good ? 100 : 40,
          verdict: good ? 'correct' : 'partly',
          whatYouGotRight: [],
          whatYouMissed: [],
          feedback: 'ok',
          tip: 'ok',
          graderVersion: args.graderVersion,
          graderModel: realGrader.models[args.modelKey],
        },
      };
    },
  };
}

function setup(name, { random, grader = fakeGrader(), emit = () => {} } = {}) {
  const resultsDir = path.join(tempRoot, name, 'results');
  const results = createResultsStore({ resultsDir });
  assert.notEqual(results.dir, realResults);
  const service = createQuizService({
    questionBank,
    results,
    grader,
    course,
    settings: { get: () => ({ graderModel: 'grok' }) },
    emit,
    random,
  });
  return { service, results, resultsDir };
}

test('load returns the questions of a chosen version', () => {
  const { service } = setup('load');
  const quiz = service.load({ level: 'easy', version: 'v2' });
  assert.equal(quiz.version, 'v2');
  assert.equal(quiz.chosenAs, 'v2');
  assert.equal(quiz.questions.length, 25);
  assert.equal(service.load({ level: 'nope', version: 'v1' }), null);
  assert.equal(service.load({ level: 'easy', version: 'v9' }), null);
});

test('load with "random" picks the version from the injected random', () => {
  const pick = (value) => setup('random', { random: () => value }).service.load({ level: 'medium', version: 'random' });
  assert.equal(pick(0).version, 'v1');
  assert.equal(pick(0.5).version, 'v2');
  assert.equal(pick(0.99).version, 'v3');
  assert.equal(pick(0.99).chosenAs, 'random');
});

test('levels lists each level with its attempt stats', () => {
  const { service } = setup('levels');
  const levels = service.levels();
  assert.deepEqual(levels.map((l) => l.level), ['easy', 'medium', 'hard']);
  assert.deepEqual([levels[0].attempts, levels[0].bestScore, levels[0].questionsPerVersion], [0, null, 25]);
});

test('mistakesQuiz holds each missed question once, from the saved tries', () => {
  const { service, results } = setup('mistakes');
  assert.deepEqual(service.mistakesQuiz().questions, []);
  const attempt = (timestamp) => ({
    app: 'J-Claude',
    timestamp,
    level: 'easy',
    version: 'v1',
    chosenAs: 'v1',
    mode: 'level',
    graderModel: { key: 'grok', id: 'x', label: 'Grok 4.6' },
    totalScore: 30,
    complete: true,
    questionCount: 1,
    gradedCount: 1,
    questions: [{ id: 'easy-v1-q02', conceptId: 'easy-spring-vs-boot', version: 'v1', level: 'easy', score: 30, verdict: 'wrong' }],
  });
  results.save(attempt(new Date(2026, 11, 14, 9).toISOString()));
  results.save(attempt(new Date(2026, 11, 15, 9).toISOString()));
  const quiz = service.mistakesQuiz();
  assert.equal(quiz.mode, 'mistakes');
  assert.equal(quiz.level, 'mistakes');
  assert.deepEqual(quiz.questions.map((x) => x.id), ['easy-v1-q02']);
  assert.equal(quiz.questions[0].question, q('easy-v1-q02').question);
});

test('startReview marks blank answers locally, grades the rest, saves the file and emits progress and done', async () => {
  const calls = [];
  const events = [];
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const emit = (channel, payload) => {
    events.push({ channel, payload });
    if (channel === 'review:done' || channel === 'review:failed') finish(payload);
  };
  const { service, results, resultsDir } = setup('review', { grader: fakeGrader(calls), emit });

  const started = service.startReview({
    level: 'easy',
    version: 'v1',
    questions: [
      { id: 'easy-v1-q01', answer: 'a good answer' },
      { id: 'easy-v1-q02', answer: '   ' },
      { id: 'easy-v1-q03', answer: 'a thin answer' },
    ],
  });
  assert.equal(started.attempt.questionCount, 3);
  // The returned try is live: grading has already started, so only the blank one is settled.
  assert.equal(started.attempt.questions[1].status, 'blank');
  assert.ok(['waiting', 'reviewing'].includes(started.attempt.questions[0].status));
  assert.equal(started.attempt.questions[1].score, 0);
  assert.equal(started.attempt.graderModel.key, 'grok');

  const finished = await done;
  assert.equal(finished.sessionId, started.sessionId);
  assert.equal(calls.length, 2, 'the blank answer never reaches the grader');
  assert.equal(calls[0].template, 'TEMPLATE');
  assert.equal(calls[0].graderVersion, '1.5.0');

  const attempt = finished.attempt;
  assert.deepEqual(attempt.questions.map((x) => x.status), ['done', 'blank', 'done']);
  assert.deepEqual(attempt.questions.map((x) => x.score), [100, 0, 40]);
  assert.deepEqual(attempt.counts, { correct: 1, partly: 1, wrong: 1, error: 0 });
  assert.equal(attempt.complete, true);
  assert.equal(attempt.totalScore, 47);
  assert.ok(attempt.finishedAt);

  // The file went to the temp results folder only.
  assert.ok(finished.file.startsWith(resultsDir + path.sep));
  assert.ok(fs.existsSync(finished.file));
  assert.equal(results.read(finished.file).totalScore, 47);
  assert.equal(results.summary().levels.easy.attempts, 1);

  const progress = events.filter((e) => e.channel === 'review:progress').map((e) => e.payload);
  assert.ok(progress.some((p) => p.status === 'reviewing'));
  assert.ok(progress.some((p) => p.status === 'done' && p.question));
  assert.equal(events.at(-1).channel, 'review:done');
});

test('a failed grading is kept as an error and can be retried', async () => {
  let attemptNo = 0;
  const grader = fakeGrader();
  const good = grader.gradeOne;
  grader.gradeOne = async (args) => (attemptNo++ === 0 ? { ok: false, error: 'Press Retry', seconds: 1 } : good(args));
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const { service, results } = setup('retry', { grader, emit: (c, p) => c === 'review:done' && finish(p) });
  const started = service.startReview({ level: 'easy', version: 'v1', questions: [{ id: 'easy-v1-q01', answer: 'good' }] });
  const first = await done;
  assert.equal(first.attempt.questions[0].status, 'error');
  assert.equal(first.attempt.complete, false);

  const retried = await service.retry({ sessionId: started.sessionId, index: 0 });
  assert.equal(retried.questions[0].status, 'done');
  assert.equal(retried.complete, true);
  assert.equal(results.read(first.file).complete, true);
});
