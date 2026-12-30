// Drill progress on disk: results/drills.json, written like the other result files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createDrillStore } from '../../src/infrastructure/drill-store.js';
import { emptyProgress, proceed, recordAttempt } from '../../src/core/drill/progress.js';
import { realResults, makeTemp, rmTemp } from './_helpers.js';

const temp = makeTemp('drill-store');
test.after(() => rmTemp(temp));

test('the store refuses to point at the real results folder in tests', () => {
  const store = createDrillStore({ file: path.join(temp, 'results', 'drills.json') });
  assert.ok(!path.resolve(store.file).startsWith(realResults + path.sep));
});

test('no file yet means empty progress', () => {
  const store = createDrillStore({ file: path.join(temp, 'missing', 'drills.json') });
  assert.deepEqual(store.read(), emptyProgress());
});

test('progress written is read back the same, by a new store too (a restart)', () => {
  const file = path.join(temp, 'roundtrip', 'drills.json');
  let progress = proceed(emptyProgress(), 'todo-01');
  progress = recordAttempt(progress, 'todo-01', { clean: false, wrongLines: 2, at: '2026-12-17T10:00:00.000Z' });
  assert.equal(createDrillStore({ file }).write(progress), true);
  assert.deepEqual(createDrillStore({ file }).read(), progress);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.app, 'J-Claude');
  assert.equal(saved.kind, 'drills');
  assert.equal(saved.drills['todo-01'].level, 2);
});

test('a damaged file reads as empty progress instead of crashing', () => {
  const file = path.join(temp, 'damaged', 'drills.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{ not json');
  assert.deepEqual(createDrillStore({ file }).read(), emptyProgress());
});

test('write reports false when the file cannot be written', () => {
  const blocker = path.join(temp, 'blocker');
  fs.writeFileSync(blocker, 'a file where a folder should be');
  assert.equal(createDrillStore({ file: path.join(blocker, 'drills.json') }).write(emptyProgress()), false);
});
