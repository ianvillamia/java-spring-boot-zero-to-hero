// Lesson 8.1, Design patterns inside Spring: a practical, code-first lesson. Section 1 opens with
// real code. Section 3 walks the patterns enterprise Spring teams use every day, one subsection each
// with code and an "On the job" note (Strategy, Factory, Builder, Observer, Repository and Adapter,
// Proxy and Decorator, Template Method), and closes with a cheat-sheet table of the patterns Spring
// runs for you. Section 4 builds Strategy (NoteFormatter beans in a Map) and Observer
// (NoteCreatedEvent and an @EventListener) onto the Part 3 notes app (com.example.demo.note,
// POST /notes). The quiz items that cite 8.1 use the same examples.
// Run after editing lesson 8.1 or a quiz item that cites it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { learningDir, questionsDir, snippetsDir, readJson } from './_helpers.js';

const LESSON = '08-senior/01-design-patterns-in-spring.md';
const course = createCourseRepository({ learningDir });
const md = course.readLesson(LESSON);

const SECTIONS = [
  '1. What it is',
  '2. Why it matters',
  '3. How it works',
  '4. Notes app example',
  '5. Common beginner mistakes',
  '6. Interview corner',
  '7. Quick recap',
  '8. Next up',
];

// The text of "## <n>. ..." up to the next "## " heading. Headings inside code blocks don't count.
function section(text, n) {
  const lines = text.split('\n');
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

const codeBlocks = (text) => [...text.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], code: m[2] }));
const java = (text) => codeBlocks(text).filter((block) => block.lang === 'java').map((block) => block.code);
const prose = (text) => text.replace(/```[\s\S]*?```/g, '\n');

