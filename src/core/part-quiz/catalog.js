// The Part Quizzes, worked out from the files in part-quizzes/. Pure: the file system is
// read elsewhere (infrastructure/part-quiz-repository.js).
//
//   part-quizzes/02-spring-core.md   -> the quiz for part "02-spring-core" (2 · Spring core)
//
// A quiz is any NN-name.md file (named like its learning/ folder) with at least one valid
// question. README.md and anything else is skipped. Questions with problems are left out
// and listed in `problems`, as are ids used twice and lessons from another part.
import { partInfo } from '../course/catalog.js';
import { parsePartQuizFile } from './quiz-file.js';

const PART_FILE = /^(\d{2}-[a-z0-9-]+|extra)\.md$/;

// files: [{ path: 'NN-part.md', text }] -> { parts: [{ id, number, code, title, path, items }], problems: [{ path, problems }] }
export function buildPartQuizCatalog(files) {
  const parts = [];
  const problems = [];
  const usedIds = new Map();
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const { path, text } of sorted) {
    if (!PART_FILE.test(path)) continue;
    const id = path.replace(/\.md$/, '');
    const info = partInfo(id);
    const { items, problems: found } = parsePartQuizFile(text, { path });
    const kept = [];
    for (const item of items) {
      if (item.lesson.split('.')[0] !== info.code) found.push(`${item.id}: lesson ${item.lesson} is not in part ${info.code}`);
      else if (usedIds.has(item.id)) found.push(`${item.id}: the id is already used in ${usedIds.get(item.id)}`);
      else {
        usedIds.set(item.id, path);
        kept.push(item);
      }
    }
    if (found.length) problems.push({ path, problems: found });
    if (kept.length) parts.push({ id, ...info, path, items: kept });
  }
  parts.sort((a, b) => a.number - b.number || a.id.localeCompare(b.id));
  return { parts, problems };
}

export const findQuiz = (catalog, partId) => catalog.parts.find((p) => p.id === partId) || null;

export const findQuestion = (quiz, id) => (quiz && quiz.items.find((item) => item.id === id)) || null;

export function quizCounts(quiz) {
  const identification = quiz.items.filter((i) => i.type === 'identification').length;
  return { identification, recall: quiz.items.length - identification, total: quiz.items.length };
}
