// The real learning/ folder and the content folders that point into it: every relative link
// resolves, a link labelled "3.2 ..." goes to lesson 3.2, every lesson heading carries its
// file's number, each lesson number is used once per part, no part has a checkpoint lesson,
// and OUTLINE.md lists every lesson in reading order. Run after adding, renaming or
// moving a lesson.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { readingOrder } from '../../src/core/course/catalog.js';
import { root, learningDir } from './_helpers.js';

const course = createCourseRepository({ learningDir });
const catalog = course.catalog();
const CONTENT_DIRS = ['learning', 'part-quizzes', 'identification', 'drills'];

function markdownFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...markdownFiles(full));
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

// Link targets in a markdown text that point at another file: no web links, no "#section"
// links, and nothing inside fenced code blocks. A "#section" after a file path is dropped.
function fileLinks(text) {
  const prose = text.replace(/```[\s\S]*?```/g, '');
  return [...prose.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((match) => match[1])
    .filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('#'))
    .map((target) => target.split('#')[0]);
}

test('every relative link in learning/ and the quiz folders points to a file that exists', () => {
  const broken = [];
  for (const dir of CONTENT_DIRS) {
    for (const file of markdownFiles(path.join(root, dir))) {
      for (const target of fileLinks(fs.readFileSync(file, 'utf8'))) {
        if (!fs.existsSync(path.resolve(path.dirname(file), decodeURI(target)))) {
          broken.push(`${path.relative(root, file)} -> ${target}`);
        }
      }
    }
  }
  assert.deepEqual(broken, [], `broken links:\n${broken.join('\n')}`);
});

// The number a label or heading starts with: "3.2 Controller, service, repository" -> "3.2".
const leadingNumber = (text) => (String(text).match(/^((?:\d+|E)\.\d+)(?!\.?\d)/) || [])[1] || null;

test('a link labelled with a lesson number points at that very lesson', () => {
  const lessonAt = new Map(
    catalog.parts.flatMap((part) => part.lessons).map((lesson) => [path.join(learningDir, lesson.path), lesson.number]),
  );
  const wrong = [];
  for (const dir of CONTENT_DIRS) {
    for (const file of markdownFiles(path.join(root, dir))) {
      const prose = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
      for (const [, label, target] of prose.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
        const said = leadingNumber(label);
        const actual = lessonAt.get(path.resolve(path.dirname(file), decodeURI(target.split('#')[0])));
        if (said && actual && said !== actual) {
          wrong.push(`${path.relative(root, file)}: [${label}] goes to lesson ${actual}`);
        }
      }
    }
  }
  assert.deepEqual(wrong, [], `link label and target disagree:\n${wrong.join('\n')}`);
});

