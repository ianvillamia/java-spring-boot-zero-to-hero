// A quiz try ("attempt"): building it from typed answers and keeping its totals right.

const UNFINISHED = new Set(['error', 'waiting', 'reviewing']);

// Fills in counts, gradedCount, complete and totalScore from the questions.
export function recount(attempt) {
  const counts = { correct: 0, partly: 0, wrong: 0, error: 0 };
  let total = 0;
  let graded = 0;
  for (const q of attempt.questions) {
    if (UNFINISHED.has(q.status)) {
      counts.error += q.status === 'error' ? 1 : 0;
      continue;
    }
    counts[q.verdict] += 1;
    total += q.score;
    graded += 1;
  }
  attempt.counts = counts;
  attempt.gradedCount = graded;
  attempt.complete = graded === attempt.questionCount;
  attempt.totalScore = graded ? Math.round(total / graded) : null;
  return attempt;
}

// Old results (before grader v1.5.0) have no graderVersion, so that part is left out.
export function reviewedByText(attempt) {
  const model = attempt && attempt.graderModel && attempt.graderModel.label;
  const parts = [`Reviewed by ${model || 'the AI reviewer'}`];
  if (attempt && attempt.graderVersion) parts.push(`grader v${attempt.graderVersion}`);
  return parts.join(' · ');
}
