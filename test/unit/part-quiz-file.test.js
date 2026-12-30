// The Part Quiz markdown parser: one file per course part, one "## id" section per
// question, "- key: value" fields, and a nested bullet list for a recall's key points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePartQuizFile, TYPES } from '../../src/core/part-quiz/quiz-file.js';

const GOOD = `# Part 2 · Spring core — Part Quiz

Questions for learning/02-spring-core. Text before the first item is ignored.

## application-context

- type: identification
- lesson: 2.1
- clue: Spring's main container: it creates every bean at startup, wires them together
  and hands them out.
- answer: \`ApplicationContext\`
- aliases: \`application context\`
- explanation: Everything Spring manages lives in it.

## why-constructor-injection

- type: recall
- lesson: 2.3
- question: Why does the course prefer constructor injection over field injection?
- model_answer: The constructor lists every dependency, so they are visible, can be final,
  and a unit test can pass fakes with plain new.
- key_points:
  - Dependencies are visible in one place
  - Fields can be final
  - Easy to unit test without Spring
`;

test('TYPES lists the two question types', () => {
  assert.deepEqual(TYPES, ['identification', 'recall']);
});

test('reads an identification question with its fields (backticks dropped, lines joined)', () => {
  const { items, problems } = parsePartQuizFile(GOOD, { path: '02-spring-core.md' });
  assert.deepEqual(problems, []);
  const [ident] = items;
  assert.deepEqual(ident, {
    id: 'application-context',
    type: 'identification',
    part: '02-spring-core',
    path: '02-spring-core.md',
    lesson: '2.1',
    clue: "Spring's main container: it creates every bean at startup, wires them together and hands them out.",
    answer: 'ApplicationContext',
    aliases: ['application context'],
    explanation: 'Everything Spring manages lives in it.',
  });
});

test('reads a recall question with its model answer and key points list', () => {
  const { items } = parsePartQuizFile(GOOD, { path: '02-spring-core.md' });
  const recall = items[1];
  assert.deepEqual(recall, {
    id: 'why-constructor-injection',
    type: 'recall',
    part: '02-spring-core',
    path: '02-spring-core.md',
    lesson: '2.3',
    question: 'Why does the course prefer constructor injection over field injection?',
    modelAnswer: 'The constructor lists every dependency, so they are visible, can be final, and a unit test can pass fakes with plain new.',
    keyPoints: ['Dependencies are visible in one place', 'Fields can be final', 'Easy to unit test without Spring'],
  });
});

test('keeps file order and ignores the intro before the first heading', () => {
  const { items } = parsePartQuizFile(GOOD, { path: '02-spring-core.md' });
  assert.deepEqual(items.map((i) => i.id), ['application-context', 'why-constructor-injection']);
});

test('aliases are optional and may be a plain comma list', () => {
  const text = `## ioc

- type: identification
- lesson: 2.1
- clue: The principle where a class gets what it needs handed to it.
- answer: Inversion of Control
- aliases: IoC, inversion-of-control
- explanation: Spring's core idea.

## bean

- type: identification
- lesson: 2.2
- clue: Goes on a factory method in a config class.
- answer: \`@Bean\`
- explanation: For objects you create yourself.
`;
  const { items, problems } = parsePartQuizFile(text, { path: '02-spring-core.md' });
  assert.deepEqual(problems, []);
  assert.deepEqual(items[0].aliases, ['IoC', 'inversion-of-control']);
  assert.deepEqual(items[1].aliases, []);
});

test('Windows line endings and headings inside code fences are handled', () => {
  const text = ['## fenced', '- type: identification', '- lesson: 2.2', '- clue: Goes on a factory method.', '- answer: `@Bean`', '- explanation: See:', '', '```', '## not-a-heading', '```'].join('\r\n');
  const { items, problems } = parsePartQuizFile(text, { path: '02-spring-core.md' });
  assert.deepEqual(problems, []);
  assert.deepEqual(items.map((i) => i.id), ['fenced']);
});

