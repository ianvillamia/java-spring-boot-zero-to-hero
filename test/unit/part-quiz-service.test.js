// The Part Quiz use case with real adapters: a temp part-quizzes/ folder, the real course in
// learning/ and a temp results file. No AI anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPartQuizService } from '../../src/application/part-quiz-service.js';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { createPartQuizStore } from '../../src/infrastructure/part-quiz-store.js';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { learningDir, makeTemp, rmTemp } from './_helpers.js';

const temp = makeTemp('part-quiz-service');
test.after(() => rmTemp(temp));

const PART2 = `# Part 2 Quiz

## pq-application-context

- type: identification
- lesson: 2.1
- clue: Spring's main container that builds and hands out every bean.
- answer: \`ApplicationContext\`
- aliases: \`application context\`
- explanation: Everything Spring manages lives in it.

## pq-why-constructor-injection

- type: recall
- lesson: 2.3
- question: Why prefer constructor injection?
- model_answer: Dependencies are visible and final, and tests can pass fakes.
- key_points:
  - Visible dependencies
  - Easy unit tests

## pq-bean

- type: identification
- lesson: 2.2
- clue: Goes on a factory method in a config class.
- answer: \`@Bean\`
- explanation: For objects you create yourself.

## stray

- type: identification
- lesson: 3.1
- clue: Wrong part.
- answer: X
- explanation: Y
`;

const PART10 = `## pq-annotation

- type: identification
- lesson: 10.1
- clue: A label in code starting with an at sign.
- answer: annotation
- explanation: Metadata.
`;

const PART11 = `## pq-attack-surface

- type: identification
- lesson: 11.1
- clue: Everything an API answers that a tool could try.
- answer: attack surface
- explanation: Keep it small.
`;

const PART12 = `## pq-p95

- type: identification
- lesson: 12.1
- clue: The time 95 out of 100 requests beat.
- answer: p95
- explanation: It shows the slow tail an average hides.
`;

let n = 0;
function fresh() {
  const dir = path.join(temp, `case-${++n}`);
  const quizzes = path.join(dir, 'part-quizzes');
  fs.mkdirSync(quizzes, { recursive: true });
  fs.writeFileSync(path.join(quizzes, '02-spring-core.md'), PART2);
  fs.writeFileSync(path.join(quizzes, '10-common-annotations.md'), PART10);
  const file = path.join(dir, 'results', 'part-quizzes.json');
  let clock = Date.parse('2026-12-17T10:00:00.000Z');
  const service = createPartQuizService({
    bank: createPartQuizRepository({ partQuizzesDir: quizzes }),
    store: createPartQuizStore({ file }),
    course: createCourseRepository({ learningDir }),
    now: () => new Date((clock += 1000)),
    random: () => 0.5,
  });
  return { service, file, quizzes };
}

const allRight = { 'pq-application-context': 'ApplicationContext', 'pq-why-constructor-injection': 'Visible deps', 'pq-bean': 'bean' };
const finished = (session, typed, grades) => ({
  partId: session.partId,
  runId: session.runId,
  mode: session.mode,
  entries: session.questions.map((q) => ({ id: q.id, typed: typed[q.id] ?? '', grade: q.type === 'recall' ? grades[q.id] ?? null : null })),
});

test('statuses lists every part with a quiz: counts, no runs yet, no badge', () => {
  const { service } = fresh();
  const statuses = service.statuses();
  assert.deepEqual(Object.keys(statuses), ['02-spring-core', '10-common-annotations']);
  assert.deepEqual(statuses['02-spring-core'], { counts: { identification: 2, recall: 1, total: 3 }, attempts: 0, best: null, passed: false, badge: null });
});

test('intro gives the part, the breakdown, the best so far, problems, and the pages around the quiz', () => {
  const { service } = fresh();
  const intro = service.intro('02-spring-core');
  assert.equal(intro.partId, '02-spring-core');
  assert.equal(intro.title, 'Part 2 Quiz');
  assert.equal(intro.number, '2.7');
  assert.equal(intro.partName, '2 · Spring core');
  assert.deepEqual(intro.counts, { identification: 2, recall: 1, total: 3 });
  assert.equal(intro.status.best, null);
  assert.deepEqual(intro.problems, ['stray: lesson 3.1 is not in part 2']);
  assert.equal(intro.prev.path, '02-spring-core/06-profiles-and-configuration.md');
  assert.match(intro.next.path, /^03-fundamentals\/01-/);
  assert.equal(intro.nextPart.partId, '03-fundamentals');
});

test('intro for Part 10 continues to Part 11, Part 11 to Part 12; the last part, Part 12, has no "next part"; an unknown part has no intro', () => {
  const { service, quizzes } = fresh();
  const toPart11 = service.intro('10-common-annotations').nextPart;
  assert.equal(toPart11.partId, '11-secure-coding');
  assert.match(toPart11.path, /^11-secure-coding\/01-/);
  fs.writeFileSync(path.join(quizzes, '11-secure-coding.md'), PART11);
  const toPart12 = service.intro('11-secure-coding').nextPart;
  assert.equal(toPart12.partId, '12-performance-and-lead-scenarios');
  assert.match(toPart12.path, /^12-performance-and-lead-scenarios\/01-/);
  fs.writeFileSync(path.join(quizzes, '12-performance-and-lead-scenarios.md'), PART12);
  assert.equal(service.intro('12-performance-and-lead-scenarios').nextPart, null);
  assert.equal(service.intro('99-nope'), null);
  assert.equal(service.intro(undefined), null);
});

