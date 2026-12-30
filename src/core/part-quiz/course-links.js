// Where the Part Quizzes sit in the Learn course. Pure: shared by the main process and the window.
//
//   2.6 · Profiles and configuration
//   2.7 · Part 2 Quiz                 <- right after the part's last lesson
//   3.1 · Spring Initializr and ...
//
// Next on a part's last lesson opens its quiz; Back on the next part's first lesson comes
// back to it. Nothing is ever locked: every lesson and every quiz can be opened at any time.
import { badgeFor } from './progress.js';

export const quizNumber = (part) => `${part.code}.${part.lessons.length + 1}`;

export const quizTitle = (part) => (part.code === 'E' ? 'Extra Quiz' : `Part ${part.code} Quiz`);

export const quizLink = (part) => ({ quiz: part.id, number: quizNumber(part), title: quizTitle(part) });

// Every page in reading order, with each quiz after its part's lessons. hasQuiz(partId) -> boolean.
export function courseOrder(catalog, hasQuiz) {
  return [...catalog.start, ...catalog.parts.flatMap((part) => [...part.lessons, ...(hasQuiz(part.id) ? [quizLink(part)] : [])])];
}

// where: { path } for a lesson or { quiz: partId } for a quiz -> { prev, next } (each a lesson or a quiz link).
export function courseNeighbours(catalog, hasQuiz, where) {
  const order = courseOrder(catalog, hasQuiz);
  const at = order.findIndex((entry) => (where.quiz ? entry.quiz === where.quiz : !entry.quiz && entry.path === where.path));
  if (at === -1) return { prev: null, next: null };
  return { prev: order[at - 1] || null, next: order[at + 1] || null };
}

// A part's sidebar rows: its lessons, then its quiz (if it has one) with the badge.
// quizzes: { [partId]: { best, passed, ... } } for every part that has a quiz.
export function sidebarEntries(part, quizzes) {
  const lessons = part.lessons.map((lesson) => ({ kind: 'lesson', ...lesson }));
  const status = quizzes && quizzes[part.id];
  if (!status) return lessons;
  return [...lessons, { kind: 'quiz', partId: part.id, number: quizNumber(part), title: quizTitle(part), badge: badgeFor(status) }];
}

// "Continue to next part": the next numbered part's first lesson. None after the last
// numbered part (Extra is not a part to continue to).
export function nextPartStart(catalog, partId) {
  const numbered = catalog.parts.filter((p) => p.code !== 'E');
  const at = numbered.findIndex((p) => p.id === partId);
  const next = at === -1 ? null : numbered[at + 1];
  if (!next || !next.lessons.length) return null;
  return { partId: next.id, code: next.code, title: next.title, path: next.lessons[0].path, lessonTitle: next.lessons[0].title };
}
