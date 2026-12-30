// An identification session: picking the items (parts, size), the clue version
// (v1, v2 or a random mix), and the run the window keeps while the learner types.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIdentificationCatalog } from '../../src/core/identification/catalog.js';
import * as S from '../../src/core/identification/session.js';

const item = (id, lesson, answer) => `
## ${id}

- lesson: ${lesson}
- answer: \`${answer}\`
- v1: Definition clue ${id}.
- v2: Scenario clue ${id}.
- explanation: Why ${id} matters.
`;

const ids = (prefix, part, n) => Array.from({ length: n }, (_, k) => item(`${prefix}-${k + 1}`, `${part}.1`, `Term${prefix}${k + 1}`)).join('');
const catalog = buildIdentificationCatalog([
  { path: '02-spring-core.md', text: ids('core', 2, 15) },
  { path: '05-data.md', text: ids('data', 5, 12) },
]);

// A small seeded random number generator, so picks are the same on every run.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test('the versions and sizes on offer', () => {
  assert.deepEqual(S.VERSIONS, ['v1', 'v2', 'mix']);
  assert.deepEqual(S.VERSION_NAMES, { v1: 'Version 1 (Definitions)', v2: 'Version 2 (Scenarios)', mix: 'Mix (random v1/v2)' });
  assert.deepEqual(S.SIZES, [10, 20, 'all']);
});

