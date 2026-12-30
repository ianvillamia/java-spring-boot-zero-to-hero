// Part 10 (Common annotations) is three practical lessons on the Notes app, not a nine-lesson
// catalog: 10.1 How annotations actually work (@Target, @Retention, compile time vs runtime,
// how Spring scans and proxies), 10.2 Writing your own custom annotation (a method-timing
// annotation, built and checked end to end), and 10.3 Everyday annotations cheat sheet (a
// lookup grouped by job). The old banking lessons are gone and nothing points at them.
// 10.1 and 10.2 open section 3 with "Break it" and then "Fix it": run ./mvnw or curl, see what
// came back, fix it, run it again. The code is strictly progressive: 10.1 never shows 10.2's
// annotation, and every annotation 10.3 lists was taught earlier in the course.
// The Part 10 quiz, identification items and quiz-bank cards stay in the Notes domain.
// Run after editing learning/10-common-annotations/, its quiz or identification file, its
// quiz-bank cards, or anything that links into Part 10.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import { readingOrder } from '../../src/core/course/catalog.js';
import * as check from '../../src/core/code/answer-check.js';
import { root, learningDir, questionsDir, snippetsDir, readJson } from './_helpers.js';

const PART = '10-common-annotations';
const course = createCourseRepository({ learningDir });
const catalog = course.catalog();
const LESSONS = catalog.parts.find((part) => part.id === PART).lessons;
const fileOf = (lesson) => lesson.path.split('/')[1];
const read = (lesson) => course.readLesson(lesson.path);
const byNumber = (number) => LESSONS.find((lesson) => lesson.number === number);

const FILES = [
  '01-how-annotations-actually-work.md',
  '02-writing-your-own-annotation.md',
  '03-everyday-annotations-cheat-sheet.md',
];
const TITLES = [
  'How annotations actually work',
  'Writing your own custom annotation',
  'Everyday annotations cheat sheet',
];
const REMOVED = [
  '01-what-an-annotation-is.md',
  '02-core-and-bean-annotations.md',
  '03-web-and-rest-annotations.md',
  '04-validation-annotations.md',
  '05-jpa-and-data-annotations.md',
  '06-lombok-and-jackson-annotations.md',
  '07-async-scheduling-caching-security-annotations.md',
  '08-plain-java-annotations.md',
  '09-writing-your-own-annotation.md',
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

const LAST_OF_PART_9 = '../09-testing/16-what-makes-a-good-test.md';
const FIRST_OF_PART_11 = '../11-secure-coding/01-security-basics-and-automated-attacks.md';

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

// Every "### 3.k ..." subsection of section 3, as { title, text }. Headings inside code don't count.
function subsections(md) {
  const lines = section(md, 3).split('\n');
  const out = [];
  let inFence = false;
  for (const line of lines) {
    if (line.startsWith('```')) inFence = !inFence;
    const heading = !inFence && line.match(/^### 3\.\d+ (.+)$/);
    if (heading) out.push({ title: heading[1], text: `${line}\n` });
    else if (out.length) out.at(-1).text += `${line}\n`;
  }
  return out;
}

const codeBlocks = (md) => [...md.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], code: m[2] }));
const javaCode = (md) => codeBlocks(md).filter((block) => block.lang === 'java').map((block) => block.code).join('\n');
const proseOf = (md) => md.replace(/```[\s\S]*?```/g, '\n');

