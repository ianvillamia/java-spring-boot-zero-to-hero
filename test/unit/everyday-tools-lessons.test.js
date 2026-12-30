// Part 4, "Everyday Spring Boot Tools", is four practical lessons on the Notes app from Part 3:
// 4.1 Lombok vs Java records, 4.2 MapStruct, 4.3 Jackson JSON gotchas, and 4.4 SpringDoc
// OpenAPI and Swagger UI. The lessons that repeated other parts (Hibernate Validator, DevTools,
// JUnit/Mockito/AssertJ, SLF4J/Logback) and the checkpoint are gone, and nothing in the course
// points at them any more. Every lesson opens with Notes code, and section 3 starts with
// "Break it" and then "Fix it": run curl or ./mvnw, see what came back, fix it, run it again.
// The code is strictly progressive: nothing from a later Part 4 lesson or a later part. The
// Part 4 quiz, identification items and quiz-bank cards stay in the Notes domain, cover all
// four lessons, ask only about what Parts 1 to 4 teach, and keep every field short.
// Run after editing learning/04-common-libraries/, its quiz or identification file, its
// quiz-bank cards, or anything that links to a Part 4 lesson.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import * as check from '../../src/core/code/answer-check.js';
import { root, learningDir, questionsDir, snippetsDir, readJson } from './_helpers.js';

const PART = '04-common-libraries';
const course = createCourseRepository({ learningDir });
const part4 = course.catalog().parts.find((part) => part.id === PART).lessons;
const LESSONS = part4;
const fileOf = (lesson) => lesson.path.split('/')[1];
const read = (lesson) => course.readLesson(lesson.path);

const FILES = ['01-lombok.md', '02-mapstruct.md', '03-jackson.md', '04-springdoc-openapi.md'];
const REMOVED = [
  '04-hibernate-validator.md',
  '05-springdoc-openapi.md',
  '06-devtools.md',
  '07-junit-mockito-assertj.md',
  '08-slf4j-and-logback.md',
  '09-checkpoint-make-it-practical.md',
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
// A later class may be named in plain words as a signpost, but never shown as code before its lesson.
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

// ---------- The shape of Part 4 ----------

test('Part 4 has exactly four lessons, 4.1 to 4.4, with these titles and no checkpoint', () => {
  assert.deepEqual(LESSONS.map(fileOf), FILES);
  assert.deepEqual(
    LESSONS.map((lesson) => `${lesson.number} ${lesson.title}`),
    [
      '4.1 Lombok vs Java records',
      '4.2 MapStruct',
      '4.3 Jackson JSON gotchas',
      '4.4 SpringDoc OpenAPI and Swagger UI',
    ],
  );
});

test('the removed Part 4 lessons and the checkpoint are gone from the folder', () => {
  const left = REMOVED.filter((file) => fs.existsSync(path.join(learningDir, PART, file)));
  assert.deepEqual(left, []);
  const files = fs.readdirSync(path.join(learningDir, PART)).filter((file) => file.endsWith('.md')).sort();
  assert.deepEqual(files, FILES);
});

// Every place a lesson can be named: the course and quiz folders, the quiz banks and their
// sources, and the quiz-concept notes.
function contentFiles() {
  const md = ['learning', 'part-quizzes', 'identification', 'drills']
    .filter((dir) => fs.existsSync(path.join(root, dir)))
    .flatMap((dir) => markdownFiles(path.join(root, dir)));
  const banks = [questionsDir, snippetsDir].flatMap((dir) => [
    ...fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f)),
    ...fs.readdirSync(path.join(dir, 'source')).filter((f) => f.endsWith('.js')).map((f) => path.join(dir, 'source', f)),
  ]);
  return [...md, ...banks, path.join(root, 'docs', 'quiz-concepts.md')];
}

test('nothing in the course points at a removed Part 4 lesson', () => {
  const found = [];
  for (const file of contentFiles()) {
    const text = fs.readFileSync(file, 'utf8');
    const inPart4 = path.dirname(file) === path.join(learningDir, PART);
    for (const name of REMOVED) {
      if (text.includes(`${PART}/${name}`) || (inPart4 && text.includes(`](${name}`))) {
        found.push(`${path.relative(root, file)} -> ${name}`);
      }
    }
  }
  assert.deepEqual(found, [], `links to removed lessons:\n${found.join('\n')}`);
});

