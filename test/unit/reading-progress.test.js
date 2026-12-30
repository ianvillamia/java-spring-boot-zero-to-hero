// Reading progress: marking lessons read and counting them per part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { progressOf, setRead } from '../../src/core/course/reading-progress.js';

const catalog = {
  start: [{ path: 'README.md' }],
  parts: [
    { id: '01-a', lessons: [{ path: '01-a/01-x.md' }, { path: '01-a/02-y.md' }, { path: '01-a/03-z.md' }] },
    { id: '02-b', lessons: [{ path: '02-b/01-x.md' }] },
    { id: '03-empty', lessons: [] },
  ],
};

test('progressOf counts read lessons per part and overall', () => {
  const p = progressOf(catalog, ['01-a/01-x.md', '02-b/01-x.md']);
  assert.deepEqual(p.parts['01-a'], { read: 1, total: 3, percent: 33 });
  assert.deepEqual(p.parts['02-b'], { read: 1, total: 1, percent: 100 });
  assert.deepEqual(p.parts['03-empty'], { read: 0, total: 0, percent: 0 });
  assert.deepEqual(p.overall, { read: 2, total: 4, percent: 50 });
});

test('progressOf ignores start pages, unknown paths and a missing list', () => {
  assert.equal(progressOf(catalog, ['README.md', 'gone/01.md']).overall.read, 0);
  assert.equal(progressOf(catalog, undefined).overall.percent, 0);
});

test('setRead adds and removes a lesson and returns a sorted copy', () => {
  const start = ['b.md'];
  const added = setRead(start, 'a.md', true);
  assert.deepEqual(added, ['a.md', 'b.md']);
  assert.deepEqual(start, ['b.md'], 'the input list is not changed');
  assert.deepEqual(setRead(added, 'a.md', true), ['a.md', 'b.md'], 'no duplicates');
  assert.deepEqual(setRead(added, 'b.md', false), ['a.md']);
  assert.deepEqual(setRead(undefined, 'a.md', true), ['a.md']);
});
