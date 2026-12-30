// The Part Quiz catalog: one quiz per part file in part-quizzes/, named like its learning/ folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPartQuizCatalog, findQuiz, findQuestion, quizCounts } from '../../src/core/part-quiz/catalog.js';

const ident = (id, lesson) => `## ${id}\n\n- type: identification\n- lesson: ${lesson}\n- clue: A clue for ${id}.\n- answer: Term${id.length}\n- explanation: Why it matters.\n`;
const recall = (id, lesson) =>
  `## ${id}\n\n- type: recall\n- lesson: ${lesson}\n- question: Explain ${id}?\n- model_answer: Because.\n- key_points:\n  - first\n  - second\n`;

test('every NN-part.md file becomes a quiz, sorted by part number; README and others are skipped', () => {
  const catalog = buildPartQuizCatalog([
    { path: '10-common-annotations.md', text: ident('what-annotation', '10.1') },
    { path: 'README.md', text: ident('readme-item', '1.1') },
    { path: 'notes.txt', text: ident('txt-item', '1.1') },
    { path: '02-spring-core.md', text: ident('container', '2.1') + recall('why-di', '2.3') },
  ]);
  assert.deepEqual(catalog.problems, []);
  assert.deepEqual(
    catalog.parts.map((p) => [p.id, p.code, p.title, p.path]),
    [
      ['02-spring-core', '2', 'Spring core', '02-spring-core.md'],
      ['10-common-annotations', '10', 'Common annotations', '10-common-annotations.md'],
    ]
  );
  assert.deepEqual(catalog.parts[0].items.map((i) => i.id), ['container', 'why-di']);
});

test('a question whose lesson is in another part is left out and reported', () => {
  const catalog = buildPartQuizCatalog([{ path: '02-spring-core.md', text: ident('container', '2.1') + ident('stray', '3.1') }]);
  assert.deepEqual(catalog.parts[0].items.map((i) => i.id), ['container']);
  assert.deepEqual(catalog.problems, [{ path: '02-spring-core.md', problems: ['stray: lesson 3.1 is not in part 2'] }]);
});

test('an id already used in another file is left out and reported', () => {
  const catalog = buildPartQuizCatalog([
    { path: '01-history-and-why.md', text: ident('shared', '1.1') },
    { path: '02-spring-core.md', text: ident('shared', '2.1') + ident('own', '2.2') },
  ]);
  assert.deepEqual(catalog.parts.map((p) => p.items.map((i) => i.id)), [['shared'], ['own']]);
  assert.deepEqual(catalog.problems, [{ path: '02-spring-core.md', problems: ['shared: the id is already used in 01-history-and-why.md'] }]);
});

test('parse problems are reported per file; a file with no valid question is no quiz', () => {
  const catalog = buildPartQuizCatalog([{ path: '03-fundamentals.md', text: '## broken\n\n- type: recall\n- lesson: 3.1\n' }]);
  assert.deepEqual(catalog.parts, []);
  assert.equal(catalog.problems.length, 1);
  assert.equal(catalog.problems[0].path, '03-fundamentals.md');
});

test('findQuiz, findQuestion and quizCounts', () => {
  const catalog = buildPartQuizCatalog([{ path: '02-spring-core.md', text: ident('container', '2.1') + recall('why-di', '2.3') + ident('bean', '2.2') }]);
  const quiz = findQuiz(catalog, '02-spring-core');
  assert.equal(quiz.id, '02-spring-core');
  assert.equal(findQuiz(catalog, '09-testing'), null);
  assert.equal(findQuestion(quiz, 'why-di').type, 'recall');
  assert.equal(findQuestion(quiz, 'nope'), null);
  assert.deepEqual(quizCounts(quiz), { identification: 2, recall: 1, total: 3 });
});
