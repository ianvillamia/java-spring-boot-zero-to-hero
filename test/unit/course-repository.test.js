// The course repository: reads learning/ and refuses anything outside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { learningDir, makeTemp, rmTemp } from './_helpers.js';

const course = createCourseRepository({ learningDir });

test('readLesson returns the markdown of a real lesson', () => {
  const text = course.readLesson('README.md');
  assert.equal(typeof text, 'string');
  assert.ok(text.length > 50);
});

test('readLesson refuses paths that leave learning/', () => {
  assert.equal(course.readLesson('../package.json'), null);
  assert.equal(course.readLesson('../../etc/passwd'), null);
  assert.equal(course.readLesson('02-spring-core/../../package.json'), null);
  assert.equal(course.readLesson(path.join(learningDir, '..', 'README.md')), null);
});

test('readLesson refuses files that are not markdown, and missing files', () => {
  assert.equal(course.readLesson('../package.json'), null);
  assert.equal(course.readLesson('nope.md'), null);
  assert.equal(course.readLesson('02-spring-core'), null);
  assert.equal(course.readLesson(null), null);
  assert.equal(course.readLesson(42), null);
});

test('a folder next to learning/ with a similar name is not inside it', () => {
  const temp = makeTemp('course');
  try {
    fs.mkdirSync(path.join(temp, 'learning'));
    fs.mkdirSync(path.join(temp, 'learning-secret'));
    fs.writeFileSync(path.join(temp, 'learning', 'ok.md'), '# ok');
    fs.writeFileSync(path.join(temp, 'learning-secret', 'no.md'), '# no');
    const repo = createCourseRepository({ learningDir: path.join(temp, 'learning') });
    assert.equal(repo.readLesson('ok.md'), '# ok');
    assert.equal(repo.readLesson('../learning-secret/no.md'), null);
  } finally {
    rmTemp(temp);
  }
});

test('relative gives a clean lesson path', () => {
  assert.equal(course.relative('02-spring-core/../README.md'), 'README.md');
});

test('the catalog is read fresh, so a new lesson shows up without a restart', () => {
  const temp = makeTemp('course');
  try {
    fs.mkdirSync(path.join(temp, '01-intro'));
    fs.writeFileSync(path.join(temp, 'README.md'), '# Welcome');
    const repo = createCourseRepository({ learningDir: temp });
    assert.equal(repo.catalog().parts.length, 0);
    fs.mkdirSync(path.join(temp, '02-more'));
    fs.writeFileSync(path.join(temp, '01-intro', '01-a.md'), '# 1.1 A');
    fs.writeFileSync(path.join(temp, '02-more', '01-b.md'), '# 2.1 B');
    assert.deepEqual(repo.catalog().parts.map((p) => p.id), ['01-intro', '02-more']);
  } finally {
    rmTemp(temp);
  }
});
