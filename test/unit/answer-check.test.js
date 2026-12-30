// Answer checking for Code practice (local only, no AI) and the highlighter that draws the slots.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as check from '../../src/core/code/answer-check.js';
import * as highlighter from '../../src/infrastructure/highlighter.js';

const transactional = { answer: '@Transactional', accepted: [] };

test('normalizeAnswer trims and collapses whitespace', () => {
  assert.equal(check.normalizeAnswer('   private   final  '), 'private final');
  assert.equal(check.normalizeAnswer('\tthis.clock =\n clock '), 'this.clock=clock');
});

test('normalizeAnswer ignores spaces around punctuation', () => {
  assert.equal(
    check.normalizeAnswer('@Transactional( readOnly=true )'),
    check.normalizeAnswer('@Transactional(readOnly = true)')
  );
});

test('normalizeAnswer drops a trailing semicolon', () => {
  assert.equal(check.normalizeAnswer('lock.unlock();'), check.normalizeAnswer('lock.unlock()'));
  assert.equal(check.normalizeAnswer('lock.unlock() ;  '), 'lock.unlock()');
});

test('normalizeAnswer handles null and numbers', () => {
  assert.equal(check.normalizeAnswer(null), '');
  assert.equal(check.normalizeAnswer(undefined), '');
  assert.equal(check.normalizeAnswer(42), '42');
});

test('isAccepted matches the answer exactly after normalizing', () => {
  assert.equal(check.isAccepted('@Transactional', transactional), true);
  assert.equal(check.isAccepted('  @Transactional  ', transactional), true);
});

test('isAccepted is case sensitive, like Java', () => {
  assert.equal(check.isAccepted('@transactional', transactional), false);
});

test('isAccepted accepts any listed alternative', () => {
  const blank = { answer: 'isEqualByComparingTo', accepted: ['isEqualByComparingTo("150.00")'] };
  assert.equal(check.isAccepted('isEqualByComparingTo("150.00")', blank), true);
  assert.equal(check.isAccepted('isEqualTo', blank), false);
});

test('isAccepted ignores a trailing semicolon on either side', () => {
  const blank = { answer: 'return http.build();', accepted: [] };
  assert.equal(check.isAccepted('return http.build()', blank), true);
});

test('isAccepted never accepts an empty answer', () => {
  assert.equal(check.isAccepted('', transactional), false);
  assert.equal(check.isAccepted('   ', transactional), false);
  assert.equal(check.isAccepted(';', { answer: ';', accepted: [] }), false);
});

test('blankNumbers lists the markers in the order they appear', () => {
  assert.deepEqual(check.blankNumbers('[[2]] a [[1]] b [[3]]'), [2, 1, 3]);
  assert.deepEqual(check.blankNumbers('no blanks here'), []);
});

test('fillCode puts a value into each blank marker', () => {
  const code = '[[1]]\npublic class TransferService {\n    private [[2]] Clock clock;\n}';
  assert.equal(check.fillCode(code, ['@Service', 'final']), '@Service\npublic class TransferService {\n    private final Clock clock;\n}');
});

test('fillCode leaves a missing value empty', () => {
  assert.equal(check.fillCode('a [[1]] b [[2]]', ['x']), 'a x b ');
});

test('fillCode does not treat $ in a value as a pattern', () => {
  assert.equal(check.fillCode('password: [[1]]', ['${DB_PASSWORD}']), 'password: ${DB_PASSWORD}');
});

test('checkSnippet marks every blank right or wrong', () => {
  const snippet = {
    code: '[[1]]\npublic TransferResponse transfer(TransferRequest request) {\n    from.[[2]](request.amount());\n}',
    blanks: [
      { answer: '@Transactional', accepted: [] },
      { answer: 'withdraw', accepted: [] },
    ],
  };
  const result = check.checkSnippet(snippet, ['@Transactional', 'deposit']);
  assert.deepEqual(
    result.blanks.map((b) => ({ number: b.number, typed: b.typed, correct: b.correct, answer: b.answer })),
    [
      { number: 1, typed: '@Transactional', correct: true, answer: '@Transactional' },
      { number: 2, typed: 'deposit', correct: false, answer: 'withdraw' },
    ]
  );
  assert.equal(result.right, 1);
  assert.equal(result.total, 2);
});

test('checkSnippet treats missing answers as blank and wrong', () => {
  const snippet = { code: '[[1]]', blanks: [{ answer: '@Service', accepted: [] }] };
  const result = check.checkSnippet(snippet, undefined);
  assert.equal(result.blanks[0].typed, '');
  assert.equal(result.blanks[0].correct, false);
});

test('tally counts overridden blanks as right and keeps the flag', () => {
  const blanks = [
    { correct: true, overridden: false },
    { correct: false, overridden: true },
    { correct: false, overridden: false },
  ];
  assert.deepEqual(check.tally(blanks), { right: 2, total: 3, overridden: 1 });
});

test('scorePercent rounds right / total to a whole percent', () => {
  assert.equal(check.scorePercent(2, 3), 67);
  assert.equal(check.scorePercent(0, 0), null);
  assert.equal(check.scorePercent(5, 5), 100);
});

test('slotHtml highlights the code and leaves one empty slot per blank', () => {
  const html = highlighter.slotHtml('@Service\npublic class A {\n    private [[1]] Clock clock;\n    [[2]]\n}', 'java');
  assert.match(html, /hljs-keyword/);
  assert.equal((html.match(/<span class="blank-slot" data-blank="1"><\/span>/g) || []).length, 1);
  assert.equal((html.match(/<span class="blank-slot" data-blank="2"><\/span>/g) || []).length, 1);
  assert.doesNotMatch(html, /\[\[/);
});

test('slotHtml escapes HTML in the code', () => {
  const html = highlighter.slotHtml('List<Account> accounts = [[1]];', 'java');
  assert.match(html, /&lt;/);
  assert.doesNotMatch(html, /<Account>/);
});

test('slotHtml works for annotations, YAML and SQL', () => {
  for (const [code, lang] of [
    ['@[[1]](readOnly = true)', 'java'],
    ['spring:\n  threads:\n    virtual:\n      [[1]]: true', 'yaml'],
    ['ALTER TABLE accounts ADD COLUMN [[1]] BIGINT NOT NULL DEFAULT 0;', 'sql'],
    ['bank.currency=[[1]]', 'properties'],
  ]) {
    assert.match(highlighter.slotHtml(code, lang), /data-blank="1"/, `${lang}: ${code}`);
  }
});

test('highlight returns highlighted, escaped code', () => {
  const html = highlighter.highlight('if (a < b) return;', 'java');
  assert.match(html, /&lt;/);
  assert.match(html, /hljs-keyword/);
});
