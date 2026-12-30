// The "Build a Note app" build-along in Part 3. Lessons 3.3 to 3.10 each add one step to the
// same small app (com.example.demo) and its one endpoint, POST /notes. Every step sits at the
// end of section 3, gives code to type and a curl command to try, and the pieces arrive in
// order: controller, service, repository, DTOs, validation, error handling, packages, trace.
// Section 4 is a production Notes variation of the same domain — never a second domain.
// Run after editing any lesson from 3.3 to 3.10.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { learningDir } from './_helpers.js';

const course = createCourseRepository({ learningDir });
const part3 = course.catalog().parts.find((part) => part.id === '03-fundamentals').lessons;
const LESSONS = part3.slice(2, 10);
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

const STEP_HEADING = /^### 3\.\d+ Build it, step (\d) of 8: .+$/gm;

// The build step: from its "### 3.x Build it, step k of 8: ..." heading to the end of section 3.
function buildStep(md) {
  const how = section(md, 3);
  const at = how.search(/^### 3\.\d+ Build it, step \d of 8: /m);
  return at === -1 ? '' : how.slice(at);
}

// Section 3 without its build step: the explanation part.
const explanation = (md) => {
  const how = section(md, 3);
  const at = how.search(/^### 3\.\d+ Build it, step \d of 8: /m);
  return at === -1 ? how : how.slice(0, at);
};

const codeBlocks = (md) => [...md.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], code: m[2] }));
const buildCode = (lesson) => codeBlocks(buildStep(read(lesson))).map((block) => block.code).join('\n');

