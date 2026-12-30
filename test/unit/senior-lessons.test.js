// Part 8 (Senior) is practical first and Notes-only. Every lesson 8.1 to 8.8 shows real code or a
// command in section 1, keeps code blocks at 15 lines or fewer, keeps paragraphs and bullets under
// 60 words, and never uses a class, annotation, property or tool from a later Part 8 lesson.
// 8.2 explains connections and threads with diagrams before any tuning knob, 8.3 races real
// PostgreSQL in Docker and fixes it three ways, 8.4 draws the three architectures side by side,
// and 8.5 to 8.8 build one notes-system project (api-gateway, note-service, notification-service).
// Lesson 8.1 has its own checks in design-patterns-lesson.test.js.
// Run after editing anything in learning/08-senior/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { learningDir } from './_helpers.js';

const course = createCourseRepository({ learningDir });
const lessons = course.catalog().parts.find((part) => part.id === '08-senior').lessons;
const read = (number) => course.readLesson(lessons.find((lesson) => lesson.number === number).path);
const all = () => lessons.map((lesson) => ({ number: lesson.number, path: lesson.path, md: course.readLesson(lesson.path) }));

const stripCode = (md) => md.replace(/```[\s\S]*?```/g, '\n');
const codeBlocks = (md) => [...md.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1], code: m[2], at: m.index }));
const inlineCode = (md) => [...stripCode(md).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
const headings = (md) => [...stripCode(md).matchAll(/^#{1,4} (.+)$/gm)].map((m) => m[1]);
const of = (md, lang) => codeBlocks(md).filter((block) => block.lang === lang);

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

test('Part 8 has the eight lessons this file checks', () => {
  assert.deepEqual(lessons.map((lesson) => lesson.number), ['8.1', '8.2', '8.3', '8.4', '8.5', '8.6', '8.7', '8.8']);
});

test('practical first: section 1 of every lesson shows code or a command, and opens without a textbook definition', () => {
  for (const { path, md } of all()) {
    const what = section(md, 1);
    assert.ok(codeBlocks(what).length >= 1, `${path}: section 1 has no code or command`);
    const opening = stripCode(what).split('\n').slice(1).find((line) => line.trim()) || '';
    assert.doesNotMatch(opening, /^(An? |The )?\*\*[^*]+\*\* (is|are|means) /, `${path}: section 1 opens with a definition: ${opening.slice(0, 70)}`);
  }
});

test('code snippets in Part 8 stay at 15 lines or fewer', () => {
  const long = [];
  for (const { path, md } of all()) {
    for (const block of codeBlocks(md)) {
      const lines = block.code.trimEnd().split('\n').length;
      if (lines > 15) long.push(`${path}: a ${block.lang || 'plain'} block of ${lines} lines: ${block.code.slice(0, 50)}...`);
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

test('no walls of prose: every paragraph and bullet in Part 8 stays under 60 words', () => {
  const long = [];
  for (const { path, md } of all()) {
    for (const block of stripCode(md).split(/\n\s*\n/)) {
      const lines = block.trim().split('\n').filter(Boolean);
      if (!lines.length || /^(#|\||>)/.test(lines[0])) continue;
      const isList = (line) => /^\s*([-*]|\d+\.)\s/.test(line);
      const pieces = isList(lines[0])
        ? lines.reduce((acc, line) => (isList(line) ? [...acc, line] : [...acc.slice(0, -1), `${acc.at(-1)} ${line}`]), [])
        : [lines.join(' ')];
      for (const piece of pieces) {
        const words = piece.trim().split(/\s+/).length;
        if (words >= 60) long.push(`${path}: ${words} words: ${piece.trim().slice(0, 70)}...`);
      }
    }
  }
  assert.deepEqual(long, [], long.join('\n'));
});

const BANKING = /\b(banks?|banking|TransferService|TransferRequest|TransferResponse|TransferCompletedEvent|transfers?|account-service|customer-service|overview-service|accounts?|AccountService|AccountRepository|AccountClient|ACC-\d+|withdraw|withdrawals?|deposits?|balances?|payday)\b/i;

test('Part 8 is Notes-only: no bank, account or transfer code or examples', () => {
  const found = [];
  for (const { path, md } of all()) {
    md.split('\n').forEach((line, i) => {
      const hit = line.match(BANKING);
      if (hit) found.push(`${path}:${i + 1} "${hit[0]}": ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(found, [], found.join('\n'));
});

test('8.5 to 8.8 build one notes-system project: api-gateway, note-service and notification-service', () => {
  for (const number of ['8.5', '8.6', '8.7', '8.8']) {
    const md = read(number);
    for (const piece of ['notes-system', 'api-gateway', 'note-service', 'notification-service']) {
      assert.ok(md.includes(piece), `${number} never mentions ${piece}`);
    }
    if (number !== '8.5') assert.ok(md.includes('NoteCreatedEvent'), `${number} never mentions NoteCreatedEvent`);
  }
});

// The lesson that first uses each piece in code. Earlier lessons may name it in plain words only.
const FIRST_USED_IN = {
  'spring.threads.virtual': '8.2',
  'maximum-pool-size': '8.2',
  'hikaricp.connections': '8.2',
  'server.tomcat.threads': '8.2',
  '@Version': '8.3',
  '@Lock': '8.3',
  PESSIMISTIC_WRITE: '8.3',
  'Idempotency-Key': '8.3',
  'docker run': '8.3',
  'jdbc:postgresql': '8.3',
  'xargs -P': '8.2',
  'docker compose': '8.5',
  'spring-cloud': '8.5',
  StripPrefix: '8.5',
  resilience4j: '8.5',
  '@CircuitBreaker': '8.5',
  '@Retry(': '8.5',
  RestClient: '8.5',
  KafkaTemplate: '8.6',
  '@KafkaListener': '8.6',
  'bootstrap-servers': '8.6',
  'apache/kafka': '8.6',
  TopicBuilder: '8.6',
  opentelemetry: '8.7',
  'observation-enabled': '8.7',
  probability: '8.7',
  traceparent: '8.7',
  prometheus: '8.7',
  'FROM eclipse-temurin': '8.8',
  'docker build': '8.8',
  'kind: Deployment': '8.8',
  kubectl: '8.8',
  readinessProbe: '8.8',
  livenessProbe: '8.8',
};
// Pieces of the removed WebFlux lesson: no Part 8 code uses them any more.
const REMOVED = ['webflux', 'WebClient', 'Mono<', 'Flux<', 'Mono.', 'Flux.'];

test('no Part 8 lesson uses code from a later Part 8 lesson, or from the removed WebFlux lesson (strictly progressive)', () => {
  const wrong = [];
  const order = (number) => Number(number.split('.')[1]);
  for (const { number, md } of all()) {
    const code = [...codeBlocks(md).map((block) => block.code), ...inlineCode(md), ...headings(md)].join('\n');
    for (const [piece, from] of Object.entries(FIRST_USED_IN)) {
      if (order(number) < order(from) && code.includes(piece)) wrong.push(`${number} uses ${piece}, introduced in ${from}`);
    }
    for (const piece of REMOVED) if (code.toLowerCase().includes(piece.toLowerCase())) wrong.push(`${number} uses ${piece}`);
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('8.2 explains connections, pools and threads with diagrams before the first tuning knob', () => {
  const how = section(read('8.2'), 3);
  const firstYaml = how.indexOf('```yaml');
  const diagrams = of(how, 'text');
  assert.ok(diagrams.length >= 4, `section 3 has ${diagrams.length} text diagrams; want one per idea`);
  assert.ok(firstYaml !== -1, 'section 3 never shows the settings');
  assert.ok(diagrams.slice(0, 4).every((d) => d.at < firstYaml), 'a tuning knob comes before the four basic diagrams');
  const before = how.slice(0, firstYaml);
  for (const word of [/handshake/i, /password/i, /HikariCP/, /worker thread/i, /virtual thread/i, /carrier/i]) {
    assert.match(before, word, `section 3 doesn't explain ${word} before the first setting`);
  }
});

test('8.2 configures the Notes app in application.yml and verifies the pool and the threads with runnable steps', () => {
  const example = section(read('8.2'), 4);
  const yaml = of(example, 'yaml').map((b) => b.code).join('\n');
  assert.match(yaml, /virtual:\n\s+enabled: true/);
  assert.match(yaml, /maximum-pool-size: \d+/);
  const shell = of(example, 'bash').map((b) => b.code).join('\n');
  assert.match(shell, /curl .*localhost:8080\/actuator\/metrics\/hikaricp\.connections/);
  assert.match(example, /VirtualThread\[/, 'no log line proves requests run on virtual threads');
});

test('8.3 races real PostgreSQL in Docker, then fixes the lost update three ways and re-runs the race', () => {
  const md = read('8.3');
  const shell = of(md, 'bash');
  const indexOfCode = (piece) => Math.min(...codeBlocks(md).filter((b) => b.code.includes(piece)).map((b) => b.at));
  const check = shell.find((b) => b.code.includes('docker --version'));
  assert.ok(check && check.code.includes('curl --version'), 'no prerequisite check for docker and curl');
  const dockerRun = shell.find((b) => /docker run .*postgres/s.test(b.code));
  assert.ok(dockerRun, 'no docker run for PostgreSQL');
  assert.ok(check.at < dockerRun.at, 'the prerequisite check comes after docker run');
  const races = shell.filter((b) => b.code.includes('xargs -P'));
  assert.ok(races.length >= 3, `the parallel curl race runs ${races.length} times; break it, then re-run after the fixes`);
  assert.ok(races[0].at < indexOfCode('@Version'), 'the race must run before @Version appears');
  assert.ok(races.at(-1).at > indexOfCode('@Lock(LockModeType.PESSIMISTIC_WRITE)'), 'the race is not re-run after the pessimistic lock');
  const lost = [...md.slice(0, indexOfCode('@Version')).matchAll(/"likes":(\d+)/g)].map((m) => Number(m[1]));
  assert.ok(lost.some((n) => n < 100), 'the broken run never shows fewer than 100 likes');
  assert.match(md.slice(indexOfCode('@Lock(LockModeType.PESSIMISTIC_WRITE)')), /"likes":100\b/, 'the fixed run never shows 100 likes');
  assert.ok(shell.some((b) => /curl .*-H "Idempotency-Key: /.test(b.code)), 'no curl sends an Idempotency-Key');
});

test('8.4 compares the monolith, the modular monolith and microservices side by side in ASCII diagrams', () => {
  const how = section(read('8.4'), 3);
  const diagrams = of(how, 'text');
  assert.ok(diagrams.length >= 4, `section 3 has ${diagrams.length} text diagrams`);
  const sideBySide = diagrams.filter((d) =>
    d.code.split('\n').some((line) => /MONOLITH.*MODULAR MONOLITH.*MICROSERVICES/.test(line)));
  assert.ok(sideBySide.length >= 3, `${sideBySide.length} diagrams put the three side by side`);
  const pictured = sideBySide.map((d) => d.code).join('\n');
  for (const idea of [/database|DB/, /HTTP|network/i, /down|fail/i, /jar|deploy/i]) assert.match(pictured, idea);
});

test('8.5 routes /api/notes/** through a gateway to note-service and protects a call with Resilience4j, tested with curl', () => {
  const md = read('8.5');
  const xml = of(md, 'xml').map((b) => b.code).join('\n');
  for (const piece of ['spring-cloud-dependencies', 'spring-cloud-starter-gateway-server-webmvc', 'resilience4j-spring-boot4']) {
    assert.ok(xml.includes(piece), `no pom.xml snippet with ${piece}`);
  }
  const yaml = of(md, 'yaml').map((b) => b.code).join('\n');
  assert.match(yaml, /webmvc:/);
  assert.match(yaml, /Path=\/api\/notes\/\*\*/);
  assert.match(yaml, /StripPrefix=1/);
  assert.match(yaml, /resilience4j:/);
  const java = of(md, 'java').map((b) => b.code).join('\n');
  assert.match(java, /@Retry\(name = "notifications"/);
  assert.match(java, /@CircuitBreaker\(name = "notifications"/);
  assert.match(java, /fallbackMethod = "/);
  const shell = of(md, 'bash').map((b) => b.code).join('\n');
  assert.match(shell, /curl .*localhost:8080\/api\/notes/);
  assert.match(md, /"state"\s*:\s*"OPEN"/, 'no output shows the circuit breaker OPEN');
});

test('8.6 adds Kafka to the same project: topics, partitions and consumer groups, a producer and a consumer', () => {
  const md = read('8.6');
  const how = stripCode(section(md, 3));
  for (const word of [/partition/i, /consumer group/i, /offset/i, /\bkey\b/i]) assert.match(how, word);
  assert.ok(of(md, 'yaml').some((b) => b.code.includes('apache/kafka')), 'Kafka is not added to docker-compose.yml');
  const java = of(md, 'java').map((b) => b.code).join('\n');
  assert.match(java, /KafkaTemplate<String, NoteCreatedEvent>/);
  assert.match(java, /\.send\("note-created", /);
  assert.match(java, /@KafkaListener\(topics = "note-created", groupId = "notification-service"\)/);
  const shell = of(md, 'bash').map((b) => b.code).join('\n');
  assert.match(shell, /curl .*localhost:8080\/api\/notes/);
  assert.ok(codeBlocks(md).some((b) => b.lang === 'text' && /notification-service/.test(b.code) && /NoteCreatedEvent|note \d+/.test(b.code)),
    'no log output shows notification-service receiving the event');
});

test('8.7 follows one curl through api-gateway, note-service, Kafka and notification-service with one trace id', () => {
  const md = read('8.7');
  const xml = of(md, 'xml').map((b) => b.code).join('\n');
  for (const piece of ['spring-boot-starter-actuator', 'spring-boot-starter-opentelemetry']) assert.ok(xml.includes(piece), `no ${piece}`);
  const yaml = of(md, 'yaml').map((b) => b.code).join('\n');
  assert.match(yaml, /observation-enabled: true/);
  assert.match(yaml, /probability: /);
  assert.match(of(md, 'bash').map((b) => b.code).join('\n'), /curl .*localhost:8080\/api\/notes/);
  const traced = codeBlocks(md).find((b) => {
    const ids = new Set(b.code.match(/\b[0-9a-f]{32}\b/g) || []);
    return ids.size === 1 && ['api-gateway', 'note-service', 'notification-service'].every((s) => b.code.includes(s));
  });
  assert.ok(traced, 'no log output shows the same trace id in all three services');
});

test('8.8 packages and runs the same project: Dockerfile, Compose, Kubernetes objects with probes, and 12-factor rules', () => {
  const md = read('8.8');
  assert.ok(codeBlocks(md).some((b) => b.lang === 'dockerfile' && /^FROM eclipse-temurin:21/m.test(b.code)), 'no Dockerfile');
  const yaml = of(md, 'yaml').map((b) => b.code).join('\n');
  for (const kind of ['Deployment', 'Service', 'ConfigMap', 'Secret']) assert.match(yaml, new RegExp(`kind: ${kind}\\b`));
  assert.match(yaml, /readinessProbe:[\s\S]*?path: \/actuator\/health\/readiness/);
  assert.match(yaml, /livenessProbe:[\s\S]*?path: \/actuator\/health\/liveness/);
  const shell = of(md, 'bash').map((b) => b.code).join('\n');
  assert.match(shell, /docker compose up/);
  assert.match(shell, /kubectl apply/);
  const factors = stripCode(section(md, 3)).split('\n').filter((line) => /^\| \*\*[IVX]+\./.test(line) || /^\| \d+\. /.test(line));
  assert.ok(factors.length >= 6, `the 12-factor table has ${factors.length} rows`);
});
