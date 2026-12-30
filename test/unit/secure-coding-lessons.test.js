// Part 11 (Secure coding) teaches everyday Spring Boot security on the Notes API, practical first.
// It has nine lessons, 11.1 to 11.9, and no checkpoint (checkpoints are leaving the course).
// Every lesson keeps the eight sections and runs the same loop in section 3:
// 3.1 Exposed (the code a developer ships), 3.2 Attack it (a curl against localhost:8080 and the
// leaked answer), 3.3 Fix it, 3.4 Verify it (the same curl again, now blocked or safe). A formal
// term like IDOR is only named after the learner has run the attack. Code never uses a piece from
// a later Part 11 lesson, and an extra starter or plugin is added in the lesson that needs it.
// Run after editing anything in learning/11-secure-coding/ or the Part 11 quiz files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import { nextPartStart } from '../../src/core/part-quiz/course-links.js';
import { root, learningDir } from './_helpers.js';

const PART = '11-secure-coding';
const course = createCourseRepository({ learningDir });
const catalog = course.catalog();
const part11 = () => catalog.parts.find((part) => part.id === PART);
const lessons = () => part11().lessons;
const LESSONS = () => lessons();
const fileOf = (lesson) => lesson.path.split('/')[1];
const read = (lesson) => course.readLesson(lesson.path);
const byNumber = (number) => lessons().find((lesson) => lesson.number === number);

const FILES = [
  '01-security-basics-and-automated-attacks.md',
  '02-secrets-config-and-actuator-hardening.md',
  '03-ownership-checks-and-idor.md',
  '04-safe-inputs-validation-and-mass-assignment.md',
  '05-safe-queries-and-injection.md',
  '06-auth-sessions-jwt-and-rate-limiting.md',
  '07-safe-external-calls-and-ssrf.md',
  '08-error-handling-logging-and-security-headers.md',
  '09-dependencies-supply-chain-and-safe-defaults.md',
];

