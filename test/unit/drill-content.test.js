// The real drills/ folder: every drill file parses and the Todo app track is complete.
// Run after adding or editing a drill.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createDrillRepository } from '../../src/infrastructure/drill-repository.js';
import { GHOST_OPACITY, LEVEL_NAMES } from '../../src/core/drill/levels.js';
import { answerToType, resolveImports, splitImports } from '../../src/core/drill/imports.js';
import { root } from './_helpers.js';

const drillsDir = path.join(root, 'drills');
const catalog = createDrillRepository({ drillsDir }).catalog();
const drills = catalog.tracks.flatMap((t) => t.drills);

test('every drill file parses without problems', () => {
  const report = catalog.problems.map((p) => `${p.path}: ${p.problems.join('; ')}`).join('\n');
  assert.deepEqual(catalog.problems, [], report);
});

test('every .md file in a track folder is a drill (none is skipped for its name)', () => {
  const files = fs
    .readdirSync(drillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => fs.readdirSync(path.join(drillsDir, d.name)).filter((f) => f.endsWith('.md')).map((f) => `${d.name}/${f}`));
  assert.deepEqual(drills.map((d) => d.path).sort(), files.sort());
});

test('the Todo app track is there, in its bottom-up order, with all 34 drills', () => {
  const track = catalog.tracks.find((t) => t.id === '01-todo-app');
  assert.ok(track, 'drills/01-todo-app is missing');
  assert.equal(track.title, 'Todo app');
  assert.ok(track.drills.length >= 34, `only ${track.drills.length} drills`);
  assert.equal(track.drills[0].id, 'todo-01-main-class');
  assert.equal(track.drills[33].id, 'todo-34-datajpa-test');
  track.drills.forEach((d, i) => {
    assert.equal(d.order, i + 1, `${d.path}: order should be ${i + 1}`);
    assert.equal(Number(path.basename(d.path).slice(0, 2)), d.order, `${d.path}: the file number and the order differ`);
  });
});

test('answers are short: about 25 lines at most', () => {
  for (const drill of drills) {
    const lines = drill.answer.split('\n').length;
    assert.ok(lines <= 25, `${drill.path}: ${lines} lines (split it into two drills)`);
  }
});

test('answers use jakarta.* (never javax.*) and keep the database password out of the file', () => {
  for (const drill of drills) {
    assert.ok(!/\bjavax\.(persistence|validation|servlet)\b/.test(drill.answer), `${drill.path} uses javax.*`);
    for (const line of drill.answer.split('\n').filter((l) => /^\s*password\s*:/.test(l))) {
      assert.match(line, /:\s*\$\{[A-Z_]+\}\s*$/, `${drill.path}: the password must come from an environment variable`);
    }
  }
});

test('drills/README.md explains the format and the four opacity levels', () => {
  const readme = fs.readFileSync(path.join(drillsDir, 'README.md'), 'utf8');
  for (const heading of ['## Task', '## Answer']) assert.ok(readme.includes(heading), `README misses ${heading}`);
  for (const level of [1, 2, 3, 4]) {
    assert.ok(readme.includes(LEVEL_NAMES[level]), `README misses the level name ${LEVEL_NAMES[level]}`);
    assert.ok(readme.includes(String(GHOST_OPACITY[level])), `README misses the level ${level} opacity ${GHOST_OPACITY[level]}`);
  }
  assert.ok(!/\bGaps\b|Hint only/.test(readme), 'README still describes the old Gaps or Hint only levels');
});

// Auto-import reads each Answer at runtime, so these hold for every drill, new ones too.
test('Auto-import takes every import line out of every Java drill, and leaves YAML alone', () => {
  for (const d of drills) {
    const importLines = d.answer.split('\n').filter((l) => /^\s*import\s/.test(l));
    const { imports } = splitImports(d.answer, { language: d.language });
    const code = answerToType(d.answer, { language: d.language, autoImport: true });
    if (d.language === 'yaml') {
      assert.equal(code, d.answer, `${d.path}: YAML changed`);
      continue;
    }
    assert.equal(imports.length, importLines.length, `${d.path}: not every import line was recognised`);
    assert.ok(!/^\s*import\s/m.test(code), `${d.path}: an import is still in the code to type`);
    assert.ok(code.trim(), `${d.path}: nothing left to type`);
  }
});

test('typing a whole drill answer brings in every one of its imports, in order', () => {
  for (const d of drills) {
    const { imports } = splitImports(d.answer, { language: d.language });
    const code = answerToType(d.answer, { language: d.language, autoImport: true });
    assert.deepEqual(resolveImports(imports, code), imports.map((i) => i.line), `${d.path}: an import whose symbol the code never uses`);
    assert.deepEqual(resolveImports(imports, ''), [], `${d.path}: imports before anything is typed`);
  }
});
