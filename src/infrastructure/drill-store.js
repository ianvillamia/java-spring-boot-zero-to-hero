// Drill progress on disk: one JSON file (results/drills.json by default) with each
// drill's level and its recent attempts. Written like every result file: through
// json-file.js (temp file, then rename), so a crash never leaves half a file.
import path from 'node:path';
import { readJson, writeJson } from './json-file.js';
import { normalizeProgress } from '../core/drill/progress.js';

export function createDrillStore({ file }) {
  const target = path.resolve(file);
  return {
    file: target,
    read: () => normalizeProgress(readJson(target, null)),
    write(progress) {
      try {
        writeJson(target, { app: 'J-Claude', kind: 'drills', drills: progress.drills });
        return true;
      } catch {
        return false;
      }
    },
  };
}