test('8.1 keeps the eight sections, with section 4 built on the notes app', () => {
  const headings = [...prose(md).matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(headings, SECTIONS);
});

test('8.1 stays code-first and scannable: 200 to 370 lines for seven patterns', () => {
  const lines = md.trimEnd().split('\n').length;
  assert.ok(lines >= 200 && lines <= 370, `${lines} lines`);
});

// The patterns enterprise Spring teams use day to day, in the order section 3 teaches them.
const EVERYDAY = ['Strategy', 'Factory', 'Builder', 'Observer', 'Repository and Adapter', 'Proxy and Decorator', 'Template Method'];

// One "### 3.k <name>" subsection of section 3, heading included.
function subsection(text, name) {
  const how = section(text, 3);
  const at = how.search(new RegExp(`^### 3\\.\\d+ ${name}\\b`, 'm'));
  if (at === -1) return '';
  return how.slice(at).split(/\n(?=### )/)[0];
}

test('section 3 gives every everyday pattern its own subsection, in order, with Java code and an "On the job" note', () => {
  const titles = [...section(md, 3).matchAll(/^### 3\.\d+ (.+)$/gm)].map((m) => m[1]);
  const order = EVERYDAY.map((name) => titles.findIndex((title) => title.startsWith(name)));
  assert.ok(order.every((i) => i !== -1), `missing subsections: ${EVERYDAY.filter((_, i) => order[i] === -1).join(', ')}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, `subsections out of order: ${titles.join(' | ')}`);
  for (const name of EVERYDAY) {
    const part = subsection(md, name);
    assert.ok(java(part).length >= 1, `${name} has no Java code`);
    assert.match(part, /^\*\*On the job:\*\* /m, `${name} never says how teams use it day to day`);
  }
});

test('a cheat-sheet table of the patterns Spring runs for you closes section 3, after the code', () => {
  const how = section(md, 3);
  const firstRow = how.search(/^\|/m);
  const firstCode = how.indexOf('```');
  assert.ok(firstRow !== -1 && firstCode !== -1 && firstCode < firstRow, 'the table must come after the code, not before it');
  const rows = how.split('\n').filter((line) => line.startsWith('|'));
  const ROWS = [
    ['Singleton', 'scope'],
    ['Proxy', '@Transactional', '@Cacheable', '@Async'],
    ['Factory', 'ApplicationContext', '@Bean'],
    ['Front Controller', 'DispatcherServlet'],
    ['Template Method', 'JdbcTemplate', 'RestTemplate'],
    ['Decorator', 'filter'],
  ];
  for (const [pattern, ...pieces] of ROWS) {
    const row = rows.find((line) => line.includes(pattern));
    assert.ok(row, `the table has no ${pattern} row`);
    const missing = pieces.filter((piece) => !row.includes(piece));
    assert.deepEqual(missing, [], `the ${pattern} row misses ${missing.join(', ')}`);
  }
});

test('the Strategy "before" is an if / else if on the format inside NoteService', () => {
  const before = java(section(md, 3)).find((code) => code.includes('NoteService'));
  assert.ok(before, 'section 3 shows no NoteService code');
  assert.match(before, /\bif \(.*"PLAIN"/);
  assert.match(before, /\belse if \(.*"MARKDOWN"/);
});

test('the Strategy "after" is a NoteFormatter interface, two named beans and an injected Map, with no if/else', () => {
  const code = java(section(md, 4));
  assert.ok(code.some((c) => c.includes('public interface NoteFormatter')), 'no NoteFormatter interface');
  assert.ok(
    code.some((c) => c.includes('@Component("PLAIN")') && c.includes('class PlainNoteFormatter implements NoteFormatter')),
    'no PlainNoteFormatter bean named "PLAIN"',
  );
  assert.ok(
    code.some((c) => c.includes('@Component("MARKDOWN")') && c.includes('class MarkdownNoteFormatter implements NoteFormatter')),
    'no MarkdownNoteFormatter bean named "MARKDOWN"',
  );
  const service = code.find((c) => c.includes('class NoteService'));
  assert.ok(service, 'section 4 shows no NoteService');
  assert.match(service, /Map<String, NoteFormatter> formatters/);
  assert.doesNotMatch(service, /\bif\s*\(|\belse\b|\bswitch\s*\(/, 'NoteService still branches on the format');
});

test('8.1 code fits the finished Part 3 app: new Note(title, content), no setters, responses with createdAt', () => {
  const step = section(md, 4);
  const code = java(step).join('\n');
  assert.doesNotMatch(code, /\bnote\.set\w+\(/, "Part 3's Note has no setters; it is built with new Note(title, content)");
  assert.match(code, /new Note\(title, content\)/);
  const responses = step.split('\n').filter((line) => line.startsWith('{"id":'));
  assert.equal(responses.length, 2, 'one JSON response per curl');
  for (const body of responses) assert.match(body, /"createdAt":"[^"]+"\}$/, `NoteResponse from 3.6 also returns createdAt: ${body}`);
});

test('the controller reads ?format= and a curl tries both formats on POST /notes', () => {
  const step = section(md, 4);
  assert.ok(java(step).some((c) => c.includes('@RequestParam(defaultValue = "PLAIN") String format')), 'no format parameter');
  const shell = codeBlocks(step).filter((block) => block.lang === 'bash').map((block) => block.code).join('\n');
  assert.match(shell, /curl .*-X POST "http:\/\/localhost:8080\/notes\?format=PLAIN"/);
  assert.match(shell, /curl .*-X POST "http:\/\/localhost:8080\/notes\?format=MARKDOWN"/);
  assert.match(step, /HTTP\/1\.1 201/);
});

test('Observer: NoteService publishes NoteCreatedEvent and a separate, short @EventListener class reacts', () => {
  const code = java(section(md, 4));
  assert.ok(code.some((c) => c.includes('record NoteCreatedEvent(')), 'no NoteCreatedEvent record');
  assert.ok(code.some((c) => c.includes('ApplicationEventPublisher') && c.includes('publishEvent(new NoteCreatedEvent(')), 'NoteService does not publish');
  const listener = code.find((c) => c.includes('@EventListener'));
  assert.ok(listener, 'no @EventListener');
  assert.doesNotMatch(listener, /class NoteService/, 'the listener must be its own class');
  const body = listener.split('\n').filter((line) => line.trim() && !/^(package|import) /.test(line));
  assert.ok(body.length <= 12, `the listener class is ${body.length} lines; keep it around 10`);
});

test('Repository and Adapter: NoteRepository, and your own interface in front of a third-party SDK', () => {
  const part = subsection(md, 'Repository and Adapter');
  const code = java(part).join('\n');
  assert.match(code, /interface NoteRepository extends JpaRepository<Note, Long>/);
  assert.match(code, /public interface SpellChecker/);
  assert.match(code, /implements SpellChecker/);
  assert.match(part, /third-party/);
});

test('all lesson code is notes app code in com.example.demo.note, not bank code', () => {
  for (const { code } of codeBlocks(md)) {
    for (const [, name] of code.matchAll(/^package ([\w.]+);/gm)) assert.equal(name, 'com.example.demo.note');
    assert.doesNotMatch(code, /com\.example\.bank|TransferService|FeeCalculator/, code.slice(0, 80));
  }
});

test('"Builds on" links the notes app from Part 3, and "Next up" links 8.2', () => {
  const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
  assert.match(buildsOn, /\(\.\.\/03-fundamentals\/[\w-]+\.md\)/);
  assert.ok(section(md, 8).includes('(02-performance-pools-virtual-threads.md)'));
});

test('the interview corner asks Q1 to Q4', () => {
  const questions = [...section(md, 6).matchAll(/^### (Q\d)\. /gm)].map((m) => m[1]);
  assert.deepEqual(questions, ['Q1', 'Q2', 'Q3', 'Q4']);
});

test('no walls of prose: every paragraph and bullet in 8.1 stays under 60 words', () => {
  const long = [];
  for (const block of prose(md).split(/\n\s*\n/)) {
    const lines = block.trim().split('\n').filter(Boolean);
    if (!lines.length || /^(#|\||>)/.test(lines[0])) continue;
    const isList = (line) => /^\s*([-*]|\d+\.)\s/.test(line);
    const pieces = isList(lines[0])
      ? lines.reduce((acc, line) => (isList(line) ? [...acc, line] : [...acc.slice(0, -1), `${acc.at(-1)} ${line}`]), [])
      : [lines.join(' ')];
    for (const piece of pieces) {
      const words = piece.trim().split(/\s+/).length;
      if (words > 60) long.push(`${words} words: ${piece.trim().slice(0, 70)}...`);
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('the hard code snippet that cites 8.1 fills in the NoteFormatter map', () => {
  const snippets = readJson(snippetsDir, 'hard.json').snippets.filter((s) => s.source === LESSON);
  assert.ok(snippets.length >= 1, 'no hard snippet cites 8.1');
  for (const s of snippets) {
    assert.match(s.code, /NoteFormatter/, s.id);
    assert.doesNotMatch(s.code, /FeeCalculator/, s.id);
  }
});

test('the hard question that cites 8.1 asks about what the lesson now teaches', () => {
  const bank = readJson(questionsDir, 'hard.json');
  const asked = Object.values(bank.versions).flat().filter((q) => q.source === LESSON);
  assert.equal(asked.length, 3, 'one design-patterns question per version');
  for (const q of asked) {
    const keyPoints = q.keyPoints.join(' ');
    for (const term of ['NoteFormatter', 'NoteCreatedEvent', 'DispatcherServlet']) {
      assert.ok(keyPoints.includes(term), `${q.id}: key points never mention ${term}`);
    }
    const all = JSON.stringify(q);
    for (const dropped of ['FactoryBean', 'LoggingFeeCalculator']) {
      assert.ok(!all.includes(dropped), `${q.id} still asks about ${dropped}, which 8.1 no longer teaches`);
    }
  }
});