// Every markdown link target in a file, resolved against that file's folder.
const linkTargets = (file, text) =>
  [...text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)]
    .map((m) => m[1])
    .filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target))
    .map((target) => path.resolve(path.dirname(file), target));

test('every link into Part 4 from learning/, part-quizzes/ and identification/ lands on one of its four lessons', () => {
  const part4Dir = path.join(learningDir, PART);
  const allowed = new Set([part4Dir, ...FILES.map((file) => path.join(part4Dir, file))]);
  const broken = [];
  for (const dir of ['learning', 'part-quizzes', 'identification']) {
    for (const file of markdownFiles(path.join(root, dir))) {
      for (const target of linkTargets(file, fs.readFileSync(file, 'utf8'))) {
        if (target.startsWith(`${part4Dir}${path.sep}`) && !allowed.has(target)) {
          broken.push(`${path.relative(root, file)} -> ${path.relative(root, target)}`);
        }
      }
    }
  }
  assert.deepEqual(broken, [], `links into Part 4 that go nowhere:\n${broken.join('\n')}`);
});

// "lesson 4.7", "[4.8](...)", "- lesson: 4.5", "in lesson 4.8.": any lesson number Part 4 no
// longer has, even at the end of a sentence. Versions like 4.5.1 and section numbers in headings
// ("### 4.5 Which file does what") are not lesson numbers.
const STALE_NUMBER = /(?<![\d.])4\.[5-9](?!\d|\.\d)/;

test('no lesson, quiz card or bank mentions a Part 4 lesson number above 4.4, or 4.4 as Hibernate Validator', () => {
  const found = [];
  for (const file of contentFiles()) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (/^#{2,6} \d/.test(line)) return;
      if (STALE_NUMBER.test(line) || /4\.4 Hibernate Validator/.test(line)) {
        found.push(`${path.relative(root, file)}:${i + 1}: ${line.trim().slice(0, 100)}`);
      }
    });
  }
  assert.deepEqual(found, [], `stale Part 4 lesson numbers:\n${found.join('\n')}`);
});

