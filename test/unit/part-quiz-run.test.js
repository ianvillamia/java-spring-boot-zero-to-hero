// A Part Quiz run as plain data: the questions (no answers until submit), the typed answers,
// the review cards after submit, Recall self-grades, the live score and Retry missed only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPartQuizCatalog } from '../../src/core/part-quiz/catalog.js';
import * as Run from '../../src/core/part-quiz/run.js';

const FILE = `# Part 2 Quiz

## application-context

- type: identification
- lesson: 2.1
- clue: Spring's main container that builds and hands out every bean.
- answer: \`ApplicationContext\`
- aliases: \`application context\`
- explanation: Everything Spring manages lives in it.

## why-constructor-injection

- type: recall
- lesson: 2.3
- question: Why prefer constructor injection?
- model_answer: Dependencies are visible and final, and tests can pass fakes.
- key_points:
  - Visible dependencies
  - Final fields
  - Easy unit tests

## bean

- type: identification
- lesson: 2.2
- clue: Goes on a factory method in a config class.
- answer: \`@Bean\`
- explanation: For objects you create yourself.

## singleton-default

- type: recall
- lesson: 2.4
- question: What is the default bean scope and what does it mean?
- model_answer: Singleton: one shared instance per container.
- key_points:
  - Singleton
  - One instance per container
`;

const quiz = () => buildPartQuizCatalog([{ path: '02-spring-core.md', text: FILE }]).parts[0];

// A run taken and submitted with the given typed answers, as the window would hold it.
function submitted(typed) {
  const q = quiz();
  const run = Run.newRun(Run.questionsFor(q, { runId: 'r1' }));
  run.questions.forEach((question, i) => Run.typeAnswer(run, i, typed[question.id] ?? ''));
  Run.startReview(run, Run.reviewFor(q, Run.answersOf(run)));
  return run;
}

test('questionsFor gives every question in file order with its prompt, never the answer', () => {
  const session = Run.questionsFor(quiz(), { runId: 'r1' });
  assert.equal(session.partId, '02-spring-core');
  assert.equal(session.mode, 'full');
  assert.equal(session.runId, 'r1');
  assert.deepEqual(
    session.questions.map((q) => [q.number, q.id, q.type, q.lesson, q.prompt]),
    [
      [1, 'application-context', 'identification', '2.1', "Spring's main container that builds and hands out every bean."],
      [2, 'why-constructor-injection', 'recall', '2.3', 'Why prefer constructor injection?'],
      [3, 'bean', 'identification', '2.2', 'Goes on a factory method in a config class.'],
      [4, 'singleton-default', 'recall', '2.4', 'What is the default bean scope and what does it mean?'],
    ]
  );
  const json = JSON.stringify(session);
  for (const secret of ['ApplicationContext', '@Bean', 'Dependencies are visible', 'Final fields', 'Everything Spring manages']) {
    assert.ok(!json.includes(secret), `the session leaks "${secret}"`);
  }
});

test('questionsFor with "only" is a focused round of just those questions, in file order', () => {
  const session = Run.questionsFor(quiz(), { runId: 'r2', only: ['singleton-default', 'application-context', 'not-there'] });
  assert.equal(session.mode, 'missed');
  assert.deepEqual(session.questions.map((q) => [q.number, q.id]), [
    [1, 'application-context'],
    [2, 'singleton-default'],
  ]);
});

test('questionsFor with an "only" list that matches nothing gives null', () => {
  assert.equal(Run.questionsFor(quiz(), { runId: 'r3', only: ['nope'] }), null);
  assert.equal(Run.questionsFor(quiz(), { runId: 'r3', only: [] }), null);
});

test('a new run starts on question 1 with every answer blank', () => {
  const run = Run.newRun(Run.questionsFor(quiz(), { runId: 'r1' }));
  assert.equal(run.phase, 'taking');
  assert.equal(run.index, 0);
  assert.deepEqual(run.typed, ['', '', '', '']);
  assert.equal(Run.blankCount(run), 4);
});

test('typing keeps each answer; moveTo stays inside the quiz', () => {
  const run = Run.newRun(Run.questionsFor(quiz(), { runId: 'r1' }));
  Run.typeAnswer(run, 0, 'ApplicationContext');
  Run.typeAnswer(run, 1, '   ');
  Run.moveTo(run, 9);
  assert.equal(run.index, 3);
  Run.moveTo(run, -2);
  assert.equal(run.index, 0);
  assert.equal(Run.blankCount(run), 3, 'whitespace only counts as blank');
  assert.deepEqual(Run.answersOf(run), [
    { id: 'application-context', typed: 'ApplicationContext' },
    { id: 'why-constructor-injection', typed: '   ' },
    { id: 'bean', typed: '' },
    { id: 'singleton-default', typed: '' },
  ]);
});

test('reviewFor auto-grades Identification and returns the expected answers, model answers and key points', () => {
  const review = Run.reviewFor(quiz(), [
    { id: 'application-context', typed: ' application CONTEXT ' },
    { id: 'why-constructor-injection', typed: 'Because tests.' },
    { id: 'bean', typed: 'Component' },
    { id: 'singleton-default', typed: '' },
  ]);
  assert.deepEqual(review[0], {
    id: 'application-context',
    type: 'identification',
    lesson: '2.1',
    prompt: "Spring's main container that builds and hands out every bean.",
    typed: ' application CONTEXT ',
    correct: true,
    answer: 'ApplicationContext',
    aliases: ['application context'],
    explanation: 'Everything Spring manages lives in it.',
  });
  assert.deepEqual(review[1], {
    id: 'why-constructor-injection',
    type: 'recall',
    lesson: '2.3',
    prompt: 'Why prefer constructor injection?',
    typed: 'Because tests.',
    correct: null,
    modelAnswer: 'Dependencies are visible and final, and tests can pass fakes.',
    keyPoints: ['Visible dependencies', 'Final fields', 'Easy unit tests'],
  });
  assert.equal(review[2].correct, false);
});

