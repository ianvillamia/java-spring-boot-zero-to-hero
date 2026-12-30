#!/usr/bin/env node
// Grader consistency check. Run it BY HAND only: npm run grader-check
//
// Grades the 6 fixed sample answers in quiz/grader/samples.json (2 correct, 2 partly,
// 2 wrong) with every model in quiz/grader/models.json, then prints a table of verdict
// and score per model plus the biggest score gap between models.
//
// It makes real AI calls (12 with two models, up to 2 minutes each) and writes
// nothing to results/ or anywhere else. The self-tests import this file with a fake
// runner instead, so `npm test` never calls a model.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolvePaths } from '../src/infrastructure/config.js';
import { createGrader } from '../src/infrastructure/grader/cursor-grader.js';
import { createQuestionBank } from '../src/infrastructure/content-banks.js';
import { createCourseRepository } from '../src/infrastructure/course-repository.js';

const paths = resolvePaths();
const SAMPLES_FILE = path.join(paths.graderDir, 'samples.json');
const questionBank = createQuestionBank({ dir: paths.questionsDir });
const course = createCourseRepository({ learningDir: paths.learningDir });

export function loadSamples(file = SAMPLES_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export const questionById = (id) => questionBank.questionById(id);

// The course folder is only ever read.
const readLesson = (relPath) => course.readLesson(relPath) ?? '(lesson file not found)';

// Grades every sample with every model, one call at a time.
// `run` is the cursor-agent runner; the tests pass a fake one.
export async function runConsistency({ samples = loadSamples(), run, readLesson: lesson = readLesson, onProgress = () => {} } = {}) {
  const grader = createGrader({ graderDir: paths.graderDir, cursorAgent: paths.cursorAgent, ...(run ? { run } : {}) });
  const models = Object.values(grader.models);
  const { template, version } = grader.rulebook();
  const rows = [];
  for (const sample of samples) {
    const question = questionById(sample.questionId);
    if (!question) throw new Error(`quiz/grader/samples.json: unknown question ${sample.questionId}`);
    const row = { sampleId: sample.id, questionId: sample.questionId, expected: sample.expected, results: {} };
    for (const model of models) {
      onProgress(`${sample.id} with ${model.label}`);
      const outcome = await grader.gradeOne({
        template,
        graderVersion: version,
        question,
        answer: sample.answer,
        lessonText: lesson(question.source),
        modelKey: model.key,
      });
      row.results[model.key] = outcome.ok
        ? { ok: true, verdict: outcome.result.verdict, score: outcome.result.score, seconds: outcome.seconds }
        : { ok: false, error: outcome.error, seconds: outcome.seconds };
    }
    rows.push(row);
  }
  return rows;
}

// Score gap for one sample: highest minus lowest score among the models that answered.
export function rowGap(row) {
  const scores = Object.values(row.results).filter((r) => r.ok).map((r) => r.score);
  return scores.length >= 2 ? Math.max(...scores) - Math.min(...scores) : null;
}

export function biggestGap(rows) {
  let best = { gap: null, sampleId: null };
  for (const row of rows) {
    const gap = rowGap(row);
    if (gap !== null && (best.gap === null || gap > best.gap)) best = { gap, sampleId: row.sampleId };
  }
  return best;
}

export function formatTable(rows, models) {
  models = models || Object.values(createGrader({ graderDir: paths.graderDir, cursorAgent: paths.cursorAgent }).models);
  const header = ['Sample', 'Expected', ...models.map((m) => m.label), 'Gap'];
  const body = rows.map((row) => [
    row.sampleId,
    row.expected,
    ...models.map((m) => {
      const r = row.results[m.key];
      if (!r) return '-';
      return r.ok ? `${r.verdict} ${r.score}` : 'error';
    }),
    rowGap(row) === null ? '-' : String(rowGap(row)),
  ]);
  const widths = header.map((_, col) => Math.max(...[header, ...body].map((line) => line[col].length)));
  const line = (cells) => cells.map((cell, col) => cell.padEnd(widths[col])).join('  ').trimEnd();
  const out = [line(header), widths.map((w) => '-'.repeat(w)).join('  '), ...body.map(line)];

  const gap = biggestGap(rows);
  out.push('');
  out.push(gap.gap === null ? 'Biggest score gap: n/a (fewer than two models answered any sample)' : `Biggest score gap: ${gap.gap} (${gap.sampleId})`);

  const errors = [];
  for (const row of rows) {
    for (const m of models) {
      const r = row.results[m.key];
      if (r && !r.ok) errors.push(`  ${row.sampleId} / ${m.label}: ${r.error}`);
    }
  }
  if (errors.length) out.push('', 'Errors:', ...errors);
  return out.join('\n');
}

async function main() {
  const grader = createGrader({ graderDir: paths.graderDir, cursorAgent: paths.cursorAgent });
  const { version } = grader.rulebook();
  const models = Object.values(grader.models);
  const samples = loadSamples();
  console.log(`Grader consistency check · grader v${version}`);
  console.log(`${samples.length} sample answers x ${models.length} models (${models.map((m) => m.label).join(', ')}). This makes real AI calls and can take a while.\n`);
  const rows = await runConsistency({ samples, onProgress: (text) => process.stderr.write(`  grading ${text}...\n`) });
  console.log('\n' + formatTable(rows, models));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error && error.message ? error.message : error);
    process.exit(1);
  });
}
