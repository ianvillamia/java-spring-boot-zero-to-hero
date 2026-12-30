// Part 7 (Java concurrency) is code-first. Every lesson from 7.1 to 7.12 shows Java in section 1,
// and 7.1 to 7.11 each open section 3 with one short, runnable main() demo: plain Java 21, JDK
// imports only, run with `java <Name>.java`, followed by the output to expect. Lessons that break
// something in 3.1 fix it in 3.2. The prose stays short; the demos prove the point.
// Run after editing any lesson in learning/07-java-concurrency/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { learningDir } from './_helpers.js';

const course = createCourseRepository({ learningDir });
const part7 = course.catalog().parts.find((part) => part.id === '07-java-concurrency').lessons;
const LESSONS = part7.filter((lesson) => !/checkpoint/.test(lesson.path));
const DEMO_LESSONS = LESSONS.slice(0, 11);
const fileOf = (lesson) => lesson.path.split('/')[1];
const read = (lesson) => course.readLesson(lesson.path);

const LESSON_SECTIONS = [
  '1. What it is',
  '2. Why it matters',
  '3. How it works',
  '4. Banking example',
  '5. Common beginner mistakes',
  '6. Interview corner',
  '7. Quick recap',
  '8. Next up',
];

// The text of "## <n>. ..." up to the next "## " heading. Headings inside code blocks don't count.
function section(md, n) {
  const lines = md.split('\n');
  let inFence = false;
  let start = -1;
  let end = lines.length;
  lines.forEach((line, i) => {
    if (line.startsWith('```')) inFence = !inFence;
    if (inFence || !line.startsWith('## ')) return;
    if (start === -1 && line.startsWith(`## ${n}. `)) start = i;
    else if (start !== -1 && end === lines.length && i > start) end = i;
  });
  return start === -1 ? '' : lines.slice(start, end).join('\n');
}

// One "### 3.k ..." subsection of section 3, heading included.
function subsection(md, k) {
  const how = section(md, 3);
  const at = how.search(new RegExp(`^### 3\\.${k} `, 'm'));
  if (at === -1) return '';
  const rest = how.slice(at);
  const next = rest.slice(1).search(/^### /m);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

const codeBlocks = (md) => [...md.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], code: m[2] }));
const isDemo = (block) => block.lang === 'java' && /public static void main\(String\[\] args\)/.test(block.code);
const demoOf = (lesson) => codeBlocks(subsection(read(lesson), 1)).find(isDemo);
const classOf = (code) => (code.match(/^public class (\w+)/m) || [])[1];

test('Part 7 has lessons 7.1 to 7.12 and no checkpoint', () => {
  assert.equal(part7.some((lesson) => /checkpoint/.test(lesson.path)), false);
  assert.deepEqual(
    LESSONS.map((lesson) => lesson.number),
    ['7.1', '7.2', '7.3', '7.4', '7.5', '7.6', '7.7', '7.8', '7.9', '7.10', '7.11', '7.12'],
  );
});