test('an empty or missing file gives no items and no problems', () => {
  assert.deepEqual(parsePartQuizFile('', { path: '02-spring-core.md' }), { items: [], problems: [] });
  assert.deepEqual(parsePartQuizFile(undefined), { items: [], problems: [] });
});

test('a missing or unknown type is a problem and the item is left out', () => {
  const text = `## no-type

- lesson: 2.1
- clue: x
- answer: y
- explanation: z

## odd-type

- type: essay
- lesson: 2.1
- question: q
`;
  const { items, problems } = parsePartQuizFile(text, { path: '02-spring-core.md' });
  assert.deepEqual(items, []);
  assert.ok(problems.includes('no-type: missing "type"'), problems.join('\n'));
  assert.ok(problems.includes('odd-type: "type" must be identification or recall'), problems.join('\n'));
});

test('required fields per type are reported when missing', () => {
  const text = `## ident

- type: identification
- lesson: 2.1

## rec

- type: recall
- lesson: 2.1
`;
  const { items, problems } = parsePartQuizFile(text, { path: '02-spring-core.md' });
  assert.deepEqual(items, []);
  for (const field of ['clue', 'answer', 'explanation']) assert.ok(problems.includes(`ident: missing "${field}"`), field);
  for (const field of ['question', 'model_answer', 'key_points']) assert.ok(problems.includes(`rec: missing "${field}"`), field);
});

test('a field that belongs to the other type, an unknown field or a repeated field is a problem', () => {
  const text = `## mixed

- type: recall
- lesson: 2.1
- question: q?
- model_answer: a
- key_points:
  - one
  - two
- clue: not for recall

## typo

- type: identification
- lesson: 2.1
- clue: c
- answer: a
- explanation: e
- alias: b

## twice

- type: identification
- lesson: 2.1
- lesson: 2.2
- clue: c
- answer: a
- explanation: e
`;
  const { items, problems } = parsePartQuizFile(text, { path: '02-spring-core.md' });
  assert.deepEqual(items, []);
  assert.ok(problems.includes('mixed: "clue" is not a recall field'), problems.join('\n'));
  assert.ok(problems.includes('typo: unknown field "alias"'), problems.join('\n'));
  assert.ok(problems.includes('twice: "lesson" is given twice'), problems.join('\n'));
});

test('a recall needs 2 to 4 key points', () => {
  const one = `## one-point

- type: recall
- lesson: 2.1
- question: q?
- model_answer: a
- key_points:
  - only one
`;
  const five = one.replace('one-point', 'five-points').replace('  - only one\n', '  - a\n  - b\n  - c\n  - d\n  - e\n');
  assert.deepEqual(parsePartQuizFile(one, { path: '02-spring-core.md' }).problems, ['one-point: "key_points" needs 2 to 4 bullets (found 1)']);
  assert.deepEqual(parsePartQuizFile(five, { path: '02-spring-core.md' }).problems, ['five-points: "key_points" needs 2 to 4 bullets (found 5)']);
});

test('bad ids, bad lessons and ids used twice are problems', () => {
  const item = (id, lesson = '2.1') => `## ${id}\n\n- type: identification\n- lesson: ${lesson}\n- clue: c\n- answer: a\n- explanation: e\n`;
  const text = [item('Bad_Id'), item('bad-lesson', 'two'), item('dupe'), item('dupe')].join('\n');
  const { items, problems } = parsePartQuizFile(text, { path: '02-spring-core.md' });
  assert.deepEqual(items.map((i) => i.id), ['dupe']);
  assert.ok(problems.includes('Bad_Id: the id must be lowercase words joined by "-"'));
  assert.ok(problems.includes('bad-lesson: "lesson" must look like 2.1 or E.1'));
  assert.ok(problems.includes('dupe: the id is used twice in this file'));
});

test('an identification clue may not give the answer or an alias away', () => {
  const text = `## leaky

- type: identification
- lesson: 2.2
- clue: Put @Bean on a factory method.
- answer: \`@Bean\`
- explanation: e
`;
  const { items, problems } = parsePartQuizFile(text, { path: '02-spring-core.md' });
  assert.deepEqual(items, []);
  assert.deepEqual(problems, ['leaky: the clue gives away the answer ("@Bean")']);
});
