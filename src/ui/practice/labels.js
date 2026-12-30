// Names and labels used across the Practice screens.
export const LEVEL_TEXT = {
  easy: { name: 'Easy', dots: 1, desc: 'History, Spring core, fundamentals, common libraries and annotations.' },
  medium: { name: 'Medium', dots: 2, desc: 'Data, mid-level Spring, Java concurrency and testing.' },
  hard: { name: 'Hard', dots: 3, desc: 'Senior topics plus the deepest interview questions from data, mid-level, concurrency and testing.' },
  mistakes: { name: 'Mistakes', dots: 0, desc: 'Questions you got wrong or partly right.' },
};

export const VERDICT_TEXT = { correct: 'Correct', partly: 'Partly right', wrong: 'Not yet' };

export const versionName = (v) => (v === 'mixed' ? 'Mixed' : `Version ${String(v).replace(/^v/, '')}`);

export function attemptName(a) {
  if (a.mode === 'mistakes' || a.level === 'mistakes') return `Mistakes retry · ${a.questionCount} questions`;
  const random = a.chosenAs === 'random' ? ' (random)' : '';
  return `${LEVEL_TEXT[a.level] ? LEVEL_TEXT[a.level].name : a.level} · ${versionName(a.version)}${random}`;
}

