// Part Quiz progress rules: every finished run per part, the best score of full runs,
// the pass (90% or more), and the sidebar badge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyProgress, normalizeProgress, recordAttempt, quizStatus, badgeFor } from '../../src/core/part-quiz/progress.js';

const attempt = (runId, correct, total, extra = {}) => ({
  runId,
  at: `2026-12-17T10:0${runId.slice(-1)}:00.000Z`,
  mode: 'full',
  correct,
  total,
  percent: Math.round((correct / total) * 100),
  passed: correct * 100 >= 90 * total,
  missed: [],
  ...extra,
});

test('empty progress has no quizzes; a part never taken has no best and no badge', () => {
  const status = quizStatus(emptyProgress(), '02-spring-core');
  assert.deepEqual(status, { attempts: 0, best: null, passed: false, last: null });
  assert.equal(badgeFor(status), null);
});

test('recording a full run sets the best score and the last run', () => {
  const progress = recordAttempt(emptyProgress(), '02-spring-core', attempt('r1', 8, 10));
  const status = quizStatus(progress, '02-spring-core');
  assert.equal(status.attempts, 1);
  assert.equal(status.best, 80);
  assert.equal(status.passed, false);
  assert.equal(status.last.runId, 'r1');
  assert.deepEqual(badgeFor(status), { text: '80%', passed: false });
});

test('the best is the highest full run, not the latest; a pass stays a pass', () => {
  let progress = recordAttempt(emptyProgress(), '02-spring-core', attempt('r1', 9, 10));
  progress = recordAttempt(progress, '02-spring-core', attempt('r2', 6, 10));
  const status = quizStatus(progress, '02-spring-core');
  assert.equal(status.attempts, 2);
  assert.equal(status.best, 90);
  assert.equal(status.passed, true);
  assert.equal(status.last.runId, 'r2');
  assert.deepEqual(badgeFor(status), { text: '90%', passed: true });
});

test('a "Retry missed only" round is kept but never changes the best or the pass', () => {
  let progress = recordAttempt(emptyProgress(), '02-spring-core', attempt('r1', 7, 10));
  progress = recordAttempt(progress, '02-spring-core', attempt('r2', 3, 3, { mode: 'missed' }));
  const status = quizStatus(progress, '02-spring-core');
  assert.equal(status.attempts, 1, 'only full runs count as attempts');
  assert.equal(status.best, 70);
  assert.equal(status.passed, false);
  assert.equal(status.last.mode, 'missed');
  assert.equal(progress.quizzes['02-spring-core'].attempts.length, 2);
});

test('saving the same run again (a grade changed) replaces it instead of adding a run', () => {
  let progress = recordAttempt(emptyProgress(), '02-spring-core', attempt('r1', 9, 10));
  progress = recordAttempt(progress, '02-spring-core', attempt('r1', 8, 10));
  assert.equal(progress.quizzes['02-spring-core'].attempts.length, 1);
  assert.equal(quizStatus(progress, '02-spring-core').best, 80);
});

test('recordAttempt never changes the progress it is given', () => {
  const before = emptyProgress();
  const after = recordAttempt(before, '02-spring-core', attempt('r1', 9, 10));
  assert.deepEqual(before, emptyProgress());
  assert.notEqual(after, before);
});

test('parts are kept apart', () => {
  let progress = recordAttempt(emptyProgress(), '01-history-and-why', attempt('r1', 10, 10));
  progress = recordAttempt(progress, '02-spring-core', attempt('r2', 5, 10));
  assert.equal(quizStatus(progress, '01-history-and-why').best, 100);
  assert.equal(quizStatus(progress, '02-spring-core').best, 50);
});

test('a 0% full run still counts as taken: the badge shows 0%', () => {
  const progress = recordAttempt(emptyProgress(), '02-spring-core', attempt('r1', 0, 10));
  assert.deepEqual(badgeFor(quizStatus(progress, '02-spring-core')), { text: '0%', passed: false });
});

test('normalizeProgress turns missing, damaged or foreign data into a safe shape', () => {
  assert.deepEqual(normalizeProgress(null), emptyProgress());
  assert.deepEqual(normalizeProgress('nope'), emptyProgress());
  assert.deepEqual(normalizeProgress({ quizzes: 'x' }), emptyProgress());
  const cleaned = normalizeProgress({
    quizzes: {
      '02-spring-core': { attempts: [attempt('r1', 9, 10), { runId: 'bad' }, 'junk'] },
      '03-fundamentals': { attempts: 'no' },
    },
  });
  assert.deepEqual(cleaned.quizzes['02-spring-core'].attempts.map((a) => a.runId), ['r1']);
  assert.deepEqual(cleaned.quizzes['03-fundamentals'].attempts, []);
});
