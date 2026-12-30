// Part 12 (Performance and lead scenarios) teaches performance testing on the Notes app, then walks
// through two production incidents the way a tech lead would. Five lessons, 12.1 to 12.5, eight
// sections each.
//
// - 12.1 to 12.3 use the Notes app only (Note, Notebook, NoteController, NoteService,
//   NoteRepository) and run "Break it" then "Fix it" in section 3. No stories, no characters.
// - 12.4 and 12.5 are incidents at a fictional Philippine retail bank (account, ledger_entry,
//   fund_transfer) and run Alert -> Diagnose -> Fix -> Verify. No real bank or employer is named.
// - Strictly progressive: 12.1 has no k6 and no EXPLAIN, 12.2 brings in k6, 12.3 brings in every
//   observability and diagnostic tool, and 12.4 and 12.5 use only those.
// Run after editing anything in learning/12-performance-and-lead-scenarios/ or the Part 12 quizzes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createPartQuizRepository } from '../../src/infrastructure/part-quiz-repository.js';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import { nextPartStart } from '../../src/core/part-quiz/course-links.js';
import { root, learningDir } from './_helpers.js';

const PART = '12-performance-and-lead-scenarios';
const course = createCourseRepository({ learningDir });
const catalog = course.catalog();
const part12 = () => catalog.parts.find((part) => part.id === PART);
const lessons = () => part12()?.lessons ?? [];
const fileOf = (lesson) => lesson.path.split('/')[1];
const read = (lesson) => course.readLesson(lesson.path);
const byNumber = (number) => lessons().find((lesson) => lesson.number === number);
const order = (number) => Number(number.split('.')[1]);
const NOTES_LESSONS = ['12.1', '12.2', '12.3'];
const BANK_LESSONS = ['12.4', '12.5'];

const FILES = [
  '01-what-is-performance-testing.md',
  '02-load-testing-spring-boot-with-k6.md',
  '03-finding-the-bottleneck.md',
  '04-lead-incident-payday-slowdown.md',
  '05-lead-incident-transfer-deadlock.md',
];

const TITLES = [
  'What performance testing is and why Spring Boot needs it',
  'Hands-on load testing Spring Boot with k6',
  'Finding the bottleneck: observability, EXPLAIN ANALYZE and thread dumps',
  'Lead incident #1: the payday 5:00 PM transaction history slowdown',
  'Lead incident #2: the fund transfer deadlock and pool exhaustion outage',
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

const stripCode = (md) => md.replace(/```[\s\S]*?```/g, '');
const headings = (md, level) => [...stripCode(md).matchAll(new RegExp(`^${level} (.+)$`, 'gm'))].map((m) => m[1]);
const codeBlocks = (md) => [...md.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], code: m[2] }));
const inlineCode = (md) => [...stripCode(md).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
const outputs = (md) => codeBlocks(md).filter((block) => block.lang === '' || block.lang === 'text');
const dropLinkTargets = (md) => md.replace(/\]\([^)\s]+\)/g, ']');
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A whole-word match where the piece starts or ends with a letter or digit.
const pattern = (piece, flags = '') =>
  new RegExp(`${/^\w/.test(piece) ? '\\b' : ''}${escape(piece)}${/\w$/.test(piece) ? '\\b' : ''}`, flags);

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