test('OUTLINE.md and the course README call Part 4 "Everyday Spring Boot Tools" and list only its four topics', () => {
  const outline = fs.readFileSync(path.join(learningDir, 'OUTLINE.md'), 'utf8');
  assert.match(outline, /^## Part 4: Everyday Spring Boot Tools$/m);
  const readme = fs.readFileSync(path.join(learningDir, 'README.md'), 'utf8');
  const row = readme.split('\n').find((line) => line.startsWith('| 4 |')) || '';
  assert.match(row, /Everyday Spring Boot Tools/);
  for (const topic of ['Lombok', 'records', 'MapStruct', 'Jackson', 'SpringDoc']) assert.ok(row.includes(topic), `README row misses ${topic}`);
  assert.doesNotMatch(row, /Hibernate Validator|DevTools|testing|logging/i);
});

test('the Part 4 quiz and identification files are titled "Everyday Spring Boot Tools"', () => {
  for (const dir of ['part-quizzes', 'identification']) {
    const first = fs.readFileSync(path.join(root, dir, `${PART}.md`), 'utf8').split('\n')[0];
    assert.match(first, /^# Part 4 · Everyday Spring Boot Tools/, `${dir}/${PART}.md`);
  }
});

test('every Part 4 lesson keeps the eight sections and links the lessons before and after it', () => {
  const before = ['../03-fundamentals/10-layered-architecture-and-how-it-all-connects.md', ...FILES.slice(0, 3)];
  const after = [...FILES.slice(1), '../05-data/01-sql-crash-course.md'];
  LESSONS.forEach((lesson, i) => {
    const md = read(lesson);
    const sections = [...proseOf(md).matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(sections, LESSON_SECTIONS, `${lesson.path}: sections`);
    const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn.includes(`(${before[i]})`), `${lesson.path}: "Builds on" doesn't link ${before[i]}`);
    assert.ok(section(md, 8).includes(`(${after[i]})`), `${lesson.path}: "Next up" doesn't link ${after[i]}`);
  });
});

// ---------- Notes domain only ----------

// Class names and domain words from the old bank examples. Matched anywhere, any case, so
// AccountService and "bank account" are both caught.
const BANKING = /bank|account|transfer|customer|withdraw|deposit|balance|payday/i;

function bankingHits(label, text) {
  return text
    .split('\n')
    .map((line, i) => [line, i + 1])
    .filter(([line]) => BANKING.test(line))
    .map(([line, n]) => `${label}:${n}: ${line.trim().slice(0, 90)}`);
}

const bankQuestions = (level) =>
  Object.values(readJson(questionsDir, `${level}.json`).versions).flat().filter((q) => q.source.startsWith(`${PART}/`));
const bankSnippets = (level) => readJson(snippetsDir, `${level}.json`).snippets.filter((s) => s.source.startsWith(`${PART}/`));
const LEVELS = ['easy', 'medium', 'hard'];

test('Part 4 lessons, quiz, identification items and quiz-bank cards contain no Banking, Account or Transfer examples', () => {
  const questionText = (q) => [q.question, ...q.keyPoints, ...Object.values(q.modelAnswer)].join('\n');
  const snippetText = (s) => [s.title, s.task, s.code, ...s.blanks.map((b) => b.hint), ...Object.values(s.explanation)].join('\n');
  const hits = [
    ...LESSONS.flatMap((lesson) => bankingHits(lesson.path, read(lesson))),
    ...bankingHits(`part-quizzes/${PART}.md`, fs.readFileSync(path.join(root, 'part-quizzes', `${PART}.md`), 'utf8')),
    ...bankingHits(`identification/${PART}.md`, fs.readFileSync(path.join(root, 'identification', `${PART}.md`), 'utf8')),
    ...LEVELS.flatMap((level) => bankQuestions(level).flatMap((q) => bankingHits(q.id, questionText(q)))),
    ...LEVELS.flatMap((level) => bankSnippets(level).flatMap((s) => bankingHits(s.id, snippetText(s)))),
  ];
  assert.deepEqual(hits, [], `banking leftovers:\n${hits.join('\n')}`);
});

test('every Part 4 lesson uses the Notes app in its Java: Note, NoteService, NoteController, NoteResponse or NoteMapper', () => {
  const missing = LESSONS.filter((lesson) => !/\bNote(Service|Controller|Response|Mapper)?\b/.test(javaCode(read(lesson))));
  assert.deepEqual(missing.map((lesson) => lesson.path), []);
});

test('all Part 4 Java code lives in the Notes app package, com.example.demo', () => {
  const wrong = [];
  for (const lesson of LESSONS) {
    for (const [, name] of javaCode(read(lesson)).matchAll(/^package ([\w.]+);/gm)) {
      if (!/^com\.example\.demo(\.|$)/.test(name)) wrong.push(`${lesson.path}: package ${name}`);
    }
  }
  assert.deepEqual(wrong, []);
});

// ---------- Practical first: show it, break it, fix it ----------

// The plain-English words each lesson must earn by showing Notes code first.
const JARGON = {
  '4.1': /boilerplate|annotation processor|compile[- ]time|\bAST\b|code generat/i,
  '4.2': /annotation processor|reflection|code generat|componentModel/i,
  '4.3': /serializ|deserializ|ObjectMapper|JsonMapper|message converter/i,
  '4.4': /\bschema\b|\boperation\b|code-first|API-first|specification/i,
};

test('each lesson opens with Notes code and only names its jargon after that code', () => {
  for (const lesson of LESSONS) {
    const md = read(lesson);
    const first = codeBlocks(section(md, 1))[0];
    assert.ok(first, `${lesson.path}: section 1 has no code`);
    assert.match(first.code, /Note|notes/, `${lesson.path}: the first code in section 1 is not Notes code`);
    const opening = md
      .slice(md.indexOf('\n'), md.indexOf('```'))
      .replace(/\]\([^)]*\)/g, ']');
    const jargon = opening.match(JARGON[lesson.number]);
    assert.equal(jargon, null, `${lesson.path}: says "${jargon?.[0]}" before showing any code`);
  }
});

const shellBlocks = (text) => codeBlocks(text).filter((block) => block.lang === 'bash');
const runs = (text) => shellBlocks(text).some((block) => /\bcurl\b|\.\/mvnw\b/.test(block.code));
const observes = (text) => {
  const blocks = codeBlocks(text);
  const at = blocks.findIndex((block) => block.lang === 'bash' && /\bcurl\b|\.\/mvnw\b/.test(block.code));
  return at !== -1 && blocks.slice(at + 1).some((block) => !['bash', 'java', 'yaml', 'xml'].includes(block.lang));
};