test('start gives the questions with their lesson labels, no answers, and a run id', () => {
  const { service } = fresh();
  const session = service.start({ partId: '02-spring-core' });
  assert.equal(session.mode, 'full');
  assert.match(session.runId, /^[a-z0-9-]+$/);
  assert.deepEqual(session.questions.map((q) => q.id), ['pq-application-context', 'pq-why-constructor-injection', 'pq-bean']);
  assert.equal(session.questions[0].lessonLabel, 'Lesson 2.1 · Inversion of Control and the ApplicationContext');
  assert.equal(session.questions[0].lessonPath, '02-spring-core/01-inversion-of-control-and-application-context.md');
  for (const q of session.questions) {
    assert.deepEqual(Object.keys(q).sort(), ['id', 'lesson', 'lessonLabel', 'lessonPath', 'number', 'prompt', 'type'], 'only the prompt, never an answer');
  }
  assert.ok(!JSON.stringify(session).includes('Visible dependencies'), 'no key points in the session');
  assert.ok(!JSON.stringify(session).includes('application context'), 'no aliases in the session');
  assert.equal(service.start({ partId: 'nope' }), null);
  assert.equal(service.start(null), null);
});

test('start with "only" is a "Retry missed only" round', () => {
  const { service } = fresh();
  const session = service.start({ partId: '02-spring-core', only: ['pq-bean'] });
  assert.equal(session.mode, 'missed');
  assert.deepEqual(session.questions.map((q) => q.id), ['pq-bean']);
});

test('submit grades Identification and hands back the expected and model answers for the review', () => {
  const { service } = fresh();
  const review = service.submit({ partId: '02-spring-core', answers: [{ id: 'pq-application-context', typed: 'applicationcontext' }, { id: 'pq-why-constructor-injection', typed: 'x' }, { id: 'pq-bean', typed: '' }] });
  assert.deepEqual(review.cards.map((c) => [c.id, c.correct]), [
    ['pq-application-context', true],
    ['pq-why-constructor-injection', null],
    ['pq-bean', false],
  ]);
  assert.equal(review.cards[0].answer, 'ApplicationContext');
  assert.deepEqual(review.cards[1].keyPoints, ['Visible dependencies', 'Easy unit tests']);
  assert.equal(review.cards[2].lessonLabel, 'Lesson 2.2 · Beans: @Component, @Bean, @Configuration');
  assert.equal(service.submit({ partId: 'nope', answers: [] }), null);
  assert.equal(service.submit({ partId: '02-spring-core', answers: 'x' }), null);
});

test('save keeps a finished full run, its best score and the pass, across a new service (restart)', () => {
  const { service, file } = fresh();
  const session = service.start({ partId: '02-spring-core' });
  const out = service.save(finished(session, allRight, { 'pq-why-constructor-injection': 'got' }));
  assert.equal(out.saved, true);
  assert.deepEqual(out.result, { correct: 3, total: 3, percent: 100, ungraded: 0, complete: true, passed: true, mode: 'full' });
  assert.equal(out.status.best, 100);
  assert.equal(out.status.passed, true);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const [attempt] = saved.quizzes['02-spring-core'].attempts;
  assert.equal(attempt.runId, session.runId);
  assert.equal(attempt.at, '2026-12-17T10:00:02.000Z');
  assert.deepEqual(attempt.missed, []);
  assert.equal(service.statuses()['02-spring-core'].best, 100);
  assert.deepEqual(service.statuses()['02-spring-core'].badge, { text: '100%', passed: true });
});

test('save records what was missed, and a lower later run never lowers the best', () => {
  const { service } = fresh();
  const first = service.start({ partId: '02-spring-core' });
  service.save(finished(first, allRight, { 'pq-why-constructor-injection': 'got' }));
  const second = service.start({ partId: '02-spring-core' });
  const out = service.save(finished(second, { 'pq-application-context': 'nope' }, { 'pq-why-constructor-injection': 'missed' }));
  assert.equal(out.result.percent, 0);
  assert.equal(out.result.passed, false);
  assert.equal(out.status.best, 100);
  assert.equal(out.status.attempts, 2);
  assert.deepEqual(out.status.last.missed, ['pq-application-context', 'pq-why-constructor-injection', 'pq-bean']);
});

test('save refuses a run with Recall cards still ungraded (nothing written)', () => {
  const { service, file } = fresh();
  const session = service.start({ partId: '02-spring-core' });
  const out = service.save(finished(session, allRight, {}));
  assert.equal(out.saved, false);
  assert.equal(out.result.complete, false);
  assert.equal(fs.existsSync(file), false);
});

