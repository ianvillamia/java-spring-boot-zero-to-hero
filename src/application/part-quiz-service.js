// Part Quizzes in Learn mode: an Anki-style quiz at the end of every part. Identification
// answers are graded on this Mac with the Identification rules; Recall answers are graded by
// the learner (Got it / Missed it). No AI. Nothing is locked: a quiz never blocks a lesson.
// The questions come from part-quizzes/*.md, read fresh on every call; finished runs are
// kept in results/part-quizzes.json.
import { partName } from '../core/course/catalog.js';
import { findQuiz, quizCounts } from '../core/part-quiz/catalog.js';
import { courseNeighbours, nextPartStart, quizNumber, quizTitle } from '../core/part-quiz/course-links.js';
import { badgeFor, quizStatus, recordAttempt } from '../core/part-quiz/progress.js';
import { answerKeyFor } from '../core/part-quiz/answer-key.js';
import { questionsFor, reviewFor, scoreAttempt } from '../core/part-quiz/run.js';

const RUN_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function createPartQuizService({ bank, store, course, now = () => new Date(), random = Math.random }) {
  const quizOf = (partId) => (typeof partId === 'string' ? findQuiz(bank.catalog(), partId) : null);

  // "2.2" -> { path, label } of that lesson in learning/, so the window can open it.
  function lessons() {
    const map = new Map();
    for (const part of course.catalog().parts) for (const lesson of part.lessons) map.set(lesson.number, lesson);
    return map;
  }
  function withLessons(list) {
    const byNumber = lessons();
    return list.map((entry) => {
      const lesson = byNumber.get(entry.lesson);
      return { ...entry, lessonLabel: lesson ? `Lesson ${lesson.number} · ${lesson.title}` : `Lesson ${entry.lesson}`, lessonPath: lesson ? lesson.path : null };
    });
  }

  function statusOf(partId) {
    const status = quizStatus(store.read(), partId);
    return { ...status, badge: badgeFor(status) };
  }

  // { [partId]: { counts, attempts, best, passed, badge } } for every part with a quiz.
  function statuses() {
    const progress = store.read();
    const out = {};
    for (const quiz of bank.catalog().parts) {
      const { attempts, best, passed } = quizStatus(progress, quiz.id);
      out[quiz.id] = { counts: quizCounts(quiz), attempts, best, passed, badge: badgeFor({ best, passed }) };
    }
    return out;
  }

  function intro(partId) {
    const catalog = bank.catalog();
    const quiz = typeof partId === 'string' ? findQuiz(catalog, partId) : null;
    if (!quiz) return null;
    const courseCatalog = course.catalog();
    const part = courseCatalog.parts.find((p) => p.id === partId) || { ...quiz, lessons: [] };
    const hasQuiz = (id) => catalog.parts.some((p) => p.id === id);
    const { prev, next } = courseNeighbours(courseCatalog, hasQuiz, { quiz: partId });
    return {
      partId,
      code: quiz.code,
      partTitle: quiz.title,
      partName: partName(partId),
      number: quizNumber(part),
      title: quizTitle(part),
      counts: quizCounts(quiz),
      status: statusOf(partId),
      problems: (catalog.problems.find((p) => p.path === quiz.path) || { problems: [] }).problems,
      prev,
      next,
      nextPart: nextPartStart(courseCatalog, partId),
    };
  }

  function start(options) {
    const quiz = options && quizOf(options.partId);
    if (!quiz) return null;
    const runId = `${now().getTime().toString(36)}-${Math.floor(random() * 36 ** 4).toString(36)}`;
    const session = questionsFor(quiz, { runId, only: Array.isArray(options.only) ? options.only : undefined });
    return session && { ...session, questions: withLessons(session.questions) };
  }

  // Every question with its answers, read fresh. Not a run: nothing is saved.
  function answerKey(partId) {
    const quiz = quizOf(partId);
    if (!quiz) return null;
    const part = course.catalog().parts.find((p) => p.id === partId) || { ...quiz, lessons: [] };
    return {
      partId,
      code: quiz.code,
      partTitle: quiz.title,
      title: quizTitle(part),
      counts: quizCounts(quiz),
      questions: withLessons(answerKeyFor(quiz)),
    };
  }

  function submit(arg) {
    const quiz = arg && quizOf(arg.partId);
    if (!quiz || !Array.isArray(arg.answers)) return null;
    return { partId: quiz.id, cards: withLessons(reviewFor(quiz, arg.answers)) };
  }

  // A finished run, graded again against the markdown. Saved only once every Recall card
  // has a grade. A run counts as "full" only if it answered every question of the quiz.
  function save(attempt) {
    const quiz = attempt && quizOf(attempt.partId);
    if (!quiz || typeof attempt.runId !== 'string' || !RUN_ID.test(attempt.runId) || attempt.runId.length > 64) return null;
    if (!Array.isArray(attempt.entries) || !attempt.entries.length) return null;
    const { entries, score } = scoreAttempt(quiz, attempt);
    if (!entries.length) return null;
    const answered = new Set(entries.map((e) => e.id));
    const covers = quiz.items.every((item) => answered.has(item.id));
    const mode = attempt.mode === 'full' && covers ? 'full' : 'missed';
    const result = { ...score, mode };
    if (!score.complete) return { saved: false, result, status: statusOf(quiz.id) };

    const record = {
      runId: attempt.runId,
      at: now().toISOString(),
      mode,
      correct: score.correct,
      total: score.total,
      percent: score.percent,
      passed: score.passed,
      missed: entries.filter((e) => e.correct === false).map((e) => e.id),
      entries,
    };
    const progress = recordAttempt(store.read(), quiz.id, record);
    const saved = store.write(progress);
    const status = quizStatus(saved ? progress : store.read(), quiz.id);
    return { saved, result, status: { ...status, badge: badgeFor(status) } };
  }

  return { statuses, intro, start, answerKey, submit, save };
}
