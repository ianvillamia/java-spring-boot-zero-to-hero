// The drill checker: compares typed code with the answer, ignoring indentation,
// trailing spaces and blank lines; builds the side-by-side rows; live marks and the
// ghost answer behind the typing area (levels 1 to 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLines, checkAttempt, charDiff, liveMarks, ghostParts } from '../../src/core/drill/checker.js';
import { answerToType } from '../../src/core/drill/imports.js';

const ANSWER = `@Service
public class TodoService {

    private final TodoRepository todoRepository;

    public TodoService(TodoRepository todoRepository) {
        this.todoRepository = todoRepository;
    }
}`;

test('normalizeLines drops indentation, trailing spaces and blank lines', () => {
  assert.deepEqual(normalizeLines('  a  \n\n\tb\t\r\n   \nc'), ['a', 'b', 'c']);
  assert.deepEqual(normalizeLines(''), []);
  assert.deepEqual(normalizeLines(null), []);
});

test('normalizeLines keeps spaces inside a line', () => {
  assert.deepEqual(normalizeLines('  int  x = 1;  '), ['int  x = 1;']);
});

test('an exact copy is clean', () => {
  const result = checkAttempt(ANSWER, ANSWER);
  assert.equal(result.clean, true);
  assert.equal(result.wrongLines, 0);
  assert.ok(result.rows.every((r) => r.kind === 'same'));
  assert.equal(result.rows.length, 7);
});

test('different indentation, trailing spaces and blank lines are still clean', () => {
  const typed = ANSWER.split('\n')
    .map((l) => l.trim() + '   ')
    .filter((l) => l.trim())
    .join('\n\n\n');
  const result = checkAttempt('\t' + typed.replace(/\n/g, '\r\n'), ANSWER);
  assert.equal(result.clean, true);
  assert.equal(result.wrongLines, 0);
});

test('one changed line counts as one wrong line, paired side by side', () => {
  const typed = ANSWER.replace('private final TodoRepository', 'private TodoRepository');
  const result = checkAttempt(typed, ANSWER);
  assert.equal(result.clean, false);
  assert.equal(result.wrongLines, 1);
  const changed = result.rows.filter((r) => r.kind !== 'same');
  assert.deepEqual(changed.map((r) => [r.kind, r.yours, r.answer]), [['changed', 'private TodoRepository todoRepository;', 'private final TodoRepository todoRepository;']]);
});

test('a missing line and an extra line are both wrong, in order', () => {
  const typed = ANSWER.replace('@Service\n', '').replace('    }\n}', '    }\n    // extra\n}');
  const result = checkAttempt(typed, ANSWER);
  assert.equal(result.wrongLines, 2);
  const kinds = result.rows.map((r) => r.kind);
  assert.deepEqual(kinds, ['missing', 'same', 'same', 'same', 'same', 'same', 'extra', 'same']);
  assert.equal(result.rows[0].yours, null);
  assert.equal(result.rows[0].answer, '@Service');
  assert.equal(result.rows[6].yours, '// extra');
  assert.equal(result.rows[6].answer, null);
});

test('an empty attempt has every answer line missing', () => {
  const result = checkAttempt('   \n\n', ANSWER);
  assert.equal(result.clean, false);
  assert.equal(result.wrongLines, 7);
  assert.ok(result.rows.every((r) => r.kind === 'missing'));
});

test('case matters, like Java', () => {
  assert.equal(checkAttempt('@service', '@Service').clean, false);
});

test('swapped lines are found as wrong, not silently accepted', () => {
  const result = checkAttempt('b\na', 'a\nb');
  assert.equal(result.clean, false);
  assert.equal(result.wrongLines, 2);
});

test('changed rows carry a character diff for both sides', () => {
  const result = checkAttempt('private TodoRepository repo;', 'private final TodoRepository repo;');
  const [row] = result.rows;
  assert.deepEqual(row.yoursParts, [
    { text: 'private ', diff: false },
    { text: 'TodoRepository repo;', diff: false },
  ]);
  assert.deepEqual(row.answerParts, [
    { text: 'private ', diff: false },
    { text: 'final ', diff: true },
    { text: 'TodoRepository repo;', diff: false },
  ]);
});