test('lessons 3.3 to 3.10 are the eight build-along lessons', () => {
  assert.deepEqual(
    LESSONS.map((lesson) => lesson.number),
    ['3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '3.9', '3.10'],
  );
});

test('every build-along lesson keeps the eight sections and links the lessons before and after it', () => {
  const after = [...LESSONS.slice(1).map(fileOf), '../04-common-libraries/01-lombok.md'];
  LESSONS.forEach((lesson, i) => {
    const md = read(lesson);
    const sections = [...md.replace(/```[\s\S]*?```/g, '').matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(sections, LESSON_SECTIONS, `${lesson.path}: sections`);
    const before = fileOf(part3[i + 1]);
    const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn.includes(`(${before})`), `${lesson.path}: "Builds on" doesn't link ${before}`);
    assert.ok(section(md, 8).includes(`(${after[i]})`), `${lesson.path}: "Next up" doesn't link ${after[i]}`);
  });
});

test('each lesson ends section 3 with its build step, numbered 1 to 8 in reading order', () => {
  LESSONS.forEach((lesson, i) => {
    const how = section(read(lesson), 3);
    const steps = [...how.matchAll(STEP_HEADING)].map((m) => Number(m[1]));
    assert.deepEqual(steps, [i + 1], `${lesson.path}: build step heading`);
    const subsections = [...how.replace(/```[\s\S]*?```/g, '').matchAll(/^### .+$/gm)].map((m) => m[0]);
    assert.match(subsections.at(-1), /Build it, step/, `${lesson.path}: the build step should be the last part of section 3`);
  });
});

test('every build step has a curl command for POST /notes and shows the answer', () => {
  for (const lesson of LESSONS) {
    const step = buildStep(read(lesson));
    const shell = codeBlocks(step).filter((block) => block.lang === 'bash').map((block) => block.code).join('\n');
    assert.match(shell, /curl .*-X POST http:\/\/localhost:8080\/notes/, `${lesson.path}: no curl for POST /notes`);
    assert.match(step, /HTTP\/1\.1 \d{3}/, `${lesson.path}: doesn't show the status the reader gets back`);
  }
});

test('the build-along stays on one endpoint: POST /notes and nothing else', () => {
  for (const lesson of LESSONS) {
    const step = buildStep(read(lesson));
    assert.doesNotMatch(step, /@(Get|Put|Patch|Delete)Mapping/, `${lesson.path}: the build step maps another HTTP method`);
    const commands = codeBlocks(step).filter((block) => block.lang === 'bash').map((block) => block.code).join('\n');
    for (const line of commands.split('\n').filter((l) => /^\s*curl /.test(l))) {
      assert.match(line, /-X POST http:\/\/localhost:8080\/notes(\s|$)/, `${lesson.path}: ${line.trim()}`);
    }
  }
});

test('all build-along code lives in com.example.demo', () => {
  for (const lesson of LESSONS) {
    for (const [, name] of buildCode(lesson).matchAll(/^package ([\w.]+);/gm)) {
      assert.match(name, /^com\.example\.demo(\.|$)/, `${lesson.path}: package ${name}`);
    }
  }
});

// What each step must add, and what must not show up in the code before its step.
const ADDS = [
  ['class NoteController', '@RestController', '@PostMapping', '@RequestBody', 'ResponseEntity', 'HttpStatus.CREATED'],
  ['class NoteService', '@Service', '@Transactional', 'public NoteController(NoteService noteService)', 'noteService.createNote('],
  ['@Entity', 'interface NoteRepository extends JpaRepository<Note, Long>', 'existsByTitleIgnoreCase', 'jdbc:h2:mem:', 'noteRepository.save('],
  ['record CreateNoteRequest(', 'record NoteResponse(', 'NoteResponse.from('],
  ['@NotBlank', '@Size(max = 100)', '@Valid @RequestBody CreateNoteRequest', 'HTTP/1.1 400'],
  ['class DuplicateNoteTitleException', '@RestControllerAdvice', 'class GlobalExceptionHandler', 'MethodArgumentNotValidException', 'HttpStatus.CONFLICT', 'HTTP/1.1 409'],
  ['com.example.demo.note', 'com.example.demo.common'],
  ['curl', 'Tomcat', 'DispatcherServlet', 'NoteController', '@Valid', 'CreateNoteRequest', 'NoteService', '@Transactional',
    'NoteRepository', 'JpaRepository', 'H2', 'NoteResponse', 'GlobalExceptionHandler', '400', '409'],
];
const NOT_BEFORE = [
  ['class NoteService', 2],
  ['@Entity', 3],
  ['NoteRepository', 3],
  ['CreateNoteRequest', 4],
  ['NoteResponse', 4],
  ['@Valid', 5],
  ['@NotBlank', 5],
  ['DuplicateNoteTitleException', 6],
  ['GlobalExceptionHandler', 6],
  ['package com.example.demo.note', 7],
];

test('each step adds the next real piece of the app', () => {
  LESSONS.forEach((lesson, i) => {
    const step = buildStep(read(lesson));
    const missing = ADDS[i].filter((piece) => !step.includes(piece));
    assert.deepEqual(missing, [], `${lesson.path} (step ${i + 1}) is missing: ${missing.join(', ')}`);
  });
});

test('no piece shows up in the build code before the step that introduces it', () => {
  for (const [piece, step] of NOT_BEFORE) {
    LESSONS.slice(0, step - 1).forEach((lesson, i) => {
      assert.ok(!buildCode(lesson).includes(piece), `${lesson.path} (step ${i + 1}) already uses ${piece}, which step ${step} adds`);
    });
  }
});

const javaCode = (md) => codeBlocks(md).filter((block) => block.lang === 'java').map((block) => block.code).join('\n');
const hasSymbol = (code, symbol) => (symbol === '@Valid' ? /@Valid(?!ated)/.test(code) : code.includes(symbol));

// Every fenced Java block, including section 4, may only use types the reader has already been taught.
const FUTURE_IN_JAVA = [
  ['NoteService', 'NoteRepository', '@Transactional', 'CreateNoteRequest', 'NoteResponse', '@Valid', '@RestControllerAdvice'],
  ['NoteRepository', 'findById', '@Entity', 'CreateNoteRequest', 'NoteResponse', '@Valid', '@RestControllerAdvice'],
  ['CreateNoteRequest', 'NoteResponse', '@Valid', '@RestControllerAdvice'],
  ['@Valid', '@RestControllerAdvice'],
  ['@RestControllerAdvice'],
];

test('Java code in 3.3 to 3.7 never uses a class or annotation from a later lesson', () => {
  const hits = [];
  FUTURE_IN_JAVA.forEach((symbols, i) => {
    const lesson = LESSONS[i];
    const java = javaCode(read(lesson));
    for (const symbol of symbols) {
      if (hasSymbol(java, symbol)) hits.push(`${lesson.path}: ${symbol}`);
    }
  });
  assert.deepEqual(hits, [], `forward-looking Java:\n${hits.join('\n')}`);
});

// Everything a reader sees as code: fenced blocks of any language, `inline code`, and headings.
// A later class may be named in plain words as a signpost ("lesson 3.8 replaces it with
// NoteNotFoundException"), but it is never shown as code before its own lesson.
function codeAndHeadings(md) {
  const prose = md.replace(/```[\s\S]*?```/g, '\n');
  const inline = [...prose.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
  const headings = prose.split('\n').filter((line) => /^#{1,6} /.test(line));
  return [...codeBlocks(md).map((block) => block.code), ...inline, ...headings].join('\n');
}

// The pieces each build step brings in, by step number (3.4 is step 2, 3.9 is step 7).
const PIECES_BY_STEP = {
  2: ['NoteService', 'noteService'],
  3: ['NoteRepository', 'noteRepository', 'JpaRepository', '@Entity'],
  4: ['CreateNoteRequest', 'NoteResponse', 'UpdateNoteRequest'],
  5: ['@Valid', '@NotBlank', '@PublishedNeedsContent'],
  6: ['NoteNotFoundException', 'DuplicateNoteTitleException', 'NoteAlreadyArchivedException',
    'GlobalExceptionHandler', '@RestControllerAdvice', '@ExceptionHandler', 'ProblemDetail'],
  7: ['com.example.demo.note', 'com.example.demo.common', 'NoteTitleNormalizer'],
};

test('no lesson shows code, inline code or a heading that uses a piece from a later step', () => {
  const hits = [];
  LESSONS.forEach((lesson, i) => {
    const code = codeAndHeadings(read(lesson));
    for (const [step, pieces] of Object.entries(PIECES_BY_STEP)) {
      if (Number(step) <= i + 1) continue;
      for (const piece of pieces) {
        if (hasSymbol(code, piece)) hits.push(`${lesson.path} (step ${i + 1}): ${piece}, which step ${step} adds`);
      }
    }
  });
  assert.deepEqual(hits, [], `forward references:\n${hits.join('\n')}`);
});

test('3.4 section 4 sticks to what 3.4 teaches: NoteService gets no Clock injected', () => {
  const notes = section(read(LESSONS[1]), 4);
  assert.doesNotMatch(notes, /Clock/, '3.4 section 4 still injects or mentions a Clock');
  assert.match(notes, /public class NoteService \{/);
});

test('3.5 teaches @Entity before NoteRepository, so JpaRepository<Note, Long> reads clearly', () => {
  const md = read(LESSONS[2]);
  for (const [where, text] of [['section 1', section(md, 1)], ['section 3', explanation(md)]]) {
    const entity = text.indexOf('@Entity');
    const repository = text.indexOf('NoteRepository');
    assert.ok(entity !== -1 && repository !== -1, `3.5 ${where} should show both @Entity and NoteRepository`);
    assert.ok(entity < repository, `3.5 ${where} shows NoteRepository before it teaches @Entity`);
  }
});

test('3.5 handles a missing note with IllegalArgumentException and points to 3.8 for NoteNotFoundException', () => {
  const md = read(LESSONS[2]);
  assert.match(explanation(md), /\.orElseThrow\(\(\) -> new IllegalArgumentException\(/);
  assert.match(explanation(md), /3\.8[^\n]*NoteNotFoundException/);
  assert.match(section(md, 4), /^package com\.example\.demo;$/m, '3.5 section 4 should stay in com.example.demo');
});

// The text of "### <id> ..." up to the next "## " or "### " heading. Headings inside code blocks don't count.
function subsection(md, id) {
  const lines = md.split('\n');
  let inFence = false;
  let start = -1;
  let end = lines.length;
  lines.forEach((line, i) => {
    if (line.startsWith('```')) inFence = !inFence;
    if (inFence || !/^#{2,3} /.test(line)) return;
    if (start === -1 && line.startsWith(`### ${id} `)) start = i;
    else if (start !== -1 && end === lines.length && i > start) end = i;
  });
  return start === -1 ? '' : lines.slice(start, end).join('\n');
}
const proseBlocks = (text) =>
  text.replace(/```[\s\S]*?```/g, '\n').split(/\n\s*\n/).map((block) => block.trim()).filter((block) => block && !block.startsWith('#'));

test('3.4 section 3.3 starts from a controller doing everything and names "orchestration" only at the end', () => {
  const rules = subsection(read(LESSONS[1]), '3.3');
  assert.ok(rules, '3.4 has no subsection 3.3');
  assert.ok(codeBlocks(rules).some((block) => block.code.includes('@PostMapping')), '3.4 section 3.3 should first show a controller that does everything');
  const blocks = proseBlocks(rules);
  const named = blocks.map((block, i) => (/orchestrat/i.test(block) ? i : -1)).filter((i) => i !== -1);
  assert.deepEqual(named, [blocks.length - 1], '"orchestration" should appear once, in the last paragraph of 3.4 section 3.3');
});

test('3.4 section 3.5 shows why an exception beats null or a 409 before it says "domain exception"', () => {
  const exceptions = subsection(read(LESSONS[1]), '3.5');
  const term = exceptions.indexOf('domain exception');
  assert.ok(term !== -1, '3.4 section 3.5 should still name the term "domain exception"');
  for (const problem of ['null', '409']) {
    const at = exceptions.indexOf(problem);
    assert.ok(at !== -1 && at < term, `3.4 section 3.5 should explain returning ${problem} before naming "domain exception"`);
  }
});

test('no heading in 3.3 to 3.10 opens with textbook jargon', () => {
  const JARGON = /orchestration|persistence details|domain exception/i;
  const hits = [];
  for (const lesson of LESSONS) {
    const prose = read(lesson).replace(/```[\s\S]*?```/g, '\n');
    for (const line of prose.split('\n').filter((l) => /^#{1,3} /.test(l) && JARGON.test(l))) hits.push(`${lesson.path}: ${line}`);
  }
  assert.deepEqual(hits, [], hits.join('\n'));
});

test('the 3.9 folder tree lists every class the build-along created', () => {
  const types = new Set(['DemoApplication']);
  for (const lesson of LESSONS.slice(0, 6)) {
    for (const [, name] of buildCode(lesson).matchAll(/\b(?:class|record|interface|enum) ([A-Z]\w*)/g)) types.add(name);
  }
  const tree = codeBlocks(buildStep(read(LESSONS[6]))).map((block) => block.code).find((code) => /note\/\s*$/m.test(code)) || '';
  assert.ok(/common\/\s*$/m.test(tree), '3.9 build step: no tree with note/ and common/ folders');
  const missing = [...types].filter((name) => !tree.includes(`${name}.java`));
  assert.deepEqual(missing, [], `the 3.9 tree misses: ${missing.join(', ')}`);
});

test('section 1 of every build-along lesson shows code right beside the explanation', () => {
  for (const lesson of LESSONS) {
    assert.ok(codeBlocks(section(read(lesson), 1)).length >= 1, `${lesson.path}: section 1 has no code`);
  }
});

test('explanation snippets in sections 1 to 3 stay short (at most 15 lines of Java)', () => {
  for (const lesson of LESSONS) {
    const md = read(lesson);
    for (const block of codeBlocks(section(md, 1) + '\n' + section(md, 2) + '\n' + explanation(md))) {
      if (block.lang !== 'java') continue;
      const lines = block.code.trimEnd().split('\n').length;
      assert.ok(lines <= 15, `${lesson.path}: a ${lines}-line Java snippet in the explanation:\n${block.code.slice(0, 80)}`);
    }
  }
});

test('no walls of prose: every paragraph and bullet in 3.3 to 3.10 stays under 60 words', () => {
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

test('3.3 section 1 Note.java has full getters and setters, not a placeholder', () => {
  const preview = codeBlocks(section(read(LESSONS[0]), 1)).find((block) => block.lang === 'java' && block.code.includes('class Note'));
  assert.ok(preview, '3.3 section 1 has no Note.java snippet');
  assert.doesNotMatch(preview.code, /\/\/ getters and setters/, '3.3 section 1 still has the getters placeholder');
  for (const piece of ['getTitle()', 'setTitle(String title)', 'getContent()', 'setContent(String content)']) {
    assert.ok(preview.code.includes(piece), `3.3 section 1 Note.java is missing ${piece}`);
  }
});

// Class names and domain phrases from the old bank examples. "Data Transfer Object" is a DTO
// acronym, not the bank Transfer feature, so it is left off this list on purpose.
const BANKING = [
  'AccountController', 'AccountService', 'AccountRepository', 'AccountResponse',
  'AccountNumberGenerator', 'AccountNotFoundException', 'BankAccount', 'BankApplication',
  'BankProperties', 'CreateAccountRequest', 'CreateCustomerRequest', 'CustomerNotFoundException',
  'DepositRequest', 'DifferentAccounts', 'InsufficientFundsException', 'TransferController',
  'TransferRequest', 'TransferResponse', 'TransferService', 'WithdrawRequest',
  'com.example.bank', 'findByAccountNumber', 'findByOwnerId',
  'Banking example', '/api/accounts', '/api/transfers',
];

test('lessons 3.3 to 3.10 contain no Banking, Account or Transfer examples', () => {
  const hits = [];
  for (const lesson of LESSONS) {
    const md = read(lesson);
    for (const term of BANKING) {
      if (md.includes(term)) hits.push(`${lesson.path}: ${term}`);
    }
  }
  assert.deepEqual(hits, [], `banking leftovers:\n${hits.join('\n')}`);
});

test('section 4 is a production Notes variation of the same app, not a second domain', () => {
  const NOTES = [
    ['class NoteController', 'public Note getNote(', 'ResponseEntity.created('],
    ['class NoteService', 'List<Note>', 'public Note pinNote(', '@Transactional(readOnly = true)'],
    ['interface NoteRepository extends JpaRepository<Note, Long>', 'findByTitleIgnoreCase', 'existsByTitleIgnoreCase'],
    ['record NoteResponse(', 'NoteResponse from(Note note)', 'record CreateNoteRequest('],
    ['record UpdateNoteRequest(', '@interface PublishedNeedsContent', '@Positive Long id'],
    ['class GlobalExceptionHandler', 'NoteNotFoundException', 'HttpStatusCode.valueOf(422)', 'getGlobalErrors()'],
    ['class NoteTitleNormalizer', 'class NoteController', 'public class TagService'],
    ['public NoteResponse getNote(', '@ResponseStatus(HttpStatus.CREATED)', 'NoteNotFoundException'],
  ];
  LESSONS.forEach((lesson, i) => {
    const notes = section(read(lesson), 4);
    const missing = NOTES[i].filter((piece) => !notes.includes(piece));
    assert.deepEqual(missing, [], `${lesson.path} section 4 is missing: ${missing.join(', ')}`);
  });
});
