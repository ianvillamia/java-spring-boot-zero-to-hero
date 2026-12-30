// The course's shape, worked out from lesson file paths under learning/.
// Pure functions: the file system is read elsewhere (infrastructure/course-repository.js).
//
//   learning/README.md, OUTLINE.md, GLOSSARY.md   -> "Start here" pages
//   learning/05-data/02-transactions.md           -> part 5 "Data", lesson 5.2
//   learning/extra/01-build-tools-and-config.md   -> part "Extra", lesson E.1

const START_ORDER = ['README.md', 'OUTLINE.md', 'GLOSSARY.md'];
const START_TITLES = { 'README.md': 'Welcome', 'OUTLINE.md': 'Course outline', 'GLOSSARY.md': 'Glossary' };

const capitalize = (words) => words.charAt(0).toUpperCase() + words.slice(1);

function splitName(name) {
  const [num, ...rest] = name.replace(/\.md$/, '').split('-');
  return { num, words: rest.join(' ') };
}

// "05-data" -> { number: 5, code: '5', title: 'Data' }; "extra" -> { number: 99, code: 'E', title: 'Extra' }
export function partInfo(folder) {
  if (folder === 'extra') return { number: 99, code: 'E', title: 'Extra' };
  const { num, words } = splitName(folder);
  const number = Number(num);
  return { number, code: String(number), title: capitalize(words) };
}

// "05-data" -> "5 · Data"
export function partName(folder) {
  const p = partInfo(folder);
  return p.code === 'E' ? 'Extra' : `${p.code} · ${p.title}`;
}

// "02-spring-core/03-dependency-injection.md" -> "2.3"
export function lessonNumber(lessonPath) {
  const [folder, file] = String(lessonPath).split('/');
  if (!file) return '';
  return `${partInfo(folder).code}.${Number(splitName(file).num)}`;
}

// "02-spring-core/03-dependency-injection.md" -> "Lesson 2.3 · Dependency injection"
export function lessonLabel(lessonPath) {
  const [, file] = String(lessonPath).split('/');
  if (!file) return START_TITLES[lessonPath] || lessonPath;
  return `Lesson ${lessonNumber(lessonPath)} · ${capitalize(splitName(file).words)}`;
}

// "# 5.2 Transactions" -> "Transactions" (the number is shown separately).
export function cleanTitle(heading, lessonPath) {
  const text = String(heading || '').replace(/^#+\s*/, '').trim();
  const withoutNumber = text.replace(/^(\d+|E)\.\d+(\s+|$)/, '');
  if (withoutNumber) return withoutNumber;
  const [, file] = String(lessonPath).split('/');
  return file ? capitalize(splitName(file).words) : START_TITLES[lessonPath] || lessonPath;
}

// entries: [{ path, title }] for every .md under learning/ (title = its first "# " heading).
export function buildCatalog(entries) {
  const start = [];
  const parts = new Map();
  for (const entry of entries) {
    const segments = entry.path.split('/');
    if (segments.length === 1) {
      if (START_ORDER.includes(entry.path)) start.push({ path: entry.path, title: START_TITLES[entry.path], number: '' });
      continue;
    }
    if (segments.length !== 2) continue;
    const [folder] = segments;
    if (!/^(\d{2}-[a-z0-9-]+|extra)$/.test(folder)) continue;
    if (!parts.has(folder)) parts.set(folder, { id: folder, ...partInfo(folder), lessons: [] });
    parts.get(folder).lessons.push({
      path: entry.path,
      title: cleanTitle(entry.title, entry.path),
      number: lessonNumber(entry.path),
      label: lessonLabel(entry.path),
    });
  }
  start.sort((a, b) => START_ORDER.indexOf(a.path) - START_ORDER.indexOf(b.path));
  const sortedParts = [...parts.values()].sort((a, b) => a.number - b.number);
  for (const part of sortedParts) part.lessons.sort((a, b) => a.path.localeCompare(b.path));
  return { start, parts: sortedParts };
}

// Every page in reading order: Welcome, Outline, Glossary, then the parts in order.
export function readingOrder(catalog) {
  return [...catalog.start, ...catalog.parts.flatMap((p) => p.lessons)];
}

export function findLesson(catalog, lessonPath) {
  return readingOrder(catalog).find((l) => l.path === lessonPath) || null;
}

export function partOf(catalog, lessonPath) {
  return catalog.parts.find((p) => p.lessons.some((l) => l.path === lessonPath)) || null;
}

export function neighbours(catalog, lessonPath) {
  const order = readingOrder(catalog);
  const at = order.findIndex((l) => l.path === lessonPath);
  if (at === -1) return { prev: null, next: null };
  return { prev: order[at - 1] || null, next: order[at + 1] || null };
}

// The page to open first: the last one read, if it still exists, else the welcome page.
export function resumePath(catalog, lastPath) {
  if (lastPath && findLesson(catalog, lastPath)) return lastPath;
  const order = readingOrder(catalog);
  return order.length ? order[0].path : null;
}