test('every Part 7 lesson keeps the eight sections and links the lessons before and after it', () => {
  const after = [...LESSONS.slice(1).map(fileOf), '../08-senior/01-design-patterns-in-spring.md'];
  LESSONS.forEach((lesson, i) => {
    const md = read(lesson);
    const sections = [...md.replace(/```[\s\S]*?```/g, '').matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(sections, LESSON_SECTIONS, `${lesson.path}: sections`);
    if (i > 0) {
      const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
      assert.ok(buildsOn.includes(`(${fileOf(LESSONS[i - 1])})`), `${lesson.path}: "Builds on" doesn't link ${fileOf(LESSONS[i - 1])}`);
    }
    assert.ok(section(md, 8).includes(`(${after[i]})`), `${lesson.path}: "Next up" doesn't link ${after[i]}`);
  });
});

test('every Part 7 lesson shows Java code in section 1, not buried further down', () => {
  const late = LESSONS.filter((lesson) => !codeBlocks(section(read(lesson), 1)).some((block) => block.lang === 'java'));
  assert.deepEqual(late.map((lesson) => lesson.path), []);
});

test('7.1 to 7.11 open section 3 with "Run it", "Break it" or "Fix it", and a break in 3.1 is fixed in 3.2', () => {
  for (const lesson of DEMO_LESSONS) {
    const first = (subsection(read(lesson), 1).match(/^### 3\.1 (.+)$/m) || [])[1] || '';
    assert.match(first, /^(Run it|Break it|Fix it): /, `${lesson.path}: 3.1 is "${first}"`);
    if (first.startsWith('Break it')) {
      const second = (subsection(read(lesson), 2).match(/^### 3\.2 (.+)$/m) || [])[1] || '';
      assert.match(second, /^Fix it: /, `${lesson.path}: 3.1 breaks something but 3.2 is "${second}"`);
    }
  }
});

test('7.1 to 7.11 each have a runnable main() demo of 20 to 35 lines in 3.1, using only the JDK', () => {
  for (const lesson of DEMO_LESSONS) {
    const demo = demoOf(lesson);
    assert.ok(demo, `${lesson.path}: no java block with public static void main(String[] args) in 3.1`);
    const lines = demo.code.trimEnd().split('\n').length;
    assert.ok(lines >= 20 && lines <= 35, `${lesson.path}: the demo is ${lines} lines`);
    assert.ok(classOf(demo.code), `${lesson.path}: the demo needs a "public class Name" at the top level`);
    assert.doesNotMatch(demo.code, /^package /m, `${lesson.path}: a single-file demo needs no package`);
    for (const [, imported] of demo.code.matchAll(/^import (?:static )?([\w.]+)/gm)) {
      assert.ok(imported.startsWith('java.'), `${lesson.path}: the demo imports ${imported}; JDK only`);
    }
    assert.doesNotMatch(demo.code, /@(Service|Component|RestController|Autowired)|lombok|springframework/, lesson.path);
  }
});

test('each demo gives the exact java command and then the output to expect', () => {
  for (const lesson of DEMO_LESSONS) {
    const blocks = codeBlocks(subsection(read(lesson), 1));
    const name = classOf(demoOf(lesson)?.code || '');
    const at = blocks.findIndex((block) => block.lang === 'bash' && block.code.trim() === `java ${name}.java`);
    assert.ok(at !== -1, `${lesson.path}: no bash block with exactly "java ${name}.java"`);
    const output = blocks[at + 1];
    assert.ok(output && output.lang === '' && output.code.trim(), `${lesson.path}: no plain output block right after the command`);
  }
});

test('every demo has its own class name, so all eleven files can sit in one folder', () => {
  const names = DEMO_LESSONS.map((lesson) => classOf(demoOf(lesson)?.code || ''));
  assert.equal(new Set(names).size, names.length, names.join(', '));
});

// What each demo, and the rest of its section 3, must show.
const SHOWS = {
  '7.1': { demo: ['getName()', '.start()'], section3: [] },
  '7.2': { demo: ['.run()'], section3: ['.start()', '.join()'] },
  '7.3': { demo: ['100_000', 'count++', '.join()'], section3: ['200000'] },
  '7.4': { demo: ['synchronized', '100_000'], section3: ['ReentrantLock', 'lock.lock();', 'finally', 'lock.unlock();'] },
  '7.5': { demo: ['while (running)', 'running = false'], section3: ['volatile boolean running'] },
  '7.6': { demo: ['AtomicInteger', 'incrementAndGet()', '100_000'], section3: [] },
  '7.7': { demo: ['new HashMap<>()', '1_000', '10'], section3: ['new ConcurrentHashMap<>()', '10000'] },
  '7.8': { demo: ['ArrayBlockingQueue', '.put(', '.take()'], section3: [] },
  '7.9': { demo: ['Executors.newFixedThreadPool(3)', '10'], section3: ['try (ExecutorService'] },
  '7.10': { demo: ['supplyAsync', '500'], section3: ['thenCombine'] },
  '7.11': { demo: ['Executors.newVirtualThreadPerTaskExecutor()', '10_000'], section3: [] },
};

test('each demo shows its own lesson: the threads, the bug and the fix the lesson is about', () => {
  for (const lesson of DEMO_LESSONS) {
    const want = SHOWS[lesson.number];
    const demo = demoOf(lesson)?.code || '';
    const how = section(read(lesson), 3);
    for (const piece of want.demo) assert.ok(demo.includes(piece), `${lesson.path}: the demo doesn't show ${piece}`);
    for (const piece of want.section3) assert.ok(how.includes(piece), `${lesson.path}: section 3 doesn't show ${piece}`);
  }
});

test('7.12 shows the singleton-field bug broken and fixed near the top, plus @Async in a few lines', () => {
  const md = read(LESSONS[11]);
  const top = section(md, 1) + subsection(md, 1) + subsection(md, 2);
  assert.match(top, /@(Service|RestController)/, 'no @Service or @RestController near the top');
  assert.match(top, /^\s+private (?!final|static)[\w<>, ]+ \w+;/m, 'no mutable instance field in the broken bean');
  assert.match(subsection(md, 1), /^### 3\.1 Break it: /m);
  assert.match(subsection(md, 2), /^### 3\.2 Fix it: /m);
  const asyncCode = codeBlocks(section(md, 3)).find((block) => block.lang === 'java' && block.code.includes('@Async'));
  assert.ok(asyncCode, 'no @Async code in section 3');
  assert.ok(asyncCode.code.trimEnd().split('\n').length <= 15, '@Async example is longer than 15 lines');
});

test('Part 7 lessons stay short: at most 200 lines each', () => {
  const long = LESSONS.map((lesson) => [lesson.path, read(lesson).trimEnd().split('\n').length]).filter(([, n]) => n > 200);
  assert.deepEqual(long, []);
});

test('no walls of prose: every paragraph and bullet in 7.1 to 7.12 stays under 60 words', () => {
  const long = [];
  for (const lesson of LESSONS) {
    const prose = read(lesson).replace(/```[\s\S]*?```/g, '\n');
    for (const block of prose.split(/\n\s*\n/)) {
      const lines = block.trim().split('\n').filter(Boolean);
      if (!lines.length || /^(#|\||>)/.test(lines[0])) continue;
      const isList = (line) => /^\s*([-*]|\d+\.)\s/.test(line);
      const pieces = isList(lines[0])
        ? lines.reduce((acc, line) => (isList(line) ? [...acc, line] : [...acc.slice(0, -1), `${acc.at(-1)} ${line}`]), [])
        : [lines.join(' ')];
      for (const piece of pieces) {
        const words = piece.trim().split(/\s+/).length;
        if (words > 60) long.push(`${lesson.path}: ${words} words: ${piece.trim().slice(0, 70)}...`);
      }
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});
