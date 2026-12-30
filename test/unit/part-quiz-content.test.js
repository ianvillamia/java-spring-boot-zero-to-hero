// The real part-quizzes/ folder: one quiz per course part (1 to 12), every file parses, at least
// 8 questions per part with both Identification and Recall represented, and every question is
// grounded in a lesson of its own part. A part may have as many single-focus cards as its
// lessons need. Run after adding or editing a question.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { FIELDS } from '../../src/core/part-quiz/quiz-file.js';
import { normalizeTerm, leakedTerm } from '../../src/core/identification/checker.js';
import { root, learningDir } from './_helpers.js';

const dir = path.join(root, 'part-quizzes');
const catalog = createPartQuizRepository({ partQuizzesDir: dir }).catalog();
const course = createCourseRepository({ learningDir });
const courseParts = course.catalog().parts.filter((p) => p.code !== 'E');
const lessons = new Map(course.catalog().parts.flatMap((p) => p.lessons).map((l) => [l.number, l]));
const items = catalog.parts.flatMap((p) => p.items);

test('every part quiz file parses without problems', () => {
  const report = catalog.problems.map((p) => `${p.path}: ${p.problems.join('; ')}`).join('\n');
  assert.deepEqual(catalog.problems, [], report);
});

test('there is one quiz for each of Parts 1 to 12, named exactly like its learning/ folder', () => {
  assert.deepEqual(catalog.parts.map((p) => p.id), courseParts.map((p) => p.id));
  assert.equal(catalog.parts.length, 12);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md');
  assert.deepEqual(files.sort(), catalog.parts.map((p) => p.path).sort());
});

test('each part has at least 8 questions and both identification and recall', () => {
  for (const part of catalog.parts) {
    const ident = part.items.filter((i) => i.type === 'identification').length;
    const recall = part.items.length - ident;
    assert.ok(part.items.length >= 8, `${part.path}: ${part.items.length} questions`);
    assert.ok(ident >= 1 && recall >= 1, `${part.path}: ${ident} identification, ${recall} recall`);
  }
});

test('ids are unique across all files', () => {
  const ids = items.map((i) => i.id);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.deepEqual(dupes, [], `duplicate ids: ${[...new Set(dupes)].join(', ')}`);
});

// Cards that were dropped to fit a 12-question cap: each is one focused Recall question.
// (Part 4's validation, testing and logging cards left with those lessons.)
const DROPPED_RECALL = [
  'pq2-component-vs-bean',
  'pq4-entity-instead-of-data',
  'pq4-unknown-json',
  'pq4-springdoc-source',
  'pq5-spot-n-plus-one',
  'pq6-real-postgres',
  'pq6-health-down-503',
  'pq6-what-to-cache',
  'pq7-what-is-race',
  'pq7-thread-order',
  'pq7-shutdown-pool',
  'pq7-use-virtual-threads',
  'pq8-measure-first',
  'pq8-when-to-split',
  'pq8-kafka-ordering',
  'pq9-no-logic-in-tests',
  'pq9-nothing-changed',
  'pq9-verify-no-interactions',
  'pq9-red-green-refactor',
  'pq10-http-methods',
  'pq10-405-vs-404',
  'pq10-positive-needs-notnull',
];

test('dropped single-focus Recall topics are present as their own cards', () => {
  const ids = new Set(items.map((i) => i.id));
  const missing = DROPPED_RECALL.filter((id) => !ids.has(id));
  assert.deepEqual(missing, [], `missing cards:\n${missing.join('\n')}`);
});

// Part 3 teaches each core layer in its own lesson, so each one has its own cards.
const LAYER_CARDS = {
  'pq3-dispatcher-servlet': '3.3',
  'pq3-response-entity': '3.3',
  'pq3-thin-controller': '3.3',
  'pq3-transactional': '3.4',
  'pq3-transaction-on-service': '3.4',
  'pq3-stereotypes': '3.4',
  'pq3-jpa-repository': '3.5',
  'pq3-repository-implementation': '3.5',
  'pq3-derived-query': '3.5',
};

