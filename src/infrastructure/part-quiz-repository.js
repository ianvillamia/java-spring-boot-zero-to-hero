// Reads the Part Quizzes in part-quizzes/. Read only: nothing here ever writes to it.
// Read fresh on every call (like the course, the drills and the identification items), so
// a new or edited NN-part.md file changes the quiz without a code change or a restart.
import fs from 'node:fs';
import path from 'node:path';
import { buildPartQuizCatalog } from '../core/part-quiz/catalog.js';

export function createPartQuizRepository({ partQuizzesDir }) {
  const root = path.resolve(partQuizzesDir);

  // Every .md file in the folder: [{ path: 'NN-part.md', text }]. Core decides what counts.
  function files() {
    let entries = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      return [];
    }
    const out = [];
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.') || !entry.name.endsWith('.md')) continue;
      try {
        out.push({ path: entry.name, text: fs.readFileSync(path.join(root, entry.name), 'utf8') });
      } catch {
        /* unreadable: skip it */
      }
    }
    return out;
  }

  return { dir: root, catalog: () => buildPartQuizCatalog(files()) };
}