test('section 3 opens with "Break it", then "Fix it", and every break is fixed right after', () => {
  for (const lesson of LESSONS) {
    const subs = subsections(read(lesson));
    assert.match(subs[0]?.title || '', /^Break it: /, `${lesson.path}: 3.1 is "${subs[0]?.title}"`);
    subs.forEach((sub, i) => {
      if (!sub.title.startsWith('Break it')) return;
      assert.match(subs[i + 1]?.title || '', /^Fix it: /, `${lesson.path}: "${sub.title}" is not followed by a "Fix it"`);
    });
  }
});

test('every Break it and Fix it runs something real (curl or ./mvnw) and shows what came back', () => {
  for (const lesson of LESSONS) {
    for (const sub of subsections(read(lesson)).filter((s) => /^(Break|Fix) it: /.test(s.title))) {
      assert.ok(runs(sub.text), `${lesson.path}: "${sub.title}" has no curl or ./mvnw command`);
      assert.ok(observes(sub.text), `${lesson.path}: "${sub.title}" doesn't show the output after its command`);
    }
  }
});

// What each lesson's first break, its fix, the whole of section 3, and section 4 must show.
const SHOWS = {
  '4.1': {
    break: ['private final NoteTitleNormalizer titleNormalizer;', './mvnw compile', 'might not have been initialized', 'BUILD FAILURE'],
    fix: ['<artifactId>lombok</artifactId>', '@RequiredArgsConstructor', '@Getter', 'BUILD SUCCESS', 'HTTP/1.1 201'],
    section3: ['@Data', 'new HashSet<>()', '.contains(note)', 'false'],
    section4: ['class NoteService', '@RequiredArgsConstructor', '@Builder', 'Note.builder()', 'HTTP/1.1 201'],
  },
  '4.2': {
    break: ['NoteResponse.from', 'note.getColor()', 'HTTP/1.1 201', '"content":"yellow"'],
    fix: ['mapstruct-processor', '@Mapper(componentModel = "spring")', 'interface NoteMapper', 'noteMapper.toResponse(', 'HTTP/1.1 201'],
    section3: ['Unmapped target property: "updatedAt"', 'ReportingPolicy.ERROR', '@Mapping(target = "updatedAt", source = "createdAt")',
      'NoteMapperImpl', 'lombok-mapstruct-binding'],
    section4: ['interface NoteMapper', 'toResponses(', 'class NoteService'],
  },
  '4.3': {
    break: ['curl', '"color":null', '"empty":false'],
    fix: ['@JsonInclude(JsonInclude.Include.NON_NULL)', '@JsonIgnore', 'HTTP/1.1 201'],
    section3: ['@JsonProperty("content")', '@JsonFormat', 'HTTP/1.1 500', 'HTTP/1.1 409', 'timezone',
      'tools.jackson', 'com.fasterxml.jackson.annotation', 'fail-on-unknown-properties'],
    section4: ['record NoteResponse', 'record CreateNoteRequest', '@JsonInclude', '@JsonProperty'],
  },
  '4.4': {
    break: ['curl', '/v3/api-docs', 'HTTP/1.1 404'],
    fix: ['springdoc-openapi-starter-webmvc-ui', 'HTTP/1.1 200', '"openapi"'],
    section3: ['"200"', '@Operation', '@ApiResponse(responseCode = "201"', '"409"', '/swagger-ui.html', 'Try it out'],
    section4: ['class NoteController', '@Tag', '@Schema', 'springdoc:'],
  },
};

test('each lesson breaks and fixes the thing it teaches, on the Notes app', () => {
  for (const lesson of LESSONS) {
    const want = SHOWS[lesson.number];
    const md = read(lesson);
    const [broken, fixed] = subsections(md);
    const have = { break: broken?.text || '', fix: fixed?.text || '', section3: section(md, 3), section4: section(md, 4) };
    for (const where of Object.keys(want)) {
      const missing = want[where].filter((piece) => !have[where].includes(piece));
      assert.deepEqual(missing, [], `${lesson.path} ${where} is missing: ${missing.join(', ')}`);
    }
  }
});

