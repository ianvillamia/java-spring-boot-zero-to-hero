// Part 5, Data: five practical lessons, all on the Notes app from Part 3.
// 5.1 is a pure SQL crash course on the two tables this part uses, notebook and note, typed into
// the H2 shell: no Java, no Spring, no JPA yet. 5.2 runs that same SQL from Java with
// JdbcTemplate before JPA writes it, then draws the ddl-auto flow from startup to shutdown and
// follows it with a production checklist for PostgreSQL / Oracle (what not to do, what to do), and
// adds an enterprise callout (sequences, exact decimals, @Version, audit columns, explicit names,
// @Transient), still on Note and Notebook. Each lesson runs a "Break it -> Fix it" loop in
// section 3: see the problem, learn why it happens, fix it, then run it again. Code never uses a
// tool from a later lesson, and the Hibernate words are named only after the reader has watched
// them happen.
// Run after editing anything in learning/05-data, part-quizzes/05-data.md or
// identification/05-data.md, and after renaming or moving a Part 5 lesson.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { root, learningDir } from './_helpers.js';

const course = createCourseRepository({ learningDir });
const parts = course.catalog().parts;
const part5 = parts.find((part) => part.id === '05-data').lessons;
const fileOf = (lesson) => lesson.path.split('/')[1];
const read = (lesson) => course.readLesson(lesson.path);
// The text of lesson "5.x", or '' while it doesn't exist.
const md = (number) => {
  const lesson = part5.find((l) => l.number === number);
  return lesson ? read(lesson) : '';
};
const QUIZ = fs.readFileSync(path.join(root, 'part-quizzes', '05-data.md'), 'utf8');
const IDENTIFICATION = fs.readFileSync(path.join(root, 'identification', '05-data.md'), 'utf8');

const FILES = [
  '01-sql-crash-course.md',
  '02-jpa-hibernate-entities-relationships.md',
  '03-transactions.md',
  '04-n-plus-one-lazy-eager.md',
  '05-flyway-migrations.md',
];
const NUMBERS = ['5.1', '5.2', '5.3', '5.4', '5.5'];
// Where the four older lessons lived before the SQL crash course moved them one slot along.
const OLD_FILES = [
  '01-jpa-hibernate-entities-relationships.md',
  '02-transactions.md',
  '03-n-plus-one-lazy-eager.md',
  '04-flyway-migrations.md',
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

const stripCode = (text) => text.replace(/```[\s\S]*?```/g, '\n');
const codeBlocks = (text) => [...text.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], code: m[2], at: m.index }));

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

// The "### ..." headings of a text, outside code blocks, with where each one starts.
const subheadings = (text) => {
  const out = [];
  let inFence = false;
  let at = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence;
    if (!inFence && line.startsWith('### ')) out.push({ title: line.slice(4), at });
    at += line.length + 1;
  }
  return out;
};

// The first "### ..." part of section 3 whose heading matches, up to the next "### " heading.
function subsection(text, pattern) {
  const how = section(text, 3);
  const heads = subheadings(how);
  const i = heads.findIndex((h) => pattern.test(h.title));
  if (i === -1) return '';
  return how.slice(heads[i].at, i + 1 < heads.length ? heads[i + 1].at : how.length);
}

// Section 3 split at its "Break it" and "Fix it" headings.
function loop(text) {
  const how = section(text, 3);
  const heads = subheadings(how);
  const breakIt = heads.find((h) => /Break it/.test(h.title));
  const fixIt = heads.find((h) => /Fix it/.test(h.title) && (!breakIt || h.at > breakIt.at));
  return {
    how,
    heads,
    before: breakIt ? how.slice(0, breakIt.at) : how,
    broken: breakIt && fixIt ? how.slice(breakIt.at, fixIt.at) : '',
    fixed: fixIt ? how.slice(fixIt.at) : '',
    breakAt: breakIt ? text.indexOf(how) + breakIt.at : -1,
    found: Boolean(breakIt && fixIt),
  };
}

// ---------- Layout, numbers and links ----------

test('Part 5 has five lessons, 5.1 to 5.5: the SQL crash course first, then the four older lessons one slot along', () => {
  assert.deepEqual(part5.map(fileOf), FILES);
  assert.deepEqual(part5.map((lesson) => lesson.number), NUMBERS);
  assert.match(part5[0].title, /SQL crash course/i);
  for (const old of OLD_FILES) {
    assert.equal(fs.existsSync(path.join(learningDir, '05-data', old)), false, `05-data/${old} should have moved one slot along`);
  }
  const checkpoints = fs.readdirSync(path.join(learningDir, '05-data')).filter((file) => /checkpoint/.test(file));
  assert.deepEqual(checkpoints, []);
});