// Everything before "## 8. Next up": the part of a lesson that teaches. Section 8 may name what
// comes next in plain words, as a signpost.
const teaching = (md) => md.slice(0, Math.max(0, md.search(/^## 8\. Next up$/m)) || md.length);

// The "### 3.k Title" headings of section 3, titles only.
const subsectionTitles = (md) => [...stripCode(section(md, 3)).matchAll(/^### 3\.\d+ (.+)$/gm)].map((m) => m[1]);

// Every markdown table as { header: [cells], rows: [[cells]] }.
function tables(md) {
  const out = [];
  const lines = stripCode(md).split('\n');
  const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
  for (let i = 0; i < lines.length - 1; i++) {
    if (!lines[i].trim().startsWith('|') || !/^\|?\s*:?-{3,}/.test(lines[i + 1].trim())) continue;
    const rows = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().startsWith('|')) rows.push(cells(lines[j++]));
    out.push({ header: cells(lines[i]), rows });
    i = j;
  }
  return out;
}

// ---------- The part and its lessons ----------

test('Part 12 is a course part named "Performance and lead scenarios", right after Part 11', () => {
  const part = part12();
  assert.ok(part, `no learning/${PART} folder`);
  assert.equal(part.code, '12');
  assert.equal(part.title, 'Performance and lead scenarios');
  const numbered = catalog.parts.filter((p) => p.code !== 'E').map((p) => p.id);
  assert.equal(numbered[numbered.indexOf('11-secure-coding') + 1], PART);
  assert.equal(numbered.at(-1), PART, 'Part 12 is the last numbered part');
});

test('Part 12 has lessons 12.1 to 12.5, in this order and with these titles', () => {
  assert.deepEqual(lessons().map(fileOf), FILES);
  assert.deepEqual(lessons().map((lesson) => lesson.number), FILES.map((_, i) => `12.${i + 1}`));
  assert.deepEqual(lessons().map((lesson) => lesson.title), TITLES);
});

test('Continue to next part on the Part 11 quiz opens 12.1', () => {
  const next = nextPartStart(catalog, '11-secure-coding');
  assert.equal(next?.partId, PART);
  assert.equal(next?.path, `${PART}/${FILES[0]}`);
});

test('every lesson keeps the eight sections and links the lessons before and after it', () => {
  const all = lessons();
  assert.equal(all.length, 5);
  all.forEach((lesson, i) => {
    const md = read(lesson);
    assert.deepEqual(headings(md, '##'), LESSON_SECTIONS, `${lesson.path}: sections`);
    const buildsOn = (md.match(/^> Builds on:.*$/m) || [''])[0];
    assert.ok(buildsOn, `${lesson.path}: no "> Builds on:" line`);
    if (i > 0) assert.ok(buildsOn.includes(`(${fileOf(all[i - 1])})`), `${lesson.path}: "Builds on" doesn't link ${fileOf(all[i - 1])}`);
    if (i < all.length - 1) {
      assert.ok(section(md, 8).includes(`(${FILES[i + 1]})`), `${lesson.path}: "Next up" doesn't link ${FILES[i + 1]}`);
    } else {
      assert.match(section(md, 8), /Part 12 Quiz/, `${lesson.path}: the last "Next up" doesn't point at the Part 12 Quiz`);
    }
  });
});

test('12.1 builds on the pools lesson 8.2 and the observability lesson 8.7', () => {
  const buildsOn = (read(byNumber('12.1')).match(/^> Builds on:.*$/m) || [''])[0];
  assert.match(buildsOn, /\(\.\.\/08-senior\/02-performance-pools-virtual-threads\.md\)/);
  assert.match(buildsOn, /\(\.\.\/08-senior\/07-observability\.md\)/);
});

test('12.1 opens with a runnable prerequisites check: Java 21, Docker, curl, PostgreSQL and the running Notes app', () => {
  const md = read(byNumber('12.1'));
  const before = md.slice(0, md.indexOf('## 1. What it is'));
  assert.match(before, /^### Prerequisites check$/m, 'no "### Prerequisites check" before section 1');
  const commands = codeBlocks(before).filter((block) => block.lang === 'bash').map((block) => block.code).join('\n');
  for (const piece of ['java -version', 'docker --version', 'curl --version', 'pg_isready', 'localhost:8080']) {
    assert.ok(commands.includes(piece), `the prerequisites check doesn't run ${piece}`);
  }
  assert.ok(outputs(before).length, 'the prerequisites check shows no expected output');
});

// ---------- The two loops ----------

test('12.1 to 12.3 run "Break it" then "Fix it" in section 3', () => {
  for (const number of NOTES_LESSONS) {
    const titles = subsectionTitles(read(byNumber(number)));
    const breakAt = titles.findIndex((title) => title.startsWith('Break it'));
    const fixAt = titles.findIndex((title, i) => i > breakAt && title.startsWith('Fix it'));
    assert.ok(breakAt !== -1, `${number}: no "### 3.x Break it..." subsection`);
    assert.ok(fixAt !== -1, `${number}: no "### 3.x Fix it..." after the first "Break it"`);
  }
});

test('12.4 and 12.5 run Alert -> Diagnose -> Fix -> Verify in section 3, in that order', () => {
  const STEPS = ['Alert', 'Diagnose', 'Fix', 'Verify'];
  for (const number of BANK_LESSONS) {
    const titles = subsectionTitles(read(byNumber(number)));
    assert.ok(titles[0]?.startsWith('Alert'), `${number}: section 3 doesn't open with "Alert"`);
    const steps = titles.map((title) => STEPS.findIndex((step) => title.startsWith(step))).filter((at) => at !== -1);
    const sorted = [...steps].sort((a, b) => a - b);
    assert.deepEqual(steps, sorted, `${number}: steps out of order: ${titles.join(' | ')}`);
    for (const [at, step] of STEPS.entries()) {
      const count = steps.filter((s) => s === at).length;
      const wanted = step === 'Diagnose' || step === 'Fix' ? 2 : 1;
      assert.ok(count >= wanted, `${number}: ${count} "${step}" subsection(s), wanted at least ${wanted}`);
    }
  }
});

// ---------- What each lesson covers ----------

const COVERS = {
  '12.1': [/\bsmoke\b/i, /\bload test/i, /\bstress\b/i, /\bspike\b/i, /\bsoak\b/i, /\blatency\b/i, /\bthroughput\b/i,
    /\bRPS\b/, /\baverages? lie/i, /\bp95\b/, /\bp99\b/, /slow SQL/i, /connection pool exhaustion/i, /thread saturation/i, /memory leaks?/i],
  '12.2': [/import http from 'k6\/http'/, /http_req_duration: \['p\(95\)<200'\]/, /\bk6 run smoke\.js\b/, /\bk6 run load\.js\b/,
    /\bk6 run spike\.js\b/, /\bthresholds\b/, /\bvus\b/, /\bhttp_req_failed\b/, /\bhttp_reqs\b/, /\bchecks?\b/],
  '12.3': [/\bActuator\b/, /\bMicrometer\b/, /\bPrometheus\b/, /\bGrafana\b/, /http_server_requests_seconds/, /hikaricp_connections_active/,
    /hikaricp_connections_pending/, /hikaricp_connections_acquire_seconds/, /tomcat_threads_busy_threads/, /\bOpenTelemetry\b/,
    /\bJaeger\b/, /\bTempo\b/, /\bwaterfall\b/, /"traceId"/, /\bLoki\b/, /\bELK\b/, /\bpg_stat_statements\b/,
    /EXPLAIN \(ANALYZE, BUFFERS\)/, /\bSeq Scan\b/, /\bIndex Scan\b/, /actual time=/, /Rows Removed by Filter/,
    /shared hit=/, /\bread=/, /\bpg_stat_activity\b/, /\bpg_locks\b/, /deadlock detected/, /\bjstack\b/, /HikariPool\.getConnection/],
  '12.4': [/GET \/api\/accounts\/\{id\}\/transactions/, /\b80 ms\b/, /\b12 s\b/, /\bp95\b/, /\bwaterfall\b/, /"traceId"/,
    /\bpg_stat_statements\b/, /EXPLAIN \(ANALYZE, BUFFERS\)/, /Seq Scan on ledger_entry/, /\bOFFSET\b/, /\bN\+1\b/, /\bmerchant\b/,
    /CREATE INDEX CONCURRENTLY idx_ledger_account_created ON ledger_entry \(account_id, created_at DESC\)/,
    /\bkeyset\b/i, /\bcursor\b/i, /\bprojection\b/i, /JOIN FETCH|join fetch/, /Index Scan using idx_ledger_account_created/,
    /\bk6 run\b/, /p\(95\)=/],
  '12.5': [/POST \/api\/transfers/, /GET \/api\/balances/, /hikaricp_connections_active/, /\b10\/10\b/, /hikaricp_connections_pending/,
    /\b150\b/, /\bjstack\b/, /HikariPool\.getConnection/, /\bwaterfall\b/, /@Transactional/, /\bfraud\b/i, /\bSMS\b/,
    /\bpg_stat_activity\b/, /\bpg_locks\b/, /deadlock detected/, /A -> B/, /B -> A/,
    /SELECT [^\n]*FROM account WHERE id IN \(:id1, :id2\) ORDER BY id FOR UPDATE/, /\bidempotency key\b/i, /\bUNIQUE\b/,
    /connection-timeout/, /read-timeout/, /\bk6 run\b/, /spike/i, /http_req_failed[^\n]*0\.00%/],
};

test('each lesson covers its topics, from the course brief', () => {
  const missing = [];
  for (const [number, patterns] of Object.entries(COVERS)) {
    const md = read(byNumber(number));
    for (const wanted of patterns) if (!wanted.test(md)) missing.push(`${number}: ${wanted}`);
  }
  assert.deepEqual(missing, [], `missing:\n${missing.join('\n')}`);
});

test('12.2 writes and runs real k6 scripts: smoke, load and spike, each with its real output', () => {
  const md = read(byNumber('12.2'));
  const scripts = codeBlocks(md).filter((block) => block.lang === 'javascript');
  assert.ok(scripts.length >= 3, `only ${scripts.length} javascript blocks`);
  assert.ok(scripts.every((block) => /from 'k6(\/http)?'/.test(block.code)), 'a javascript block is not a k6 script');
  const shown = outputs(md).map((block) => block.code).join('\n');
  for (const piece of ['http_req_duration', 'p(95)=', 'http_req_failed', 'iterations', 'vus']) {
    assert.ok(shown.includes(piece), `no k6 output shows ${piece}`);
  }
  assert.match(shown, /✗ 'p\(95\)<200'/, 'no output shows a failed p(95) threshold');
  assert.match(shown, /✓ 'p\(95\)<200'/, 'no output shows a passed p(95) threshold');
});

test('12.3 shows each diagnostic tool with a command and the real output it prints', () => {
  const md = read(byNumber('12.3'));
  const code = codeBlocks(md).filter((block) => block.lang !== '' && block.lang !== 'text').map((block) => block.code).join('\n');
  const shown = outputs(md).map((block) => block.code).join('\n');
  for (const command of ['/actuator/prometheus', 'pg_stat_statements', 'EXPLAIN (ANALYZE, BUFFERS)', 'pg_stat_activity', 'pg_locks', 'jstack']) {
    assert.ok(code.includes(command), `12.3 runs no ${command}`);
  }
  for (const line of ['hikaricp_connections_pending', 'Seq Scan', 'Index Scan', 'Buffers: shared', 'HikariPool.getConnection', '"traceId"']) {
    assert.ok(shown.includes(line), `no 12.3 output shows ${line}`);
  }
});

// ---------- Strictly progressive ----------

// Tools and code that only exist once a Part 12 lesson brings them in. No earlier lesson may show
// them in code, in inline code or in the teaching sections (1 to 7). Section 8 may signpost them.
const FIRST_USED_IN = {
  'k6': '12.2',
  'http_req_duration': '12.2',
  'http_req_failed': '12.2',
  'p(95)': '12.2',
  'thresholds:': '12.2',
  'EXPLAIN': '12.3',
  'ANALYZE': '12.3',
  'BUFFERS': '12.3',
  'Seq Scan': '12.3',
  'Index Scan': '12.3',
  'pg_stat_statements': '12.3',
  'pg_stat_activity': '12.3',
  'pg_locks': '12.3',
  'jstack': '12.3',
  'HikariPool.getConnection': '12.3',
  '/actuator/prometheus': '12.3',
  'micrometer-registry-prometheus': '12.3',
  'histogram_quantile': '12.3',
  'http_server_requests_seconds': '12.3',
  'hikaricp_connections_active': '12.3',
  'hikaricp_connections_pending': '12.3',
  'hikaricp_connections_acquire_seconds': '12.3',
  'tomcat_threads_busy_threads': '12.3',
  'traceId': '12.3',
  'waterfall': '12.3',
  'Jaeger': '12.3',
  'Loki': '12.3',
  'ELK': '12.3',
  'deadlock detected': '12.3',
  'CONCURRENTLY': '12.4',
  'keyset': '12.4',
};

test('no lesson uses a tool or code from a later Part 12 lesson (strictly progressive)', () => {
  const wrong = [];
  for (const lesson of lessons()) {
    const md = read(lesson);
    const text = [dropLinkTargets(teaching(md)), ...codeBlocks(md).map((block) => block.code), ...inlineCode(md)].join('\n');
    for (const [piece, from] of Object.entries(FIRST_USED_IN)) {
      if (order(lesson.number) < order(from) && pattern(piece).test(text)) wrong.push(`${lesson.number} uses ${piece}, introduced in ${from}`);
    }
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('12.1 has no k6 and no EXPLAIN at all, not even in "Next up" text', () => {
  const md = dropLinkTargets(read(byNumber('12.1')));
  assert.doesNotMatch(md, /\bk6\b/);
  assert.doesNotMatch(md, /\bEXPLAIN\b/);
});

// Diagnostic tools the course never teaches. 12.4 and 12.5 diagnose with 12.1 to 12.3's tools only,
// so none of these appear anywhere in Part 12.
const UNTAUGHT_TOOLS = ['jcmd', 'async-profiler', 'VisualVM', 'jconsole', 'JFR', 'Flight Recorder', 'JMeter', 'Gatling', 'Locust',
  'wrk', 'pgbench', 'auto_explain', 'pg_stat_user_tables', 'pg_stat_database', 'pgBadger', 'Zipkin', 'Datadog', 'New Relic', 'Dynatrace', 'htop'];

test('Part 12 never uses a diagnostic tool the course hasn\'t taught', () => {
  const found = [];
  for (const lesson of lessons()) {
    for (const tool of UNTAUGHT_TOOLS) if (pattern(tool, 'i').test(read(lesson))) found.push(`${lesson.number}: ${tool}`);
  }
  assert.deepEqual(found, [], found.join('\n'));
});

test('12.4 and 12.5 diagnose with the 12.2 and 12.3 tools: k6, Grafana, traces, pg_stat_statements, EXPLAIN, pg_stat_activity, jstack', () => {
  const uses = {
    '12.4': ['k6', 'Grafana', 'traceId', 'pg_stat_statements', 'EXPLAIN (ANALYZE, BUFFERS)'],
    '12.5': ['k6', 'Grafana', 'traceId', 'hikaricp_connections_pending', 'jstack', 'pg_stat_activity', 'pg_locks'],
  };
  for (const [number, tools] of Object.entries(uses)) {
    const md = read(byNumber(number));
    for (const tool of tools) assert.ok(md.includes(tool), `${number} doesn't use ${tool}`);
  }
});

// ---------- Domains ----------

const BANK_WORDS = /\bbank(s|ing)?\b|\baccounts?\b|\bledger\w*|\btransfers?\b|\bbalances?\b|\bcustomers?\b|\bmerchants?\b|\bpayday\b/i;
const PRONOUNS = /\b(he|she|him|her|his|hers)\b/i;

test('12.1 to 12.3 are Notes-only: Note, Notebook, NoteController, NoteService, NoteRepository, and no bank words', () => {
  const all = NOTES_LESSONS.map((number) => read(byNumber(number))).join('\n');
  for (const name of ['Note', 'Notebook', 'NoteController', 'NoteService', 'NoteRepository']) {
    assert.match(all, new RegExp(`\\b${name}\\b`), `12.1 to 12.3 never use ${name}`);
  }
  for (const number of NOTES_LESSONS) {
    const md = teaching(read(byNumber(number)));
    assert.match(md, /\bNote(Controller|Service|Repository)\b/, `${number} names none of NoteController, NoteService, NoteRepository`);
    const found = md.match(BANK_WORDS);
    assert.equal(found, null, `${number} mentions "${found?.[0]}"`);
  }
});

test('no stories or characters: no he, she, his or her anywhere in Part 12\'s prose', () => {
  for (const lesson of lessons()) {
    const found = stripCode(read(lesson)).match(PRONOUNS);
    assert.equal(found, null, `${lesson.number} says "${found?.[0]}"`);
  }
});

test('12.4 and 12.5 happen at a fictional Philippine retail bank, with account, ledger_entry and fund_transfer tables', () => {
  for (const number of BANK_LESSONS) {
    const md = read(byNumber(number));
    assert.match(md, /fictional Philippine retail bank/, `${number} doesn't say it's a fictional Philippine retail bank`);
  }
  const both = BANK_LESSONS.map((number) => read(byNumber(number))).join('\n');
  for (const table of ['account', 'ledger_entry', 'fund_transfer']) {
    assert.match(both, new RegExp(`\\b${table}\\b`), `12.4 and 12.5 never use the ${table} table`);
  }
});

// Real Philippine banks and e-wallets. None may appear in Part 12 or its quizzes.
const REAL_BANKS = /\b(BDO|BPI|Metrobank|Landbank|Land Bank|PNB|RCBC|UnionBank|Union Bank|Security Bank|China ?Bank|EastWest|PSBank|DBP|AUB|GCash|Maya|PayMaya|GoTyme|Tonik|CIMB|Maybank|HSBC|Citibank|Seabank|UNO Digital)\b/;

test('no real bank, e-wallet or employer is named: the bank stays generic and nameless', () => {
  const texts = [
    ...lessons().map((lesson) => [lesson.path, read(lesson)]),
    ...['part-quizzes', 'identification'].map((dir) => [`${dir}/${PART}.md`, fs.readFileSync(path.join(root, dir, `${PART}.md`), 'utf8')]),
  ];
  for (const [where, text] of texts) {
    const real = text.match(REAL_BANKS);
    assert.equal(real, null, `${where} names "${real?.[0]}"`);
    const named = text.match(/\b[A-Z][a-z]+ Bank\b|\bBank of\b/);
    assert.equal(named, null, `${where} names a bank: "${named?.[0]}"`);
  }
});

// ---------- Format and readability ----------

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

test('code is complete: no {...}, "// ..." or "..." placeholders in any code block', () => {
  const CODE = ['java', 'javascript', 'sql', 'yaml', 'xml', 'bash', 'json', 'promql'];
  const found = [];
  for (const lesson of lessons()) {
    for (const block of codeBlocks(read(lesson)).filter((b) => CODE.includes(b.lang))) {
      if (/\.\.\.|…/.test(block.code)) found.push(`${lesson.path}: ${block.lang}: ${block.code.slice(0, 60)}`);
    }
  }
  assert.deepEqual(found, [], found.join('\n'));
});

test('Java packages are layered by feature: com.example.demo.note for Notes, com.example.bank.<feature> for the bank', () => {
  const wrong = [];
  for (const lesson of lessons()) {
    for (const block of codeBlocks(read(lesson)).filter((b) => b.lang === 'java')) {
      for (const [line] of block.code.matchAll(/^package .+$/gm)) {
        const ok = BANK_LESSONS.includes(lesson.number)
          ? /^package com\.example\.bank\.[a-z]+;$/.test(line)
          : /^package com\.example\.demo\.[a-z]+;$/.test(line);
        if (!ok) wrong.push(`${lesson.number}: ${line}`);
      }
    }
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('no walls of prose: every paragraph and bullet in Part 12 stays under 60 words', () => {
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

// A cheat sheet or metric table names the command, metric or method first, then explains it.
const NAME_FIRST = /^(Command|Metric|Method|Tool|Query|Setting|Line|Script|Function|Option|Column|Field)$/i;

test('cheat sheet and metric tables put the command, metric or method name first, in backticks', () => {
  const wrong = [];
  let named = 0;
  for (const lesson of lessons()) {
    for (const table of tables(read(lesson)).filter((t) => NAME_FIRST.test(t.header[0]))) {
      named++;
      for (const row of table.rows) {
        if (!row[0].startsWith('`')) wrong.push(`${lesson.number}: "${row[0]}" in a "${table.header[0]}" table is not in backticks`);
        if (!row[1]) wrong.push(`${lesson.number}: "${row[0]}" has no explanation`);
      }
    }
  }
  assert.ok(named >= 3, `only ${named} cheat sheet or metric tables in Part 12`);
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('12.2 and 12.3 each have a metric or command cheat sheet', () => {
  for (const number of ['12.2', '12.3']) {
    const named = tables(read(byNumber(number))).filter((t) => NAME_FIRST.test(t.header[0]));
    assert.ok(named.length, `${number} has no table that starts with a Metric, Command or Tool column`);
  }
});

// ---------- Quizzes, outline and links ----------

test('Part 12 has its own Part Quiz and Identification file, wired like Parts 1 to 11', () => {
  const quiz = createPartQuizRepository({ partQuizzesDir: path.join(root, 'part-quizzes') }).catalog();
  const quizPart = quiz.parts.find((p) => p.id === PART);
  assert.ok(quizPart, `no part-quizzes/${PART}.md`);
  assert.ok(quizPart.items.length >= 8, `only ${quizPart.items.length} quiz questions`);
  const asked = new Set(quizPart.items.map((item) => item.lesson));
  assert.deepEqual([...asked].sort(), ['12.1', '12.2', '12.3', '12.4', '12.5'], 'the quiz doesn\'t ask about every Part 12 lesson');
  const ident = createIdentificationRepository({ identificationDir: path.join(root, 'identification') }).catalog();
  const identPart = ident.parts.find((p) => p.id === PART);
  assert.ok(identPart, `no identification/${PART}.md`);
  assert.ok(identPart.items.length >= 3, `only ${identPart.items.length} identification items`);
  assert.ok(identPart.items.every((item) => item.lesson.startsWith('12.')), 'an identification item cites a lesson outside Part 12');
});

test('quiz cards keep the domains apart: 12.1 to 12.3 cards are Notes-only', () => {
  const quiz = createPartQuizRepository({ partQuizzesDir: path.join(root, 'part-quizzes') }).catalog();
  const ident = createIdentificationRepository({ identificationDir: path.join(root, 'identification') }).catalog();
  const items = [
    ...(quiz.parts.find((p) => p.id === PART)?.items ?? []),
    ...(ident.parts.find((p) => p.id === PART)?.items ?? []),
  ];
  for (const item of items.filter((i) => NOTES_LESSONS.includes(i.lesson))) {
    const words = [item.clue, item.question, item.modelAnswer, item.v1, item.v2, item.explanation, ...(item.keyPoints ?? [])].join(' ');
    const found = words.match(BANK_WORDS);
    assert.equal(found, null, `${item.id} (lesson ${item.lesson}) mentions "${found?.[0]}"`);
  }
});

test('every relative link in Part 12 and its quiz files points to a file that exists', () => {
  const files = [
    ...FILES.map((file) => path.join(learningDir, PART, file)),
    path.join(root, 'part-quizzes', `${PART}.md`),
    path.join(root, 'identification', `${PART}.md`),
  ];
  const broken = [];
  for (const file of files) {
    const prose = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
    for (const [, target] of prose.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
      if (!fs.existsSync(path.resolve(path.dirname(file), decodeURI(target.split('#')[0])))) broken.push(`${path.relative(root, file)} -> ${target}`);
    }
  }
  assert.deepEqual(broken, [], broken.join('\n'));
});

test('the outline, the course map and the quiz READMEs list Part 12', () => {
  const outline = fs.readFileSync(path.join(learningDir, 'OUTLINE.md'), 'utf8');
  assert.match(outline, /^## Part 12: Performance and lead scenarios$/m);
  const block = outline.slice(outline.indexOf('## Part 12:'), outline.indexOf('## Extra'));
  const listed = [...block.matchAll(/\]\((12-performance-and-lead-scenarios\/[^)]+)\)/g)].map((m) => m[1]);
  assert.deepEqual(listed, FILES.map((file) => `${PART}/${file}`), 'OUTLINE.md does not list 12.1 to 12.5 in order');
  const readme = fs.readFileSync(path.join(learningDir, 'README.md'), 'utf8');
  assert.match(readme, /^\| 12 \| Performance and lead scenarios: /m);
  for (const dir of ['part-quizzes', 'identification']) {
    assert.ok(fs.readFileSync(path.join(root, dir, 'README.md'), 'utf8').includes(`${PART}.md`), `${dir}/README.md doesn't list ${PART}.md`);
  }
});
