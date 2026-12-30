// Part 6 (mid-level) is practical-first on the Notes app from Part 3. Every lesson from 6.1 to
// 6.6 opens with real Notes code before it names any jargon, and section 3 starts with
// "Break it" and then "Fix it": run a curl or a test, see the bug, fix it, run it again. The
// code is strictly progressive: no lesson shows a class or annotation from a later lesson or a
// later part. The Part 6 quiz, identification items and code snippets stay in the Notes domain.
// Run after editing anything in learning/06-mid-level/, the Part 6 quiz,
// the Part 6 identification file, or a Part 6 code snippet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import * as check from '../../src/core/code/answer-check.js';
import { root, learningDir, snippetsDir, readJson } from './_helpers.js';

const course = createCourseRepository({ learningDir });
const part6 = course.catalog().parts.find((part) => part.id === '06-mid-level').lessons;
const LESSONS = part6.filter((lesson) => !/checkpoint/.test(lesson.path));
const fileOf = (lesson) => lesson.path.split('/')[1];
const read = (lesson) => course.readLesson(lesson.path);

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

test('Part 6 has lessons 6.1 to 6.6, with the same titles and no checkpoint', () => {
  assert.equal(part6.some((lesson) => /checkpoint/.test(lesson.path)), false);
  assert.deepEqual(
    LESSONS.map((lesson) => `${lesson.number} ${lesson.title}`),
    [
      '6.1 AOP and proxies',
      '6.2 Spring Security basics',
      '6.3 Testing',
      '6.4 Logging and Actuator',
      '6.5 Caching',
      '6.6 Async work and scheduling',
    ],
  );
});