test("every lesson heading carries its file's lesson number", () => {
  const wrong = [];
  for (const lesson of catalog.parts.flatMap((part) => part.lessons)) {
    const heading = (course.readLesson(lesson.path).match(/^#\s+(.+)$/m) || [])[1] || '';
    const said = leadingNumber(heading);
    if (said !== lesson.number) {
      wrong.push(`${lesson.path}: heading "${heading}" but the file is lesson ${lesson.number}`);
    }
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('no two lessons in a part share a number', () => {
  for (const part of catalog.parts) {
    const numbers = part.lessons.map((lesson) => lesson.number);
    const twice = numbers.filter((number, i) => numbers.indexOf(number) !== i);
    assert.deepEqual(twice, [], `${part.id}: lesson ${twice.join(', ')} is used by more than one file`);
  }
});

test('no part has a checkpoint lesson', () => {
  const checkpoints = catalog.parts.flatMap((part) => part.lessons)
    .filter((lesson) => /checkpoint/.test(lesson.path.split('/')[1]))
    .map((lesson) => lesson.path);
  assert.deepEqual(checkpoints, []);
});

// Part 3 teaches each core layer in its own lesson, right after the main class (3.2), and the
// rest of the part follows them.
const PART_3 = [
  '01-spring-initializr-and-common-starters.md',
  '02-main-class-and-springbootapplication.md',
  '03-controller-layer.md',
  '04-service-layer.md',
  '05-repository-layer.md',
  '06-dtos-vs-entities.md',
  '07-validation.md',
  '08-error-handling.md',
  '09-package-structure-by-feature.md',
  '10-layered-architecture-and-how-it-all-connects.md',
];
const LESSON_SECTIONS = [
  '1. What it is',
  '2. Why it matters',
  '3. How it works',
  '4. Notes app example',
  '5. Common beginner mistakes',
  '6. Interview corner',
  '7. Quick recap',
  '8. Next up',
];
const part3 = () => catalog.parts.find((part) => part.id === '03-fundamentals').lessons;
const fileOf = (lesson) => lesson.path.split('/')[1];

test('Part 3 gives the controller, service and repository layers one lesson each, 3.3 to 3.5', () => {
  assert.deepEqual(part3().map(fileOf), PART_3);
  assert.deepEqual(
    part3().slice(2, 5).map((lesson) => `${lesson.number} ${lesson.title}`),
    ['3.3 Controller layer', '3.4 Service layer', '3.5 Repository layer'],
  );
});

test('each layer lesson has the eight sections, builds on the lesson before it and hands over to the next', () => {
  const lessons = part3();
  for (const at of [2, 3, 4]) {
    const { path: where } = lessons[at];
    const text = course.readLesson(where);
    assert.deepEqual([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]), LESSON_SECTIONS, `${where}: sections`);
    const buildsOn = (text.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn.includes(`(${fileOf(lessons[at - 1])})`), `${where}: "Builds on" doesn't link ${fileOf(lessons[at - 1])}`);
    const nextUp = text.slice(text.indexOf('## 8. Next up'));
    assert.ok(nextUp.includes(`(${fileOf(lessons[at + 1])})`), `${where}: "Next up" doesn't link ${fileOf(lessons[at + 1])}`);
  }
});

test('3.10 ties the part together: it builds on each layer lesson, 3.3, 3.4 and 3.5', () => {
  const text = course.readLesson(`03-fundamentals/${PART_3[9]}`);
  const buildsOn = (text.match(/^> Builds on:.*$/m) || [''])[0];
  for (const file of PART_3.slice(2, 5)) assert.ok(buildsOn.includes(`(${file})`), `3.10 "Builds on" doesn't link ${file}`);
});

// Part 8 ends at 8.8. The WebFlux lesson (8.9) was removed, so Part 9 now follows 8.8 directly.
const PART_8 = [
  '01-design-patterns-in-spring.md',
  '02-performance-pools-virtual-threads.md',
  '03-concurrency-and-consistency.md',
  '04-monolith-modular-microservices.md',
  '05-spring-cloud.md',
  '06-messaging-event-driven.md',
  '07-observability.md',
  '08-docker-kubernetes-12-factor.md',
];
const part8 = () => catalog.parts.find((part) => part.id === '08-senior').lessons;

test('Part 8 has eight lessons, 8.1 to 8.8, and the WebFlux lesson 8.9 is gone', () => {
  assert.deepEqual(part8().map(fileOf), PART_8);
  assert.deepEqual(part8().map((lesson) => lesson.number), PART_8.map((_, i) => `8.${i + 1}`));
  assert.equal(fs.existsSync(path.join(learningDir, '08-senior', '09-reactive-webflux.md')), false);
});

test('nothing points at the removed 8.9 WebFlux lesson: no links, quiz cards, identification items or quiz-bank sources', () => {
  const files = [
    ...CONTENT_DIRS.flatMap((dir) => markdownFiles(path.join(root, dir))),
    ...['quiz/questions', 'quiz/snippets'].flatMap((dir) =>
      fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => path.join(root, dir, f))),
  ];
  const found = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const pattern of [/09-reactive-webflux/, /\bWebFlux\b/i, /^- lesson: 8\.9$/m, /\[8\.9 /]) {
      if (pattern.test(text)) found.push(`${path.relative(root, file)} matches ${pattern}`);
    }
  }
  assert.deepEqual(found, [], found.join('\n'));
  const readme = fs.readFileSync(path.join(learningDir, 'README.md'), 'utf8');
  const row = readme.split('\n').find((line) => line.startsWith('| 8 |')) || '';
  assert.doesNotMatch(row, /reactive/i, 'the course README still lists reactive programming in Part 8');
});

test('every Part 8 lesson keeps the eight sections, builds on the lesson before it and hands over to the next', () => {
  const lessons = part8();
  lessons.forEach((lesson, i) => {
    const text = course.readLesson(lesson.path);
    const sections = [...text.replace(/```[\s\S]*?```/g, '').matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(sections, LESSON_SECTIONS, `${lesson.path}: sections`);
    const buildsOn = (text.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn, `${lesson.path}: no "> Builds on:" line`);
    if (i > 0) assert.ok(buildsOn.includes(`(${fileOf(lessons[i - 1])})`), `${lesson.path}: "Builds on" doesn't link ${fileOf(lessons[i - 1])}`);
    const nextUp = text.slice(text.indexOf('## 8. Next up'));
    if (i < lessons.length - 1) assert.ok(nextUp.includes(`(${fileOf(lessons[i + 1])})`), `${lesson.path}: "Next up" doesn't link ${fileOf(lessons[i + 1])}`);
  });
});

test("8.8 hands over to Part 9's first lesson, since Part 8 now ends there", () => {
  const first9 = catalog.parts.find((part) => part.id === '09-testing').lessons[0];
  const text = course.readLesson(`08-senior/${PART_8[7]}`);
  const nextUp = text.slice(text.indexOf('## 8. Next up'));
  assert.ok(nextUp.includes(`(../${first9.path})`), `"Next up" doesn't link ../${first9.path}`);
  assert.doesNotMatch(nextUp, /8\.9|reactive|WebFlux/i);
});

test('OUTLINE.md lists every lesson exactly once, in reading order', () => {
  const outline = fs.readFileSync(path.join(learningDir, 'OUTLINE.md'), 'utf8');
  const listed = [...outline.matchAll(/^- \[[ x]\] \[[^\]]+\]\(([^)]+)\)/gm)].map((match) => match[1]);
  const lessons = readingOrder(catalog).filter((page) => page.number).map((page) => page.path);
  assert.deepEqual(listed, lessons);
});
