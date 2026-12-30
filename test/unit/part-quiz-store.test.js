// Part Quiz persistence: results/part-quizzes.json (written like drills.json: temp file, then
// rename) and the part-quizzes/ folder, read fresh on every call.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPartQuizStore } from '../../src/infrastructure/part-quiz-store.js';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { emptyProgress, recordAttempt, quizStatus } from '../../src/core/part-quiz/progress.js';
import { resolvePaths } from '../../src/infrastructure/config.js';
import { realResults, makeTemp, rmTemp } from './_helpers.js';

const temp = makeTemp('part-quiz-store');
test.after(() => rmTemp(temp));

const run = { runId: 'r1', at: '2026-12-17T10:00:00.000Z', mode: 'full', correct: 9, total: 10, percent: 90, passed: true, missed: ['bean'], entries: [] };

test('config puts the quizzes in part-quizzes/ and their progress next to drills.json', () => {
  const paths = resolvePaths({ rootDir: '/p', env: {} });
  assert.equal(paths.partQuizzesDir, path.join('/p', 'part-quizzes'));
  assert.equal(paths.partQuizProgressFile, path.join('/p', 'results', 'part-quizzes.json'));
  const moved = resolvePaths({ rootDir: '/p', env: { JCLAUDE_RESULTS_DIR: '/tmp/r' } });
  assert.equal(moved.partQuizProgressFile, path.join('/tmp/r', 'part-quizzes.json'));
});

test('the store in a test never points at the real results folder', () => {
  const store = createPartQuizStore({ file: path.join(temp, 'results', 'part-quizzes.json') });
  assert.ok(!store.file.startsWith(realResults + path.sep));
});

test('no file yet reads as empty progress', () => {
  assert.deepEqual(createPartQuizStore({ file: path.join(temp, 'missing', 'part-quizzes.json') }).read(), emptyProgress());
});

test('progress written is read back the same by a new store (a restart), best score included', () => {
  const file = path.join(temp, 'roundtrip', 'part-quizzes.json');
  const progress = recordAttempt(emptyProgress(), '02-spring-core', run);
  assert.equal(createPartQuizStore({ file }).write(progress), true);
  const reread = createPartQuizStore({ file }).read();
  assert.deepEqual(reread, progress);
  assert.equal(quizStatus(reread, '02-spring-core').best, 90);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.app, 'J-Claude');
  assert.equal(saved.kind, 'part-quizzes');
  assert.ok(!fs.readdirSync(path.dirname(file)).some((name) => name.endsWith('.tmp')), 'no temp file left behind');
});

test('a damaged file reads as empty progress instead of crashing', () => {
  const file = path.join(temp, 'damaged', 'part-quizzes.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{ not json');
  assert.deepEqual(createPartQuizStore({ file }).read(), emptyProgress());
});

test('write reports false when the file cannot be written', () => {
  const blocker = path.join(temp, 'blocker');
  fs.writeFileSync(blocker, 'a file where a folder should be');
  assert.equal(createPartQuizStore({ file: path.join(blocker, 'part-quizzes.json') }).write(emptyProgress()), false);
});

test('the repository reads part-quizzes/ fresh on every call, skipping hidden and non-markdown files', () => {
  const dir = path.join(temp, 'part-quizzes');
  fs.mkdirSync(dir, { recursive: true });
  const repo = createPartQuizRepository({ partQuizzesDir: dir });
  assert.deepEqual(repo.catalog().parts, []);
  const item = '## container\n\n- type: identification\n- lesson: 2.1\n- clue: The main container.\n- answer: ApplicationContext\n- explanation: It holds every bean.\n';
  fs.writeFileSync(path.join(dir, '02-spring-core.md'), item);
  fs.writeFileSync(path.join(dir, '.03-fundamentals.md'), item.replace('2.1', '3.1'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# How to write a quiz');
  assert.deepEqual(repo.catalog().parts.map((p) => p.id), ['02-spring-core'], 'a new file shows up without a restart');
  fs.writeFileSync(path.join(dir, '02-spring-core.md'), item.replace('ApplicationContext', 'BeanFactory'));
  assert.equal(repo.catalog().parts[0].items[0].answer, 'BeanFactory', 'an edit shows up without a restart');
});

test('a missing part-quizzes/ folder is an empty catalog, not a crash', () => {
  assert.deepEqual(createPartQuizRepository({ partQuizzesDir: path.join(temp, 'nope') }).catalog(), { parts: [], problems: [] });
});