test('a "full" run that does not answer every question is kept as a focused round, so it cannot raise the best', () => {
  const { service } = fresh();
  const out = service.save({ partId: '02-spring-core', runId: 'abc-1', mode: 'full', entries: [{ id: 'pq-bean', typed: 'bean', grade: null }] });
  assert.equal(out.saved, true);
  assert.equal(out.result.mode, 'missed');
  assert.equal(out.status.best, null);
});

test('save rejects anything malformed', () => {
  const { service } = fresh();
  assert.equal(service.save(null), null);
  assert.equal(service.save({ partId: 'nope', runId: 'a', entries: [{ id: 'x' }] }), null);
  assert.equal(service.save({ partId: '02-spring-core', runId: '../evil', entries: [{ id: 'pq-bean', typed: 'bean' }] }), null);
  assert.equal(service.save({ partId: '02-spring-core', runId: 'ok-1', entries: [] }), null);
  assert.equal(service.save({ partId: '02-spring-core', runId: 'ok-1', entries: [{ id: 'gone', typed: 'x' }] }), null);
});

test('saving the same run again replaces it (a Recall grade changed after the result)', () => {
  const { service } = fresh();
  const session = service.start({ partId: '02-spring-core' });
  service.save(finished(session, allRight, { 'pq-why-constructor-injection': 'got' }));
  const again = service.save(finished(session, allRight, { 'pq-why-constructor-injection': 'missed' }));
  assert.equal(again.status.attempts, 1);
  assert.equal(again.status.best, 67);
  assert.equal(again.status.passed, false);
});

test('edits to the markdown show up on the next call, no restart', () => {
  const { service, quizzes } = fresh();
  fs.appendFileSync(path.join(quizzes, '02-spring-core.md'), '\n## pq-qualifier\n\n- type: identification\n- lesson: 2.3\n- clue: Picks one bean by name.\n- answer: `@Qualifier`\n- explanation: For two beans of one type.\n');
  assert.equal(service.intro('02-spring-core').counts.total, 4);
});

test('answerKey returns every question with answers, aliases, explanations, model answers and key points', () => {
  const { service } = fresh();
  const key = service.answerKey('02-spring-core');
  assert.equal(key.partId, '02-spring-core');
  assert.equal(key.title, 'Part 2 Quiz');
  assert.equal(key.partTitle, 'Spring core');
  assert.deepEqual(key.counts, { identification: 2, recall: 1, total: 3 });
  assert.deepEqual(
    key.questions.map((q) => [q.number, q.id, q.type, q.prompt]),
    [
      [1, 'pq-application-context', 'identification', "Spring's main container that builds and hands out every bean."],
      [2, 'pq-why-constructor-injection', 'recall', 'Why prefer constructor injection?'],
      [3, 'pq-bean', 'identification', 'Goes on a factory method in a config class.'],
    ]
  );
  assert.equal(key.questions[0].answer, 'ApplicationContext');
  assert.deepEqual(key.questions[0].aliases, ['application context']);
  assert.equal(key.questions[0].explanation, 'Everything Spring manages lives in it.');
  assert.equal(key.questions[0].lessonLabel, 'Lesson 2.1 · Inversion of Control and the ApplicationContext');
  assert.equal(key.questions[1].modelAnswer, 'Dependencies are visible and final, and tests can pass fakes.');
  assert.deepEqual(key.questions[1].keyPoints, ['Visible dependencies', 'Easy unit tests']);
  assert.equal(key.questions[2].answer, '@Bean');
  assert.deepEqual(key.questions[2].aliases, []);
  assert.equal(service.answerKey('nope'), null);
  assert.equal(service.answerKey(undefined), null);
});

test('answerKey does not save an attempt or change the best score or badge', () => {
  const { service, file } = fresh();
  const before = service.statuses()['02-spring-core'];
  service.answerKey('02-spring-core');
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(service.statuses()['02-spring-core'], before);
  assert.equal(before.best, null);
  assert.equal(before.attempts, 0);
  assert.equal(before.badge, null);
});

test('answerKey leaves an existing best score alone', () => {
  const { service } = fresh();
  const session = service.start({ partId: '02-spring-core' });
  service.save(finished(session, allRight, { 'pq-why-constructor-injection': 'got' }));
  const afterSave = service.statuses()['02-spring-core'];
  service.answerKey('02-spring-core');
  assert.deepEqual(service.statuses()['02-spring-core'], afterSave);
  assert.equal(afterSave.best, 100);
  assert.equal(afterSave.attempts, 1);
});

test('edits to the markdown show up in the answer key on the next call', () => {
  const { service, quizzes } = fresh();
  fs.appendFileSync(path.join(quizzes, '02-spring-core.md'), '\n## pq-qualifier\n\n- type: identification\n- lesson: 2.3\n- clue: Picks one bean by name.\n- answer: `@Qualifier`\n- aliases: `Qualifier`\n- explanation: For two beans of one type.\n');
  const key = service.answerKey('02-spring-core');
  assert.equal(key.counts.total, 4);
  const added = key.questions.find((q) => q.id === 'pq-qualifier');
  assert.equal(added.answer, '@Qualifier');
  assert.deepEqual(added.aliases, ['Qualifier']);
});
