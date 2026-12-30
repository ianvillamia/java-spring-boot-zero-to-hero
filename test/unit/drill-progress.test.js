// Drill progress: levels change only through the manual buttons, never by themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as progress from '../../src/core/drill/progress.js';
import * as levels from '../../src/core/drill/levels.js';

const ID = 'todo-03-todo-entity';

test('a drill nobody has tried is at level 1 with no attempts', () => {
  const p = progress.emptyProgress();
  assert.equal(progress.levelOf(p, ID), 1);
  assert.deepEqual(progress.entryOf(p, ID), { level: 1, attempts: [] });
});

test('progress uses the same four levels as levels.js', () => {
  assert.equal(progress.MIN_LEVEL, levels.MIN_LEVEL);
  assert.equal(progress.MAX_LEVEL, levels.MAX_LEVEL);
  assert.equal(progress.LEVEL_NAMES, levels.LEVEL_NAMES);
});

test('proceed moves one level up and stops at 4', () => {
  let p = progress.emptyProgress();
  p = progress.proceed(p, ID);
  assert.equal(progress.levelOf(p, ID), 2);
  p = progress.proceed(progress.proceed(progress.proceed(p, ID), ID), ID);
  assert.equal(progress.levelOf(p, ID), 4);
});

test('back moves one level down and stops at 1', () => {
  let p = progress.proceed(progress.proceed(progress.emptyProgress(), ID), ID);
  p = progress.back(p, ID);
  assert.equal(progress.levelOf(p, ID), 2);
  p = progress.back(progress.back(progress.back(p, ID), ID), ID);
  assert.equal(progress.levelOf(p, ID), 1);
});

test('proceed and back only touch the one drill and do not change the input', () => {
  const start = progress.proceed(progress.emptyProgress(), 'other');
  const next = progress.proceed(start, ID);
  assert.equal(progress.levelOf(start, ID), 1, 'input not changed');
  assert.equal(progress.levelOf(next, 'other'), 2);
  assert.equal(progress.levelOf(next, ID), 2);
});

test('recording attempts never changes the level, clean or wrong, however many', () => {
  let p = progress.proceed(progress.emptyProgress(), ID); // level 2
  for (let n = 0; n < 20; n++) p = progress.recordAttempt(p, ID, { clean: true, wrongLines: 0, at: `2026-12-17T10:00:${String(n).padStart(2, '0')}Z` });
  assert.equal(progress.levelOf(p, ID), 2, 'twenty clean attempts do not move it up');
  for (let n = 0; n < 20; n++) p = progress.recordAttempt(p, ID, { clean: false, wrongLines: 5, at: '2026-12-17T11:00:00Z' });
  assert.equal(progress.levelOf(p, ID), 2, 'twenty wrong attempts do not move it down');
});

test('recordAttempt stores the level it was made at, clean or not and the wrong line count', () => {
  const p = progress.recordAttempt(progress.proceed(progress.emptyProgress(), ID), ID, { clean: false, wrongLines: 3, at: '2026-12-17T09:30:00.000Z' });
  assert.deepEqual(progress.entryOf(p, ID).attempts, [{ at: '2026-12-17T09:30:00.000Z', level: 2, clean: false, wrongLines: 3 }]);
});

test('recordAttempt keeps the latest attempts only', () => {
  let p = progress.emptyProgress();
  for (let n = 0; n < progress.MAX_HISTORY + 5; n++) p = progress.recordAttempt(p, ID, { clean: n % 2 === 0, wrongLines: n % 2, at: String(n) });
  const attempts = progress.entryOf(p, ID).attempts;
  assert.equal(attempts.length, progress.MAX_HISTORY);
  assert.equal(attempts.at(-1).at, String(progress.MAX_HISTORY + 4));
});

test('resetDrills forgets the level and history of the given drills only', () => {
  let p = progress.proceed(progress.emptyProgress(), ID);
  p = progress.recordAttempt(p, ID, { clean: true, wrongLines: 0, at: 'x' });
  p = progress.proceed(p, 'keep-me');
  const reset = progress.resetDrills(p, [ID, 'never-tried']);
  assert.deepEqual(progress.entryOf(reset, ID), { level: 1, attempts: [] });
  assert.equal(progress.levelOf(reset, 'keep-me'), 2);
  assert.equal(progress.levelOf(p, ID), 2, 'input not changed');
});

test('normalizeProgress repairs whatever was read from disk', () => {
  assert.deepEqual(progress.normalizeProgress(null), progress.emptyProgress());
  assert.deepEqual(progress.normalizeProgress('junk'), progress.emptyProgress());
  const p = progress.normalizeProgress({
    drills: {
      a: { level: 9, attempts: [{ at: 't', level: 2, clean: true, wrongLines: 0 }, 'bad'] },
      b: { level: 0 },
      c: 'bad',
      d: { level: 3, attempts: 'bad' },
    },
  });
  assert.deepEqual(p.drills.a, { level: 4, attempts: [{ at: 't', level: 2, clean: true, wrongLines: 0 }] });
  assert.deepEqual(p.drills.b, { level: 1, attempts: [] });
  assert.equal(p.drills.c, undefined);
  assert.deepEqual(p.drills.d, { level: 3, attempts: [] });
});
