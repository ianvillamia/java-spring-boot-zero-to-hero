// Part Quiz grading: Identification answers are auto-graded with the same rules as the
// Identification quiz; Recall answers are self-graded. The score and the 90% pass mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PASS_PERCENT, gradeIdentification, isPassing, scoreOf } from '../../src/core/part-quiz/grading.js';

const springBoot = { type: 'identification', answer: '@SpringBootApplication', aliases: ['SpringBootApplication'] };
const ioc = { type: 'identification', answer: 'Inversion of Control', aliases: ['IoC'] };

test('the pass mark is 90%', () => {
  assert.equal(PASS_PERCENT, 90);
});

test('an exact answer is correct', () => {
  assert.equal(gradeIdentification(springBoot, '@SpringBootApplication'), true);
});

test('spaces around the answer are trimmed and case does not matter', () => {
  assert.equal(gradeIdentification(springBoot, '   @springbootapplication  '), true);
  assert.equal(gradeIdentification(ioc, 'inversion   of   CONTROL'), true);
});

test('the leading "@" is optional for an annotation answer', () => {
  assert.equal(gradeIdentification({ type: 'identification', answer: '@Bean', aliases: [] }, 'bean'), true);
});

test('an alias is just as right', () => {
  assert.equal(gradeIdentification(ioc, 'ioc'), true);
});

test('a blank, a near miss or extra words are missed', () => {
  assert.equal(gradeIdentification(springBoot, ''), false);
  assert.equal(gradeIdentification(springBoot, '   '), false);
  assert.equal(gradeIdentification(springBoot, '@SpringBoot'), false);
  assert.equal(gradeIdentification(springBoot, '@SpringBootApplication annotation'), false);
  assert.equal(gradeIdentification(ioc, 'Inversion of Controls'), false);
});

test('a missing answer value never counts as correct', () => {
  assert.equal(gradeIdentification(springBoot, undefined), false);
  assert.equal(gradeIdentification(springBoot, null), false);
});

test('isPassing: 90% or more passes, compared exactly (not on a rounded percent)', () => {
  assert.equal(isPassing(9, 10), true);
  assert.equal(isPassing(10, 10), true);
  assert.equal(isPassing(8, 10), false);
  assert.equal(isPassing(8, 9), false, '88.9% is below');
  assert.equal(isPassing(10, 11), true, '90.9% passes');
  assert.equal(isPassing(0, 0), false, 'an empty round never passes');
});

test('scoreOf counts correct answers, the percent and how many Recall cards still need a grade', () => {
  const score = scoreOf([
    { type: 'identification', correct: true },
    { type: 'identification', correct: false },
    { type: 'recall', correct: true },
    { type: 'recall', correct: null },
  ]);
  assert.deepEqual(score, { correct: 2, total: 4, percent: 50, ungraded: 1, complete: false, passed: false });
});

test('scoreOf is complete once every Recall card is graded, and passes at 90%', () => {
  const entries = [
    ...Array.from({ length: 5 }, () => ({ type: 'identification', correct: true })),
    ...Array.from({ length: 4 }, () => ({ type: 'recall', correct: true })),
    { type: 'recall', correct: false },
  ];
  assert.deepEqual(scoreOf(entries), { correct: 9, total: 10, percent: 90, ungraded: 0, complete: true, passed: true });
});

test('scoreOf below 90% is complete but not passed', () => {
  const entries = [
    { type: 'identification', correct: true },
    { type: 'identification', correct: false },
    { type: 'recall', correct: true },
  ];
  assert.deepEqual(scoreOf(entries), { correct: 2, total: 3, percent: 67, ungraded: 0, complete: true, passed: false });
});

test('scoreOf never reports a pass while Recall cards are ungraded, even if the rest is right', () => {
  const entries = [...Array.from({ length: 10 }, () => ({ type: 'identification', correct: true })), { type: 'recall', correct: null }];
  const score = scoreOf(entries);
  assert.equal(score.complete, false);
  assert.equal(score.passed, false);
  assert.equal(score.percent, 91, 'the live percent still shows');
});

test('scoreOf of nothing is an empty, incomplete score', () => {
  assert.deepEqual(scoreOf([]), { correct: 0, total: 0, percent: 0, ungraded: 0, complete: false, passed: false });
});