test('All parts, size 10: ten different items from every part', () => {
  const session = S.pickQuestions(catalog, { parts: 'all', version: 'v1', size: 10 }, { random: seeded(1) });
  assert.equal(session.questions.length, 10);
  assert.equal(new Set(session.questions.map((q) => q.id)).size, 10);
  assert.deepEqual(session.questions.map((q) => q.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual([session.parts, session.version, session.size], ['all', 'v1', 10]);
});

test('size "all" takes every item in the chosen parts, shuffled', () => {
  const session = S.pickQuestions(catalog, { parts: 'all', version: 'v1', size: 'all' }, { random: seeded(2) });
  assert.equal(session.questions.length, 27);
  const inFileOrder = [...ids('core', 2, 15).matchAll(/## (\S+)/g), ...ids('data', 5, 12).matchAll(/## (\S+)/g)].map((m) => m[1]);
  assert.notDeepEqual(session.questions.map((q) => q.id), inFileOrder, 'not shuffled');
  assert.deepEqual(session.questions.map((q) => q.id).sort(), [...inFileOrder].sort());
});

test('one part: only its items; a size bigger than the part takes the whole part', () => {
  const session = S.pickQuestions(catalog, { parts: '05-data', version: 'v1', size: 20 }, { random: seeded(3) });
  assert.equal(session.questions.length, 12);
  assert.ok(session.questions.every((q) => q.part === '05-data'));
  assert.deepEqual(session.parts, ['05-data']);
  assert.ok(session.questions.every((q) => q.partTitle === '5 · Data'));
});

test('a list of parts works too', () => {
  const session = S.pickQuestions(catalog, { parts: ['02-spring-core', '05-data'], version: 'v1', size: 'all' }, { random: seeded(4) });
  assert.equal(session.questions.length, 27);
});

test('Version 1 shows every definition clue, Version 2 every scenario clue', () => {
  const v1 = S.pickQuestions(catalog, { parts: 'all', version: 'v1', size: 'all' }, { random: seeded(5) });
  assert.ok(v1.questions.every((q) => q.clueVersion === 'v1' && q.clue === `Definition clue ${q.id}.`));
  const v2 = S.pickQuestions(catalog, { parts: 'all', version: 'v2', size: 'all' }, { random: seeded(5) });
  assert.ok(v2.questions.every((q) => q.clueVersion === 'v2' && q.clue === `Scenario clue ${q.id}.`));
});

test('Mix picks v1 or v2 at random for each item', () => {
  const mix = S.pickQuestions(catalog, { parts: 'all', version: 'mix', size: 'all' }, { random: seeded(6) });
  const versions = mix.questions.map((q) => q.clueVersion);
  assert.ok(versions.includes('v1') && versions.includes('v2'), versions.join(','));
  for (const q of mix.questions) assert.equal(q.clue, `${q.clueVersion === 'v1' ? 'Definition' : 'Scenario'} clue ${q.id}.`);
});

test('the same seed gives the same session', () => {
  const a = S.pickQuestions(catalog, { parts: 'all', version: 'mix', size: 10 }, { random: seeded(7) });
  const b = S.pickQuestions(catalog, { parts: 'all', version: 'mix', size: 10 }, { random: seeded(7) });
  assert.deepEqual(a, b);
});

test('questions never carry the answer, the aliases or the explanation', () => {
  const session = S.pickQuestions(catalog, { parts: 'all', version: 'mix', size: 'all' }, { random: seeded(8) });
  for (const q of session.questions) {
    assert.deepEqual(Object.keys(q).sort(), ['clue', 'clueVersion', 'id', 'lesson', 'number', 'part', 'partTitle']);
  }
  assert.ok(!JSON.stringify(session).includes('Termcore'));
});

test('bad options give null: unknown version, size, part, or no items', () => {
  const random = seeded(9);
  assert.equal(S.pickQuestions(catalog, { parts: 'all', version: 'v3', size: 10 }, { random }), null);
  assert.equal(S.pickQuestions(catalog, { parts: 'all', version: 'v1', size: 7 }, { random }), null);
  assert.equal(S.pickQuestions(catalog, { parts: '09-testing', version: 'v1', size: 10 }, { random }), null);
  assert.equal(S.pickQuestions(catalog, { parts: [], version: 'v1', size: 10 }, { random }), null);
  assert.equal(S.pickQuestions(buildIdentificationCatalog([]), { parts: 'all', version: 'v1', size: 10 }, { random }), null);
  assert.equal(S.pickQuestions(catalog, null, { random }), null);
});

// ---------- the run in the window ----------

const started = () => S.newRun(S.pickQuestions(catalog, { parts: '05-data', version: 'v2', size: 10 }, { random: seeded(10) }), '2026-12-17T09:00:00.000Z');
const result = (q, correct, extra = {}) => ({ id: q.id, typed: correct ? 'right' : 'nope', correct, revealed: false, answer: `Answer ${q.id}`, aliases: [], explanation: `Why ${q.id}`, ...extra });

test('a new run has one empty entry per question and starts at the first', () => {
  const run = started();
  assert.equal(run.kind, 'identification');
  assert.equal(run.entries.length, 10);
  assert.equal(run.index, 0);
  assert.deepEqual(run.entries[0], { typed: '', hintUsed: false, hint: null, checked: false, correct: null, revealed: false, answer: null, aliases: [], explanation: null });
  assert.deepEqual(S.counts(run), { checked: 0, right: 0, total: 10 });
});

test('typing is kept until the item is checked, then locked', () => {
  const run = started();
  assert.equal(S.type(run, 0, 'abc'), true);
  assert.equal(run.entries[0].typed, 'abc');
  S.record(run, 0, result(run.questions[0], false));
  assert.equal(S.type(run, 0, 'changed'), false);
  assert.equal(run.entries[0].typed, 'nope', 'the checked text is what was checked');
});

test('record keeps the verdict, the canonical answer and the explanation', () => {
  const run = started();
  S.record(run, 0, result(run.questions[0], true));
  S.record(run, 1, result(run.questions[1], false, { revealed: true }));
  assert.deepEqual(S.counts(run), { checked: 2, right: 1, total: 10 });
  assert.equal(run.entries[0].answer, `Answer ${run.questions[0].id}`);
  assert.equal(run.entries[1].revealed, true);
  assert.equal(S.record(run, 0, result(run.questions[0], false)), false, 'a checked item cannot be checked again');
  assert.equal(run.entries[0].correct, true);
});

test('a hint is remembered on the entry', () => {
  const run = started();
  S.useHint(run, 2, { pattern: 'T____', length: 5 });
  assert.equal(run.entries[2].hintUsed, true);
  assert.deepEqual(run.entries[2].hint, { pattern: 'T____', length: 5 });
});

test('unchecked() lists the items still to check; buildAttempt needs them all checked', () => {
  const run = started();
  run.questions.slice(0, 9).forEach((q, n) => S.record(run, n, result(q, n % 2 === 0)));
  assert.deepEqual(S.unchecked(run), [9]);
  assert.throws(() => S.buildAttempt(run), /not checked/);
});

test('buildAttempt is the try saved to History, with every item, verdict and hint', () => {
  const run = started();
  S.useHint(run, 0, { pattern: 'T____', length: 5 });
  run.questions.forEach((q, n) => S.record(run, n, result(q, n < 7)));
  const attempt = S.buildAttempt(run, '2026-12-17T09:05:00.000Z');
  assert.equal(attempt.kind, 'identification');
  assert.equal(attempt.app, 'J-Claude');
  assert.equal(attempt.timestamp, '2026-12-17T09:05:00.000Z');
  assert.equal(attempt.startedAt, '2026-12-17T09:00:00.000Z');
  assert.deepEqual([attempt.parts, attempt.version, attempt.size], [['05-data'], 'v2', 10]);
  assert.equal(attempt.items.length, 10);
  const first = attempt.items[0];
  assert.deepEqual(Object.keys(first).sort(), ['answer', 'clue', 'clueVersion', 'correct', 'explanation', 'hintUsed', 'id', 'lesson', 'number', 'part', 'revealed', 'typed']);
  assert.equal(first.hintUsed, true);
  assert.equal(first.correct, true);
  assert.deepEqual(S.missedItems(attempt).map((i) => i.number), [8, 9, 10]);
});