test('4.1 shows a real @Data pitfall as its own "Break it", then fixes it', () => {
  const subs = subsections(read(LESSONS[0]));
  const at = subs.findIndex((sub, i) => i > 0 && sub.title.startsWith('Break it') && sub.text.includes('@Data'));
  assert.ok(at !== -1, '4.1 has no second "Break it" about @Data');
  assert.match(subs[at + 1]?.title || '', /^Fix it: /);
  assert.ok(subs[at + 1].text.includes('@Getter'), '4.1: the fix after the @Data break does not go back to @Getter');
});

test('4.1 gives a clear rule of thumb: records for DTOs, Lombok for the classes that cannot be records', () => {
  const md = read(LESSONS[0]);
  const rule = md.match(/\*\*Rule of thumb[^*]*\*\*[^\n]*/);
  assert.ok(rule, '4.1 has no bold "Rule of thumb"');
  assert.match(rule[0], /record/i);
  assert.match(rule[0], /Lombok/);
  for (const piece of ['record CreateNoteRequest', 'record NoteResponse']) assert.ok(md.includes(piece), `4.1 doesn't show ${piece}`);
});

test('4.2 shows the build failing on purpose once unmapped fields are errors', () => {
  const subs = subsections(read(LESSONS[1]));
  const fix = subs.find((sub, i) => i > 1 && sub.title.startsWith('Fix it') && sub.text.includes('ReportingPolicy.ERROR'));
  assert.ok(fix, '4.2 has no later "Fix it" that turns on ReportingPolicy.ERROR');
  assert.ok(fix.text.includes('BUILD FAILURE') && fix.text.includes('BUILD SUCCESS'), '4.2: show the failing build, then the passing one');
});

test('4.3 re-checks every fix with curl', () => {
  for (const sub of subsections(read(LESSONS[2])).filter((s) => s.title.startsWith('Fix it'))) {
    assert.ok(shellBlocks(sub.text).some((block) => /\bcurl\b/.test(block.code)), `4.3: "${sub.title}" has no curl`);
  }
});

test('4.4 shows /v3/api-docs and Swagger UI, and tries a Notes endpoint live', () => {
  const md = read(LESSONS[3]);
  for (const piece of ['/v3/api-docs', '/swagger-ui.html', 'Try it out', 'Execute', 'POST /notes']) {
    assert.ok(md.includes(piece), `4.4 doesn't mention ${piece}`);
  }
});

// ---------- Strictly progressive ----------

// The pieces each lesson brings in. No earlier Part 4 lesson may show them as code.
const PIECES_BY_LESSON = {
  '4.2': ['@Mapper', '@Mapping', 'NoteMapper', 'noteMapper', 'mapstruct', 'ReportingPolicy'],
  '4.3': ['@JsonInclude', '@JsonIgnore', '@JsonProperty', '@JsonFormat', 'spring.jackson', 'fail-on-unknown-properties',
    'JsonMapper', 'tools.jackson'],
  '4.4': ['springdoc', '@Operation', '@ApiResponse', '@Tag', '@Schema', '/v3/api-docs', 'swagger-ui', 'OpenAPI'],
};

test('no Part 4 lesson shows code, inline code or a heading from a later Part 4 lesson', () => {
  const hits = [];
  LESSONS.forEach((lesson, i) => {
    const code = codeAndHeadings(read(lesson));
    for (const [number, pieces] of Object.entries(PIECES_BY_LESSON)) {
      if (LESSONS.findIndex((l) => l.number === number) <= i) continue;
      for (const piece of pieces) if (code.includes(piece)) hits.push(`${lesson.path}: ${piece}, which ${number} adds`);
    }
  });
  assert.deepEqual(hits, [], `forward references:\n${hits.join('\n')}`);
});

