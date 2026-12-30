// Identification runs in Practice History: saved next to quiz and code tries in a temp
// results folder, scored, listed, summarised, and never mistaken for a quiz try.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as history from '../../src/core/history/history.js';
import { createResultsStore } from '../../src/infrastructure/results-store.js';
import { realResults, makeTemp, rmTemp } from './_helpers.js';

const tempRoot = makeTemp('ident-history');
const resultsDir = path.join(tempRoot, 'results');
const store = createResultsStore({ resultsDir });
if (path.resolve(store.dir) === realResults) throw new Error('refusing to run against the real results folder');
test.after(() => rmTemp(tempRoot));

const entry = (number, id, correct, extra = {}) => ({
  number,
  id,
  part: '02-spring-core',
  lesson: '2.2',
  clueVersion: 'v1',
  clue: `Clue ${number}`,
  typed: correct ? 'bean' : 'nope',
  answer: '@Bean',
  correct,
  revealed: false,
  hintUsed: false,
  explanation: 'Why.',
  ...extra,
});

function identAttempt(timestamp, overrides = {}) {
  return {
    app: 'J-Claude',
    schemaVersion: 1,
    kind: 'identification',
    timestamp,
    startedAt: timestamp,
    parts: ['02-spring-core'],
    version: 'v1',
    size: 10,
    items: [entry(1, 'bean', true), entry(2, 'component', false, { hintUsed: true }), entry(3, 'qualifier', false, { revealed: true }), entry(4, 'primary', true, { hintUsed: true })],
    ...overrides,
  };
}

const quizAttempt = (timestamp) => ({
  app: 'J-Claude',
  timestamp,
  level: 'easy',
  version: 'v1',
  mode: 'level',
  totalScore: 50,
  complete: true,
  questionCount: 1,
  gradedCount: 1,
  questions: [{ id: 'easy-v1-q01', conceptId: 'c1', version: 'v1', level: 'easy', score: 30, verdict: 'wrong' }],
});

test('an identification try is its own kind: not a quiz try, not a code try', () => {
  const data = identAttempt('2026-12-17T09:00:00.000Z', { questions: [] });
  assert.equal(history.isIdentification(data), true);
  assert.equal(history.isQuiz(data), false);
  assert.equal(history.isCode(data), false);
  assert.equal(history.isIdentification(quizAttempt('2026-12-17T09:00:00.000Z')), false);
});

test('file names: <HHmmss>-identification-<part or all>-<version>', () => {
  assert.equal(history.fileBase(identAttempt('x'), '091500'), '091500-identification-02-spring-core-v1');
  assert.equal(history.fileBase(identAttempt('x', { parts: 'all', version: 'mix' }), '091500'), '091500-identification-all-mix');
  assert.equal(history.fileBase(identAttempt('x', { parts: ['02-spring-core', '05-data'], version: 'v2' }), '091500'), '091500-identification-mixed-v2');
});

test('scoring counts right items; revealed and wrong ones are missed; hints are counted', () => {
  const scored = history.scoreIdentificationAttempt(identAttempt('2026-12-17T09:00:00.000Z'));
  assert.deepEqual(scored.totals, { right: 2, total: 4, score: 50, hintsUsed: 2, revealed: 1 });
  assert.equal(scored.itemCount, 4);
});

test('a saved try lands in results/<day>/, scored, and shows in History with the other tries', () => {
  fs.rmSync(resultsDir, { recursive: true, force: true });
  const file = store.save(identAttempt(new Date(2026, 11, 17, 9, 15, 0).toISOString()));
  assert.equal(file, path.join(resultsDir, '2026-12-17', '091500-identification-02-spring-core-v1.json'));
  assert.deepEqual(store.read(file).totals, { right: 2, total: 4, score: 50, hintsUsed: 2, revealed: 1 });

  store.save(quizAttempt(new Date(2026, 11, 16, 9, 0, 0).toISOString()));
  const items = store.history();
  assert.deepEqual(items.map((i) => i.kind), ['identification', 'quiz']);
  const row = items[0];
  assert.deepEqual(
    { kind: row.kind, parts: row.parts, version: row.version, size: row.size, itemCount: row.itemCount, right: row.right, total: row.total, score: row.score },
    { kind: 'identification', parts: ['02-spring-core'], version: 'v1', size: 10, itemCount: 4, right: 2, total: 4, score: 50 }
  );
  assert.equal(row.file, file);
});

test('identification tries never show up as quiz mistakes or in the quiz part of the summary', () => {
  fs.rmSync(resultsDir, { recursive: true, force: true });
  store.save(identAttempt(new Date(2026, 11, 17, 10, 0, 0).toISOString()));
  assert.deepEqual(store.quizMistakes(), []);
  assert.deepEqual(store.codeMistakes(), []);
  const summary = store.summary();
  assert.equal(summary.totalAttempts, 0);
  assert.equal(summary.codePractice.totalAttempts, 0);
});

test('summary.json gets an identification section: tries, best and last score, missed terms', () => {
  fs.rmSync(resultsDir, { recursive: true, force: true });
  store.save(identAttempt(new Date(2026, 11, 17, 10, 0, 0).toISOString()));
  store.save(identAttempt(new Date(2026, 11, 17, 11, 0, 0).toISOString(), { items: [entry(1, 'bean', true), entry(2, 'component', true)] }));
  const section = store.summary().identification;
  assert.equal(section.totalAttempts, 2);
  assert.equal(section.bestScore, 100);
  assert.equal(section.lastScore, 100);
  assert.equal(section.lastAt, new Date(2026, 11, 17, 11, 0, 0).toISOString());
  assert.equal(section.terms.component.attempts, 2);
  assert.equal(section.terms.component.timesRight, 1);
  assert.equal(section.terms.component.lastRight, true);
  assert.deepEqual(section.missedTerms.map((t) => t.id).sort(), ['qualifier'], 'only terms whose last try was missed');
  assert.equal(section.missedTerms[0].answer, '@Bean');
  assert.equal(section.missedTerms[0].lesson, '2.2');
});
