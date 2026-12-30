// The identification repository reads identification/ fresh on every call, and the
// use case starts sessions, checks answers locally, gives hints and saves tries.
// Everything runs against temp folders; the real results/ folder is never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import { createIdentificationService } from '../../src/application/identification-service.js';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createResultsStore } from '../../src/infrastructure/results-store.js';
import * as S from '../../src/core/identification/session.js';
import { learningDir, realResults, makeTemp, rmTemp } from './_helpers.js';

const item = (id, lesson, answer, aliases = '') => `
## ${id}

- lesson: ${lesson}
- answer: \`${answer}\`
${aliases ? `- aliases: ${aliases}\n` : ''}- v1: Definition clue number ${lesson}.
- v2: Scenario clue number ${lesson}.
- explanation: Why it matters.
`;

function write(dir, rel, text) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}

// ---------- repository ----------

test('a missing identification folder gives an empty catalog', () => {
  const temp = makeTemp('ident');
  try {
    assert.deepEqual(createIdentificationRepository({ identificationDir: path.join(temp, 'nope') }).catalog(), { parts: [], problems: [] });
  } finally {
    rmTemp(temp);
  }
});

test('a new or edited markdown file shows up without a restart; README.md is skipped', () => {
  const temp = makeTemp('ident');
  try {
    write(temp, 'README.md', '# How to add items\n\n## example-item\n\n- lesson: 1.1\n');
    write(temp, '02-spring-core.md', `# Spring core\n${item('bean', '2.2', '@Bean')}`);
    const repo = createIdentificationRepository({ identificationDir: temp });
    assert.deepEqual(repo.catalog().parts.map((p) => [p.id, p.items.length]), [['02-spring-core', 1]]);
    write(temp, '05-data.md', `# Data\n${item('entity', '5.1', '@Entity')}`);
    write(temp, '02-spring-core.md', `# Spring core\n${item('bean', '2.2', '@Bean')}${item('component', '2.2', '@Component')}`);
    assert.deepEqual(repo.catalog().parts.map((p) => [p.id, p.items.length]), [['02-spring-core', 2], ['05-data', 1]]);
    assert.deepEqual(repo.catalog().problems, []);
  } finally {
    rmTemp(temp);
  }
});

// ---------- use case ----------

function setup() {
  const temp = makeTemp('ident-service');
  const dir = path.join(temp, 'identification');
  write(dir, '02-spring-core.md', `# Spring core\n${item('bean', '2.2', '@Bean')}${item('component', '2.2', '@Component', '`Component`')}${item('qualifier', '2.3', '@Qualifier')}`);
  write(dir, '05-data.md', `# Data\n${item('entity', '5.1', '@Entity')}${item('osiv', '5.3', 'Open Session in View', '`OSIV`')}`);
  const results = createResultsStore({ resultsDir: path.join(temp, 'results') });
  assert.notEqual(results.dir, realResults);
  let seed = 3;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const service = createIdentificationService({
    bank: createIdentificationRepository({ identificationDir: dir }),
    results,
    course: createCourseRepository({ learningDir }),
    random,
  });
  return { temp, dir, results, service };
}

test('overview lists the parts with their item counts, the versions and sizes, and no tries yet', () => {
  const { temp, service } = setup();
  try {
    const o = service.overview();
    assert.deepEqual(o.parts.map((p) => [p.id, p.name, p.count]), [['02-spring-core', '2 · Spring core', 3], ['05-data', '5 · Data', 2]]);
    assert.equal(o.total, 5);
    assert.deepEqual(o.versions, [
      { id: 'v1', name: 'Version 1 (Definitions)' },
      { id: 'v2', name: 'Version 2 (Scenarios)' },
      { id: 'mix', name: 'Mix (random v1/v2)' },
    ]);
    assert.deepEqual(o.sizes, [10, 20, 'all']);
    assert.deepEqual(o.stats, { attempts: 0, bestScore: null, lastScore: null, lastAt: null });
    assert.deepEqual(o.problems, []);
  } finally {
    rmTemp(temp);
  }
});