// What later parts teach: JPA mappings and Flyway (Part 5), security, tests, logging, caching
// and async work (Part 6), concurrency (Part 7), and testing in depth (Part 9).
const LATER_PARTS = ['@Entity', '@Table', '@Column', '@ManyToOne', '@OneToMany', '@ManyToMany', '@JoinColumn', 'FetchType',
  '@Version', 'JOIN FETCH', 'Flyway', 'flyway', 'SecurityFilterChain', 'spring-boot-starter-security', '@PreAuthorize',
  '@SecurityScheme', '@SecurityRequirement', 'Bearer', '@Test', '@WebMvcTest', '@SpringBootTest', 'MockMvc', 'Mockito',
  'assertThat', '@Slf4j', 'LoggerFactory', 'log.info', 'log.warn', 'log.debug', '@Cacheable', '@Async', '/actuator',
  'CompletableFuture', 'ExecutorService', 'synchronized'];

test('no Part 4 lesson shows code from a later part (JPA mappings, Flyway, security, tests, logging)', () => {
  const hits = [];
  for (const lesson of LESSONS) {
    const code = codeAndHeadings(read(lesson));
    for (const piece of LATER_PARTS) if (code.includes(piece)) hits.push(`${lesson.path}: ${piece}`);
  }
  assert.deepEqual(hits, [], `later-part code:\n${hits.join('\n')}`);
});

// ---------- Short and readable ----------

