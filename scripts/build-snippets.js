// Builds quiz/snippets/<level>.json from quiz/snippets/source/<level>.js.
// Each snippet gets a stable id (code-<level>-NN) and number, and the build
// checks the things the app relies on: 15 snippets, 1 to 3 blanks numbered in
// order, an answer and hint per blank, an explanation, and a real lesson.
// Run with: npm run snippets
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolvePaths } from '../src/infrastructure/config.js';
import { writeJson } from '../src/infrastructure/json-file.js';
import { LEVELS } from '../src/core/history/history.js';
import { blankNumbers } from '../src/core/code/answer-check.js';

const { snippetsDir, learningDir } = resolvePaths();
const PER_LEVEL = 15;


// Leaves the file alone when nothing changed; otherwise writes a temp file and
// renames it into place (so a half-written file can never be left behind).
function writeIfChanged(file, data) {
  const text = JSON.stringify(data, null, 2) + '\n';
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false;
  writeJson(file, data);
  return true;
}

async function build(level) {
  const srcFile = path.join(snippetsDir, 'source', level + '.js');
  if (!fs.existsSync(srcFile)) return null;
  const src = (await import(pathToFileURL(srcFile).href + `?t=${Date.now()}`)).default;

  const problems = [];
  const seen = new Set();
  const snippets = src.snippets.map((s, i) => {
    const number = i + 1;
    const id = `code-${level}-${String(number).padStart(2, '0')}`;
    const where = `${id} (${s.conceptId})`;
    if (seen.has(s.conceptId)) problems.push(`${where}: duplicate conceptId`);
    seen.add(s.conceptId);
    if (!s.title || !s.task) problems.push(`${where}: needs a title and a task`);
    if (!fs.existsSync(path.join(learningDir, s.source))) problems.push(`${where}: missing lesson ${s.source}`);
    const numbers = blankNumbers(s.code);
    if (numbers.length < 1 || numbers.length > 3) problems.push(`${where}: ${numbers.length} blanks`);
    if (numbers.some((n, k) => n !== k + 1)) problems.push(`${where}: blanks must be numbered 1, 2, 3 in order`);
    if (!Array.isArray(s.blanks) || s.blanks.length !== numbers.length) problems.push(`${where}: one blank entry per marker`);
    const lines = s.code.split('\n').length;
    if (lines < 5 || lines > 25) problems.push(`${where}: ${lines} lines (keep it 5 to 25)`);
    (s.blanks || []).forEach((b, k) => {
      if (!b.answer || !b.hint) problems.push(`${where} blank ${k + 1}: needs an answer and a hint`);
    });
    const e = s.explanation || {};
    if (!e.whatItIs || !e.goal || !e.bankingExample) problems.push(`${where}: incomplete explanation`);
    return {
      id,
      conceptId: s.conceptId,
      level,
      number,
      title: s.title,
      task: s.task,
      source: s.source,
      language: s.language || 'java',
      code: s.code,
      blanks: (s.blanks || []).map((b) => ({ answer: b.answer, accepted: b.accepted || [], hint: b.hint })),
      explanation: { whatItIs: e.whatItIs, goal: e.goal, bankingExample: e.bankingExample },
    };
  });
  if (snippets.length !== PER_LEVEL) problems.push(`${level}: expected ${PER_LEVEL} snippets, found ${snippets.length}`);

  const out = { level, title: src.title, parts: src.parts, snippetCount: snippets.length, snippets };
  fs.mkdirSync(snippetsDir, { recursive: true });
  writeIfChanged(path.join(snippetsDir, level + '.json'), out);
  return { level, count: snippets.length, problems };
}

let failed = false;
for (const level of LEVELS) {
  const result = await build(level);
  if (!result) {
    console.log(`${level}: no source yet`);
    continue;
  }
  console.log(`${level}: ${result.count} snippets written`);
  for (const p of result.problems) {
    console.log('  problem: ' + p);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