// Everything a reader sees as code: fenced blocks of any language, `inline code`, and headings.
// A later piece may be named in plain words as a signpost, but never shown as code before its lesson.
function codeAndHeadings(md) {
  const prose = proseOf(md);
  const inline = [...prose.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
  const headings = prose.split('\n').filter((line) => /^#{1,6} /.test(line));
  return [...codeBlocks(md).map((block) => block.code), ...inline, ...headings].join('\n');
}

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

// ---------- The three lessons ----------

test('Part 10 has exactly three lessons, 10.1 to 10.3, in this order and with these titles', () => {
  assert.deepEqual(LESSONS.map(fileOf), FILES);
  assert.deepEqual(LESSONS.map((lesson) => lesson.number), ['10.1', '10.2', '10.3']);
  assert.deepEqual(LESSONS.map((lesson) => lesson.title), TITLES);
});

test('the nine old Part 10 lessons are gone from the folder', () => {
  const left = REMOVED.filter((file) => fs.existsSync(path.join(learningDir, PART, file)));
  assert.deepEqual(left, []);
  const files = fs.readdirSync(path.join(learningDir, PART)).filter((file) => file.endsWith('.md'));
  assert.deepEqual(files.sort(), [...FILES].sort());
});

test('every Part 10 lesson keeps the eight sections and links the lessons before and after it', () => {
  const before = [LAST_OF_PART_9, ...FILES.slice(0, 2)];
  const after = [...FILES.slice(1), FIRST_OF_PART_11];
  LESSONS.forEach((lesson, i) => {
    const md = read(lesson);
    const sections = [...proseOf(md).matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(sections, LESSON_SECTIONS, `${lesson.path}: sections`);
    const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn.includes(`(${before[i]})`), `${lesson.path}: "Builds on" doesn't link ${before[i]}`);
    assert.ok(section(md, 8).includes(`(${after[i]})`), `${lesson.path}: "Next up" doesn't link ${after[i]}`);
  });
});

test('9.16 hands over to the new 10.1, and 10.3 points at the Part 10 Quiz before Part 11', () => {
  const nextUp = section(course.readLesson('09-testing/16-what-makes-a-good-test.md'), 8);
  assert.ok(nextUp.includes(`(../${PART}/${FILES[0]})`), `9.16 "Next up" doesn't link ../${PART}/${FILES[0]}`);
  assert.match(section(read(byNumber('10.3')), 8), /Part 10 Quiz/);
});

// ---------- Notes domain ----------

// Class names and domain words from the old bank examples. Matched anywhere, any case, so
// TransferService and "bank account" are both caught.
const BANKING = /bank|account|transfer|customer|withdraw|deposit|balance|loan|payment|money/i;

function bankingHits(label, text) {
  return text
    .split('\n')
    .map((line, i) => [line, i + 1])
    .filter(([line]) => BANKING.test(line))
    .map(([line, n]) => `${label}:${n}: ${line.trim().slice(0, 90)}`);
}

const quizFile = path.join(root, 'part-quizzes', `${PART}.md`);
const idFile = path.join(root, 'identification', `${PART}.md`);

test('Part 10 lessons, quiz and identification items contain no Banking, Account or Transfer examples', () => {
  const hits = [
    ...LESSONS.flatMap((lesson) => bankingHits(lesson.path, read(lesson))),
    ...bankingHits(`part-quizzes/${PART}.md`, fs.readFileSync(quizFile, 'utf8')),
    ...bankingHits(`identification/${PART}.md`, fs.readFileSync(idFile, 'utf8')),
  ];
  assert.deepEqual(hits, [], `banking leftovers:\n${hits.join('\n')}`);
});

test('every Part 10 lesson uses the Notes app: NoteService, NoteController or NoteRepository in its Java', () => {
  const missing = LESSONS.filter((lesson) => !/\bNote(Service|Controller|Repository)\b/.test(javaCode(read(lesson))));
  assert.deepEqual(missing.map((lesson) => lesson.path), []);
});

test('all Part 10 Java code lives in the Notes app package, com.example.demo', () => {
  const wrong = [];
  for (const lesson of LESSONS) {
    for (const [, name] of javaCode(read(lesson)).matchAll(/^package ([\w.]+);/gm)) {
      if (!/^com\.example\.demo(\.|$)/.test(name)) wrong.push(`${lesson.path}: package ${name}`);
    }
  }
  assert.deepEqual(wrong, []);
});

// The words each lesson must earn by showing Notes code first.
const JARGON = {
  '10.1': /metadata|reflection|retention|meta-annotation|annotation processor|compile[- ]time|runtime/i,
  '10.2': /pointcut|advice|@interface|reflection|retention|attribute/i,
  '10.3': /metadata|reflection|meta-annotation/i,
};

test('each lesson opens with Notes code and only names its jargon after that code', () => {
  for (const lesson of LESSONS) {
    const md = read(lesson);
    const first = codeBlocks(section(md, 1))[0];
    assert.ok(first, `${lesson.path}: section 1 has no code`);
    assert.match(first.code, /note/i, `${lesson.path}: the first code in section 1 is not Notes code`);
    const opening = md.slice(md.indexOf('\n'), md.indexOf('```')).replace(/\]\([^)]*\)/g, ']');
    const jargon = opening.match(JARGON[lesson.number]);
    assert.equal(jargon, null, `${lesson.path}: says "${jargon?.[0]}" before showing any code`);
  }
});

