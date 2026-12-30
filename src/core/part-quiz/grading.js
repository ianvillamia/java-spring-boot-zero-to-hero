// Part Quiz grading, on this Mac (no AI). Pure rules, no I/O.
//
//   gradeIdentification(item, typed)   the Identification quiz's own check: trimmed, any case,
//                                      the answer or an alias, "@" optional for "@" terms
//   scoreOf(entries)                   correct / total / percent, Recall cards still to grade,
//                                      and the pass (90% or more, once everything is graded)
import { isCorrect } from '../identification/checker.js';
import { scorePercent } from '../code/answer-check.js';

export const PASS_PERCENT = 90;

export const gradeIdentification = (item, typed) => isCorrect(typed, item);

// Exact: 26 of 29 (89.7%) is below, even though it shows as 90%.
export const isPassing = (correct, total) => total > 0 && correct * 100 >= PASS_PERCENT * total;

// entries: [{ type, correct }]; correct is true, false, or null for a Recall card not graded yet.
export function scoreOf(entries) {
  const total = entries.length;
  const correct = entries.filter((e) => e.correct === true).length;
  const ungraded = entries.filter((e) => e.correct !== true && e.correct !== false).length;
  const complete = total > 0 && ungraded === 0;
  return { correct, total, percent: scorePercent(correct, total) ?? 0, ungraded, complete, passed: complete && isPassing(correct, total) };
}