test('charDiff marks the differing middle of two lines', () => {
  assert.deepEqual(charDiff('findByid(id)', 'findById(id)'), {
    yours: [
      { text: 'findBy', diff: false },
      { text: 'i', diff: true },
      { text: 'd(id)', diff: false },
    ],
    answer: [
      { text: 'findBy', diff: false },
      { text: 'I', diff: true },
      { text: 'd(id)', diff: false },
    ],
  });
  assert.deepEqual(charDiff('same', 'same'), { yours: [{ text: 'same', diff: false }], answer: [{ text: 'same', diff: false }] });
  assert.deepEqual(charDiff('', 'x'), { yours: [], answer: [{ text: 'x', diff: true }] });
});

test('liveMarks finds wrong characters line by line, ignoring indentation', () => {
  const answer = '@Entity\npublic class Todo {\n    @Id\n}';
  const typed = '@Entity\npublic clas Todo {\n  @Id';
  const marks = liveMarks(typed, answer);
  // "clas Todo {" against "class Todo {": everything after the missing "s" is shifted.
  assert.deepEqual(marks.lines, [[], [[11, 18]], []]);
  assert.equal(marks.wrong, 7);
});

test('liveMarks marks text past the end of the answer line, but not trailing spaces', () => {
  const marks = liveMarks('@Idx   \nint y;', '@Id');
  assert.deepEqual(marks.lines, [[[3, 4]], [[0, 6]]]);
  assert.equal(marks.wrong, 7);
});

test('liveMarks has nothing to mark while the typing matches so far', () => {
  assert.deepEqual(liveMarks('', '@Entity'), { lines: [[]], wrong: 0 });
  assert.deepEqual(liveMarks('@Ent', '@Entity'), { lines: [[]], wrong: 0 });
});

test('rows keep each line\'s indentation for display, without it counting', () => {
  const answer = 'class A {\n    void run() {\n\tgo();\n    }\n}';
  const typed = 'class A {\n  void run() {\n  go();\n  }\n}';
  const result = checkAttempt(typed, answer);
  assert.equal(result.clean, true);
  assert.deepEqual(result.rows.map((r) => [r.yoursIndent, r.answerIndent]), [
    [0, 0],
    [2, 4],
    [2, 4],
    [2, 4],
    [0, 0],
  ]);
});

test('missing and extra rows have an indentation only on their own side', () => {
  const result = checkAttempt('a\n    extra', 'a\n  missing');
  const kinds = Object.fromEntries(result.rows.filter((r) => r.kind !== 'same').map((r) => [r.kind, r]));
  assert.equal(kinds.changed.yoursIndent, 4);
  assert.equal(kinds.changed.answerIndent, 2);
  const lone = checkAttempt('', '  only');
  assert.equal(lone.rows[0].answerIndent, 2);
  assert.equal(lone.rows[0].yoursIndent, null);
});

test('ghostParts shows the whole answer while nothing is typed', () => {
  assert.deepEqual(ghostParts('', '@Entity\npublic class Todo {'), [
    { covered: '', rest: '@Entity' },
    { covered: '', rest: 'public class Todo {' },
  ]);
});

test('ghostParts hides the ghost under what is typed, line by line', () => {
  assert.deepEqual(ghostParts('@Ent\npublic', '@Entity\npublic class Todo {\n}'), [
    { covered: '@Ent', rest: 'ity' },
    { covered: 'public', rest: ' class Todo {' },
    { covered: '', rest: '}' },
  ]);
});

test('ghostParts hides wrong characters too: the ghost never shows under typed text', () => {
  assert.deepEqual(ghostParts('@Entyti', '@Entity'), [{ covered: '@Entity', rest: '' }]);
  assert.deepEqual(ghostParts('@Ex', '@Entity'), [{ covered: '@En', rest: 'tity' }]);
});

test('ghostParts follows the content when the typed indentation is smaller', () => {
  assert.deepEqual(ghostParts('  @Id', '    @Id\n    private Long id;'), [
    { covered: '    @Id', rest: '' },
    { covered: '', rest: '    private Long id;' },
  ]);
});

test('ghostParts hides the ghost under typed text when the indentation is bigger', () => {
  assert.deepEqual(ghostParts('      @I', '    @Id'), [{ covered: '    @Id', rest: '' }]);
});

test('ghostParts lets trailing spaces and indentation alone leave the ghost visible', () => {
  assert.deepEqual(ghostParts('int   ', 'int x;'), [{ covered: 'int', rest: ' x;' }]);
  assert.deepEqual(ghostParts('    ', '    @Id'), [{ covered: '', rest: '    @Id' }]);
});