test('5.1 to 5.5 keep the eight sections, build on the lesson before and hand over to the next', () => {
  const before = ['../03-fundamentals/05-repository-layer.md', ...FILES.slice(0, 4)];
  const after = [...FILES.slice(1), '../06-mid-level/01-aop-and-proxies.md'];
  part5.forEach((lesson, i) => {
    const text = read(lesson);
    assert.deepEqual([...stripCode(text).matchAll(/^## (.+)$/gm)].map((m) => m[1]), LESSON_SECTIONS, `${lesson.path}: sections`);
    const buildsOn = (text.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn.includes(`(${before[i]})`), `${lesson.path}: "Builds on" doesn't link ${before[i]}`);
    assert.ok(section(text, 8).includes(`(${after[i]})`), `${lesson.path}: "Next up" doesn't link ${after[i]}`);
  });
});

test('the lessons on either side of Part 5 use its new files: Part 4 hands over to 5.1, and 6.1 builds on 5.3 Transactions', () => {
  const lastOf4 = parts.find((part) => part.id === '04-common-libraries').lessons.at(-1);
  assert.ok(section(read(lastOf4), 8).includes('(../05-data/01-sql-crash-course.md)'), `${lastOf4.path}: "Next up" should hand over to 5.1`);
  const first6 = parts.find((part) => part.id === '06-mid-level').lessons[0];
  const buildsOn = (read(first6).match(/^> Builds on:.*$/m) || [''])[0];
  assert.ok(buildsOn.includes('[5.3 Transactions](../05-data/03-transactions.md)'), `${first6.path}: "Builds on" should link 5.3 Transactions`);
});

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

test('zero broken links into Part 5: every link, label and quiz-bank source lands on one of its five lessons', () => {
  const partDir = path.join(learningDir, '05-data');
  const numberOf = new Map(part5.map((lesson) => [path.join(learningDir, lesson.path), lesson.number]));
  const broken = [];
  for (const dir of ['learning', 'part-quizzes', 'identification', 'drills']) {
    for (const file of markdownFiles(path.join(root, dir))) {
      const prose = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
      for (const [, label, raw] of prose.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('#')) continue;
        const target = path.resolve(path.dirname(file), decodeURI(raw.split('#')[0]));
        if (!target.startsWith(partDir + path.sep)) continue;
        const where = `${path.relative(root, file)} -> ${raw}`;
        if (!fs.existsSync(target)) broken.push(`${where} (no such file)`);
        const said = (label.match(/^(5\.\d+)(?!\.?\d)/) || [])[1];
        if (said && numberOf.has(target) && said !== numberOf.get(target)) broken.push(`${where} (labelled ${said}, but it is ${numberOf.get(target)})`);
      }
    }
  }
  for (const dir of ['quiz/questions', 'quiz/snippets', 'quiz/questions/source', 'quiz/snippets/source']) {
    for (const file of fs.readdirSync(path.join(root, dir)).filter((name) => /\.(json|js)$/.test(name))) {
      const text = fs.readFileSync(path.join(root, dir, file), 'utf8');
      for (const [source] of text.matchAll(/05-data\/[\w.-]+\.md/g)) {
        if (!fs.existsSync(path.join(learningDir, source))) broken.push(`${dir}/${file}: ${source} (no such lesson)`);
      }
    }
  }
  assert.deepEqual(broken, [], `broken links into Part 5:\n${[...new Set(broken)].join('\n')}`);
});

test('OUTLINE.md lists the five Part 5 lessons in order, and the course README mentions the SQL crash course', () => {
  const outline = fs.readFileSync(path.join(learningDir, 'OUTLINE.md'), 'utf8');
  const listed = [...outline.matchAll(/^- \[[ x]\] \[([^\]]+)\]\((05-data\/[^)]+)\)/gm)];
  assert.deepEqual(listed.map((m) => m[2]), FILES.map((file) => `05-data/${file}`));
  assert.deepEqual(listed.map((m) => m[1].split(' ')[0]), NUMBERS);
  const readme = fs.readFileSync(path.join(learningDir, 'README.md'), 'utf8');
  const row = readme.split('\n').find((line) => line.startsWith('| 5 |')) || '';
  assert.match(row, /SQL crash course/i, 'the course README row for Part 5 should mention the SQL crash course');
});

// ---------- Notes domain only ----------

// The old bank domain, by word and by class name. "Data Transfer Object" spells out DTO and is
// not the bank feature, so it is allowed.
const BANKING_WORDS = /\b(banks?|banking|accounts?|customers?|deposits?|withdraw\w*|balances?|transfers?|ACC-\d+)\b/gi;
const BANKING_NAMES = [
  'TransactionRepository', 'TransactionType', 'TransactionResponse', 'TransactionService', 'class Transaction ',
  'AuditLog', 'InsufficientFundsException', 'com.example.bank', 'BankProperties',
];

test('Notes only: no Banking, Account, Transfer or Customer examples in 5.1 to 5.5, the Part 5 quiz or its identification items', () => {
  const hits = [];
  const texts = [...part5.map((lesson) => [lesson.path, read(lesson)]), ['part-quizzes/05-data.md', QUIZ], ['identification/05-data.md', IDENTIFICATION]];
  for (const [where, text] of texts) {
    const prose = text.replace(/Data Transfer Objects?/g, '');
    for (const match of prose.matchAll(BANKING_WORDS)) hits.push(`${where}: "${match[0]}"`);
    for (const name of BANKING_NAMES) if (text.includes(name)) hits.push(`${where}: ${name}`);
  }
  assert.deepEqual(hits, [], `banking leftovers:\n${[...new Set(hits)].join('\n')}`);
});

// Table names used by SQL in fenced code: sql blocks, Hibernate's console lines, and the
// upper-case SQL strings handed to JdbcTemplate in Java.
function tablesIn(text) {
  const lines = [];
  for (const block of codeBlocks(text)) {
    for (const line of block.code.split('\n')) {
      if (block.lang === 'sql' || /Hibernate: /.test(line) || /\b(SELECT|INSERT INTO|FROM|JOIN|UPDATE|CREATE TABLE|ALTER TABLE)\b/.test(line)) lines.push(line);
    }
  }
  const sql = lines.join('\n');
  const names = [...sql.matchAll(/\b(?:from|join|into|update|table(?:\s+if\s+exists)?|references)\s+"?([A-Za-z_]+)"?/gi)].map((m) => m[1].toLowerCase());
  return names.filter((name) => !['fetch', 'set', 'select', 'if'].includes(name));
}

