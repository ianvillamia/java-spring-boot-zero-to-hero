// Learn mode: the course catalog, opening lessons, read marks and "where was I".
// With a part-quiz port, each part's quiz sits right after its last lesson: its status is in
// the overview (for the sidebar badge) and Back/Next step through it. Nothing is locked.
import { findLesson, partOf, resumePath } from '../core/course/catalog.js';
import { progressOf, setRead } from '../core/course/reading-progress.js';
import { courseNeighbours } from '../core/part-quiz/course-links.js';

export function createLearnService({ course, markdown, userState, partQuizzes = null }) {
  const quizStatuses = () => (partQuizzes ? partQuizzes.statuses() : {});

  function overview() {
    const catalog = course.catalog();
    const state = userState.readLearning();
    return {
      catalog,
      read: state.read,
      progress: progressOf(catalog, state.read),
      resumePath: resumePath(catalog, state.lastPath),
      quizzes: quizStatuses(),
    };
  }

  function open(lessonPath) {
    const text = course.readLesson(lessonPath);
    if (text === null) return null;
    const catalog = course.catalog();
    const relPath = course.relative(lessonPath);
    const lesson = findLesson(catalog, relPath) || { path: relPath, title: relPath, number: '', label: relPath };
    const part = partOf(catalog, relPath);
    const state = userState.readLearning();
    const quizzes = quizStatuses();
    const { prev, next } = courseNeighbours(catalog, (partId) => partId in quizzes, { path: relPath });
    return {
      ...lesson,
      part: part ? { id: part.id, code: part.code, title: part.title } : null,
      html: markdown.render(text),
      prev,
      next,
      isRead: state.read.includes(relPath),
      scroll: state.scroll[relPath] || 0,
    };
  }

  function markRead(lessonPath, isRead) {
    const state = userState.readLearning();
    state.read = setRead(state.read, lessonPath, isRead);
    userState.writeLearning(state);
    return { read: state.read, progress: progressOf(course.catalog(), state.read) };
  }

  // Remembers the open lesson and how far down it was scrolled (0..1).
  function remember({ path, scroll }) {
    const state = userState.readLearning();
    if (typeof path === 'string') state.lastPath = path;
    if (typeof path === 'string' && typeof scroll === 'number') state.scroll = { ...state.scroll, [path]: Math.min(1, Math.max(0, scroll)) };
    return userState.writeLearning(state);
  }

  return { overview, open, markRead, remember };
}