// ---------- Break it, Fix it (10.1 and 10.2) ----------

const PRACTICAL = ['10.1', '10.2'];
const runs = (text) => codeBlocks(text).some((block) => block.lang === 'bash' && /\bcurl\b|\.\/mvnw\b/.test(block.code));
const observes = (text) => {
  const blocks = codeBlocks(text);
  const at = blocks.findIndex((block) => block.lang === 'bash' && /\bcurl\b|\.\/mvnw\b/.test(block.code));
  return at !== -1 && blocks.slice(at + 1).some((block) => !['bash', 'java', 'yaml', 'xml'].includes(block.lang));
};

test('10.1 and 10.2 open section 3 with "Break it", then "Fix it", and every break is fixed right after', () => {
  for (const lesson of PRACTICAL.map(byNumber)) {
    const subs = subsections(read(lesson));
    assert.match(subs[0]?.title || '', /^Break it: /, `${lesson.path}: 3.1 is "${subs[0]?.title}"`);
    const breaks = subs.filter((sub) => sub.title.startsWith('Break it'));
    assert.ok(breaks.length >= 2, `${lesson.path}: only ${breaks.length} "Break it" demo`);
    subs.forEach((sub, i) => {
      if (!sub.title.startsWith('Break it')) return;
      assert.match(subs[i + 1]?.title || '', /^Fix it: /, `${lesson.path}: "${sub.title}" is not followed by a "Fix it"`);
    });
  }
});

test('every Break it and Fix it runs something real (curl or ./mvnw) and shows what came back', () => {
  for (const lesson of PRACTICAL.map(byNumber)) {
    for (const sub of subsections(read(lesson)).filter((s) => /^(Break|Fix) it: /.test(s.title))) {
      assert.ok(runs(sub.text), `${lesson.path}: "${sub.title}" has no curl or ./mvnw command`);
      assert.ok(observes(sub.text), `${lesson.path}: "${sub.title}" doesn't show the output after its command`);
    }
  }
});

// What each practical lesson's first break, its fix, the rest of section 3, and section 4 must show.
const SHOWS = {
  '10.1': {
    break: ['@GetMapping("/notes")', './mvnw compile', 'annotation interface not applicable to this kind of declaration'],
    fix: ['@RequestMapping("/notes")', 'BUILD SUCCESS'],
    section3: ['@Target', '@Retention', 'RetentionPolicy.RUNTIME', 'SOURCE', 'CLASS', 'javap',
      'isAnnotationPresent(Component.class)', 'AnnotatedElementUtils', 'NoteService$$SpringCGLIB$$0'],
    section4: ['class NoteService', '@Transactional', 'AnnotatedElementUtils'],
  },
  '10.2': {
    break: ['@LogExecutionTime', 'within(com.example.demo.note.NoteService)', 'NoteService.getNote(..) took'],
    fix: ['@annotation(com.example.demo.common.LogExecutionTime)', 'NoteService.createNote(..) took'],
    section3: ['public @interface LogExecutionTime', '@LogExecutionTime(warnAboveMs = 200)', 'cannot find symbol',
      'long warnAboveMs() default', '@annotation(label)', 'LogExecutionTime label', 'RetentionPolicy.RUNTIME', 'WARN'],
    section4: ['public @interface LogExecutionTime', 'class TimingAspect', 'class NoteService', '@LogExecutionTime(warnAboveMs = 200)'],
  },
};

