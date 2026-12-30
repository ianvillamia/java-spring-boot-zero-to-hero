// Reads the course in learning/. Read only: nothing here ever writes to it.
import fs from 'node:fs';
import path from 'node:path';
import { buildCatalog } from '../core/course/catalog.js';

export function createCourseRepository({ learningDir }) {
  const root = path.resolve(learningDir);
  const inside = (full) => full.startsWith(root + path.sep);

  function markdownFiles(dir = root, prefix = '') {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const rel = prefix + entry.name;
      if (entry.isDirectory()) out.push(...markdownFiles(path.join(dir, entry.name), rel + '/'));
      else if (entry.name.endsWith('.md')) out.push(rel);
    }
    return out;
  }

  // The lesson's markdown, or null for anything outside learning/ or not a .md file.
  function readLesson(relPath) {
    if (typeof relPath !== 'string') return null;
    const full = path.resolve(root, relPath);
    if (!inside(full) || path.extname(full) !== '.md') return null;
    try {
      return fs.readFileSync(full, 'utf8');
    } catch {
      return null;
    }
  }

  function firstHeading(text) {
    const match = String(text).match(/^#\s+.+$/m);
    return match ? match[0] : '';
  }

  // Read fresh every time, so new or renamed lessons show up without a restart.
  function catalog() {
    const entries = markdownFiles().map((p) => ({ path: p, title: firstHeading(readLesson(p) || '') }));
    return buildCatalog(entries);
  }

  const relative = (relPath) => path.relative(root, path.resolve(root, relPath)).split(path.sep).join('/');

  return { dir: root, readLesson, catalog, relative };
}
