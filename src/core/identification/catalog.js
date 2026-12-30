// The identification parts, worked out from the files in identification/. Pure: the
// file system is read elsewhere (infrastructure/identification-repository.js).
//
//   identification/02-spring-core.md   -> part "02-spring-core" (2 · Spring core)
//   identification/extra.md            -> part "extra" (Extra), lessons E.n
//
// A part is any NN-name.md file (named like its learning/ folder) with at least one
// valid item. README.md and anything else is skipped. Items with problems are left
// out and listed in `problems`, as are ids used twice and lessons from another part.
import { partInfo } from '../course/catalog.js';
import { parseIdentificationFile } from './id-file.js';

const PART_FILE = /^(\d{2}-[a-z0-9-]+|extra)\.md$/;

// files: [{ path: 'NN-part.md', text }] -> { parts: [{ id, number, code, title, path, items }], problems: [{ path, problems }] }
export function buildIdentificationCatalog(files) {
  const parts = [];
  const problems = [];
  const usedIds = new Map();
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const { path, text } of sorted) {
    if (!PART_FILE.test(path)) continue;
    const id = path.replace(/\.md$/, '');
    const info = partInfo(id);
    const { items, problems: found } = parseIdentificationFile(text, { path });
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

// Every item, part by part, in file order.
export const allItems = (catalog) => catalog.parts.flatMap((p) => p.items);

export function findItem(catalog, id) {
  return allItems(catalog).find((item) => item.id === id) || null;
}
