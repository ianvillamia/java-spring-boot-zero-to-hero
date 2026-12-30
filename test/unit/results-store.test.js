import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createResultsStore } from '../../src/infrastructure/results-store.js';
import { resolvePaths } from '../../src/infrastructure/config.js';
import { realResults, makeTemp, rmTemp } from './_helpers.js';

const tempRoot = makeTemp('store');
const resultsDir = path.join(tempRoot, 'results');
const store = createResultsStore({ resultsDir });

// Safety net: never let these tests write into the real results folder.
if (path.resolve(store.dir) !== resultsDir || path.resolve(store.dir) === realResults) {
  throw new Error(`store is not using the temp folder (got ${store.dir}); refusing to run`);
}

test.after(() => rmTemp(tempRoot));

function emptyResults() {
  fs.rmSync(resultsDir, { recursive: true, force: true });
}

function quizAttempt(timestamp, overrides = {}) {
  return {
    app: 'J-Claude',
    timestamp,
    level: 'easy',
    version: 'v1',
    chosenAs: 'v1',
    mode: 'level',
    graderModel: { key: 'grok', id: 'x', label: 'Grok 4.6' },
    totalScore: 60,
    complete: true,
    questionCount: 2,
    gradedCount: 2,
    questions: [
      { id: 'easy-v1-q01', conceptId: 'easy-why-spring', version: 'v1', level: 'easy', score: 90, verdict: 'correct' },
      { id: 'easy-v1-q02', conceptId: 'easy-spring-vs-boot', version: 'v1', level: 'easy', score: 30, verdict: 'wrong' },
    ],
    ...overrides,
  };
}

function blank(number, typed, answer, correct, extra = {}) {
  return { number, typed, answer, accepted: [], correct, overridden: false, hintUsed: false, ...extra };
}

function codeAttempt(timestamp, overrides = {}) {
  return {
    app: 'J-Claude',
    kind: 'code',
    timestamp,
    level: 'easy',
    mode: 'level',
    snippets: [
      {
        number: 1,
        id: 'code-easy-01',
        conceptId: 'code-constructor-injection',
        level: 'easy',
        title: 'Constructor injection',
        source: '02-spring-core/03-dependency-injection.md',
        language: 'java',
        code: 'private [[1]] Clock clock;\nthis.clock = [[2]];',
        blanks: [blank(1, 'final', 'final', true), blank(2, 'clok', 'clock', false, { hintUsed: true })],
      },
      {
        number: 2,
        id: 'code-easy-02',
        conceptId: 'code-service-annotation',
        level: 'easy',
        title: 'Service annotation',
        source: '02-spring-core/02-beans-component-bean-configuration.md',
        language: 'java',
        code: '[[1]]\npublic class AccountService { }',
        blanks: [blank(1, '@Component', '@Service', false, { overridden: true })],
      },
    ],
    ...overrides,
  };
}

test('results folder comes from JCLAUDE_RESULTS_DIR', () => {
  assert.equal(resolvePaths({ env: { JCLAUDE_RESULTS_DIR: resultsDir } }).resultsDir, resultsDir);
  assert.equal(store.dir, resultsDir);
  assert.notEqual(store.dir, realResults);
  assert.equal(store.summaryFile, path.join(resultsDir, 'summary.json'));
});

test('a code try is saved as results/<day>/<HHmmss>-code-<level>.json', () => {
  emptyResults();
  const timestamp = new Date(2026, 11, 15, 9, 5, 7).toISOString();
  const file = store.save(codeAttempt(timestamp));
  assert.equal(file, path.join(resultsDir, '2026-12-15', '090507-code-easy.json'));
  assert.ok(fs.existsSync(file));
});

test('saving a code try fills in per-snippet and total scores', () => {
  emptyResults();
  const file = store.save(codeAttempt(new Date(2026, 11, 15, 9, 0, 0).toISOString()));
  const saved = store.read(file);
  const [first, second] = saved.snippets;
  assert.deepEqual([first.right, first.total, first.allRight, first.hintUsed, first.overridden], [1, 2, false, true, false]);
  assert.deepEqual([second.right, second.total, second.allRight, second.hintUsed, second.overridden], [1, 1, true, false, true]);
  assert.equal(second.blanks[0].countedCorrect, true);
  assert.deepEqual(saved.totals, { right: 2, total: 3, score: 67, overridden: 1, snippetsAllRight: 1 });
  assert.equal(saved.snippetCount, 2);
});

test('a retry of missed snippets gets its own file name', () => {
  emptyResults();
  const timestamp = new Date(2026, 11, 15, 10, 0, 0).toISOString();
  const retry = store.save(codeAttempt(timestamp, { mode: 'retry' }));
  const mistakes = store.save(codeAttempt(timestamp, { mode: 'mistakes', level: 'mistakes' }));
  assert.equal(path.basename(retry), '100000-code-easy-retry.json');
  assert.equal(path.basename(mistakes), '100000-code-mistakes.json');
});

test('two tries in the same second never overwrite each other', () => {
  emptyResults();
  const timestamp = new Date(2026, 11, 15, 11, 0, 0).toISOString();
  const a = store.save(codeAttempt(timestamp));
  const b = store.save(codeAttempt(timestamp));
  assert.notEqual(a, b);
  assert.ok(fs.existsSync(a) && fs.existsSync(b));
});

