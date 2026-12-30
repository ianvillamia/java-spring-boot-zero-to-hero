// Builds quiz/questions/<level>.json from quiz/questions/source/<level>.js.
// Every concept becomes three questions (v1, v2, v3) that share a conceptId,
// key points, model answer and source lesson, but use different wording.
// Run with: npm run questions
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolvePaths } from '../src/infrastructure/config.js';
import { writeJson } from '../src/infrastructure/json-file.js';
import { LEVELS } from '../src/core/history/history.js';

const { questionsDir, learningDir } = resolvePaths();
const VERSIONS = ['v1', 'v2', 'v3'];


// Leaves the file alone when nothing changed; otherwise writes a temp file and
// renames it into place (so a half-written file can never be left behind).
function writeIfChanged(file, data) {
  const text = JSON.stringify(data, null, 2) + '\n';
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false;
  writeJson(file, data);
  return true;
}

async function build(level) {
  const srcFile = path.join(questionsDir, 'source', level + '.js');
  if (!fs.existsSync(srcFile)) return null;
  // The query string makes sure a fresh copy is loaded every run.
  const src = (await import(pathToFileURL(srcFile).href + `?t=${Date.now()}`)).default;

  const problems = [];
  const seen = new Set();
  src.concepts.forEach((c, i) => {
    if (seen.has(c.conceptId)) problems.push(`duplicate conceptId ${c.conceptId}`);
    seen.add(c.conceptId);
    if (!Array.isArray(c.questions) || c.questions.length !== 3) problems.push(`${c.conceptId}: needs 3 questions`);
    if (!c.keyPoints || c.keyPoints.length < 3) problems.push(`${c.conceptId}: needs key points`);
    const m = c.modelAnswer || {};
    if (!m.whatItIs || !m.goal || !m.bankingExample) problems.push(`${c.conceptId}: incomplete model answer`);
    if (!fs.existsSync(path.join(learningDir, c.source))) problems.push(`${c.conceptId}: missing lesson ${c.source}`);
    c._n = i + 1;
  });
  if (src.concepts.length !== 25) problems.push(`${level}: expected 25 concepts, found ${src.concepts.length}`);

  const versions = {};
  VERSIONS.forEach((v, vi) => {
    versions[v] = src.concepts.map((c) => ({
      id: `${level}-${v}-q${String(c._n).padStart(2, '0')}`,
      conceptId: c.conceptId,
      version: v,
      level,
      number: c._n,
      topic: c.topic,
      question: c.questions[vi],
      source: c.source,
      keyPoints: c.keyPoints,
      modelAnswer: c.modelAnswer,
    }));
  });

  const out = {
    level,
    title: src.title,
    parts: src.parts,
    questionsPerVersion: src.concepts.length,
    versions,
  };
  writeIfChanged(path.join(questionsDir, level + '.json'), out);
  return { level, count: src.concepts.length, problems };
}

let failed = false;
for (const level of LEVELS) {
  const result = await build(level);
  if (!result) {
    console.log(`${level}: no source yet`);
    continue;
  }
  console.log(`${level}: ${result.count} concepts x 3 versions written`);
  for (const p of result.problems) {
    console.log('  problem: ' + p);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