const TITLES = [
  'Security basics: see how an API gets exposed',
  'Keep secrets and internals out of sight',
  'Check who owns the data (stopping IDOR)',
  'Never trust incoming JSON (validation and mass assignment)',
  'Stopping injection with safe JPA queries',
  'Safe logins: tokens, sessions, and rate limiting',
  'Safe calls to other servers (stopping SSRF)',
  'Safe errors, logs, and security headers',
  'Safe dependencies and secure defaults',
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

const LOOP = ['Exposed', 'Attack it', 'Fix it', 'Verify it'];

const stripCode = (md) => md.replace(/```[\s\S]*?```/g, '');
const headings = (md, level) => [...stripCode(md).matchAll(new RegExp(`^${level} (.+)$`, 'gm'))].map((m) => m[1]);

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
const inlineCode = (md) => [...stripCode(md).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
const bashWithCurl = (md) => codeBlocks(md).filter((block) => block.lang === 'bash' && /\bcurl\b/.test(block.code));
const outputs = (md) => codeBlocks(md).filter((block) => block.lang === '');

test('Part 11 is a course part named "Secure coding", right after Part 10', () => {
  const part = part11();
  assert.ok(part, `no learning/${PART} folder`);
  assert.equal(part.code, '11');
  assert.equal(part.title, 'Secure coding');
  const numbered = catalog.parts.filter((p) => p.code !== 'E').map((p) => p.id);
  assert.equal(numbered[numbered.indexOf('10-common-annotations') + 1], PART);
});

test('Part 11 has lessons 11.1 to 11.9, in this order and with these titles', () => {
  assert.deepEqual(lessons().map(fileOf), FILES);
  assert.deepEqual(lessons().map((lesson) => lesson.number), FILES.map((_, i) => `11.${i + 1}`));
  assert.deepEqual(lessons().map((lesson) => lesson.title), TITLES);
});

test('Part 11 has no checkpoint lesson', () => {
  assert.equal(lessons().some((lesson) => /checkpoint/.test(lesson.path)), false);
  assert.equal(fs.existsSync(path.join(learningDir, PART, '10-checkpoint-attack-and-harden-notes-api.md')), false);
});

test('Continue to next part on the Part 10 quiz opens 11.1', () => {
  const next = nextPartStart(catalog, '10-common-annotations');
  assert.equal(next?.partId, PART);
  assert.equal(next?.path, `${PART}/${FILES[0]}`);
});

test('every lesson 11.1 to 11.9 keeps the eight sections and links the lessons before and after it', () => {
  const all = LESSONS();
  assert.equal(all.length, 9);
  all.forEach((lesson, i) => {
    const md = read(lesson);
    assert.deepEqual(headings(md, '##'), LESSON_SECTIONS, `${lesson.path}: sections`);
    const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn, `${lesson.path}: no "> Builds on:" line`);
    if (i > 0) assert.ok(buildsOn.includes(`(${fileOf(all[i - 1])})`), `${lesson.path}: "Builds on" doesn't link ${fileOf(all[i - 1])}`);
    if (i < all.length - 1) {
      const next = FILES[i + 1];
      assert.ok(section(md, 8).includes(`(${next})`), `${lesson.path}: "Next up" doesn't link ${next}`);
    } else {
      assert.match(section(md, 8), /Part 11 Quiz/, `${lesson.path}: the last "Next up" doesn't point at the Part 11 Quiz`);
    }
  });
});

test('11.1 builds on the Notes API from Part 3', () => {
  const buildsOn = (read(byNumber('11.1')).match(/^> Builds on:.*$/m) || [''])[0];
  assert.match(buildsOn, /\(\.\.\/03-fundamentals\/10-layered-architecture-and-how-it-all-connects\.md\)/);
});

test('section 3 of 11.1 to 11.9 opens with the loop: 3.1 Exposed, 3.2 Attack it, 3.3 Fix it, 3.4 Verify it', () => {
  for (const lesson of LESSONS()) {
    const md = read(lesson);
    const firstFour = [1, 2, 3, 4].map((k) => (subsection(md, k).match(/^### 3\.\d+ (.+)$/m) || [])[1] || '');
    firstFour.forEach((title, k) => {
      assert.ok(title.startsWith(`${LOOP[k]}: `), `${lesson.path}: 3.${k + 1} is "${title}", wanted "${LOOP[k]}: ..."`);
    });
  }
});

test('3.1 shows the exposed code or config a developer ships', () => {
  for (const lesson of LESSONS()) {
    const blocks = codeBlocks(subsection(read(lesson), 1));
    assert.ok(blocks.some((block) => ['java', 'yaml', 'xml'].includes(block.lang)), `${lesson.path}: no java, yaml or xml block in 3.1`);
  }
});

test('3.2 attacks the running API with curl on localhost:8080 and shows the exposed answer', () => {
  for (const lesson of LESSONS()) {
    const attack = subsection(read(lesson), 2);
    const curls = bashWithCurl(attack);
    assert.ok(curls.length, `${lesson.path}: no bash block with curl in 3.2`);
    assert.ok(curls.some((block) => block.code.includes('http://localhost:8080')), `${lesson.path}: the curl in 3.2 doesn't hit http://localhost:8080`);
    assert.ok(outputs(attack).some((block) => block.code.trim()), `${lesson.path}: no plain output block showing the exposed answer in 3.2`);
  }
});

test('3.4 re-runs the same curl from 3.2 and shows the blocked or safe answer', () => {
  for (const lesson of LESSONS()) {
    const md = read(lesson);
    const first = bashWithCurl(subsection(md, 2))[0]?.code.trim();
    const verify = subsection(md, 4);
    const again = bashWithCurl(verify).map((block) => block.code.trim());
    assert.ok(first && again.includes(first), `${lesson.path}: 3.4 doesn't re-run the first curl from 3.2:\n${first}`);
    assert.ok(outputs(verify).some((block) => block.code.trim()), `${lesson.path}: no plain output block in 3.4`);
  }
});

// What the re-run in 3.4 must show: the status code or safe output that proves the fix.
const VERIFY_SHOWS = {
  '11.1': ['HTTP/1.1 405'],
  '11.2': ['HTTP/1.1 404'],
  '11.3': ['HTTP/1.1 404', 'HTTP/1.1 403'],
  '11.4': ['HTTP/1.1 400'],
  '11.5': ['HTTP/1.1 200', '[]'],
  '11.6': ['HTTP/1.1 429', 'Retry-After:'],
  '11.7': ['HTTP/1.1 400'],
  '11.8': ['HTTP/1.1 400', 'X-Content-Type-Options: nosniff'],
  '11.9': ['HTTP/1.1 401', 'BUILD SUCCESS'],
};

test('each 3.4 shows the exact blocked or safe answer the fix produces', () => {
  for (const lesson of LESSONS()) {
    const shown = outputs(subsection(read(lesson), 4)).map((block) => block.code).join('\n');
    for (const piece of VERIFY_SHOWS[lesson.number]) {
      assert.ok(shown.includes(piece), `${lesson.path}: 3.4 output doesn't show ${piece}`);
    }
  }
});

test('11.1 opens with a runnable prerequisites check: Java 21, Maven, curl and the running Notes API', () => {
  const md = read(byNumber('11.1'));
  const before = md.slice(0, md.indexOf('## 1. What it is'));
  assert.match(before, /^### Prerequisites check$/m, 'no "### Prerequisites check" before section 1');
  const commands = codeBlocks(before).filter((block) => block.lang === 'bash').map((block) => block.code).join('\n');
  for (const piece of ['java -version', 'mvn -v', 'curl --version', 'http://localhost:8080']) {
    assert.ok(commands.includes(piece), `the prerequisites check doesn't run ${piece}`);
  }
  assert.match(before, /\b21\b/, 'the prerequisites check doesn\'t say Java 21');
  assert.ok(outputs(before).length, 'the prerequisites check shows no expected output');
});

// Each extra starter or plugin arrives in the lesson that first needs it, with a quick check and
// the exact pom.xml snippet, and no earlier Part 11 lesson mentions it.
const ADDED_IN = [
  ['11.2', 'spring-boot-starter-actuator'],
  ['11.3', 'spring-boot-starter-security'],
  ['11.6', 'spring-boot-starter-security-oauth2-resource-server'],
  ['11.9', 'springdoc-openapi-starter-webmvc-ui'],
  ['11.9', 'dependency-check-maven'],
];

test('an extra starter or plugin comes with a prerequisite check and its pom.xml snippet, in the lesson that needs it', () => {
  for (const [number, artifact] of ADDED_IN) {
    const md = read(byNumber(number));
    const xml = codeBlocks(md).filter((block) => block.lang === 'xml').map((block) => block.code).join('\n');
    assert.ok(xml.includes(`<artifactId>${artifact}</artifactId>`), `${number}: no pom.xml snippet with ${artifact}`);
    assert.match(md, /^### Prerequisite check: /m, `${number}: no "### Prerequisite check: ..." heading`);
    for (const earlier of LESSONS().filter((lesson) => Number(lesson.number.split('.')[1]) < Number(number.split('.')[1]))) {
      assert.ok(!read(earlier).includes(artifact), `${earlier.number} mentions ${artifact}, which only arrives in ${number}`);
    }
  }
});

// Pieces of code that only exist once a Part 11 lesson adds them. No code block or inline code in
// an earlier lesson may use them: zero forward references.
const FIRST_USED_IN = {
  'management:': '11.2',
  '/actuator': '11.2',
  'NOTES_MAIL_API_KEY': '11.2',
  'SecurityFilterChain': '11.3',
  '@PreAuthorize': '11.3',
  '@EnableMethodSecurity': '11.3',
  'AppUser': '11.3',
  'ownerId': '11.3',
  'Authentication': '11.3',
  '-u alice': '11.3',
  'NoteSecurity': '11.3',
  'UpdateNoteRequest': '11.4',
  'fail-on-unknown-properties': '11.4',
  'SignUpRequest': '11.4',
  '/notes/search': '11.5',
  'createNativeQuery': '11.5',
  'TitleContaining': '11.5',
  '/api/auth/login': '11.6',
  'JwtEncoder': '11.6',
  'NOTES_JWT_SECRET': '11.6',
  'PasswordEncoder': '11.6',
  'Bearer': '11.6',
  'LoginAttempts': '11.6',
  'Retry-After': '11.6',
  '/notes/import': '11.7',
  'NoteImporter': '11.7',
  'RestClient': '11.7',
  'jwebserver': '11.7',
  'isSiteLocalAddress': '11.7',
  'include-stacktrace': '11.8',
  'contentSecurityPolicy': '11.8',
  'X-Content-Type-Options': '11.8',
  '/v3/api-docs': '11.9',
  'springdoc': '11.9',
  'dependency:tree': '11.9',
  'failBuildOnCVSS': '11.9',
};

test('no lesson uses code from a later Part 11 lesson (strictly progressive)', () => {
  const wrong = [];
  const order = (number) => Number(number.split('.')[1]);
  for (const lesson of LESSONS()) {
    const md = read(lesson);
    const code = [...codeBlocks(md).map((block) => block.code), ...inlineCode(md)].join('\n');
    for (const [piece, from] of Object.entries(FIRST_USED_IN)) {
      if (order(lesson.number) < order(from) && code.includes(piece)) wrong.push(`${lesson.number} uses ${piece}, introduced in ${from}`);
    }
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

// The formal name for each attack comes only after the learner has run it in 3.2.
const TERM_AFTER_ATTACK = {
  '11.3': /\bIDOR\b|insecure direct object reference/i,
  '11.4': /mass assignment/i,
  '11.5': /SQL injection/i,
  '11.6': /brute[- ]force|credential stuffing/i,
  '11.7': /\bSSRF\b|server-side request forgery/i,
  '11.8': /information disclosure/i,
  '11.9': /supply chain/i,
};

test('the formal security term is named only after the learner has run the attack in 3.2', () => {
  for (const [number, term] of Object.entries(TERM_AFTER_ATTACK)) {
    const body = read(byNumber(number)).split('\n').slice(1).join('\n');
    const attackAt = body.search(/^### 3\.2 Attack it: /m);
    const termAt = body.search(term);
    assert.ok(attackAt !== -1, `${number}: no 3.2 attack`);
    assert.ok(termAt > attackAt, `${number}: the term ${term} appears before the attack in 3.2`);
  }
});

test('every lesson 11.1 to 11.9 shows how an automated AI tool like ARTEX finds and uses the mistake', () => {
  for (const lesson of LESSONS()) {
    assert.match(section(read(lesson), 2), /\bARTEX\b/, `${lesson.path}: section 2 doesn't mention ARTEX`);
  }
});

test('Part 11 is Notes-only: Note, NoteController, NoteService, NoteRepository, and no banking', () => {
  const all = lessons().map(read).join('\n');
  for (const name of ['Note', 'NoteController', 'NoteService', 'NoteRepository']) {
    assert.match(all, new RegExp(`\\b${name}\\b`), `Part 11 never uses ${name}`);
  }
  const quizzes = ['part-quizzes', 'identification'].map((dir) => fs.readFileSync(path.join(root, dir, `${PART}.md`), 'utf8'));
  for (const [where, text] of [...lessons().map((lesson) => [lesson.path, read(lesson)]), ['quizzes', quizzes.join('\n')]]) {
    const found = text.match(/\bbank(s|ing)?\b|\bcustomers?\b|\btransfers?\b/i);
    assert.equal(found, null, `${where} mentions "${found?.[0]}"`);
  }
  for (const lesson of LESSONS()) assert.match(read(lesson), /\bNote(Controller|Service|Repository)?\b/, lesson.path);
});

test('code snippets stay at 15 lines or fewer', () => {
  const long = [];
  for (const lesson of lessons()) {
    for (const block of codeBlocks(read(lesson))) {
      const lines = block.code.trimEnd().split('\n').length;
      if (lines > 15) long.push(`${lesson.path}: a ${block.lang || 'plain'} block of ${lines} lines: ${block.code.slice(0, 50)}...`);
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('no walls of prose: every paragraph and bullet in Part 11 stays under 60 words', () => {
  const long = [];
  for (const lesson of lessons()) {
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
        if (words >= 60) long.push(`${lesson.path}: ${words} words: ${piece.trim().slice(0, 70)}...`);
      }
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('Part 11 lessons stay readable: at most 300 lines each', () => {
  const long = lessons().map((lesson) => [lesson.path, read(lesson).trimEnd().split('\n').length]).filter(([, n]) => n > 300);
  assert.deepEqual(long, []);
});

test('Part 11 has its own Part Quiz and Identification file, wired like Parts 1 to 10', () => {
  const quiz = createPartQuizRepository({ partQuizzesDir: path.join(root, 'part-quizzes') }).catalog();
  const quizPart = quiz.parts.find((p) => p.id === PART);
  assert.ok(quizPart, 'no part-quizzes/11-secure-coding.md');
  assert.ok(quizPart.items.length >= 8, `only ${quizPart.items.length} quiz questions`);
  const asked = new Set(quizPart.items.map((item) => item.lesson));
  assert.ok(asked.size >= 5, `the quiz only asks about ${asked.size} lessons`);
  const ident = createIdentificationRepository({ identificationDir: path.join(root, 'identification') }).catalog();
  const identPart = ident.parts.find((p) => p.id === PART);
  assert.ok(identPart, 'no identification/11-secure-coding.md');
  assert.ok(identPart.items.length >= 3, `only ${identPart.items.length} identification items`);
  assert.ok(identPart.items.every((item) => item.lesson.startsWith('11.')), 'an identification item cites a lesson outside Part 11');
});

test('the outline, the course map and the quiz READMEs list Part 11', () => {
  const outline = fs.readFileSync(path.join(learningDir, 'OUTLINE.md'), 'utf8');
  assert.match(outline, /^## Part 11: Secure coding$/m);
  const listed = [...outline.slice(outline.indexOf('## Part 11: Secure coding')).matchAll(/\]\((11-secure-coding\/[^)]+)\)/g)].map((m) => m[1]);
  assert.deepEqual(listed, FILES.map((file) => `${PART}/${file}`), 'OUTLINE.md does not list 11.1 to 11.9 in order');
  const readme = fs.readFileSync(path.join(learningDir, 'README.md'), 'utf8');
  assert.match(readme, /^\| 11 \| Secure coding: /m);
  assert.doesNotMatch(readme, /checkpoint/i, 'learning/README.md still mentions checkpoints');
  for (const dir of ['part-quizzes', 'identification']) {
    assert.ok(fs.readFileSync(path.join(root, dir, 'README.md'), 'utf8').includes(`${PART}.md`), `${dir}/README.md doesn't list ${PART}.md`);
  }
});