test('10.1 and 10.2 break and fix the thing they teach, on the Notes app', () => {
  for (const number of PRACTICAL) {
    const want = SHOWS[number];
    const lesson = byNumber(number);
    const md = read(lesson);
    const [broken, fixed] = subsections(md);
    const have = { break: broken?.text || '', fix: fixed?.text || '', section3: section(md, 3), section4: section(md, 4) };
    for (const where of Object.keys(want)) {
      const missing = want[where].filter((piece) => !have[where].includes(piece));
      assert.deepEqual(missing, [], `${lesson.path} ${where} is missing: ${missing.join(', ')}`);
    }
  }
});

test('10.1 shows reflection missing @Component on NoteService, then Spring finding it (false, then true)', () => {
  const subs = subsections(read(byNumber('10.1')));
  const at = subs.findIndex((sub) => sub.title.startsWith('Break it') && sub.text.includes('isAnnotationPresent(Component.class)'));
  assert.ok(at !== -1, '10.1 has no "Break it" that checks @Component with plain reflection');
  assert.match(subs[at].text, /@Component\?\s+false/, '10.1: the reflection break should print "@Component? false"');
  assert.match(subs[at + 1].text, /AnnotatedElementUtils[\s\S]*true/, '10.1: the fix should use AnnotatedElementUtils and print true');
});

test('10.2 shows the annotation going quiet without RUNTIME retention, then coming back', () => {
  const subs = subsections(read(byNumber('10.2')));
  const at = subs.findIndex((sub) => sub.title.startsWith('Break it') && /@Retention/.test(sub.title));
  assert.ok(at !== -1, '10.2 has no "Break it" about dropping @Retention');
  assert.match(subs[at].text, /RetentionPolicy\.RUNTIME/, '10.2: the retention break should name RetentionPolicy.RUNTIME');
  assert.doesNotMatch(subs[at].text.split('```').slice(-2).join(''), /took \d+ ms/, '10.2: the retention break still shows a timing line');
  assert.match(subs[at + 1].text, /took \d+ ms/, '10.2: the retention fix shows no timing line');
});

// ---------- 10.3, the cheat sheet ----------

const GROUPS = [/^Web and REST\b/, /^Core and dependency injection\b/, /^Validation\b/, /^JPA and data\b/,
  /^Lombok and Jackson\b/, /^Security\b/, /^Plain Java\b/];

test('10.3 groups the cheat sheet by job: Web/REST, Core/DI, Validation, JPA/Data, Lombok/Jackson, Security, Plain Java', () => {
  const titles = subsections(read(byNumber('10.3'))).map((sub) => sub.title);
  assert.equal(titles.length, GROUPS.length, `10.3 section 3 has ${titles.length} groups: ${titles.join(' | ')}`);
  titles.forEach((title, i) => assert.match(title, GROUPS[i], `10.3 group ${i + 1} is "${title}"`));
});

// Table rows of a markdown text: arrays of trimmed cells, without the header and the --- line.
function tableRows(text) {
  const rows = [];
  let header = true;
  for (const line of proseOf(text).split('\n')) {
    if (!line.startsWith('|')) { header = true; continue; }
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) { header = false; continue; }
    if (!header) rows.push(cells);
  }
  return rows;
}

