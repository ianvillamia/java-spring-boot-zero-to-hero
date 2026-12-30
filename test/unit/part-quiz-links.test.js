// Part Quizzes in the Learn course: each part's quiz comes right after its last lesson
// (2.7 · Part 2 Quiz after 2.6), in the sidebar and in Back/Next. Nothing is ever locked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCatalog } from '../../src/core/course/catalog.js';
import { quizNumber, quizTitle, courseOrder, courseNeighbours, sidebarEntries, nextPartStart } from '../../src/core/part-quiz/course-links.js';

const catalog = buildCatalog([
  { path: 'README.md', title: '# Welcome' },
  { path: '01-history-and-why/01-life-before-spring.md', title: '# 1.1 Life before Spring' },
  { path: '01-history-and-why/02-spring-arrives-2003.md', title: '# 1.2 Spring arrives' },
  { path: '02-spring-core/01-ioc.md', title: '# 2.1 IoC' },
  { path: '02-spring-core/02-beans.md', title: '# 2.2 Beans' },
  { path: '02-spring-core/03-di.md', title: '# 2.3 DI' },
  { path: '10-common-annotations/01-what.md', title: '# 10.1 What' },
  { path: 'extra/01-build-tools.md', title: '# E.1 Build tools' },
]);
const [part1, part2, part10, extra] = catalog.parts;
const withQuizzes = (ids) => (partId) => ids.includes(partId);

test('a part quiz is numbered right after the part\'s last lesson and named by part', () => {
  assert.equal(quizNumber(part2), '2.4');
  assert.equal(quizTitle(part2), 'Part 2 Quiz');
  assert.equal(quizNumber(part10), '10.2');
  assert.equal(quizTitle(part10), 'Part 10 Quiz');
  assert.equal(quizTitle(extra), 'Extra Quiz');
});

test('courseOrder puts each quiz after its part\'s lessons, only for parts that have one', () => {
  const order = courseOrder(catalog, withQuizzes(['01-history-and-why', '02-spring-core', '10-common-annotations']));
  assert.deepEqual(
    order.map((e) => e.quiz || e.path),
    [
      'README.md',
      '01-history-and-why/01-life-before-spring.md',
      '01-history-and-why/02-spring-arrives-2003.md',
      '01-history-and-why',
      '02-spring-core/01-ioc.md',
      '02-spring-core/02-beans.md',
      '02-spring-core/03-di.md',
      '02-spring-core',
      '10-common-annotations/01-what.md',
      '10-common-annotations',
      'extra/01-build-tools.md',
    ]
  );
  const quiz = order.find((e) => e.quiz === '02-spring-core');
  assert.deepEqual(quiz, { quiz: '02-spring-core', number: '2.4', title: 'Part 2 Quiz' });
});

test('Next on a part\'s last lesson goes to its quiz, and Back on the next part\'s first lesson comes back to it', () => {
  const has = withQuizzes(['01-history-and-why', '02-spring-core']);
  const last = courseNeighbours(catalog, has, { path: '02-spring-core/03-di.md' });
  assert.deepEqual(last.next, { quiz: '02-spring-core', number: '2.4', title: 'Part 2 Quiz' });
  assert.equal(last.prev.path, '02-spring-core/02-beans.md');
  const firstOfNext = courseNeighbours(catalog, has, { path: '10-common-annotations/01-what.md' });
  assert.equal(firstOfNext.prev.quiz, '02-spring-core');
});

test('a quiz\'s own neighbours are its part\'s last lesson and the next part\'s first lesson', () => {
  const around = courseNeighbours(catalog, withQuizzes(['02-spring-core']), { quiz: '02-spring-core' });
  assert.equal(around.prev.path, '02-spring-core/03-di.md');
  assert.equal(around.next.path, '10-common-annotations/01-what.md');
});

test('with no quiz for a part, Next on its last lesson is the next part as before', () => {
  const { next } = courseNeighbours(catalog, withQuizzes([]), { path: '02-spring-core/03-di.md' });
  assert.equal(next.path, '10-common-annotations/01-what.md');
  assert.deepEqual(courseNeighbours(catalog, withQuizzes([]), { quiz: '02-spring-core' }), { prev: null, next: null });
});

test('sidebarEntries appends the quiz row after the lessons, with no badge before the first run', () => {
  const entries = sidebarEntries(part2, { '02-spring-core': { best: null, passed: false } });
  assert.deepEqual(entries.map((e) => [e.kind, e.number, e.title]), [
    ['lesson', '2.1', 'IoC'],
    ['lesson', '2.2', 'Beans'],
    ['lesson', '2.3', 'DI'],
    ['quiz', '2.4', 'Part 2 Quiz'],
  ]);
  assert.equal(entries[3].partId, '02-spring-core');
  assert.equal(entries[3].badge, null);
});

test('sidebarEntries shows the best score, and a pass once it reached 90%', () => {
  assert.deepEqual(sidebarEntries(part2, { '02-spring-core': { best: 80, passed: false } }).at(-1).badge, { text: '80%', passed: false });
  assert.deepEqual(sidebarEntries(part2, { '02-spring-core': { best: 95, passed: true } }).at(-1).badge, { text: '95%', passed: true });
});

test('sidebarEntries has no quiz row for a part without a quiz', () => {
  assert.deepEqual(sidebarEntries(part1, {}).map((e) => e.kind), ['lesson', 'lesson']);
  assert.deepEqual(sidebarEntries(part1, undefined).map((e) => e.kind), ['lesson', 'lesson']);
});

test('nextPartStart is the first lesson of the next numbered part; none after Part 10 (Extra is not a part to continue to)', () => {
  assert.deepEqual(nextPartStart(catalog, '01-history-and-why'), { partId: '02-spring-core', code: '2', title: 'Spring core', path: '02-spring-core/01-ioc.md', lessonTitle: 'IoC' });
  assert.equal(nextPartStart(catalog, '02-spring-core').partId, '10-common-annotations');
  assert.equal(nextPartStart(catalog, '10-common-annotations'), null);
  assert.equal(nextPartStart(catalog, 'nope'), null);
});