test('reviewFor skips ids that are no longer in the quiz', () => {
  assert.deepEqual(Run.reviewFor(quiz(), [{ id: 'gone', typed: 'x' }]), []);
});

test('after submit the run is in review: Identification graded, Recall waiting', () => {
  const run = submitted({ 'application-context': 'ApplicationContext', bean: 'bean' });
  assert.equal(run.phase, 'review');
  assert.deepEqual(Run.runScore(run), { correct: 2, total: 4, percent: 50, ungraded: 2, complete: false, passed: false });
});

test('Got it and Missed it grade a Recall card; the same button again clears it; the other one switches', () => {
  const run = submitted({});
  Run.setGrade(run, 'why-constructor-injection', 'got');
  assert.equal(Run.cardOf(run, 'why-constructor-injection').grade, 'got');
  assert.equal(Run.runScore(run).correct, 1);
  Run.setGrade(run, 'why-constructor-injection', 'missed');
  assert.equal(Run.cardOf(run, 'why-constructor-injection').grade, 'missed');
  assert.equal(Run.runScore(run).correct, 0);
  Run.setGrade(run, 'why-constructor-injection', 'missed');
  assert.equal(Run.cardOf(run, 'why-constructor-injection').grade, null);
  assert.equal(Run.runScore(run).ungraded, 2);
});

test('setGrade ignores Identification cards, unknown ids and unknown grades', () => {
  const run = submitted({ bean: '@Bean' });
  Run.setGrade(run, 'bean', 'missed');
  Run.setGrade(run, 'nope', 'got');
  Run.setGrade(run, 'singleton-default', 'maybe');
  assert.equal(Run.cardOf(run, 'bean').correct, true);
  assert.equal(Run.cardOf(run, 'singleton-default').grade, null);
});

test('the run is complete once every Recall card is graded: 4 of 4 passes', () => {
  const run = submitted({ 'application-context': 'ApplicationContext', bean: 'bean' });
  Run.setGrade(run, 'why-constructor-injection', 'got');
  assert.equal(Run.runScore(run).complete, false);
  Run.setGrade(run, 'singleton-default', 'got');
  assert.deepEqual(Run.runScore(run), { correct: 4, total: 4, percent: 100, ungraded: 0, complete: true, passed: true });
});

test('missedIds lists the missed Identification and Recall questions, in quiz order', () => {
  const run = submitted({ 'application-context': 'ApplicationContext', bean: 'Component' });
  Run.setGrade(run, 'why-constructor-injection', 'missed');
  Run.setGrade(run, 'singleton-default', 'got');
  assert.deepEqual(Run.missedIds(run), ['why-constructor-injection', 'bean']);
});

test('attemptOf is what the window sends to be saved: ids, typed text and Recall grades', () => {
  const run = submitted({ 'application-context': 'ApplicationContext', 'why-constructor-injection': 'Visible deps' });
  Run.setGrade(run, 'why-constructor-injection', 'got');
  Run.setGrade(run, 'singleton-default', 'missed');
  assert.deepEqual(Run.attemptOf(run), {
    partId: '02-spring-core',
    runId: 'r1',
    mode: 'full',
    entries: [
      { id: 'application-context', typed: 'ApplicationContext', grade: null },
      { id: 'why-constructor-injection', typed: 'Visible deps', grade: 'got' },
      { id: 'bean', typed: '', grade: null },
      { id: 'singleton-default', typed: '', grade: 'missed' },
    ],
  });
});

test('scoreAttempt grades a saved attempt again against the markdown (the window cannot fake an Identification)', () => {
  const scored = Run.scoreAttempt(quiz(), {
    entries: [
      { id: 'application-context', typed: 'Nope', grade: 'got' },
      { id: 'why-constructor-injection', typed: 'x', grade: 'got' },
      { id: 'bean', typed: '@bean', grade: null },
      { id: 'singleton-default', typed: '', grade: 'bogus' },
      { id: 'gone', typed: 'x', grade: 'got' },
    ],
  });
  assert.deepEqual(scored.entries, [
    { id: 'application-context', type: 'identification', typed: 'Nope', correct: false },
    { id: 'why-constructor-injection', type: 'recall', typed: 'x', correct: true },
    { id: 'bean', type: 'identification', typed: '@bean', correct: true },
    { id: 'singleton-default', type: 'recall', typed: '', correct: null },
  ]);
  assert.deepEqual(scored.score, { correct: 2, total: 4, percent: 50, ungraded: 1, complete: false, passed: false });
});

test('scoreAttempt counts a question once, even if the attempt repeats it', () => {
  const scored = Run.scoreAttempt(quiz(), {
    entries: [
      { id: 'bean', typed: '@Bean', grade: null },
      { id: 'bean', typed: '@Bean', grade: null },
      { id: 'application-context', typed: 'nope', grade: null },
    ],
  });
  assert.deepEqual(scored.entries.map((e) => e.id), ['bean', 'application-context']);
  assert.equal(scored.score.total, 2);
});