test('the Part 3 quiz has its own cards for the controller (3.3), service (3.4) and repository (3.5) lessons', () => {
  const lessonOf = new Map(items.map((i) => [i.id, i.lesson]));
  const wrong = Object.entries(LAYER_CARDS)
    .filter(([id, lesson]) => lessonOf.get(id) !== lesson)
    .map(([id, lesson]) => `${id}: wanted lesson ${lesson}, found ${lessonOf.get(id) ?? 'no card'}`);
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('the questions cover the part: at least half of its lessons are asked about', () => {
  for (const part of catalog.parts) {
    const asked = new Set(part.items.map((i) => i.lesson));
    const total = courseParts.find((p) => p.id === part.id).lessons.length;
    assert.ok(asked.size * 2 >= total, `${part.path}: only ${asked.size} of ${total} lessons are asked about`);
  }
});

test('every question cites a lesson of its own part that exists in learning/', () => {
  for (const item of items) {
    const lesson = lessons.get(item.lesson);
    assert.ok(lesson, `${item.id}: lesson ${item.lesson} is not in learning/`);
    assert.ok(lesson.path.startsWith(`${item.part}/`), `${item.id}: lesson ${item.lesson} is not in ${item.part}`);
  }
});

test('every Identification term really appears in the lesson it cites (nothing untaught is tested)', () => {
  for (const item of items.filter((i) => i.type === 'identification')) {
    const text = course.readLesson(lessons.get(item.lesson).path).toLowerCase();
    const found = [item.answer, ...item.aliases].some((term) => text.includes(term.toLowerCase()));
    assert.ok(found, `${item.id}: "${item.answer}" is not in ${lessons.get(item.lesson).path}`);
  }
});

test('Identification answers are unique within a part, clues give nothing away, explanations are short', () => {
  for (const part of catalog.parts) {
    const seen = new Map();
    for (const item of part.items.filter((i) => i.type === 'identification')) {
      const key = normalizeTerm(item.answer).replace(/^@/, '');
      assert.ok(!seen.has(key), `${item.id}: same answer as ${seen.get(key)}`);
      seen.set(key, item.id);
      assert.equal(leakedTerm(item.clue, [item.answer, ...item.aliases]), null, `${item.id}: the clue gives the answer away`);
      assert.ok(item.explanation.length <= 320, `${item.id}: explanation is ${item.explanation.length} characters`);
    }
  }
});

test('no prompt gives away another question\'s Identification answer (all prompts are seen before grading)', () => {
  for (const part of catalog.parts) {
    const prompts = part.items.map((i) => [i.id, i.type === 'identification' ? i.clue : i.question]);
    for (const item of part.items.filter((i) => i.type === 'identification')) {
      for (const [id, prompt] of prompts) {
        if (id === item.id) continue;
        const leak = leakedTerm(prompt, [item.answer, ...item.aliases]);
        assert.equal(leak, null, `${id}: its prompt gives away the answer to ${item.id} ("${leak}")`);
      }
    }
  }
});

// One focused question per card: no "X? And Y?", no "What is X, and why Y?". A card that asks
// two things is split into two cards (or the half another card already asks is dropped).
const promptOf = (item) => (item.type === 'identification' ? item.clue : item.question);
const SECOND_QUESTION = /\b(?:and|or)\s+(?:what|why|how|which|where|when|who|whose)\b/i;

test('no prompt asks more than one question (at most one "?")', () => {
  const doubled = items
    .map((item) => [item.id, (promptOf(item).match(/\?/g) || []).length])
    .filter(([, marks]) => marks > 1)
    .map(([id, marks]) => `${id}: ${marks} question marks`);
  assert.deepEqual(doubled, [], doubled.join('\n'));
});

test('every Recall question is a single question that ends with its only "?"', () => {
  const bad = items
    .filter((item) => item.type === 'recall')
    .filter((item) => {
      const question = item.question.trim();
      return !question.endsWith('?') || question.indexOf('?') !== question.length - 1;
    })
    .map((item) => `${item.id}: "${item.question}"`);
  assert.deepEqual(bad, [], `ask one question and end on it:\n${bad.join('\n')}`);
});

test('no Recall question chains a second question with "and"/"or" (and why, or how, and which ...)', () => {
  const chained = items
    .filter((item) => item.type === 'recall')
    .map((item) => [item.id, item.question.match(SECOND_QUESTION)])
    .filter(([, match]) => match)
    .map(([id, match]) => `${id}: "...${match[0]}..." asks a second question`);
  assert.deepEqual(chained, [], chained.join('\n'));
});

test('Recall questions have a short model answer and 2 to 4 concise key points', () => {
  for (const item of items.filter((i) => i.type === 'recall')) {
    assert.ok(item.question.trim().length >= 10, `${item.id}: question too short`);
    assert.ok(item.modelAnswer.length <= 600, `${item.id}: model answer is ${item.modelAnswer.length} characters`);
    assert.ok(item.keyPoints.length >= 2 && item.keyPoints.length <= 4, `${item.id}: ${item.keyPoints.length} key points`);
    for (const point of item.keyPoints) assert.ok(point.length <= 120, `${item.id}: key point "${point}" is ${point.length} characters`);
  }
});

test('part-quizzes/README.md explains the format and that edits need no code change', () => {
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  for (const field of FIELDS) assert.ok(readme.includes(`- ${field}:`), `README misses the "${field}" field`);
  assert.match(readme, /no code change/i);
  assert.match(readme, /90%/);
});
