// Identification: read a clue, type the term. Checked locally (no AI), saved to History.
// The items come from identification/*.md, read fresh on every call.
import { findItem } from '../core/identification/catalog.js';
import { checkAnswer, hintFor, isCorrect } from '../core/identification/checker.js';
import { pickQuestions, SIZES, VERSIONS, VERSION_NAMES } from '../core/identification/session.js';
import { partName } from '../core/course/catalog.js';

export function createIdentificationService({ bank, results, course, random = Math.random }) {
  // "2.2" -> { path, label } of that lesson in learning/, so the window can open it.
  function lessons() {
    const map = new Map();
    const catalog = course ? course.catalog() : { parts: [] };
    for (const part of catalog.parts) for (const lesson of part.lessons) map.set(lesson.number, lesson);
    return map;
  }

  function overview() {
    const catalog = bank.catalog();
    const summary = (results.summary() || {}).identification || {};
    return {
      parts: catalog.parts.map((p) => ({ id: p.id, number: p.number, code: p.code, title: p.title, name: partName(p.id), count: p.items.length })),
      total: catalog.parts.reduce((n, p) => n + p.items.length, 0),
      versions: VERSIONS.map((id) => ({ id, name: VERSION_NAMES[id] })),
      sizes: SIZES,
      problems: catalog.problems,
      stats: {
        attempts: summary.totalAttempts || 0,
        bestScore: summary.bestScore ?? null,
        lastScore: summary.lastScore ?? null,
        lastAt: summary.lastAt ?? null,
      },
    };
  }

  function start(options) {
    const session = pickQuestions(bank.catalog(), options, { random });
    if (!session) return null;
    const byNumber = lessons();
    for (const q of session.questions) {
      const lesson = byNumber.get(q.lesson);
      q.lessonPath = lesson ? lesson.path : null;
      q.lessonLabel = lesson ? lesson.label : `Lesson ${q.lesson}`;
    }
    return session;
  }

  function check(arg) {
    const item = arg && findItem(bank.catalog(), arg.id);
    return item ? checkAnswer(item, { typed: arg.typed, revealed: arg.revealed }) : null;
  }

  function hint(id) {
    const item = findItem(bank.catalog(), id);
    return item ? hintFor(item.answer) : null;
  }

  // Every item is checked again here, against the markdown as it is now.
  function save(attempt) {
    if (!attempt || attempt.kind !== 'identification' || !Array.isArray(attempt.items) || !attempt.items.length) return null;
    const catalog = bank.catalog();
    for (const entry of attempt.items) {
      const item = findItem(catalog, entry.id);
      if (!item) continue;
      entry.answer = item.answer;
      entry.explanation = item.explanation;
      entry.correct = !entry.revealed && isCorrect(entry.typed, item);
    }
    const file = results.save(attempt);
    return { file, attempt: results.read(file) };
  }

  return { overview, start, check, hint, save };
}
