// The course catalog: pure rules, plus one check against the real learning/ folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildCatalog, partInfo, partName, lessonNumber, lessonLabel, cleanTitle, readingOrder, neighbours, resumePath } from '../../src/core/course/catalog.js';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { learningDir, questionsDir, snippetsDir } from './_helpers.js';

const entries = [
  { path: 'GLOSSARY.md', title: '# Glossary' },
  { path: 'README.md', title: '# Welcome' },
  { path: 'OUTLINE.md', title: '# Outline' },
  { path: 'extra/01-build-tools.md', title: '# E.1 Build tools' },
  { path: '05-data/02-transactions.md', title: '# 5.2 Transactions' },
  { path: '05-data/01-jdbc.md', title: '# 5.1 JDBC' },
  { path: '02-spring-core/01-beans.md', title: '# 2.1 Beans' },
  { path: 'notes/readme.md', title: '# ignored folder' },
  { path: 'STRAY.md', title: '# not a start page' },
  { path: '02-spring-core/deep/x.md', title: '# too deep' },
];

test('partInfo reads the number, code and title from a folder name', () => {
  assert.deepEqual(partInfo('05-data'), { number: 5, code: '5', title: 'Data' });
  assert.deepEqual(partInfo('02-spring-core'), { number: 2, code: '2', title: 'Spring core' });
  assert.deepEqual(partInfo('extra'), { number: 99, code: 'E', title: 'Extra' });
});

test('partName is "number · Title", and just "Extra" for the extra part', () => {
  assert.equal(partName('05-data'), '5 · Data');
  assert.equal(partName('extra'), 'Extra');
});

test('lessonNumber and lessonLabel come from the file path', () => {
  assert.equal(lessonNumber('02-spring-core/03-dependency-injection.md'), '2.3');
  assert.equal(lessonNumber('extra/01-build-tools.md'), 'E.1');
  assert.equal(lessonNumber('README.md'), '');
  assert.equal(lessonLabel('02-spring-core/03-dependency-injection.md'), 'Lesson 2.3 · Dependency injection');
  assert.equal(lessonLabel('README.md'), 'Welcome');
  assert.equal(lessonLabel('GLOSSARY.md'), 'Glossary');
});

test('cleanTitle drops the heading marks and the number', () => {
  assert.equal(cleanTitle('# 5.2 Transactions', '05-data/02-transactions.md'), 'Transactions');
  assert.equal(cleanTitle('# E.1 Build tools', 'extra/01-build-tools.md'), 'Build tools');
  assert.equal(cleanTitle('## Plain title', '05-data/02-transactions.md'), 'Plain title');
});

test('cleanTitle falls back to the file name, or the start page title', () => {
  assert.equal(cleanTitle('', '05-data/02-transactions.md'), 'Transactions');
  assert.equal(cleanTitle(undefined, 'OUTLINE.md'), 'Course outline');
});

test('buildCatalog sorts start pages and parts, and skips files that are not lessons', () => {
  const catalog = buildCatalog(entries);
  assert.deepEqual(catalog.start.map((s) => s.path), ['README.md', 'OUTLINE.md', 'GLOSSARY.md']);
  assert.deepEqual(catalog.parts.map((p) => p.id), ['02-spring-core', '05-data', 'extra']);
  assert.deepEqual(catalog.parts[1].lessons.map((l) => l.path), ['05-data/01-jdbc.md', '05-data/02-transactions.md']);
  assert.deepEqual(catalog.parts[1].lessons[1], {
    path: '05-data/02-transactions.md',
    title: 'Transactions',
    number: '5.2',
    label: 'Lesson 5.2 · Transactions',
  });
  assert.equal(catalog.parts[2].code, 'E');
});

test('readingOrder lists the start pages, then every lesson part by part', () => {
  const order = readingOrder(buildCatalog(entries)).map((l) => l.path);
  assert.deepEqual(order, [
    'README.md',
    'OUTLINE.md',
    'GLOSSARY.md',
    '02-spring-core/01-beans.md',
    '05-data/01-jdbc.md',
    '05-data/02-transactions.md',
    'extra/01-build-tools.md',
  ]);
});

test('neighbours gives the previous and next page, or null at the ends', () => {
  const catalog = buildCatalog(entries);
  const mid = neighbours(catalog, '05-data/01-jdbc.md');
  assert.equal(mid.prev.path, '02-spring-core/01-beans.md');
  assert.equal(mid.next.path, '05-data/02-transactions.md');
  assert.equal(neighbours(catalog, 'README.md').prev, null);
  assert.equal(neighbours(catalog, 'extra/01-build-tools.md').next, null);
  assert.deepEqual(neighbours(catalog, 'nope.md'), { prev: null, next: null });
});

test('resumePath returns the last page if it still exists, else the first page', () => {
  const catalog = buildCatalog(entries);
  assert.equal(resumePath(catalog, '05-data/02-transactions.md'), '05-data/02-transactions.md');
  assert.equal(resumePath(catalog, 'deleted/01-gone.md'), 'README.md');
  assert.equal(resumePath(catalog, null), 'README.md');
  assert.equal(resumePath({ start: [], parts: [] }, null), null);
});

test('the real learning/ folder: 3 start pages, Parts 1 to 12, then Extra', () => {
  const catalog = createCourseRepository({ learningDir }).catalog();
  assert.deepEqual(catalog.start.map((s) => s.path), ['README.md', 'OUTLINE.md', 'GLOSSARY.md']);
  assert.equal(catalog.parts.length, 13);
  assert.equal(catalog.parts.at(-2).id, '12-performance-and-lead-scenarios');
  assert.equal(catalog.parts.at(-1).id, 'extra');
  assert.equal(catalog.parts.at(-1).title, 'Extra');
  for (const part of catalog.parts) assert.ok(part.lessons.length > 0, `${part.id} has lessons`);
});

test('every lesson used by the quiz and snippet banks exists in the catalog', () => {
  const catalog = createCourseRepository({ learningDir }).catalog();
  const known = new Set(readingOrder(catalog).map((l) => l.path));
  const sources = [];
  for (const level of ['easy', 'medium', 'hard']) {
    const questions = JSON.parse(fs.readFileSync(path.join(questionsDir, `${level}.json`), 'utf8'));
    for (const list of Object.values(questions.versions)) sources.push(...list.map((q) => [q.id, q.source]));
    const snippets = JSON.parse(fs.readFileSync(path.join(snippetsDir, `${level}.json`), 'utf8'));
    sources.push(...snippets.snippets.map((s) => [s.id, s.source]));
  }
  assert.ok(sources.length > 100);
  for (const [id, source] of sources) assert.ok(known.has(source), `${id}: ${source} is not in the catalog`);
});