test('explanation snippets in sections 1 to 3 stay short (at most 15 lines)', () => {
  const long = [];
  for (const lesson of LESSONS) {
    const md = read(lesson);
    for (const block of codeBlocks([1, 2, 3].map((n) => section(md, n)).join('\n'))) {
      const lines = block.code.trimEnd().split('\n').length;
      if (lines > 15) long.push(`${lesson.path}: a ${lines}-line ${block.lang || 'plain'} block: ${block.code.slice(0, 60)}...`);
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('no walls of prose: every paragraph and bullet in 4.1 to 4.4 stays under 60 words', () => {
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

// The four finished lessons run 348 to 427 lines; each break/fix pair needs its curl output.
test('Part 4 lessons stay readable: at most 430 lines each', () => {
  const long = LESSONS.map((lesson) => [lesson.path, read(lesson).trimEnd().split('\n').length]).filter(([, n]) => n > 430);
  assert.deepEqual(long, []);
});

// ---------- Quiz, identification and quiz-bank cards ----------

const quizItems = createPartQuizRepository({ partQuizzesDir: path.join(root, 'part-quizzes') })
  .catalog()
  .parts.find((part) => part.id === PART).items;
const idItems = createIdentificationRepository({ identificationDir: path.join(root, 'identification') })
  .catalog()
  .parts.find((part) => part.id === PART).items;

test('the Part 4 quiz and identification items cite only 4.1 to 4.4, and both ask about all four', () => {
  const numbers = ['4.1', '4.2', '4.3', '4.4'];
  const wrong = [...quizItems, ...idItems].filter((item) => !numbers.includes(item.lesson)).map((item) => `${item.id}: ${item.lesson}`);
  assert.deepEqual(wrong, []);
  assert.deepEqual([...new Set(quizItems.map((item) => item.lesson))].sort(), numbers, 'the quiz skips a lesson');
  assert.deepEqual([...new Set(idItems.map((item) => item.lesson))].sort(), numbers, 'the identification items skip a lesson');
});

// Every text field a learner reads on a quiz card or an identification item.
const quizFields = (item) =>
  [['clue', item.clue], ['question', item.question], ['model_answer', item.modelAnswer], ['explanation', item.explanation],
    ...(item.keyPoints || []).map((point, i) => [`key_points[${i}]`, point])].filter(([, text]) => text);
const idFields = (item) => [['v1', item.v1], ['v2', item.v2], ['explanation', item.explanation]];
const cardTexts = () => [
  ...quizItems.flatMap((item) => quizFields(item).map(([field, text]) => [`${item.id}.${field}`, text])),
  ...idItems.flatMap((item) => idFields(item).map(([field, text]) => [`${item.id}.${field}`, text])),
];

// App classes end in one of these. Each one Part 4 names must be a Notes app class; the
// library types that share an ending are the only exceptions.
const APP_CLASS = /\b[A-Z][A-Za-z]*(?:Service|Controller|Repository|Request|Response|Mapper|MapperImpl|Dto|DTO|Entity)\b/g;
const LIBRARY_TYPES = new Set(['ApiResponse', 'ApiResponses', 'ResponseEntity', 'RestController', 'JsonMapper', 'ObjectMapper']);

test('Part 4 lessons, quiz and identification items name only Notes app classes (Note, NoteService, NoteMapper, ...)', () => {
  const sources = [
    ...LESSONS.map((lesson) => [lesson.path, read(lesson)]),
    ...cardTexts(),
  ];
  const strangers = sources.flatMap(([label, text]) =>
    [...new Set(text.match(APP_CLASS) || [])].filter((name) => !name.includes('Note') && !LIBRARY_TYPES.has(name)).map((name) => `${label}: ${name}`));
  assert.deepEqual(strangers, [], `classes from outside the Notes app:\n${strangers.join('\n')}`);
});

// What Parts 5 to 11 teach, by name. Part 4's cards may not ask about any of it.
const LATER_TOPICS = /\b(?:JUnit|Mockito|AssertJ|SLF4J|Logback|LoggerFactory|lazy|LazyInitializationException|Flyway|Spring Security|JWT|Actuator|Kafka|Testcontainers|virtual threads?|deadlock|race condition)\b/i;
const LATER_LESSON = /\b(?:lesson|part)\s+(?:[5-9]|1[01])(?:\.\d+)?\b/i;

test('the Part 4 quiz and identification items use only what Parts 1 to 4 teach: no later-part code, topics or lessons', () => {
  const hits = [];
  for (const [label, text] of cardTexts()) {
    for (const piece of LATER_PARTS) if (text.includes(piece)) hits.push(`${label}: ${piece}`);
    const topic = text.match(LATER_TOPICS);
    if (topic) hits.push(`${label}: ${topic[0]}`);
    const lesson = text.match(LATER_LESSON);
    if (lesson) hits.push(`${label}: ${lesson[0]}`);
  }
  assert.deepEqual(hits, [], `forward references:\n${hits.join('\n')}`);
});

test('no walls of text on Part 4 cards: every clue, question, answer, key point and explanation stays under 60 words', () => {
  const long = cardTexts()
    .map(([label, text]) => [label, text.trim().split(/\s+/).length])
    .filter(([, words]) => words >= 60)
    .map(([label, words]) => `${label}: ${words} words`);
  assert.deepEqual(long, [], long.join('\n'));
});

test('no Part 4 quiz card or identification item is about a removed topic', () => {
  const REMOVED_TOPIC = /Hibernate Validator|ConstraintValidator|DevTools|JUnit|Mockito|AssertJ|SLF4J|Logback|@Slf4j|Clock\.fixed/i;
  const hits = [...quizItems, ...idItems]
    .filter((item) => REMOVED_TOPIC.test([item.answer, item.clue, item.question, item.v1, item.v2, item.modelAnswer].join(' ')))
    .map((item) => item.id);
  assert.deepEqual(hits, []);
});

test('every Part 4 identification item has a Notes app scenario in its v2 clue', () => {
  const plain = idItems.filter((item) => !/\bnotes?\b|Note[A-Z]\w*|\bNote\b/.test(item.v2));
  assert.deepEqual(plain.map((item) => item.id), []);
});

test('most Part 4 quiz cards are asked about the Notes app', () => {
  const notes = quizItems.filter((item) => /\bnotes?\b|Note[A-Z]\w*|\bNote\b/i.test([item.clue, item.question, item.modelAnswer].join(' ')));
  assert.ok(notes.length * 2 >= quizItems.length, `only ${notes.length} of ${quizItems.length} cards mention the Notes app`);
});

test('the quiz banks still ask about Part 4, and every Part 4 snippet line is in its lesson', () => {
  assert.ok(bankQuestions('easy').length >= 9, `only ${bankQuestions('easy').length} easy questions cite Part 4`);
  const snippets = LEVELS.flatMap(bankSnippets);
  assert.ok(snippets.length >= 2, `only ${snippets.length} snippets cite Part 4`);
  const squash = (t) => t.replace(/\s+/g, '');
  const problems = [];
  for (const s of snippets) {
    const lesson = squash(fs.readFileSync(path.join(learningDir, s.source), 'utf8'));
    for (const line of check.fillCode(s.code, s.blanks.map((b) => b.answer)).split('\n')) {
      const l = squash(line.replace(/(^|\s)\/\/.*$/, '').replace(/(^|\s)#\s.*$/, ''));
      if (l.length >= 6 && !lesson.includes(l)) problems.push(`${s.id}: line not in ${s.source}: ${line.trim()}`);
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});
