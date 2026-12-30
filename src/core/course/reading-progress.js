// Reading progress: which lessons are marked read, per part and overall.
// Only lessons inside parts count; the Welcome / Outline / Glossary pages don't.

const percent = (read, total) => (total ? Math.round((read / total) * 100) : 0);

export function progressOf(catalog, readPaths) {
  const read = new Set(readPaths || []);
  const parts = {};
  let readAll = 0;
  let totalAll = 0;
  for (const part of catalog.parts) {
    const total = part.lessons.length;
    const done = part.lessons.filter((l) => read.has(l.path)).length;
    parts[part.id] = { read: done, total, percent: percent(done, total) };
    readAll += done;
    totalAll += total;
  }
  return { overall: { read: readAll, total: totalAll, percent: percent(readAll, totalAll) }, parts };
}

// Marks or unmarks one lesson; returns a new sorted list (the stored form).
export function setRead(readPaths, lessonPath, isRead) {
  const read = new Set(readPaths || []);
  if (isRead) read.add(lessonPath);
  else read.delete(lessonPath);
  return [...read].sort();
}