test('start picks questions with the lesson tag (path and label from learning/), never the answer', () => {
  const { temp, service } = setup();
  try {
    const session = service.start({ parts: '02-spring-core', version: 'v2', size: 10 });
    assert.equal(session.questions.length, 3);
    const bean = session.questions.find((q) => q.id === 'bean');
    assert.equal(bean.clue, 'Scenario clue number 2.2.');
    assert.equal(bean.lessonPath, '02-spring-core/02-beans-component-bean-configuration.md');
    assert.match(bean.lessonLabel, /^Lesson 2\.2 · /);
    assert.ok(!JSON.stringify(session).includes('@Bean'));
    assert.equal(service.start({ parts: 'all', version: 'v9', size: 10 }), null);
  } finally {
    rmTemp(temp);
  }
});

test('check is local: any case, "@" optional, aliases; unknown ids give null', () => {
  const { temp, service } = setup();
  try {
    assert.equal(service.check({ id: 'component', typed: '  component ' }).correct, true);
    assert.equal(service.check({ id: 'osiv', typed: 'osiv' }).correct, true);
    const wrong = service.check({ id: 'qualifier', typed: '@Primary' });
    assert.deepEqual([wrong.correct, wrong.answer, wrong.explanation], [false, '@Qualifier', 'Why it matters.']);
    const revealed = service.check({ id: 'bean', typed: '', revealed: true });
    assert.deepEqual([revealed.correct, revealed.revealed, revealed.answer], [false, true, '@Bean']);
    assert.equal(service.check({ id: 'nope', typed: 'x' }), null);
    assert.equal(service.check(null), null);
  } finally {
    rmTemp(temp);
  }
});

test('hint gives the first letters and the length', () => {
  const { temp, service } = setup();
  try {
    assert.deepEqual(service.hint('qualifier'), { pattern: '@Q________', length: 10 });
    assert.equal(service.hint('nope'), null);
  } finally {
    rmTemp(temp);
  }
});

test('an edit to a markdown file is used by the very next check', () => {
  const { temp, dir, service } = setup();
  try {
    assert.equal(service.check({ id: 'bean', typed: 'BeanMethod' }).correct, false);
    const text = fs.readFileSync(path.join(dir, '02-spring-core.md'), 'utf8').replace('- answer: `@Bean`', '- answer: `@Bean`\n- aliases: `BeanMethod`');
    fs.writeFileSync(path.join(dir, '02-spring-core.md'), text);
    assert.equal(service.check({ id: 'bean', typed: 'BeanMethod' }).correct, true);
  } finally {
    rmTemp(temp);
  }
});

test('save writes the try to the temp results folder, checked again locally, and updates the overview', () => {
  const { temp, results, service } = setup();
  try {
    const session = service.start({ parts: 'all', version: 'mix', size: 'all' });
    const run = S.newRun(session);
    for (const [n, q] of session.questions.entries()) {
      const typed = q.id === 'bean' ? 'bean' : 'wrong';
      S.record(run, n, service.check({ id: q.id, typed }));
    }
    const attempt = S.buildAttempt(run);
    attempt.items.find((i) => i.id === 'qualifier').correct = true; // a tampered verdict is checked again
    const saved = service.save(attempt);
    assert.ok(saved.file.startsWith(results.dir + path.sep));
    assert.ok(fs.existsSync(saved.file));
    assert.deepEqual([saved.attempt.totals.right, saved.attempt.totals.total], [1, 5]);
    assert.equal(saved.attempt.items.find((i) => i.id === 'qualifier').correct, false);
    assert.equal(service.overview().stats.attempts, 1);
    assert.equal(service.overview().stats.lastScore, 20);
    assert.equal(results.history()[0].kind, 'identification');
  } finally {
    rmTemp(temp);
  }
});

test('save refuses anything that is not an identification try', () => {
  const { temp, results, service } = setup();
  try {
    assert.equal(service.save(null), null);
    assert.equal(service.save({ kind: 'code', snippets: [] }), null);
    assert.equal(service.save({ kind: 'identification' }), null);
    assert.equal(service.save({ kind: 'identification', items: [] }), null);
    assert.equal(fs.existsSync(results.dir), false);
  } finally {
    rmTemp(temp);
  }
});

// ---------- wiring ----------

test('the identification folder is read from the project folder, like learning/ and drills/', async () => {
  const { resolvePaths } = await import('../../src/infrastructure/config.js');
  const paths = resolvePaths({ rootDir: '/tmp/jc-project', env: {} });
  assert.equal(paths.identificationDir, path.join('/tmp/jc-project', 'identification'));
});
