// Part Quiz progress: every finished run, part by part. Pure rules, no I/O
// (infrastructure/part-quiz-store.js keeps it in results/part-quizzes.json).
//
//   { quizzes: { '02-spring-core': { attempts: [{ runId, at, mode, correct, total, percent, passed, missed, entries }] } } }
//
// Only full runs count for the best score and the pass; a "Retry missed only" round
// (mode "missed") is kept but never changes them. Saving a run again (a Recall grade
// changed after the result showed) replaces it.

export const emptyProgress = () => ({ quizzes: {} });

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isAttempt = (a) => isObject(a) && typeof a.runId === 'string' && a.runId && Number.isFinite(a.correct) && Number.isFinite(a.total) && a.total > 0 && Number.isFinite(a.percent);

export function normalizeProgress(data) {
  const out = emptyProgress();
  if (!isObject(data) || !isObject(data.quizzes)) return out;
  for (const [partId, quiz] of Object.entries(data.quizzes)) {
    out.quizzes[partId] = { attempts: isObject(quiz) && Array.isArray(quiz.attempts) ? quiz.attempts.filter(isAttempt) : [] };
  }
  return out;
}

export function recordAttempt(progress, partId, attempt) {
  const before = (progress.quizzes[partId] && progress.quizzes[partId].attempts) || [];
  const attempts = before.some((a) => a.runId === attempt.runId) ? before.map((a) => (a.runId === attempt.runId ? attempt : a)) : [...before, attempt];
  return { ...progress, quizzes: { ...progress.quizzes, [partId]: { attempts } } };
}

// { attempts (full runs), best (percent or null), passed, last (the latest run of any kind) }
export function quizStatus(progress, partId) {
  const all = (progress.quizzes[partId] && progress.quizzes[partId].attempts) || [];
  const full = all.filter((a) => a.mode !== 'missed');
  return {
    attempts: full.length,
    best: full.length ? Math.max(...full.map((a) => a.percent)) : null,
    passed: full.some((a) => a.passed === true),
    last: all.length ? all[all.length - 1] : null,
  };
}

// The sidebar badge: nothing before the first full run, then the best score, with a green
// check once a full run reached 90%.
export const badgeFor = (status) => (status && status.best !== null ? { text: `${status.best}%`, passed: status.passed } : null);
