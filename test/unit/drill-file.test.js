// The drill markdown parser: front matter, Task and Answer. Older ## Hint and ## Blanks
// sections are still allowed in a file, but nothing reads them any more.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDrill } from '../../src/core/drill/drill-file.js';

const FENCE = '```';

const GOOD = `---
id: todo-01-main-class
title: Main class
track: 01-todo-app
order: 1
---

## Task

Write the main class of the Todo app.
It starts Spring Boot.

## Hint

The Boot annotation and SpringApplication.run.

## Answer

${FENCE}java
@SpringBootApplication
public class TodoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodoApplication.class, args);
    }
}
${FENCE}

## Blanks

- \`@SpringBootApplication\`
- SpringApplication.run
`;

test('parseDrill reads the front matter, Task and Answer', () => {
  const { drill, problems } = parseDrill(GOOD, { path: '01-todo-app/01-main-class.md' });
  assert.deepEqual(problems, []);
  assert.equal(drill.id, 'todo-01-main-class');
  assert.equal(drill.title, 'Main class');
  assert.equal(drill.track, '01-todo-app');
  assert.equal(drill.order, 1);
  assert.equal(drill.path, '01-todo-app/01-main-class.md');
  assert.equal(drill.task, 'Write the main class of the Todo app. It starts Spring Boot.');
  assert.equal(drill.language, 'java');
  assert.match(drill.answer, /^@SpringBootApplication\npublic class TodoApplication \{\n\n {4}public static void main/);
  assert.ok(drill.answer.endsWith('}'), 'no trailing newline');
});

test('a drill with only a Task and an Answer is valid', () => {
  const text = GOOD.replace(/## Hint\n\n.*\n\n/, '').replace(/\n## Blanks[\s\S]*$/, '\n');
  assert.ok(!text.includes('## Hint') && !text.includes('## Blanks'));
  const { drill, problems } = parseDrill(text);
  assert.deepEqual(problems, []);
  assert.equal(drill.answer, parseDrill(GOOD).drill.answer);
});

test('the old Hint and Blanks sections are ignored: no hint or blanks on the drill', () => {
  const { drill } = parseDrill(GOOD);
  assert.deepEqual(Object.keys(drill).sort(), ['answer', 'id', 'language', 'order', 'path', 'task', 'title', 'track']);
});

test('parseDrill accepts Windows line endings and quoted front matter values', () => {
  const text = GOOD.replace('title: Main class', 'title: "Main class: the start"').replace(/\n/g, '\r\n');
  const { drill, problems } = parseDrill(text);
  assert.deepEqual(problems, []);
  assert.equal(drill.title, 'Main class: the start');
  assert.ok(!drill.answer.includes('\r'));
});

test('parseDrill reads a yaml answer', () => {
  const text = GOOD.replace(`${FENCE}java`, `${FENCE}yaml`)
    .replace(/@SpringBootApplication\npublic[\s\S]*?\n\}\n/, 'spring:\n  datasource:\n    password: ${DB_PASSWORD}\n')
    .replace(/## Blanks[\s\S]*$/, '## Blanks\n\n- `${DB_PASSWORD}`\n- datasource\n');
  const { drill, problems } = parseDrill(text);
  assert.deepEqual(problems, []);
  assert.equal(drill.language, 'yaml');
  assert.equal(drill.answer, 'spring:\n  datasource:\n    password: ${DB_PASSWORD}');
});

test('a "## " line inside the code block is code, not a new section', () => {
  const text = GOOD.replace('    public static void main', '## not a heading\n    public static void main');
  const { drill, problems } = parseDrill(text);
  assert.deepEqual(problems, []);
  assert.match(drill.answer, /## not a heading/);
});

test('parseDrill reports missing front matter fields', () => {
  const text = GOOD.replace('id: todo-01-main-class\n', '').replace('order: 1\n', '');
  const { problems } = parseDrill(text);
  assert.ok(problems.includes('front matter: missing "id"'), problems.join(' | '));
  assert.ok(problems.includes('front matter: missing "order"'), problems.join(' | '));
});

test('parseDrill reports a file without front matter', () => {
  const { problems } = parseDrill('## Task\n\nDo it.');
  assert.ok(problems.some((p) => p.startsWith('front matter')), problems.join(' | '));
});

test('parseDrill wants a whole-number order and a lowercase id', () => {
  const text = GOOD.replace('order: 1', 'order: first').replace('id: todo-01-main-class', 'id: Todo 01');
  const { problems } = parseDrill(text);
  assert.ok(problems.includes('front matter: "order" must be a whole number'), problems.join(' | '));
  assert.ok(problems.includes('front matter: "id" must be lowercase words joined by "-"'), problems.join(' | '));
});

test('parseDrill reports a missing Task or Answer', () => {
  const noTask = GOOD.replace(/## Task\n\n[\s\S]*?\n\n## Hint/, '## Hint');
  assert.ok(parseDrill(noTask).problems.includes('missing "## Task"'), parseDrill(noTask).problems.join(' | '));
  const noAnswer = GOOD.replace('## Answer', '## Code');
  assert.ok(parseDrill(noAnswer).problems.includes('missing "## Answer"'), parseDrill(noAnswer).problems.join(' | '));
});

test('an empty Task is reported', () => {
  const text = GOOD.replace('Write the main class of the Todo app.\nIt starts Spring Boot.', '');
  assert.ok(parseDrill(text).problems.includes('Task is empty'));
});

test('a Hint over several lines is tolerated', () => {
  const text = GOOD.replace('The Boot annotation and SpringApplication.run.', 'Line one.\nLine two.');
  assert.deepEqual(parseDrill(text).problems, []);
});

test('the Answer must have exactly one java or yaml code block', () => {
  const none = GOOD.replace(new RegExp(`${FENCE}java[\\s\\S]*?${FENCE}\\n`), 'no code\n');
  assert.ok(parseDrill(none).problems.includes('Answer must have exactly one code block (found 0)'));
  const two = GOOD.replace('## Blanks', `${FENCE}java\nint x;\n${FENCE}\n\n## Blanks`);
  assert.ok(parseDrill(two).problems.includes('Answer must have exactly one code block (found 2)'));
  const kotlin = GOOD.replace(`${FENCE}java`, `${FENCE}kotlin`);
  assert.ok(parseDrill(kotlin).problems.includes('Answer code block must be java or yaml (found "kotlin")'));
});

test('an unclosed code block is reported', () => {
  const text = GOOD.replace(/\}\n```\n/, '}\n');
  assert.ok(parseDrill(text).problems.some((p) => p.includes('not closed')), parseDrill(text).problems.join(' | '));
});

test('Blanks are tolerated in any shape, even tokens that are not in the Answer', () => {
  const missing = GOOD.replace('- SpringApplication.run', '- SpringApplication.run\n- @EnableAutoConfiguration');
  assert.deepEqual(parseDrill(missing).problems, []);
  const prose = GOOD.replace('- SpringApplication.run', 'SpringApplication.run');
  assert.deepEqual(parseDrill(prose).problems, []);
  const empty = GOOD.replace(/## Blanks[\s\S]*$/, '## Blanks\n\n');
  assert.deepEqual(parseDrill(empty).problems, []);
});
