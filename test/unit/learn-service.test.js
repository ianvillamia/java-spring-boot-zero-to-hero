// Learn mode service, with the real course, the real markdown renderer and a temp user-state folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLearnService } from '../../src/application/learn-service.js';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createMarkdownRenderer } from '../../src/infrastructure/markdown.js';
import { createUserState } from '../../src/infrastructure/user-state.js';
import { learningDir, makeTemp, rmTemp } from './_helpers.js';

const tempDir = makeTemp('learn');
test.after(() => rmTemp(tempDir));

const course = createCourseRepository({ learningDir });
const fresh = (name) => {
  const userState = createUserState({ dir: `${tempDir}/${name}` });
  return { userState, learn: createLearnService({ course, markdown: createMarkdownRenderer(), userState }) };
};

const second = () => course.catalog().parts[0].lessons[1].path;

test('overview gives the catalog, nothing read yet, and the welcome page to resume', () => {
  const { learn } = fresh('overview');
  const o = learn.overview();
  assert.equal(o.catalog.parts.length, 13); // Parts 1 to 12, then Extra
  assert.deepEqual(o.read, []);
  assert.equal(o.progress.overall.read, 0);
  assert.equal(o.resumePath, 'README.md');
});

test('open returns the lesson as html with neighbours and read state', () => {
  const { learn } = fresh('open');
  const lesson = learn.open('README.md');
  assert.equal(lesson.path, 'README.md');
  assert.match(lesson.html, /<h1/);
  assert.equal(lesson.prev, null);
  assert.equal(lesson.next.path, 'OUTLINE.md');
  assert.equal(lesson.isRead, false);
  assert.equal(lesson.scroll, 0);
  assert.equal(lesson.part, null);

  const inPart = learn.open(second());
  assert.ok(inPart.part && inPart.part.id);
  assert.ok(inPart.prev && inPart.next);
  assert.match(inPart.number, /^\d+\.2$/);
});

test('open refuses paths outside learning/ and files that are not markdown', () => {
  const { learn } = fresh('guard');
  assert.equal(learn.open('../package.json'), null);
  assert.equal(learn.open('../README.md'), null);
  assert.equal(learn.open('../../etc/passwd'), null);
  assert.equal(learn.open('missing.md'), null);
});

test('markRead updates the progress, and can undo it', () => {
  const { learn } = fresh('read');
  const path = second();
  const done = learn.markRead(path, true);
  assert.deepEqual(done.read, [path]);
  assert.equal(done.progress.overall.read, 1);
  assert.equal(learn.open(path).isRead, true);
  assert.deepEqual(learn.overview().read, [path]);
  const undone = learn.markRead(path, false);
  assert.deepEqual(undone.read, []);
  assert.equal(undone.progress.overall.read, 0);
});

test('remember stores the last page and clamps the scroll position to 0..1', () => {
  const { learn, userState } = fresh('remember');
  const path = second();
  assert.equal(learn.remember({ path, scroll: 0.4 }), true);
  assert.equal(learn.open(path).scroll, 0.4);
  learn.remember({ path, scroll: 7 });
  assert.equal(learn.open(path).scroll, 1);
  learn.remember({ path, scroll: -3 });
  assert.equal(learn.open(path).scroll, 0);
  assert.equal(userState.readLearning().lastPath, path);
});

test('remember ignores a missing path or a non-number scroll', () => {
  const { learn, userState } = fresh('remember-bad');
  learn.remember({ path: 'README.md', scroll: 0.5 });
  learn.remember({ scroll: 0.9 });
  learn.remember({ path: 'OUTLINE.md', scroll: 'far' });
  const state = userState.readLearning();
  assert.equal(state.lastPath, 'OUTLINE.md');
  assert.deepEqual(state.scroll, { 'README.md': 0.5 });
});

test('overview resumes at the last lesson, unless it no longer exists', () => {
  const { learn } = fresh('resume');
  const path = second();
  learn.remember({ path, scroll: 0 });
  assert.equal(learn.overview().resumePath, path);
  learn.remember({ path: 'deleted/01-gone.md', scroll: 0 });
  assert.equal(learn.overview().resumePath, 'README.md');
});

// ---------- Part Quizzes in the course (sidebar data and Back/Next) ----------

const quizPort = {
  statuses: () => ({
    '02-spring-core': { counts: { identification: 5, recall: 5, total: 10 }, attempts: 1, best: 80, passed: false, badge: { text: '80%', passed: false } },
    '03-fundamentals': { counts: { identification: 5, recall: 5, total: 10 }, attempts: 0, best: null, passed: false, badge: null },
  }),
};
const withQuizzes = (name) => {
  const userState = createUserState({ dir: `${tempDir}/${name}` });
  return createLearnService({ course, markdown: createMarkdownRenderer(), userState, partQuizzes: quizPort });
};
const lessonsOf = (partId) => course.catalog().parts.find((p) => p.id === partId).lessons;

test('overview carries every part quiz\'s status for the sidebar badges', () => {
  const o = withQuizzes('quiz-overview').overview();
  assert.deepEqual(Object.keys(o.quizzes), ['02-spring-core', '03-fundamentals']);
  assert.deepEqual(o.quizzes['02-spring-core'].badge, { text: '80%', passed: false });
});

test('Next on a part\'s last lesson (2.6) opens that part\'s quiz (2.7 · Part 2 Quiz)', () => {
  const last = lessonsOf('02-spring-core').at(-1);
  assert.equal(last.number, '2.6');
  const lesson = withQuizzes('quiz-next').open(last.path);
  assert.deepEqual(lesson.next, { quiz: '02-spring-core', number: '2.7', title: 'Part 2 Quiz' });
});

test('Back on the next part\'s first lesson (3.1) goes to the quiz before it', () => {
  const lesson = withQuizzes('quiz-prev').open(lessonsOf('03-fundamentals')[0].path);
  assert.equal(lesson.prev.quiz, '02-spring-core');
});

test('a part without a quiz keeps its plain Back/Next, and every lesson stays open (nothing is locked)', () => {
  const learn = withQuizzes('quiz-none');
  const lesson = learn.open(lessonsOf('01-history-and-why').at(-1).path);
  assert.equal(lesson.next.path, lessonsOf('02-spring-core')[0].path);
  for (const part of course.catalog().parts) for (const l of part.lessons) assert.ok(learn.open(l.path), `${l.path} did not open`);
});

test('without a part-quiz port the course is exactly as before', () => {
  const { learn } = fresh('quiz-port-missing');
  assert.deepEqual(learn.overview().quizzes, {});
  const lesson = learn.open(lessonsOf('02-spring-core').at(-1).path);
  assert.equal(lesson.next.path, lessonsOf('03-fundamentals')[0].path);
});