test('ghostParts ignores typed lines past the end of the answer and Windows line endings', () => {
  assert.deepEqual(ghostParts('a\r\nb\r\nextra', 'ab\nb'), [
    { covered: 'a', rest: 'b' },
    { covered: 'b', rest: '' },
  ]);
});

test('ghostParts has no lines without an answer (level 4 never gets one)', () => {
  assert.deepEqual(ghostParts('typed', null), []);
  assert.deepEqual(ghostParts('typed', undefined), []);
});

// ---------- Auto-import on and off ----------
// With Auto-import on, the import lines are not typed: the ghost, the live marks and
// Check all use the answer without them. With it off, the imports are typed like any line.

const WITH_IMPORTS = `package com.example.todo;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class TodoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodoApplication.class, args);
    }
}`;

const WITHOUT_IMPORTS = WITH_IMPORTS.replace(/import [^\n]+\n/g, '').replace('\n\n\n', '\n\n');

test('answerToType drops the imports with Auto-import on and keeps them with it off', () => {
  assert.equal(answerToType(WITH_IMPORTS, { language: 'java', autoImport: true }), WITHOUT_IMPORTS);
  assert.equal(answerToType(WITH_IMPORTS, { language: 'java', autoImport: false }), WITH_IMPORTS);
  assert.ok(!answerToType(WITH_IMPORTS, { autoImport: true }).includes('import'), 'Java is the default language');
});

test('answerToType never changes YAML or a Java answer with no imports', () => {
  const yaml = 'spring:\n  jpa:\n    show-sql: true';
  assert.equal(answerToType(yaml, { language: 'yaml', autoImport: true }), yaml);
  assert.equal(answerToType(ANSWER, { language: 'java', autoImport: true }), ANSWER);
});

test('Auto-import on: the code without its imports is clean', () => {
  const answer = answerToType(WITH_IMPORTS, { language: 'java', autoImport: true });
  const result = checkAttempt(WITHOUT_IMPORTS, answer);
  assert.equal(result.clean, true);
  assert.ok(result.rows.every((r) => !String(r.answer).startsWith('import ')), 'no import rows in the side-by-side view');
});

test('Auto-import on: typing the imports anyway makes them extra lines', () => {
  const answer = answerToType(WITH_IMPORTS, { language: 'java', autoImport: true });
  const result = checkAttempt(WITH_IMPORTS, answer);
  assert.equal(result.wrongLines, 2);
  assert.deepEqual(
    result.rows.filter((r) => r.kind !== 'same').map((r) => [r.kind, r.yours]),
    [
      ['extra', 'import org.springframework.boot.SpringApplication;'],
      ['extra', 'import org.springframework.boot.autoconfigure.SpringBootApplication;'],
    ]
  );
});

test('Auto-import off: the imports must be typed, so leaving them out is two missing lines', () => {
  const answer = answerToType(WITH_IMPORTS, { language: 'java', autoImport: false });
  assert.equal(checkAttempt(WITH_IMPORTS, answer).clean, true);
  const result = checkAttempt(WITHOUT_IMPORTS, answer);
  assert.equal(result.wrongLines, 2);
  assert.deepEqual(
    result.rows.filter((r) => r.kind !== 'same').map((r) => [r.kind, r.answer]),
    [
      ['missing', 'import org.springframework.boot.SpringApplication;'],
      ['missing', 'import org.springframework.boot.autoconfigure.SpringBootApplication;'],
    ]
  );
});

test('Auto-import on: the ghost and the live marks line up with the code without imports', () => {
  const answer = answerToType(WITH_IMPORTS, { language: 'java', autoImport: true });
  const typed = 'package com.example.todo;\n\n@SpringBootApplication';
  assert.deepEqual(liveMarks(typed, answer).wrong, 0, 'line 3 is @SpringBootApplication, not an import');
  assert.deepEqual(ghostParts(typed, answer)[2], { covered: '@SpringBootApplication', rest: '' });
  assert.ok(ghostParts('', answer).every((p) => !p.rest.startsWith('import ')), 'no import in the ghost');
});

test('Auto-import off: the ghost and the live marks still expect the imports', () => {
  const answer = answerToType(WITH_IMPORTS, { language: 'java', autoImport: false });
  const typed = 'package com.example.todo;\n\n@SpringBootApplication';
  assert.ok(liveMarks(typed, answer).wrong > 0, 'line 3 is an import line here');
  assert.equal(ghostParts('', answer)[2].rest, 'import org.springframework.boot.SpringApplication;');
});