test('Part 5 stays on one schema: the notebook and note tables (plus Flyway\'s history table)', () => {
  const allowed = new Set(['notebook', 'note', 'flyway_schema_history']);
  const hits = [];
  for (const lesson of part5) {
    for (const table of tablesIn(read(lesson))) {
      // 5.2 shows the extra table Hibernate invents when mappedBy is forgotten.
      if (allowed.has(table) || (lesson.number === '5.2' && table === 'notebook_notes')) continue;
      hits.push(`${lesson.path}: ${table}`);
    }
  }
  assert.deepEqual(hits, [], `tables outside the Notes schema:\n${hits.join('\n')}`);
  for (const lesson of part5) {
    const tables = new Set(tablesIn(read(lesson)));
    assert.ok(tables.has('notebook') && tables.has('note'), `${lesson.path}: SQL never touches both notebook and note`);
  }
});

const CREATE_TABLES = (text) => codeBlocks(text).find((block) => block.lang === 'sql' && /CREATE TABLE notebook/.test(block.code));

test('one schema everywhere: 5.1 types CREATE TABLE by hand, 5.2 reuses that exact SQL, and 5.5 V1 is the same again', () => {
  const typed = CREATE_TABLES(md('5.1'));
  const schemaSql = CREATE_TABLES(md('5.2'));
  const migration = CREATE_TABLES(md('5.5'));
  assert.match(md('5.2'), /@JoinColumn\(name = "notebook_id"/, '5.2 should map the link with @JoinColumn(name = "notebook_id")');
  assert.ok(typed, '5.1 has no CREATE TABLE notebook block');
  assert.ok(schemaSql, '5.2 has no hand-written CREATE TABLE notebook block');
  assert.ok(migration, '5.5 has no V1 migration with CREATE TABLE notebook');
  assert.match(typed.code, /id\s+BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY/);
  assert.match(typed.code, /notebook_id\s+BIGINT NOT NULL REFERENCES notebook \(id\)/);
  assert.equal(schemaSql.code, typed.code, '5.2 schema.sql should be exactly the SQL typed in 5.1');
  assert.equal(migration.code, typed.code, '5.5 V1 should be exactly the SQL typed in 5.1');
  for (const lesson of part5) assert.match(read(lesson), /notebook_id/, `${lesson.path} never names the notebook_id column`);
});

// Each curl command in a bash block, with "\" line continuations joined into one line.
const curlCommands = (code) => code.replace(/\\\n\s*/g, ' ').split('\n').filter((line) => /^\s*curl /.test(line));

test('every curl in Part 5 calls the Notes endpoints, and only them', () => {
  const allowedPaths = /^\/(notes|notebooks)(\/\d+(\/notes)?)?$/;
  const seen = new Set();
  const hits = [];
  for (const lesson of part5) {
    for (const block of codeBlocks(read(lesson)).filter((b) => b.lang === 'bash')) {
      for (const command of curlCommands(block.code)) {
        const url = (command.match(/http:\/\/localhost:8080(\S*)/) || [])[1];
        const method = (command.match(/-X (GET|POST|PUT|DELETE)\b/) || [])[1] || (/ -d /.test(command) ? 'POST' : 'GET');
        if (url === undefined || !allowedPaths.test(url)) hits.push(`${lesson.path}: ${command.trim()}`);
        else seen.add(`${method} ${url.replace(/\/\d+/g, '/{id}')}`);
      }
    }
  }
  assert.deepEqual(hits, [], `curl outside the Notes endpoints:\n${hits.join('\n')}`);
  for (const endpoint of ['POST /notebooks', 'GET /notebooks', 'POST /notes', 'GET /notes', 'POST /notebooks/{id}/notes', 'PUT /notebooks/{id}']) {
    assert.ok(seen.has(endpoint), `no lesson calls ${endpoint}`);
  }
});

// ---------- 5.1 SQL crash course ----------

// Everything a reader sees as code: fenced blocks of any language, `inline code`, and headings.
function codeAndHeadings(text) {
  const prose = stripCode(text);
  const inline = [...prose.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
  const headings = prose.split('\n').filter((line) => /^#{1,6} /.test(line));
  return [...codeBlocks(text).map((block) => block.code), ...inline, ...headings].join('\n');
}

// What 5.1 never shows as code, inline code or a heading: Java, Spring and JPA. It may name
// them in plain words as a signpost ("lesson 5.2 lets JPA write this"), never as code.
const NOT_SQL = [
  /@[A-Z][A-Za-z]+/, /\bJdbcTemplate\b/, /\bRowMapper\b/, /\bHibernate\b/i, /\bJPA\b/, /\bJPQL\b/, /Repository\b/,
  /\bEntity\b/, /ddl-auto/, /show-sql/, /application\.(yml|properties)/, /^\s*spring:/m, /\bcurl\b/,
  /\b(public|private|protected|class|import|record)\s/, /\.save\(/, /\bTransactional\b/,
];

test('5.1 is pure SQL: only SQL, its output and the command that opens the shell; no Java, Spring or JPA preview', () => {
  const lesson = md('5.1');
  const blocks = codeBlocks(lesson);
  assert.ok(blocks.length > 0, '5.1 has no code');
  const langs = [...new Set(blocks.map((block) => block.lang))];
  assert.deepEqual(langs.filter((lang) => !['sql', 'text', '', 'bash'].includes(lang)), [], '5.1 shows code that is not SQL');
  const shell = blocks.filter((block) => block.lang === 'bash').map((block) => block.code).join('\n');
  assert.doesNotMatch(shell, /\b(curl|mvn|mvnw|gradle|spring)\b/i, '5.1 shell commands should only open the SQL shell');
  const code = codeAndHeadings(lesson);
  const hits = NOT_SQL.filter((pattern) => pattern.test(code)).map(String);
  assert.deepEqual(hits, [], `5.1 shows Java, Spring or JPA as code: ${hits.join(', ')}`);
  assert.doesNotMatch(lesson, /tablespace|storage engine|vacuum|partition|InnoDB|MyISAM|sharding/i, '5.1 skips DBA trivia');
});

test('5.1 covers the SQL a Spring Boot developer types every day, in order: tables, rows, reads, changes, joins, transactions, indexes', () => {
  const lesson = md('5.1');
  const how = section(lesson, 3);
  const sql = codeBlocks(how).filter((block) => block.lang === 'sql');
  const firstAt = (pattern) => (sql.find((block) => pattern.test(block.code)) || { at: -1 }).at;
  const steps = [
    ['CREATE TABLE with a primary key', /CREATE TABLE notebook[\s\S]*PRIMARY KEY/],
    ['INSERT', /^INSERT INTO note\b/m],
    ['SELECT ... WHERE', /^SELECT [^;]*\bWHERE\b/m],
    ['ORDER BY ... LIMIT', /\bORDER BY [^;]*\bLIMIT \d+/],
    ['UPDATE ... WHERE', /^UPDATE note SET [^;]*\bWHERE\b/m],
    ['DELETE ... WHERE', /^DELETE FROM note WHERE\b/m],
    ['INNER JOIN', /\bINNER JOIN notebook\b/],
    ['LEFT JOIN', /\bLEFT JOIN note\b/],
    ['BEGIN', /^BEGIN;/m],
    ['CREATE INDEX', /^CREATE INDEX \w+ ON note\b/m],
  ];
  let last = -1;
  for (const [name, pattern] of steps) {
    const at = firstAt(pattern);
    assert.ok(at !== -1, `5.1 section 3 never shows ${name}`);
    assert.ok(at >= last, `5.1 shows ${name} too early: tables -> rows -> reads -> changes -> joins -> transactions -> indexes`);
    last = at;
  }
  const allSql = sql.map((block) => block.code).join('\n');
  for (const statement of [/^COMMIT;/m, /^ROLLBACK;/m, /REFERENCES notebook \(id\)/]) assert.match(allSql, statement);
  const prose = stripCode(lesson).toLowerCase();
  for (const words of ['primary key', 'foreign key', 'auto-commit', 'transaction', 'index']) {
    assert.ok(prose.includes(words), `5.1 never explains "${words}" in plain words`);
  }
  assert.match(how, /\(\d+ rows?, \d+ ms\)/, '5.1 should show real H2 shell output');
  assert.match(how, /Referential integrity constraint violation/, '5.1 should show the foreign key refusing a note for a missing notebook');
  assert.match(how, /^Trip\s+\|\s+null$/m, "5.1's LEFT JOIN output should keep the empty Trip notebook");
  assert.ok(codeBlocks(section(lesson, 1)).length >= 1, '5.1 section 1 has no code');
});

const sqlIn = (text) => codeBlocks(text).filter((block) => block.lang === 'sql').map((block) => block.code).join('\n');

test('5.1 breaks the notes with an UPDATE that has no WHERE, then fixes it with BEGIN, a check, and COMMIT or ROLLBACK', () => {
  const { broken, fixed, found } = loop(md('5.1'));
  assert.ok(found, '5.1 section 3 needs a "Break it" heading followed by a "Fix it" heading');
  const updates = sqlIn(broken).match(/^UPDATE note SET [^;]*;/gm) || [];
  assert.ok(updates.some((update) => !/\bWHERE\b/.test(update)), '5.1 Break it should run an UPDATE with no WHERE');
  assert.match(broken, /\(Update count: 4,/, '5.1 Break it should show every note changed');
  assert.match(sqlIn(broken), /^ROLLBACK;/m, '5.1 Break it should try ROLLBACK after auto-commit already kept the change');
  const fix = sqlIn(fixed);
  for (const statement of [/^BEGIN;/m, /^ROLLBACK;/m, /^COMMIT;/m, /^UPDATE note SET [^;]*\bWHERE id = \d+;/m]) {
    assert.match(fix, statement, `5.1 Fix it is missing ${statement}`);
  }
  assert.match(fixed, /\(Update count: 1,/, '5.1 Fix it should show exactly one note changed');
});

// ---------- 5.2 to 5.5 ----------

test('every lesson runs a Break it -> Fix it loop in section 3, and explains why it broke', () => {
  for (const lesson of part5) {
    const { heads, found } = loop(read(lesson));
    assert.ok(found, `${lesson.path}: section 3 needs a "Break it" heading followed by a "Fix it" heading`);
    const between = heads.filter((h) => !/Break it|Fix it/.test(h.title));
    assert.ok(between.length >= 1, `${lesson.path}: section 3 should explain why it broke`);
  }
});

test('5.2 to 5.5 break the running app with curl and real output, and re-run it after the fix', () => {
  for (const lesson of part5.slice(1)) {
    const { broken, fixed } = loop(read(lesson));
    const bash = codeBlocks(broken).filter((block) => block.lang === 'bash').map((block) => block.code).join('\n');
    assert.match(bash, /curl /, `${lesson.path}: the Break it part has no curl to run`);
    assert.match(broken, /HTTP\/1\.1 \d{3}|Hibernate: |WARN|ERROR/, `${lesson.path}: the Break it part shows no output`);
    assert.match(fixed, /HTTP\/1\.1 \d{3}|Hibernate: |Successfully applied/, `${lesson.path}: the Fix it part shows no re-run`);
  }
});

test('5.2 runs the SQL from 5.1 with JdbcTemplate and a RowMapper before it shows any JPA mapping', () => {
  const text = md('5.2');
  const how = section(text, 3);
  const blocks = codeBlocks(how);
  const firstWith = (re) => blocks.findIndex((block) => re.test(block.code));
  const createTable = firstWith(/CREATE TABLE note/);
  const jdbc = firstWith(/jdbcTemplate\.(update|query)\(/);
  const rowMapper = firstWith(/RowMapper<\w+>/);
  const entity = firstWith(/@Entity/);
  const relation = firstWith(/@ManyToOne/);
  for (const [name, at] of [['CREATE TABLE', createTable], ['JdbcTemplate call', jdbc], ['RowMapper', rowMapper], ['@Entity', entity], ['@ManyToOne', relation]]) {
    assert.ok(at !== -1, `5.2 section 3 has no code with ${name}`);
  }
  assert.ok(createTable < jdbc && jdbc <= rowMapper, '5.2 should create the tables, then use JdbcTemplate, then a RowMapper');
  assert.ok(rowMapper < entity && entity < relation, '5.2 shows JPA before it finishes the plain SQL');
  assert.match(subheadings(how)[0].title, /SQL/, '5.2 section 3 should open with the SQL, not with JPA');
  assert.ok(how.indexOf('CREATE TABLE note') < how.indexOf('Hibernate: create table note'), '5.2 should show Hibernate writing the same table after the reader wrote it');
  assert.match(how, /show-sql: true/);
  assert.match(how, /Hibernate: insert into note \(content,created_at,notebook_id,title,id\)/);
  assert.ok(codeBlocks(section(text, 1)).length >= 1, '5.2 section 1 has no code');
});

test('5.2 draws the ddl-auto flow from app startup to app shutdown, and says which setting belongs where', () => {
  const flow = subsection(md('5.2'), /ddl-auto/);
  assert.ok(flow, '5.2 section 3 needs a subsection about ddl-auto');
  const diagram = codeBlocks(flow).find((block) => block.lang === 'text' && /startup/i.test(block.code) && /shutdown/i.test(block.code));
  assert.ok(diagram, 'the ddl-auto subsection needs a text diagram from startup to shutdown');
  const at = (pattern) => diagram.code.search(pattern);
  const steps = [/App startup/i, /@Entity/, /ddl-auto/, /App shutdown/i].map(at);
  assert.ok(steps.every((i) => i !== -1), 'the diagram should show: App startup -> Hibernate reads @Entity classes -> ddl-auto decides -> App shutdown');
  assert.deepEqual([...steps].sort((a, b) => a - b), steps, 'the diagram should read top to bottom in that order');
  for (const mode of ['create-drop', 'update', 'validate', 'none']) {
    const where = at(new RegExp(`\\b${mode}\\b`));
    assert.ok(where > steps[2] && where < steps[3], `the diagram should show ${mode} where ddl-auto decides`);
  }
  assert.match(flow, /Hibernate: drop table if exists note cascade/, 'the subsection should show the real startup console');
  assert.match(flow, /Hibernate: create table notebook/);
  const prose = stripCode(flow);
  assert.match(prose, /^.*\blocal\b.*\b(create-drop|update)\b.*$/im, 'say that local development uses create-drop or update');
  assert.match(prose, /^.*\bproduction\b.*\b(validate|none)\b.*$/im, 'say that production uses validate or none');
  for (const tool of ['Flyway', 'Liquibase', 'DBA']) assert.match(prose, new RegExp(`\\b${tool}\\b`), `say who changes production tables: ${tool}`);
});

// Right after the ddl-auto flow, 5.2 says what never runs against a real PostgreSQL or Oracle
// database and what runs there instead. It links to Flyway's lesson (5.5) but never shows Flyway,
// links back to profiles and secrets (2.6), and its cheat sheet leads with the setting names.
const PRODUCTION = /production databases/i;
const PROFILES_LESSON = '../02-spring-core/06-profiles-and-configuration.md';
const linksIn = (text) => [...stripCode(text).matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)].map(([, label, href]) => ({ label, href }));

function productionParts() {
  const prod = subsection(md('5.2'), PRODUCTION);
  const dontAt = prod.search(/\*\*What not to do\b/i);
  const doAt = prod.search(/\*\*What to do\b/i);
  const found = dontAt !== -1 && doAt > dontAt;
  return { prod, found, dont: found ? prod.slice(dontAt, doAt) : '', todo: found ? prod.slice(doAt) : '' };
}

test('5.2 follows the ddl-auto flow with a PostgreSQL / Oracle production section: what not to do, then what to do', () => {
  const titles = subheadings(section(md('5.2'), 3)).map((h) => h.title);
  const flowAt = titles.findIndex((title) => /ddl-auto/.test(title));
  const prodAt = titles.findIndex((title) => PRODUCTION.test(title));
  assert.ok(prodAt !== -1, '5.2 section 3 needs a "production databases" subsection');
  assert.equal(prodAt, flowAt + 1, 'the production section should come right after the ddl-auto flow');
  assert.match(titles[prodAt], /PostgreSQL/);
  assert.match(titles[prodAt], /Oracle/);
  const { found } = productionParts();
  assert.ok(found, 'the production section should say "**What not to do**" first, then "**What to do**"');
});

test('5.2 production, what not to do: create-drop or create, update, show-sql: true, and a password in the file', () => {
  const { dont } = productionParts();
  const prose = stripCode(dont);
  const warnings = [
    ['ddl-auto: create-drop', /`create-drop`/],
    ['ddl-auto: create', /`create`/],
    ['ddl-auto: update', /`update`/],
    ['the unreviewed alter table that update sends', /\bunreviewed\b|\bnobody (has )?review/i],
    ['update cannot rename or drop a column', /\brename\b[\s\S]*\bdrop\b|\bdrop\b[\s\S]*\brename\b/i],
    ['update cannot fill existing rows', /\bNOT NULL\b/],
    ['show-sql: true', /`show-sql: true`/],
    ['show-sql floods the logs', /\bflood/i],
    ['personal data in the logs', /personal data/i],
    ['a password written in application.yml', /password[\s\S]*`application\.yml`|`application\.yml`[\s\S]*password/i],
    ['the ${DB_PASSWORD} placeholder', /`\$\{DB_PASSWORD\}`/],
  ];
  const missing = warnings.filter(([, pattern]) => !pattern.test(prose)).map(([what]) => what);
  assert.deepEqual(missing, [], `"What not to do" never covers: ${missing.join(', ')}`);
  assert.ok(prose.includes(`(${PROFILES_LESSON})`), `"What not to do" should link the secrets back to lesson 2.6 (${PROFILES_LESSON})`);
});

test('5.2 production, what to do: validate or none, reviewed SQL or versioned migrations, and profiles for H2 vs PostgreSQL', () => {
  const { prod, todo } = productionParts();
  const prose = stripCode(todo);
  assert.match(prose, /`validate`[\s\S]*\bstartup\b/, 'say validate checks the tables at startup');
  assert.match(prose, /`none`[^\n]*\bdefault\b|\bdefault\b[^\n]*`none`/, 'say none is Spring Boot\'s own default');
  assert.match(prose, /PostgreSQL[^\n]*Oracle|Oracle[^\n]*PostgreSQL/, 'say when Boot defaults to none: on PostgreSQL or Oracle');
  assert.match(prose, /\bH2\b/, 'say Boot only picks create-drop for in-memory H2');
  for (const [what, href] of [['reviewed SQL scripts (5.1)', '01-sql-crash-course.md'], ['versioned migrations (5.5)', '05-flyway-migrations.md'], ['profiles (2.6)', PROFILES_LESSON]]) {
    assert.ok(prose.includes(`(${href})`), `"What to do" should link ${what}: ${href}`);
  }
  assert.match(prose, /\bDBA\b/, 'say who reviews the SQL');
  assert.match(prose, /\bFlyway\b/, 'name Flyway in plain words as a signpost');
  assert.match(prose, /`application-prod\.yml`/, 'name the production profile file');
  assert.match(prose, /`SPRING_PROFILES_ACTIVE=prod`/, 'say how the server switches the profile on');
  const yaml = codeBlocks(todo).find((block) => block.lang === 'yaml' && /application-prod\.yml/.test(block.code));
  assert.ok(yaml, '"What to do" needs the application-prod.yml block');
  for (const line of [/ddl-auto: validate\b/, /show-sql: false\b/, /url: \$\{DB_URL\}/, /password: \$\{DB_PASSWORD\}/]) {
    assert.match(yaml.code, line, `application-prod.yml is missing ${line}`);
  }
  assert.match(todo, /Schema validation: missing table \[note(book)?\]/, 'show validate refusing to start on an empty database');
  assert.doesNotMatch(codeAndHeadings(prod), /flyway|liquibase|V\d+__|db\/migration/i, 'the production section may link to 5.5 but must not show Flyway as code');
});

test('5.2 production cheat sheet puts the setting name first in every row', () => {
  const { prod } = productionParts();
  const rows = stripCode(prod).split('\n').filter((line) => line.startsWith('|'));
  assert.ok(rows.length >= 6, 'the production section needs a cheat sheet table');
  assert.match(rows[0], /^\|\s*Setting\s*\|/, 'the cheat sheet\'s first column should be "Setting"');
  const body = rows.slice(2);
  const late = body.filter((row) => !/^\|\s*`spring\.[\w.-]+`/.test(row));
  assert.deepEqual(late, [], `cheat sheet rows that don't start with the setting name:\n${late.join('\n')}`);
  for (const setting of ['spring.jpa.hibernate.ddl-auto', 'spring.jpa.show-sql', 'spring.datasource.password', 'spring.profiles.active']) {
    assert.ok(body.some((row) => row.includes(`\`${setting}\``)), `the cheat sheet has no row for ${setting}`);
  }
});

test('5.2 production links all land on real lessons whose number matches the label, and no password is hardcoded in Part 5', () => {
  const { prod } = productionParts();
  const links = linksIn(prod).filter(({ href }) => !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('#'));
  assert.ok(links.length >= 4, 'the production section should link back to the lessons it builds on');
  const bad = [];
  for (const { label, href } of links) {
    const target = path.resolve(learningDir, '05-data', href.split('#')[0]);
    if (!fs.existsSync(target)) {
      bad.push(`${href} (no such file)`);
      continue;
    }
    const said = (label.match(/^(\d+\.\d+)(?!\.?\d)/) || [])[1];
    const heading = (fs.readFileSync(target, 'utf8').match(/^# (\d+\.\d+) /m) || [])[1];
    if (said && said !== heading) bad.push(`${href} (labelled ${said}, but it is ${heading})`);
  }
  assert.deepEqual(bad, [], `broken links in the production section:\n${bad.join('\n')}`);
  const hardcoded = [];
  for (const lesson of part5) {
    for (const block of codeBlocks(read(lesson)).filter((b) => b.lang === 'yaml')) {
      for (const [line] of block.code.matchAll(/^\s*password:.*$/gm)) if (!/password: \$\{\w+\}/.test(line)) hardcoded.push(`${lesson.path}: ${line.trim()}`);
    }
  }
  assert.deepEqual(hardcoded, [], `passwords written into a settings file:\n${hardcoded.join('\n')}`);
});

test('5.2 has an enterprise callout: sequences, NUMERIC(19,2) with BigDecimal, @Version, audit columns, explicit names and @Transient, on Note and Notebook', () => {
  const callout = subsection(md('5.2'), /enterprise/i);
  assert.ok(callout, '5.2 section 3 needs an enterprise callout subsection');
  const java = codeBlocks(callout).filter((block) => block.lang === 'java');
  const allJava = java.map((block) => block.code).join('\n');
  const pieces = {
    'GenerationType.SEQUENCE': /GenerationType\.SEQUENCE/,
    '@SequenceGenerator': /@SequenceGenerator\(/,
    BigDecimal: /\bBigDecimal\b/,
    'precision = 19, scale = 2': /precision = 19, scale = 2/,
    '@Version': /@Version\b/,
    created_at: /"created_at"/,
    updated_at: /"updated_at"/,
    created_by: /"created_by"/,
    'an explicit schema': /schema = "\w+"/,
    '@Column(name = ...)': /@Column\(name = "/,
    '@Transient': /@Transient\b/,
  };
  const missing = Object.entries(pieces).filter(([, pattern]) => !pattern.test(allJava)).map(([name]) => name);
  assert.deepEqual(missing, [], `the callout's Java is missing: ${missing.join(', ')}`);
  assert.match(callout, /NUMERIC\(19, ?2\)/, 'the callout should show the NUMERIC(19,2) column');
  assert.match(callout, /where id=\? and version=\?/, 'the callout should show the UPDATE that @Version guards');
  const offDomain = java.filter((block) => !/\bNote(book)?\b/.test(block.code)).map((block) => block.code.split('\n')[0]);
  assert.deepEqual(offDomain, [], `callout snippets that are not on Note or Notebook:\n${offDomain.join('\n')}`);
  const classes = [...allJava.matchAll(/\bclass (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(classes.filter((name) => !['Note', 'Notebook'].includes(name)), [], 'the callout declares a class outside the Notes app');
});

test('5.3 shows the half-saved rows, the catch gotcha, the clean rollback and dirty checking', () => {
  const { broken, fixed, how } = loop(md('5.3'));
  assert.match(broken, /HTTP\/1\.1 409/);
  assert.match(broken, /"name":"Trip","noteTitles":\["Flights","Hotel"\]/, '5.3 should show the half-saved notes');
  assert.match(fixed, /@Transactional/);
  assert.match(fixed, /"name":"Trip","noteTitles":\[\]/, '5.3 should show Trip left empty after the rollback');
  assert.match(how, /catch \(DuplicateNoteTitleException/, '5.3 should show the catch-and-carry-on gotcha');
  assert.match(how, /Hibernate: update notebook set name=\? where id=\?/, '5.3 should show the UPDATE that dirty checking writes');
});

const hibernateSelects = (code) => code.split('\n').filter((line) => /^Hibernate: select/.test(line));

test('5.4 counts the queries: 1 + N before the fix, exactly 1 after it', () => {
  const { broken, fixed } = loop(md('5.4'));
  const flood = codeBlocks(broken).map((block) => hibernateSelects(block.code)).find((lines) => lines.length >= 4) || [];
  assert.ok(flood.length >= 4, '5.4 Break it should show at least 1 + 3 selects in the console');
  assert.match(flood[0], /from notebook /);
  assert.ok(flood.slice(1).every((line) => /from note .*where n1_0\.notebook_id=\?/.test(line)), 'the N queries should each load one notebook\'s notes');
  assert.match(broken, /LazyInitializationException/, '5.4 should briefly show LazyInitializationException');
  const after = codeBlocks(fixed).map((block) => hibernateSelects(block.code)).filter((lines) => lines.length);
  assert.ok(after.some((lines) => lines.length === 1 && /left join note/.test(lines[0])), '5.4 Fix it should show one select with a left join');
  assert.match(fixed, /left join fetch/);
  assert.match(fixed, /@EntityGraph/);
});

test('5.5 breaks ddl-auto: update, then moves to validate and versioned Flyway scripts', () => {
  const { broken, fixed } = loop(md('5.5'));
  assert.match(broken, /ddl-auto: update/);
  assert.match(broken, /Error executing DDL/);
  assert.match(broken, /HTTP\/1\.1 500/);
  for (const piece of ['ddl-auto: validate', 'V1__create_notebook_and_note.sql', 'V2__add_pinned_to_note.sql', 'flyway_schema_history', 'Successfully applied']) {
    assert.ok(fixed.includes(piece), `5.5 Fix it is missing ${piece}`);
  }
});

// ---------- Strictly progressive, and readable ----------

// What each lesson brings in. A later piece may be named in plain words as a signpost, but it
// never shows up as code, inline code or a heading before its own lesson. 5.2 now names every
// ddl-auto setting in its startup-to-shutdown flow; 5.5 is still where Flyway arrives.
const TAUGHT_IN = {
  '5.2': [/\bJdbcTemplate\b/, /\bRowMapper\b/, /@ManyToOne/, /@OneToMany/, /@JoinColumn/, /@Query\b/, /ddl-auto: (validate|update)/, /^validate$/m,
    /@Version\b/, /@Transient\b/, /@SequenceGenerator/, /\bBigDecimal\b/],
  '5.3': [/rollbackFor/, /Propagation/, /REQUIRES_NEW/],
  '5.4': [/@EntityGraph/, /join fetch/i, /FetchType/, /open-in-view/, /LazyInitializationException/, /batch_fetch_size/, /@BatchSize/],
  '5.5': [/flyway/i, /V\d+__/, /db\/migration/],
  later: [/@DataJpaTest/, /Testcontainers/, /@Lock\b/, /Pageable/, /@Async/, /@Cacheable/, /@SpringBootTest/],
};

test('code only uses what Part 5 has taught so far (strictly progressive)', () => {
  const hits = [];
  part5.forEach((lesson) => {
    const code = codeAndHeadings(read(lesson));
    for (const [home, patterns] of Object.entries(TAUGHT_IN)) {
      if (home !== 'later' && NUMBERS.indexOf(home) <= NUMBERS.indexOf(lesson.number)) continue;
      for (const pattern of patterns) if (pattern.test(code)) hits.push(`${lesson.path}: ${pattern}, which ${home === 'later' ? 'a later part' : `lesson ${home}`} brings in`);
    }
  });
  assert.deepEqual(hits, [], `forward references:\n${hits.join('\n')}`);
});

const JARGON = ['persistence context', 'dirty checking', 'lazy loading', 'proxy', 'owning side'];

test('Hibernate words are named only after the reader has watched them happen', () => {
  const hits = [];
  for (const lesson of part5) {
    const text = read(lesson);
    const lower = text.toLowerCase();
    const { breakAt } = loop(text);
    for (const term of JARGON) {
      const at = lower.indexOf(term);
      if (at !== -1 && at < breakAt) hits.push(`${lesson.path}: "${term}" comes before the Break it demo`);
    }
    const heads = [1, 2, 3].flatMap((n) => subheadings(section(text, n)).map((h) => h.title.toLowerCase()));
    for (const head of heads) for (const term of JARGON) if (head.includes(term)) hits.push(`${lesson.path}: heading "${head}" opens with "${term}"`);
  }
  const [sql, jpa, transactions] = ['5.1', '5.2', '5.3'].map((number) => md(number).toLowerCase());
  for (const term of JARGON) if (sql.includes(term)) hits.push(`5.1 says "${term}", but it is pure SQL`);
  for (const term of ['dirty checking', 'persistence context', 'lazy loading']) if (jpa.includes(term)) hits.push(`5.2 says "${term}" before the lesson that shows it`);
  if (transactions.includes('lazy loading')) hits.push('5.3 says "lazy loading" before 5.4 shows it');
  assert.deepEqual(hits, [], hits.join('\n'));
});

test('explanation snippets in sections 1 to 3 stay short (at most 15 lines)', () => {
  const long = [];
  for (const lesson of part5) {
    const text = read(lesson);
    for (const block of codeBlocks([1, 2, 3].map((n) => section(text, n)).join('\n'))) {
      const lines = block.code.trimEnd().split('\n').length;
      if (lines > 15) long.push(`${lesson.path}: a ${lines}-line ${block.lang || 'plain'} block: ${block.code.slice(0, 60)}...`);
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('no walls of prose: every paragraph and bullet in Part 5 stays under 60 words', () => {
  const long = [];
  for (const lesson of part5) {
    for (const block of stripCode(read(lesson)).split(/\n\s*\n/)) {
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

// ---------- Quiz and identification ----------

// "## id" blocks of a quiz or identification file, each with its lesson and answer.
const cardsOf = (text) => text.split(/^## /m).slice(1).map((block) => ({
  block,
  lesson: (block.match(/^- lesson: (\S+)$/m) || [])[1],
  answer: (block.match(/^- answer: `([^`]+)`$/m) || [])[1],
}));

test('the Part 5 identification items are Notes scenarios and cover all five lessons, including 5.1 and the 5.2 additions', () => {
  const scenarios = [...IDENTIFICATION.matchAll(/^- v2: (.+)$/gm)].map((m) => m[1]);
  assert.ok(scenarios.length >= 12, 'Part 5 should keep at least 12 identification items');
  const offDomain = scenarios.filter((clue) => !/\bnote|notebook/i.test(clue));
  assert.deepEqual(offDomain, [], `scenarios outside the Notes app:\n${offDomain.join('\n')}`);
  const items = cardsOf(IDENTIFICATION);
  for (const number of NUMBERS) assert.ok(items.some((item) => item.lesson === number), `no identification item cites ${number}`);
  const answersFor = (number) => items.filter((item) => item.lesson === number).map((item) => item.answer);
  for (const answer of ['foreign key', 'LEFT JOIN', 'ROLLBACK']) assert.ok(answersFor('5.1').includes(answer), `5.1 has no identification item for ${answer}`);
  for (const answer of ['RowMapper', '@JoinColumn', 'create-drop', '@SequenceGenerator', '@Transient', 'BigDecimal']) {
    assert.ok(answersFor('5.2').includes(answer), `5.2 has no identification item for ${answer}`);
  }
  assert.ok(answersFor('5.4').includes('@EntityGraph'), '5.4 has no identification item for @EntityGraph');
});

test('the Part 5 quiz asks about all five lessons, including the SQL crash course, the ddl-auto flow and the enterprise mappings', () => {
  const cards = cardsOf(QUIZ);
  for (const number of NUMBERS) assert.ok(cards.some((card) => card.lesson === number), `no quiz card cites ${number}`);
  const textFor = (number) => cards.filter((card) => card.lesson === number).map((card) => card.block).join('\n');
  assert.ok(cards.filter((card) => card.lesson === '5.1').length >= 3, '5.1 needs at least 3 quiz cards');
  for (const topic of [/LEFT JOIN/, /auto-commit/i, /\bWHERE\b/, /foreign key/i]) assert.match(textFor('5.1'), topic, `no 5.1 quiz card about ${topic}`);
  for (const topic of [/create-drop/, /\b(validate|none)\b/, /@Version/, /BigDecimal/]) assert.match(textFor('5.2'), topic, `no 5.2 quiz card about ${topic}`);
});

test('the Part 5 quiz asks how 5.2\'s production profile keeps the laptop settings away from PostgreSQL', () => {
  const card = cardsOf(QUIZ).find((c) => c.lesson === '5.2' && /application-prod\.yml/.test(c.block));
  assert.ok(card, 'no 5.2 quiz card about application-prod.yml');
  for (const piece of [/create-drop/, /show-sql/, /validate/, /\$\{DB_PASSWORD\}/, /SPRING_PROFILES_ACTIVE=prod/]) {
    assert.match(card.block, piece, `the production profile card never mentions ${piece}`);
  }
});
