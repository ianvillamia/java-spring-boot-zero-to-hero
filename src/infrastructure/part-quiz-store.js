// Part Quiz progress on disk: one JSON file (results/part-quizzes.json by default) with every
// finished run per part. Written like every result file: through json-file.js (temp file,
// then rename), so a crash never leaves half a file. The rules live in core/part-quiz/progress.js.
import path from 'node:path';
import { readJson, writeJson } from './json-file.js';
import { normalizeProgress } from '../core/part-quiz/progress.js';

export function createPartQuizStore({ file }) {
  const target = path.resolve(file);
  return {
    file: target,
    read: () => normalizeProgress(readJson(target, null)),
    write(progress) {
      try {
        writeJson(target, { app: 'J-Claude', kind: 'part-quizzes', quizzes: progress.quizzes });
        return true;
      } catch {
        return false;
      }
    },
  };
}
