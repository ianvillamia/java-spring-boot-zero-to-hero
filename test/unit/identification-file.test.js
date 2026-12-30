// The identification markdown parser: one file per course part, one "## id" section
// per item with "- key: value" fields.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIdentificationFile, FIELDS } from '../../src/core/identification/id-file.js';

const GOOD = `# 2 · Spring core

Identification items for Part 2. Text outside the items is ignored.

## component

- lesson: 2.2
- answer: \`@Component\`
- aliases: \`Component\`
- v1: Marks a class so Spring finds it during the scan and creates one managed object from it.
- v2: You wrote a small helper class and want Spring to create it and inject it elsewhere. Which generic annotation goes on the class?
- explanation: It is the base stereotype; @Service and @Repository are special cases of it.

## application-context

- lesson: 2.1
- answer: ApplicationContext
- v1: The Spring container itself: the object that creates, wires and hands out every bean.
- v2: In a test you need the object that holds every bean so you can call getBean on it. What is its type?
- explanation: Everything Spring manages lives in it.
`;

test('parseIdentificationFile reads every item with its fields', () => {
  const { items, problems } = parseIdentificationFile(GOOD, { path: '02-spring-core.md' });
  assert.deepEqual(problems, []);
  assert.deepEqual(items.map((i) => i.id), ['component', 'application-context']);
  const [component] = items;
  assert.equal(component.lesson, '2.2');
  assert.equal(component.answer, '@Component', 'backticks around the answer are dropped');
  assert.deepEqual(component.aliases, ['Component']);
  assert.match(component.v1, /^Marks a class/);
  assert.match(component.v2, /Which generic annotation/);
  assert.match(component.explanation, /base stereotype/);
  assert.equal(component.part, '02-spring-core');
  assert.equal(component.path, '02-spring-core.md');
});

test('aliases are optional and default to an empty list', () => {
  const { items } = parseIdentificationFile(GOOD, { path: '02-spring-core.md' });
  assert.deepEqual(items[1].aliases, []);
  assert.equal(items[1].answer, 'ApplicationContext', 'an answer without backticks is read as is');
});

test('aliases: each backticked term is one alias; without backticks they split on commas', () => {
  const ticks = GOOD.replace('- aliases: `Component`', '- aliases: `Component`, `Spring component, generic`');
  assert.deepEqual(parseIdentificationFile(ticks).items[0].aliases, ['Component', 'Spring component, generic']);
  const plain = GOOD.replace('- aliases: `Component`', '- aliases: Component,  stereotype component ,');
  assert.deepEqual(parseIdentificationFile(plain).items[0].aliases, ['Component', 'stereotype component']);
});

test('a value may continue on indented lines below its field', () => {
  const text = GOOD.replace('- explanation: It is the base stereotype;', '- explanation: It is the base stereotype;\n  more words here;');
  const { items, problems } = parseIdentificationFile(text);
  assert.deepEqual(problems, []);
  assert.equal(items[0].explanation, 'It is the base stereotype; more words here; @Service and @Repository are special cases of it.');
});

test('Windows line endings and a "## " line inside a code fence are handled', () => {
  const text = GOOD.replace('Text outside the items is ignored.', 'Example:\n\n```md\n## not-an-item\n```').replace(/\n/g, '\r\n');
  const { items, problems } = parseIdentificationFile(text);
  assert.deepEqual(problems, []);
  assert.deepEqual(items.map((i) => i.id), ['component', 'application-context']);
  assert.ok(!items[0].v1.includes('\r'));
});

test('the field list is the documented one', () => {
  assert.deepEqual(FIELDS, ['lesson', 'answer', 'aliases', 'v1', 'v2', 'explanation']);
});

test('missing or empty required fields are reported, and the item is left out', () => {
  const text = GOOD.replace('- v2: You wrote a small helper class and want Spring to create it and inject it elsewhere. Which generic annotation goes on the class?\n', '').replace('- answer: `@Component`', '- answer:');
  const { items, problems } = parseIdentificationFile(text);
  assert.deepEqual(items.map((i) => i.id), ['application-context']);
  assert.ok(problems.includes('component: missing "v2"'), problems.join(' | '));
  assert.ok(problems.includes('component: missing "answer"'), problems.join(' | '));
});

test('a bad id or lesson is reported', () => {
  const text = GOOD.replace('## component', '## My Component').replace('- lesson: 2.2', '- lesson: two');
  const { problems } = parseIdentificationFile(text);
  assert.ok(problems.includes('My Component: the id must be lowercase words joined by "-"'), problems.join(' | '));
  assert.ok(problems.includes('My Component: "lesson" must look like 2.1 or E.1'), problems.join(' | '));
});

test('an unknown or repeated field is reported (catches typos like "alias")', () => {
  const text = GOOD.replace('- aliases: `Component`', '- alias: `Component`\n- lesson: 2.3');
  const { problems } = parseIdentificationFile(text);
  assert.ok(problems.includes('component: unknown field "alias"'), problems.join(' | '));
  assert.ok(problems.includes('component: "lesson" is given twice'), problems.join(' | '));
});

test('a clue that gives the answer away is reported (with or without the @, any case)', () => {
  const v1 = GOOD.replace('creates one managed object from it.', 'creates one managed @Component from it.');
  assert.ok(parseIdentificationFile(v1).problems.includes('component: v1 gives away the answer ("@Component")'), parseIdentificationFile(v1).problems.join(' | '));
  const v2 = GOOD.replace('Which generic annotation goes on the class?', 'Which generic COMPONENT annotation goes on the class?');
  assert.ok(parseIdentificationFile(v2).problems.includes('component: v2 gives away the answer ("@Component")'), parseIdentificationFile(v2).problems.join(' | '));
});

test('a clue that contains an alias gives the answer away too', () => {
  const text = GOOD.replace('- aliases: `Component`', '- aliases: `Component`, `helper bean`').replace('a small helper class', 'a small helper bean class');
  assert.ok(parseIdentificationFile(text).problems.includes('component: v2 gives away the answer ("helper bean")'), parseIdentificationFile(text).problems.join(' | '));
});

test('the leak check is whole-word: a longer word that contains the answer is fine', () => {
  const text = GOOD.replace('creates one managed object from it.', 'creates one managed object from it (components are scanned).');
  assert.deepEqual(parseIdentificationFile(text).problems, []);
});

test('a duplicate id in the same file is reported', () => {
  const text = GOOD.replace('## application-context', '## component');
  const { items, problems } = parseIdentificationFile(text);
  assert.deepEqual(items.map((i) => i.id), ['component']);
  assert.ok(problems.includes('component: the id is used twice in this file'), problems.join(' | '));
});

test('an empty file has no items and no problems; it never throws', () => {
  assert.deepEqual(parseIdentificationFile(''), { items: [], problems: [] });
  assert.deepEqual(parseIdentificationFile(undefined), { items: [], problems: [] });
});