test('every cheat-sheet row puts the annotation name first, then one crisp line (at most 20 words)', () => {
  const bad = [];
  for (const sub of subsections(read(byNumber('10.3')))) {
    const rows = tableRows(sub.text);
    if (rows.length < 3) bad.push(`${sub.title}: only ${rows.length} rows`);
    for (const [name, says] of rows) {
      if (!/^`@?[A-Za-z]/.test(name)) bad.push(`${sub.title}: row starts with "${name}", not a name in backticks`);
      const words = String(says || '').split(/\s+/).filter(Boolean).length;
      if (words === 0 || words > 20) bad.push(`${sub.title}: ${name} has ${words} words`);
    }
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('every cheat-sheet group shows a short Notes example and links to the lesson that taught it', () => {
  for (const sub of subsections(read(byNumber('10.3')))) {
    const java = codeBlocks(sub.text).filter((block) => block.lang === 'java');
    assert.ok(java.length >= 1, `10.3 "${sub.title}" has no Java example`);
    assert.ok(java.some((block) => /note/i.test(block.code)), `10.3 "${sub.title}": the example is not Notes code`);
    assert.match(sub.text, /\]\(\.\.\/0\d-[^)]+\.md\)|\]\(0[12]-[^)]+\.md\)/, `10.3 "${sub.title}" links no earlier lesson`);
  }
});

test('10.3 keeps the HTTP basics its quiz cards ask about: the methods, 404 vs 405, and @Positive with @NotNull', () => {
  const md = read(byNumber('10.3'));
  for (const piece of ['GET', 'POST', 'PUT', 'DELETE', 'idempotent', '404', '405', '@NotNull @Positive']) {
    assert.ok(md.includes(piece), `10.3 is missing "${piece}"`);
  }
});

// ---------- Strictly progressive ----------

// Pieces 10.2 brings in. 10.1 may not show them as code.
const PIECES_10_2 = ['LogExecutionTime', '@annotation(', 'warnAboveMs'];

test('10.1 shows no code, inline code or heading from 10.2', () => {
  const code = codeAndHeadings(read(byNumber('10.1')));
  const hits = PIECES_10_2.filter((piece) => code.includes(piece));
  assert.deepEqual(hits, [], `10.1 shows 10.2's ${hits.join(', ')}`);
});

// Annotations a lesson may bring in itself. Every other annotation it shows as code must
// already appear in an earlier lesson: Parts 1 to 9, or an earlier Part 10 lesson.
const INTRODUCES = {
  '10.1': ['@Deprecated', '@SuppressWarnings', '@FunctionalInterface', '@Documented', '@AliasFor'],
  '10.2': ['@LogExecutionTime'],
  '10.3': [],
};

test('every annotation a Part 10 lesson shows was taught before it (or is one it introduces)', () => {
  const order = readingOrder(catalog).filter((page) => page.number).map((page) => page.path);
  const hits = [];
  for (const lesson of LESSONS) {
    const earlier = order.slice(0, order.indexOf(lesson.path)).map((p) => course.readLesson(p)).join('\n');
    const shown = new Set(codeAndHeadings(read(lesson)).match(/@[A-Z][A-Za-z]+/g) || []);
    for (const annotation of shown) {
      if (INTRODUCES[lesson.number].includes(annotation)) continue;
      if (!new RegExp(`${annotation}(?![A-Za-z])`).test(earlier)) hits.push(`${lesson.path}: ${annotation} is not taught before ${lesson.number}`);
    }
  }
  assert.deepEqual(hits, [], `untaught annotations:\n${hits.join('\n')}`);
});

// Pieces Part 11 (Secure coding) teaches. No Part 10 lesson may show them as code.
const PART_11 = ['@JsonIgnoreProperties', '@AuthenticationPrincipal', 'Retry-After', 'dependency:tree', 'RestClient',
  'X-Content-Type-Options', 'Content-Security-Policy', 'oauth2ResourceServer'];

test('no Part 10 lesson shows code from Part 11', () => {
  const hits = [];
  for (const lesson of LESSONS) {
    const code = codeAndHeadings(read(lesson));
    for (const piece of PART_11) if (code.includes(piece)) hits.push(`${lesson.path}: ${piece}`);
  }
  assert.deepEqual(hits, [], `Part 11 code:\n${hits.join('\n')}`);
});

// ---------- Readability ----------

test('explanation snippets in sections 1 to 3 stay short (at most 15 lines of Java)', () => {
  const long = [];
  for (const lesson of LESSONS) {
    const md = read(lesson);
    for (const block of codeBlocks([1, 2, 3].map((n) => section(md, n)).join('\n'))) {
      const lines = block.code.trimEnd().split('\n').length;
      if (block.lang === 'java' && lines > 15) long.push(`${lesson.path}: ${lines} lines: ${block.code.slice(0, 60)}`);
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('no walls of prose: every paragraph and bullet in 10.1 to 10.3 stays under 60 words', () => {
  const long = [];
  for (const lesson of LESSONS) {
    for (const block of proseOf(read(lesson)).split(/\n\s*\n/)) {
      const lines = block.trim().split('\n').filter(Boolean);
      if (!lines.length || /^(#|\||>)/.test(lines[0])) continue;
      const isList = (line) => /^\s*([-*]|\d+\.)\s/.test(line);
      const pieces = isList(lines[0])
        ? lines.reduce((acc, line) => (isList(line) ? [...acc, line] : [...acc.slice(0, -1), `${acc.at(-1)} ${line}`]), [])
        : [lines.join(' ')];
      for (const piece of pieces) {
        const words = piece.trim().split(/\s+/).length;
        if (words >= 60) long.push(`${lesson.path}: ${words} words: ${piece.trim().slice(0, 70)}...`);
      }
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

// 10.2 runs three Break it / Fix it pairs and a guard test, so the cap sits a little above
// Part 6's 360, and still well under Part 3's longest lesson (458).
test('Part 10 lessons stay readable: at most 400 lines each', () => {
  const long = LESSONS.map((lesson) => [lesson.path, read(lesson).trimEnd().split('\n').length]).filter(([, n]) => n > 400);
  assert.deepEqual(long, []);
});

// ---------- Quiz and identification ----------

const quizItems = createPartQuizRepository({ partQuizzesDir: path.join(root, 'part-quizzes') })
  .catalog()
  .parts.find((part) => part.id === PART).items;
const idItems = createIdentificationRepository({ identificationDir: path.join(root, 'identification') })
  .catalog()
  .parts.find((part) => part.id === PART).items;

test('the Part 10 quiz and identification items cite only 10.1 to 10.3, and the quiz asks about all three', () => {
  const wrong = [...quizItems, ...idItems].filter((item) => !['10.1', '10.2', '10.3'].includes(item.lesson));
  assert.deepEqual(wrong.map((item) => `${item.id}: ${item.lesson}`), []);
  assert.deepEqual([...new Set(quizItems.map((item) => item.lesson))].sort(), ['10.1', '10.2', '10.3']);
  assert.ok(idItems.length >= 6, `only ${idItems.length} identification items`);
});

test('the Part 10 quiz keeps a single-focus card for each idea, with both kinds of question', () => {
  const ident = quizItems.filter((item) => item.type === 'identification').length;
  assert.ok(quizItems.length >= 10, `only ${quizItems.length} quiz cards`);
  assert.ok(ident >= 3 && quizItems.length - ident >= 3, `${ident} identification, ${quizItems.length - ident} recall`);
});

const NOTES_WORDS = /\bnotes?\b|Note[A-Z]\w*/i;

test('every Part 10 identification item has a Notes app scenario in its v2 clue', () => {
  const plain = idItems.filter((item) => !NOTES_WORDS.test(item.v2));
  assert.deepEqual(plain.map((item) => item.id), []);
});

test('most Part 10 quiz cards are asked about the Notes app', () => {
  const notes = quizItems.filter((item) => NOTES_WORDS.test([item.clue, item.question, item.modelAnswer].join(' ')));
  assert.ok(notes.length * 3 >= quizItems.length * 2, `only ${notes.length} of ${quizItems.length} cards mention the Notes app`);
});

// ---------- Links and quiz-bank sources ----------

test('nothing points at a removed Part 10 lesson: no links, quiz cards, identification items or quiz-bank sources', () => {
  const files = [
    ...['learning', 'part-quizzes', 'identification', 'drills'].flatMap((dir) => markdownFiles(path.join(root, dir))),
    ...['quiz/questions', 'quiz/snippets'].flatMap((dir) =>
      fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => path.join(root, dir, f))),
    ...['quiz/questions/source', 'quiz/snippets/source'].flatMap((dir) =>
      fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.js')).map((f) => path.join(root, dir, f))),
  ];
  const found = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const name of REMOVED) {
      if (text.includes(`${PART}/${name}`)) found.push(`${path.relative(root, file)} -> ${name}`);
    }
  }
  assert.deepEqual(found, [], `pointers to removed lessons:\n${found.join('\n')}`);
});

test('every link into Part 10 from learning/, part-quizzes/ and identification/ lands on one of its three lessons', () => {
  const partDir = path.join(learningDir, PART);
  const allowed = new Set([partDir, ...FILES.map((file) => path.join(partDir, file))]);
  const broken = [];
  for (const dir of ['learning', 'part-quizzes', 'identification']) {
    for (const file of markdownFiles(path.join(root, dir))) {
      const prose = proseOf(fs.readFileSync(file, 'utf8'));
      for (const [, target] of prose.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
        const resolved = path.resolve(path.dirname(file), decodeURI(target));
        if (resolved.startsWith(`${partDir}${path.sep}`) && !allowed.has(resolved)) {
          broken.push(`${path.relative(root, file)} -> ${path.relative(root, resolved)}`);
        }
      }
    }
  }
  assert.deepEqual(broken, [], `links into Part 10 that go nowhere:\n${broken.join('\n')}`);
});

test('OUTLINE.md lists the three Part 10 lessons, and the course README describes them', () => {
  const outline = fs.readFileSync(path.join(learningDir, 'OUTLINE.md'), 'utf8');
  const block = outline.slice(outline.indexOf('## Part 10'), outline.indexOf('## Part 11'));
  const listed = [...block.matchAll(/^- \[[ x]\] \[([^\]]+)\]\(([^)]+)\)/gm)].map((m) => [m[1], m[2]]);
  assert.deepEqual(listed, FILES.map((file, i) => [`10.${i + 1} ${TITLES[i]}`, `${PART}/${file}`]));
  const readme = fs.readFileSync(path.join(learningDir, 'README.md'), 'utf8');
  const row = readme.split('\n').find((line) => line.startsWith('| 10 |')) || '';
  for (const topic of ['@Target', '@Retention', 'your own', 'cheat sheet']) assert.ok(row.includes(topic), `README row misses ${topic}`);
  assert.doesNotMatch(row, /async|caching|plain Java annotations/i, 'README row still lists the old catalog');
});

const bankItems = (dir, key) =>
  fs.readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => {
    const bank = readJson(dir, f);
    return key === 'questions' ? Object.values(bank.versions).flat() : bank.snippets;
  });
const part10Questions = bankItems(questionsDir, 'questions').filter((q) => q.source.startsWith(`${PART}/`));
const part10Snippets = bankItems(snippetsDir, 'snippets').filter((s) => s.source.startsWith(`${PART}/`));

test('the quiz banks still ask about Part 10, cite only its three lessons, and stay in the Notes domain', () => {
  assert.ok(part10Questions.length >= 3, `only ${part10Questions.length} Part 10 bank questions`);
  assert.ok(part10Snippets.length >= 1, 'no Part 10 code snippet');
  const problems = [];
  for (const item of [...part10Questions, ...part10Snippets]) {
    if (!FILES.includes(item.source.split('/')[1])) problems.push(`${item.id}: cites ${item.source}`);
    const words = [item.topic, item.question, item.title, item.task, item.code, ...(item.keyPoints || []),
      ...Object.values(item.modelAnswer || {}), ...Object.values(item.explanation || {})].filter(Boolean).join('\n');
    problems.push(...bankingHits(item.id, words));
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('every filled-in line of a Part 10 code snippet appears in its lesson', () => {
  const squash = (t) => t.replace(/\s+/g, '');
  const problems = [];
  for (const s of part10Snippets) {
    const lesson = squash(fs.readFileSync(path.join(learningDir, s.source), 'utf8'));
    for (const line of check.fillCode(s.code, s.blanks.map((b) => b.answer)).split('\n')) {
      const l = squash(line.replace(/(^|\s)\/\/.*$/, '').replace(/(^|\s)#\s.*$/, ''));
      if (l.length >= 6 && !lesson.includes(l)) problems.push(`${s.id}: line not in ${s.source}: ${line.trim()}`);
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});