test('every Part 6 lesson keeps the eight sections and links the lessons before and after it', () => {
  const after = [...LESSONS.slice(1).map(fileOf), '../07-java-concurrency/01-what-a-thread-is.md'];
  LESSONS.forEach((lesson, i) => {
    const md = read(lesson);
    const sections = [...proseOf(md).matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(sections, LESSON_SECTIONS, `${lesson.path}: sections`);
    const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
    const before = i === 0 ? '../05-data/03-transactions.md' : fileOf(LESSONS[i - 1]);
    assert.ok(buildsOn.includes(`(${before})`), `${lesson.path}: "Builds on" doesn't link ${before}`);
    assert.ok(section(md, 8).includes(`(${after[i]})`), `${lesson.path}: "Next up" doesn't link ${after[i]}`);
  });
});

test('6.1 starts from the Notes app Part 3 built', () => {
  const buildsOn = (read(LESSONS[0]).match(/^> Builds on:.*$/m) || [''])[0];
  assert.ok(buildsOn.includes('(../03-fundamentals/10-layered-architecture-and-how-it-all-connects.md)'), '6.1 "Builds on" should link 3.10');
});

// Class names and domain words from the old bank examples. Matched anywhere, any case, so
// TransferService and "bank account" are both caught.
const BANKING = /bank|account|transfer|customer|withdraw|deposit|balance|payday|shedlock/i;

function bankingHits(label, text) {
  return text
    .split('\n')
    .map((line, i) => [line, i + 1])
    .filter(([line]) => BANKING.test(line))
    .map(([line, n]) => `${label}:${n}: ${line.trim().slice(0, 90)}`);
}

test('Part 6 lessons, quiz and identification items contain no Banking, Account or Transfer examples', () => {
  const hits = [
    ...LESSONS.flatMap((lesson) => bankingHits(lesson.path, read(lesson))),
    ...bankingHits('part-quizzes/06-mid-level.md', fs.readFileSync(path.join(root, 'part-quizzes', '06-mid-level.md'), 'utf8')),
    ...bankingHits('identification/06-mid-level.md', fs.readFileSync(path.join(root, 'identification', '06-mid-level.md'), 'utf8')),
  ];
  assert.deepEqual(hits, [], `banking leftovers:\n${hits.join('\n')}`);
});

test('every Part 6 lesson uses the Notes app: NoteService, NoteController or NoteRepository in its Java', () => {
  const missing = LESSONS.filter((lesson) => !/\b[Nn]ote(Service|Controller|Repository)\b/.test(javaCode(read(lesson))));
  assert.deepEqual(missing.map((lesson) => lesson.path), []);
});

test('all Part 6 Java code lives in the Notes app package, com.example.demo', () => {
  const wrong = [];
  for (const lesson of LESSONS) {
    for (const [, name] of javaCode(read(lesson)).matchAll(/^package ([\w.]+);/gm)) {
      if (!/^com\.example\.demo(\.|$)/.test(name)) wrong.push(`${lesson.path}: package ${name}`);
    }
  }
  assert.deepEqual(wrong, []);
});

// The plain-English words each lesson must earn by showing Notes code first.
const JARGON = {
  '6.1': /\bAOP\b|aspect|advice|pointcut|join point|cross-cutting|prox(y|ies)|CGLIB/i,
  '6.2': /filter chain|SecurityFilterChain|authenticat|authoriz|CSRF|JWT/i,
  '6.3': /slice|test pyramid|WebMvcTest|MockMvc/i,
  '6.4': /Actuator|Micrometer|structured log|health indicator|observability/i,
  '6.5': /cache hit|cache miss|evict|TTL|time to live|cache abstraction/i,
  '6.6': /thread pool|executor|asynchronous|@Async|cron/i,
};

test('each lesson opens with Notes code and only names its jargon after that code', () => {
  for (const lesson of LESSONS) {
    const md = read(lesson);
    const first = codeBlocks(section(md, 1))[0];
    assert.ok(first, `${lesson.path}: section 1 has no code`);
    assert.match(first.code, /note/i, `${lesson.path}: the first code in section 1 is not Notes code`);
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

// What each lesson's first break, its fix, the rest of section 3, and section 4 must show.
const SHOWS = {
  '6.1': {
    break: ['@Transactional', 'this.saveAll(', 'HTTP/1.1 409', 'HTTP/1.1 200'],
    fix: ['HTTP/1.1 404'],
    section3: ['@Aspect', '@Around', '.proceed()', 'within(com.example.demo.note.NoteService)'],
    section4: ['class NoteService', 'class TimingAspect', 'spring-boot-starter-aspectj'],
  },
  '6.2': {
    break: ['curl', 'HTTP/1.1 201', 'HTTP/1.1 200'],
    fix: ['SecurityFilterChain', 'httpBasic', 'HTTP/1.1 401', 'HTTP/1.1 403'],
    section3: ['-u "ana:$ANA_PASSWORD"', 'HTTP/1.1 201', 'BCryptPasswordEncoder', 'Bearer'],
    section4: ['class SecurityConfig', 'InMemoryUserDetailsManager', '${ANA_PASSWORD}'],
  },
  '6.3': {
    break: ['@ExtendWith(MockitoExtension.class)', 'class NoteServiceTest', 'Tests run:', 'FAILURE'],
    fix: ['BUILD SUCCESS'],
    section3: ['@WebMvcTest(NoteController.class)', '@MockitoBean', 'MockMvc', 'Status expected:<201> but was:<200>'],
    section4: ['class NoteServiceTest', 'class NoteControllerTest'],
  },
  '6.4': {
    break: ['curl', 'HTTP/1.1 409'],
    fix: ['log.info(', '{}'],
    section3: ['spring-boot-starter-actuator', '/actuator/health', '/actuator/metrics', '"status":"UP"', 'structured:'],
    section4: ['class NoteService', 'management:'],
  },
  '6.5': {
    break: ['show-sql: true', 'Hibernate: select'],
    fix: ['@EnableCaching', '@Cacheable'],
    section3: ['@CacheEvict(cacheNames = "notes", key = "#id")', 'PUT'],
    section4: ['class NoteService', '@Cacheable', '@CacheEvict', 'updateNote', 'deleteNote'],
  },
  '6.6': {
    break: ['Thread.sleep(3000)', 'time_total'],
    fix: ['@Async', '@EnableAsync'],
    section3: ['@Scheduled', '@EnableScheduling'],
    section4: ['class NotificationService', 'class NoteCleanupJob', '@Scheduled(cron = '],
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

test('6.5 shows the stale-cache bug: a PUT the cache never hears about, then @CacheEvict fixes it', () => {
  const subs = subsections(read(LESSONS[4]));
  const at = subs.findIndex((sub, i) => i > 0 && sub.title.startsWith('Break it') && sub.text.includes('PUT'));
  assert.ok(at !== -1, '6.5 has no second "Break it" with a PUT');
  assert.ok(subs[at + 1].text.includes('@CacheEvict'), '6.5: the fix after the stale-cache break has no @CacheEvict');
});

test('6.6 shows POST /notes taking about 3 seconds before @Async and well under a second after', () => {
  const [broken, fixed] = subsections(read(LESSONS[5]));
  const seconds = (text) => [...text.matchAll(/time_total[^\n]*\n[\s\S]*?(\d+\.\d+)s/g)].map((m) => Number(m[1]));
  assert.ok(seconds(broken.text).some((s) => s >= 2 && s < 4), '6.6 break: no curl time between 2 and 4 seconds');
  assert.ok(seconds(fixed.text).some((s) => s < 1), '6.6 fix: no curl time under a second');
});

test('6.3 points to Part 9 for deeper testing', () => {
  assert.ok(read(LESSONS[2]).includes('(../09-testing/01-why-we-test-and-the-test-pyramid.md)'));
});

// The pieces each lesson brings in. No earlier Part 6 lesson may show them as code.
const PIECES_BY_LESSON = {
  '6.2': ['SecurityFilterChain', 'HttpSecurity', 'httpBasic', 'PasswordEncoder', 'InMemoryUserDetailsManager',
    'UserDetailsService', '@PreAuthorize', '@EnableMethodSecurity', 'spring-boot-starter-security', 'oauth2ResourceServer'],
  '6.3': ['@WebMvcTest', '@MockitoBean', 'MockMvc', 'mockMvc', '@WithMockUser', 'spring-boot-starter-webmvc-test', 'jsonPath('],
  '6.4': ['/actuator', 'spring-boot-starter-actuator', 'MeterRegistry', 'HealthIndicator', 'management:', 'management.'],
  '6.5': ['@Cacheable', '@CacheEvict', '@CachePut', '@EnableCaching', 'CacheManager', 'spring-boot-starter-cache'],
  '6.6': ['@Async', '@EnableAsync', '@Scheduled', '@EnableScheduling', '@TransactionalEventListener',
    'ApplicationEventPublisher', 'spring.task.'],
};

test('no Part 6 lesson shows code, inline code or a heading from a later Part 6 lesson', () => {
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

// Classes and tools that later parts teach: Part 7 (concurrency) and Part 9 (testing in depth).
const LATER_PARTS = ['CompletableFuture', 'ConcurrentHashMap', 'ExecutorService', 'AtomicInteger', 'AtomicLong',
  'volatile ', 'synchronized', '@DataJpaTest', '@SpringBootTest', 'Testcontainers', '@ServiceConnection',
  'PostgreSQLContainer', '@ParameterizedTest'];

test('no Part 6 lesson shows code from Part 7 or Part 9', () => {
  const hits = [];
  for (const lesson of LESSONS) {
    const code = codeAndHeadings(read(lesson));
    for (const piece of LATER_PARTS) if (code.includes(piece)) hits.push(`${lesson.path}: ${piece.trim()}`);
  }
  assert.deepEqual(hits, [], `later-part code:\n${hits.join('\n')}`);
});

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

test('no walls of prose: every paragraph and bullet in 6.1 to 6.6 stays under 60 words', () => {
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
        if (words > 60) long.push(`${lesson.path}: ${words} words: ${piece.trim().slice(0, 70)}...`);
      }
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('Part 6 lessons stay readable: at most 360 lines each (Part 3 runs 319 to 458)', () => {
  const long = LESSONS.map((lesson) => [lesson.path, read(lesson).trimEnd().split('\n').length]).filter(([, n]) => n > 360);
  assert.deepEqual(long, []);
});

const quizItems = createPartQuizRepository({ partQuizzesDir: path.join(root, 'part-quizzes') })
  .catalog()
  .parts.find((part) => part.id === '06-mid-level').items;
const idItems = createIdentificationRepository({ identificationDir: path.join(root, 'identification') })
  .catalog()
  .parts.find((part) => part.id === '06-mid-level').items;

test('every Part 6 identification item has a Notes app scenario in its v2 clue', () => {
  const plain = idItems.filter((item) => !/\bnotes?\b|Note[A-Z]\w*/i.test(item.v2));
  assert.deepEqual(plain.map((item) => item.id), []);
});

test('most Part 6 quiz cards are asked about the Notes app', () => {
  const notes = quizItems.filter((item) => /\bnotes?\b|Note[A-Z]\w*/i.test([item.clue, item.question, item.modelAnswer].join(' ')));
  assert.ok(notes.length * 2 >= quizItems.length, `only ${notes.length} of ${quizItems.length} cards mention the Notes app`);
});

const part6Snippets = ['medium', 'hard'].flatMap((level) =>
  readJson(snippetsDir, `${level}.json`).snippets.filter((s) => s.source.startsWith('06-mid-level/')),
);

test('Part 6 code snippets are Notes code, and every filled-in line is in its lesson', () => {
  assert.ok(part6Snippets.length >= 5, `only ${part6Snippets.length} Part 6 snippets`);
  const squash = (t) => t.replace(/\s+/g, '');
  const problems = [];
  for (const s of part6Snippets) {
    const words = [s.title, s.task, s.code, ...Object.values(s.explanation || {})].join('\n');
    problems.push(...bankingHits(s.id, words));
    const lesson = squash(fs.readFileSync(path.join(learningDir, s.source), 'utf8'));
    for (const line of check.fillCode(s.code, s.blanks.map((b) => b.answer)).split('\n')) {
      const l = squash(line.replace(/(^|\s)\/\/.*$/, '').replace(/(^|\s)#\s.*$/, ''));
      if (l.length >= 6 && !lesson.includes(l)) problems.push(`${s.id}: line not in ${s.source}: ${line.trim()}`);
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});
