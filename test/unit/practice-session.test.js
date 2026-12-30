// Code practice session logic used by the renderer: typing, hints, reveal,
// "count mine as correct", and the try that gets saved. Local only, no AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../src/core/code/practice-session.js';
import * as check from '../../src/core/code/answer-check.js';

const snippets = [
  {
    id: 'code-easy-01',
    conceptId: 'code-easy-a',
    level: 'easy',
    number: 1,
    title: 'A',
    task: 'Fill in A',
    source: '02-spring-core/03-dependency-injection.md',
    language: 'java',
    code: 'private [[1]] Clock clock;\nthis.clock = [[2]];',
    blanks: [
      { answer: 'final', accepted: [], hint: 'set once' },
      { answer: 'clock', accepted: [], hint: 'the parameter' },
    ],
  },
  {
    id: 'code-easy-02',
    conceptId: 'code-easy-b',
    level: 'easy',
    number: 2,
    title: 'B',
    task: 'Fill in B',
    source: '02-spring-core/02-beans-component-bean-configuration.md',
    language: 'java',
    code: '[[1]]\npublic class AccountService { }',
    blanks: [{ answer: '@Service', accepted: [], hint: 'a stereotype' }],
  },
];

const fresh = () => S.newSession({ level: 'easy', mode: 'level', title: 'Easy', snippets }, '2026-12-16T01:00:00.000Z');

test('a new session has one empty entry per snippet', () => {
  const s = fresh();
  assert.equal(s.index, 0);
  assert.equal(s.startedAt, '2026-12-16T01:00:00.000Z');
  assert.deepEqual(s.entries.map((e) => e.typed), [['', ''], ['']]);
  assert.deepEqual(s.entries.map((e) => e.revealed), [false, false]);
  assert.deepEqual(S.counts(s), { filled: 0, blanks: 3, revealed: 0, snippets: 2 });
});

test('typing updates the entry and the filled count, until revealed', () => {
  const s = fresh();
  S.type(s, 0, 0, 'final');
  S.type(s, 0, 1, '   ');
  assert.equal(S.counts(s).filled, 1);
  S.reveal(s, 0, check.checkSnippet(snippets[0], s.entries[0].typed));
  assert.equal(S.type(s, 0, 0, 'static'), false);
  assert.equal(s.entries[0].typed[0], 'final');
});

test('a hint is recorded per blank', () => {
  const s = fresh();
  S.useHint(s, 0, 1);
  assert.deepEqual(s.entries[0].hintUsed, [false, true]);
});

test('reveal stores right and wrong per blank', () => {
  const s = fresh();
  S.type(s, 0, 0, 'final');
  S.type(s, 0, 1, 'clok');
  S.reveal(s, 0, check.checkSnippet(snippets[0], s.entries[0].typed));
  assert.equal(s.entries[0].revealed, true);
  assert.deepEqual(s.entries[0].correct, [true, false]);
  assert.equal(S.counts(s).revealed, 1);
});

test('count mine as correct works only on a revealed wrong blank, and can be undone', () => {
  const s = fresh();
  assert.equal(S.toggleOverride(s, 0, 1), false); // not revealed yet
  S.type(s, 0, 0, 'final');
  S.type(s, 0, 1, 'clok');
  S.reveal(s, 0, check.checkSnippet(snippets[0], s.entries[0].typed));
  assert.equal(S.toggleOverride(s, 0, 0), false); // already right
  assert.equal(S.toggleOverride(s, 0, 1), true);
  assert.deepEqual(s.entries[0].overridden, [false, true]);
  S.toggleOverride(s, 0, 1);
  assert.deepEqual(s.entries[0].overridden, [false, false]);
});

test('buildAttempt makes a code try in the format the store saves', () => {
  const s = fresh();
  S.type(s, 0, 0, 'final');
  S.type(s, 0, 1, 'clok');
  S.useHint(s, 0, 1);
  S.reveal(s, 0, check.checkSnippet(snippets[0], s.entries[0].typed));
  S.toggleOverride(s, 0, 1);
  S.type(s, 1, 0, '@Component');
  S.reveal(s, 1, check.checkSnippet(snippets[1], s.entries[1].typed));

  const a = S.buildAttempt(s, '2026-12-16T01:10:00.000Z');
  assert.equal(a.kind, 'code');
  assert.equal(a.level, 'easy');
  assert.equal(a.mode, 'level');
  assert.equal(a.timestamp, '2026-12-16T01:10:00.000Z');
  assert.equal(a.startedAt, '2026-12-16T01:00:00.000Z');
  assert.equal(a.snippets.length, 2);
  const [one, two] = a.snippets;
  assert.equal(one.id, 'code-easy-01');
  assert.equal(one.conceptId, 'code-easy-a');
  assert.equal(one.code, snippets[0].code);
  assert.deepEqual(
    one.blanks.map((b) => [b.number, b.typed, b.answer, b.correct, b.overridden, b.hintUsed]),
    [
      [1, 'final', 'final', true, false, false],
      [2, 'clok', 'clock', false, true, true],
    ]
  );
  assert.deepEqual(two.blanks.map((b) => [b.typed, b.correct, b.overridden]), [['@Component', false, false]]);
});

test('buildAttempt refuses a session with unrevealed snippets', () => {
  const s = fresh();
  assert.throws(() => S.buildAttempt(s, '2026-12-16T01:10:00.000Z'), /not revealed/);
});

test('missedIds lists snippets with a blank that is neither right nor overridden', () => {
  const attempt = {
    snippets: [
      { id: 'a', blanks: [{ correct: true }, { correct: false, overridden: true }] },
      { id: 'b', blanks: [{ correct: false, overridden: false }] },
      { id: 'c', blanks: [{ correct: true }] },
    ],
  };
  assert.deepEqual(S.missedIds(attempt), ['b']);
});

test('restore accepts a saved draft and rejects broken ones', () => {
  const s = fresh();
  S.type(s, 1, 0, '@Serv');
  const draft = JSON.parse(JSON.stringify(s));
  const back = S.restore(draft);
  assert.equal(back.entries[1].typed[0], '@Serv');
  assert.equal(S.restore(null), null);
  assert.equal(S.restore({ snippets: [] }), null);
  assert.equal(S.restore({ snippets, entries: [] }), null);
});

test('inputWidth fits the expected answer, within limits', () => {
  assert.equal(S.inputWidth('get'), 6);
  assert.equal(S.inputWidth('@Transactional'), 16);
  assert.equal(S.inputWidth('x'.repeat(80)), 44);
});