test('saving never changes an existing result file', () => {
  emptyResults();
  const timestamp = new Date(2026, 11, 15, 12, 0, 0).toISOString();
  const quizFile = store.save(quizAttempt(timestamp));
  const before = fs.readFileSync(quizFile, 'utf8');
  store.save(codeAttempt(timestamp));
  store.save(quizAttempt(new Date(2026, 11, 15, 12, 0, 1).toISOString()));
  assert.equal(fs.readFileSync(quizFile, 'utf8'), before);
});

test('history lists quiz and code tries together, newest first', () => {
  emptyResults();
  store.save(quizAttempt(new Date(2026, 11, 14, 9, 0, 0).toISOString()));
  store.save(codeAttempt(new Date(2026, 11, 15, 9, 0, 0).toISOString()));
  store.save(quizAttempt(new Date(2026, 11, 16, 9, 0, 0).toISOString()));
  const items = store.history();
  assert.deepEqual(items.map((i) => i.kind), ['quiz', 'code', 'quiz']);
  const code = items[1];
  assert.equal(code.level, 'easy');
  assert.equal(code.mode, 'level');
  assert.deepEqual([code.right, code.total, code.score, code.snippetCount], [2, 3, 67, 2]);
});

test('quiz mistakes ignore code tries', () => {
  emptyResults();
  store.save(quizAttempt(new Date(2026, 11, 14, 9, 0, 0).toISOString()));
  store.save(codeAttempt(new Date(2026, 11, 15, 9, 0, 0).toISOString()));
  const mistakes = store.quizMistakes();
  assert.deepEqual(mistakes.map((m) => m.id), ['easy-v1-q02']);
});

test('code mistakes list snippets with a wrong blank that was not overridden', () => {
  emptyResults();
  const file = store.save(codeAttempt(new Date(2026, 11, 15, 9, 0, 0).toISOString()));
  const mistakes = store.codeMistakes();
  assert.equal(mistakes.length, 1);
  assert.equal(mistakes[0].id, 'code-easy-01');
  assert.equal(mistakes[0].attemptFile, file);
  assert.deepEqual([mistakes[0].right, mistakes[0].total], [1, 2]);
});

test('code mistakes are newest first', () => {
  emptyResults();
  store.save(codeAttempt(new Date(2026, 11, 14, 9, 0, 0).toISOString()));
  store.save(codeAttempt(new Date(2026, 11, 15, 9, 0, 0).toISOString(), { mode: 'retry' }));
  const mistakes = store.codeMistakes();
  assert.equal(mistakes.length, 2);
  assert.ok(mistakes[0].attemptTimestamp > mistakes[1].attemptTimestamp);
});

test('summary.json gets a separate codePractice section', () => {
  emptyResults();
  store.save(quizAttempt(new Date(2026, 11, 14, 9, 0, 0).toISOString()));
  store.save(codeAttempt(new Date(2026, 11, 15, 9, 0, 0).toISOString()));
  const perfect = codeAttempt(new Date(2026, 11, 15, 10, 0, 0).toISOString());
  perfect.snippets[0].blanks[1] = blank(2, 'clock', 'clock', true);
  store.save(perfect);
  store.save(codeAttempt(new Date(2026, 11, 15, 11, 0, 0).toISOString(), { mode: 'retry' }));

  const summary = JSON.parse(fs.readFileSync(store.summaryFile, 'utf8'));
  // the quiz part is unchanged
  assert.equal(summary.levels.easy.attempts, 1);
  assert.equal(summary.totalAttempts, 1);
  assert.ok(summary.concepts['easy-why-spring']);
  assert.equal(summary.concepts['code-constructor-injection'], undefined);

  const cp = summary.codePractice;
  assert.equal(cp.totalAttempts, 3);
  assert.deepEqual(cp.levels.easy, {
    attempts: 2,
    bestScore: 100,
    lastScore: 100,
    lastRight: 3,
    lastTotal: 3,
    lastAt: perfect.timestamp,
  });
  assert.equal(cp.levels.medium.attempts, 0);
  assert.equal(cp.levels.medium.bestScore, null);

  const concept = cp.concepts['code-constructor-injection'];
  assert.equal(concept.snippetId, 'code-easy-01');
  assert.equal(concept.attempts, 3);
  assert.equal(concept.timesAllRight, 1);
  assert.equal(concept.lastAllRight, false);
  assert.equal(concept.tries.length, 3);
  assert.deepEqual(Object.keys(concept.tries[0]).sort(), ['file', 'hintUsed', 'mode', 'overridden', 'right', 'timestamp', 'total'].sort());
  assert.ok(Array.isArray(cp.weakestSnippets));
  assert.equal(cp.weakestSnippets[0].conceptId, 'code-constructor-injection');
});

test('readAttempt refuses files outside the results folder', () => {
  emptyResults();
  const outside = path.join(tempRoot, 'elsewhere.json');
  fs.writeFileSync(outside, '{}');
  assert.equal(store.read(outside), null);
  assert.equal(store.read(store.summaryFile), null);
});

test('drill progress lives next to the results, and drills/ in the project folder', () => {
  const paths = resolvePaths({ rootDir: '/tmp/jc-project', env: { JCLAUDE_RESULTS_DIR: resultsDir } });
  assert.equal(paths.drillsDir, path.join('/tmp/jc-project', 'drills'));
  assert.equal(paths.drillProgressFile, path.join(resultsDir, 'drills.json'));
});

test('the results history ignores drills.json', () => {
  emptyResults();
  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'drills.json'), JSON.stringify({ app: 'J-Claude', kind: 'drills', drills: {} }));
  assert.deepEqual(store.all(), []);
  assert.deepEqual(store.history(), []);
});
