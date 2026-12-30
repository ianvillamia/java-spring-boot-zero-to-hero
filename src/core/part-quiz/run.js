// A Part Quiz run as plain data. Pure: shared by the main process and the window.
//
//   main process:  questionsFor   the questions to ask (prompts only, never an answer)
//                  reviewFor      after Submit: Identification graded, expected answers,
//                                 model answers and key points
//                  scoreAttempt   a finished run graded again against the markdown
//   window:        newRun / typeAnswer / moveTo / answersOf    taking the quiz
//                  startReview / setGrade / runScore / missedIds / attemptOf   the review
import { findQuestion } from './catalog.js';
import { gradeIdentification, scoreOf } from './grading.js';

export const GRADES = ['got', 'missed'];

const promptOf = (item) => (item.type === 'identification' ? item.clue : item.question);
const isBlank = (text) => !String(text ?? '').trim();

// The questions to ask, in file order. `only` (ids) makes a focused round of just those
// ("Retry missed only"); null if it matches nothing.
export function questionsFor(quiz, { runId, only } = {}) {
  const wanted = Array.isArray(only) ? new Set(only) : null;
  const items = wanted ? quiz.items.filter((item) => wanted.has(item.id)) : quiz.items;
  if (!items.length) return null;
  return {
    partId: quiz.id,
    runId,
    mode: wanted ? 'missed' : 'full',
    questions: items.map((item, n) => ({ number: n + 1, id: item.id, type: item.type, lesson: item.lesson, prompt: promptOf(item) })),
  };
}

// answers: [{ id, typed }] -> review cards. Ids no longer in the quiz are skipped.
export function reviewFor(quiz, answers) {
  const cards = [];
  for (const { id, typed } of answers || []) {
    const item = findQuestion(quiz, id);
    if (!item) continue;
    const base = { id, type: item.type, lesson: item.lesson, prompt: promptOf(item), typed: String(typed ?? '') };
    if (item.type === 'identification') {
      cards.push({ ...base, correct: gradeIdentification(item, typed), answer: item.answer, aliases: item.aliases, explanation: item.explanation });
    } else {
      cards.push({ ...base, correct: null, modelAnswer: item.modelAnswer, keyPoints: item.keyPoints });
    }
  }
  return cards;
}

// A finished run from the window, graded again: Identification against the markdown as it
// is now, Recall from the self-grade ("got" or "missed"; anything else is not graded).
// Each question counts once.
export function scoreAttempt(quiz, attempt) {
  const entries = [];
  const seen = new Set();
  for (const { id, typed, grade } of (attempt && attempt.entries) || []) {
    const item = findQuestion(quiz, id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    const correct = item.type === 'identification' ? gradeIdentification(item, typed) : grade === 'got' ? true : grade === 'missed' ? false : null;
    entries.push({ id, type: item.type, typed: String(typed ?? ''), correct });
  }
  return { entries, score: scoreOf(entries) };
}

// ---------- the run in the window ----------

export function newRun(session) {
  return { ...session, typed: session.questions.map(() => ''), index: 0, phase: 'taking', cards: [] };
}

export function typeAnswer(run, index, text) {
  if (index >= 0 && index < run.typed.length) run.typed[index] = String(text ?? '');
}

export function moveTo(run, index) {
  run.index = Math.max(0, Math.min(run.questions.length - 1, index));
}

export const blankCount = (run) => run.typed.filter(isBlank).length;

export const answersOf = (run) => run.questions.map((q, i) => ({ id: q.id, typed: run.typed[i] }));

export function startReview(run, cards) {
  run.phase = 'review';
  run.cards = cards.map((card) => (card.type === 'recall' ? { ...card, grade: null } : { ...card }));
}

export const cardOf = (run, id) => run.cards.find((c) => c.id === id) || null;

// "got" or "missed" on a Recall card; the same grade again clears it.
export function setGrade(run, id, grade) {
  const card = cardOf(run, id);
  if (!card || card.type !== 'recall' || !GRADES.includes(grade)) return;
  card.grade = card.grade === grade ? null : grade;
}

const correctOf = (card) => (card.type === 'identification' ? card.correct : card.grade === 'got' ? true : card.grade === 'missed' ? false : null);

export const runScore = (run) => scoreOf(run.cards.map((card) => ({ type: card.type, correct: correctOf(card) })));

export const missedIds = (run) => run.cards.filter((card) => correctOf(card) === false).map((card) => card.id);

export function attemptOf(run) {
  return {
    partId: run.partId,
    runId: run.runId,
    mode: run.mode,
    entries: run.cards.map((card) => ({ id: card.id, typed: card.typed, grade: card.type === 'recall' ? card.grade : null })),
  };
}
