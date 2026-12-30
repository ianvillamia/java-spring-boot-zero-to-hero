// The real identification/ folder: every file parses, ids are unique, every clue is
// filled in and gives nothing away, and every item is grounded in the lesson it cites.
// Run after adding or editing an item.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { allItems } from '../../src/core/identification/catalog.js';
import { FIELDS } from '../../src/core/identification/id-file.js';
import { leakedTerm, normalizeTerm } from '../../src/core/identification/checker.js';
import { root, learningDir } from './_helpers.js';

const dir = path.join(root, 'identification');
const catalog = createIdentificationRepository({ identificationDir: dir }).catalog();
const items = allItems(catalog);
const course = createCourseRepository({ learningDir });
const lessons = new Map(course.catalog().parts.flatMap((p) => p.lessons).map((l) => [l.number, l]));

test('every identification file parses without problems', () => {
  const report = catalog.problems.map((p) => `${p.path}: ${p.problems.join('; ')}`).join('\n');
  assert.deepEqual(catalog.problems, [], report);
});

test('every .md file except README.md is a part, named like a folder in learning/', () => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md');
  assert.deepEqual(catalog.parts.map((p) => p.path).sort(), files.sort());
  const folders = fs.readdirSync(learningDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const part of catalog.parts) assert.ok(folders.includes(part.id), `${part.path}: no learning/${part.id} folder`);
});

test('the course is covered well: 60 to 130 items over the parts', () => {
  assert.ok(items.length >= 60 && items.length <= 130, `${items.length} items`);
  assert.ok(catalog.parts.length >= 8, `only ${catalog.parts.length} parts`);
  for (const part of catalog.parts) assert.ok(part.items.length >= 3, `${part.path}: only ${part.items.length} items`);
});

test('ids are unique across all files, and so are answers', () => {
  const ids = items.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length, 'a duplicate id');
  const seen = new Map();
  for (const item of items) {
    const key = normalizeTerm(item.answer).replace(/^@/, '');
    assert.ok(!seen.has(key), `${item.id}: same answer as ${seen.get(key)}`);
    seen.set(key, item.id);
  }
});

test('answer, v1, v2 and explanation are filled in; v1 and v2 differ; explanations are short', () => {
  for (const item of items) {
    for (const field of ['answer', 'v1', 'v2', 'explanation']) assert.ok(String(item[field]).trim(), `${item.id}: empty ${field}`);
    assert.notEqual(normalizeTerm(item.v1), normalizeTerm(item.v2), `${item.id}: v1 and v2 are the same`);
    assert.ok(item.explanation.length <= 320, `${item.id}: explanation is ${item.explanation.length} characters`);
  }
});

test('neither v1 nor v2 contains the answer or an alias (any case, with or without "@")', () => {
  for (const item of items) {
    for (const clue of ['v1', 'v2']) {
      const leak = leakedTerm(item[clue], [item.answer, ...item.aliases]);
      assert.equal(leak, null, `${item.id}: ${clue} gives away "${leak}"`);
      assert.ok(!item[clue].toLowerCase().includes(item.answer.toLowerCase()), `${item.id}: ${clue} contains the exact answer string`);
    }
  }
});

test('every item cites a lesson that exists in learning/, and the term really appears in it', () => {
  for (const item of items) {
    const lesson = lessons.get(item.lesson);
    assert.ok(lesson, `${item.id}: lesson ${item.lesson} is not in learning/`);
    const text = course.readLesson(lesson.path).toLowerCase();
    const found = [item.answer, ...item.aliases].some((term) => text.includes(term.toLowerCase()));
    assert.ok(found, `${item.id}: "${item.answer}" is not in ${lesson.path}`);
  }
});

test('identification/README.md explains the format and how to add an item', () => {
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  for (const field of FIELDS) assert.ok(readme.includes(`- ${field}:`), `README misses the "${field}" field`);
  assert.match(readme, /## /, 'README shows the "## id" heading');
  assert.match(readme, /no code change|without a code change/i, 'README says new items need no code change');
});
