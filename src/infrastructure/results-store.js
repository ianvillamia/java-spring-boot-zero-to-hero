// Permanent history on disk: one JSON file per try (quiz, code practice, identification)
// plus summary.json, in results/.
// Rules for names, scores and the summary live in core/history; this file only does I/O.
// It never deletes or edits an existing try: a save with a file name outside results/
// (or no name) always creates a new file.
import fs from 'node:fs';
import path from 'node:path';
import * as history from '../core/history/history.js';
import { readJson, writeJson } from './json-file.js';

export function createResultsStore({ resultsDir }) {
  const dir = path.resolve(resultsDir);
  const summaryFile = path.join(dir, 'summary.json');
  // summary.json stores paths relative to the project, e.g. "results/2026-12-15/...".
  const relative = (file) => path.relative(path.dirname(dir), file).split(path.sep).join('/');

  const inside = (file) => {
    const full = path.resolve(file);
    return full.startsWith(dir + path.sep) && full.endsWith('.json') && full !== summaryFile;
  };

  function newFile(attempt) {
    const { day, time } = history.localStamp(new Date(attempt.timestamp));
    const base = history.fileBase(attempt, time);
    let file = path.join(dir, day, base + '.json');
    for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, day, `${base}-${n}.json`);
    return file;
  }

  function read(file) {
    if (!inside(file)) return null;
    return readJson(file, null);
  }

  // Every saved try, newest first: [{ file, data }].
  function all() {
    if (!fs.existsSync(dir)) return [];
    const out = [];
    for (const day of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!day.isDirectory() || !/^\d{4}-\d{2}-\d{2}$/.test(day.name)) continue;
      for (const name of fs.readdirSync(path.join(dir, day.name))) {
        if (!name.endsWith('.json')) continue;
        const file = path.join(dir, day.name, name);
        const data = read(file);
        if (history.isQuiz(data) || history.isCode(data) || history.isIdentification(data)) out.push({ file, data });
      }
    }
    return out.sort((a, b) => String(b.data.timestamp).localeCompare(String(a.data.timestamp)));
  }

  function rebuildSummary() {
    const summary = history.buildSummary(all(), { relative });
    writeJson(summaryFile, summary);
    return summary;
  }

  // Saves a try. Updating is only allowed for a file inside results/ (a quiz try
  // being reviewed); anything else becomes a new file.
  function save(attempt, file) {
    if (attempt.kind === 'code') history.scoreCodeAttempt(attempt);
    if (attempt.kind === 'identification') history.scoreIdentificationAttempt(attempt);
    const target = file && inside(file) ? file : newFile(attempt);
    writeJson(target, attempt);
    rebuildSummary();
    return target;
  }

  return {
    dir,
    summaryFile,
    save,
    read,
    all,
    rebuildSummary,
    summary: () => readJson(summaryFile, null) || rebuildSummary(),
    history: () => history.historyItems(all()),
    quizMistakes: () => history.quizMistakes(all()),
    codeMistakes: () => history.codeMistakes(all()),
  };
}
