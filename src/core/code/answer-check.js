// Code practice answer checking: pure rules, no I/O and no AI.
// A snippet's code marks each blank as [[1]], [[2]], [[3]].

export const BLANK_MARKER = /\[\[(\d+)\]\]/g;

// Same answer, different spacing: "@Transactional( readOnly=true )" equals
// "@Transactional(readOnly = true)", and a trailing ";" never matters.
export function normalizeAnswer(text) {
  return String(text ?? '')
    .trim()
    .replace(/(\s*;)+$/, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?([()[\]{}<>,.;:=+\-*/!&|?@"']) ?/g, '$1')
    .trim();
}

export function isAccepted(typed, blank) {
  const mine = normalizeAnswer(typed);
  if (!mine) return false;
  return [blank.answer, ...(blank.accepted || [])].some((option) => normalizeAnswer(option) === mine);
}

export function blankNumbers(code) {
  return [...String(code).matchAll(BLANK_MARKER)].map((m) => Number(m[1]));
}

export function fillCode(code, values) {
  return String(code).replace(BLANK_MARKER, (_, n) => {
    const value = values[Number(n) - 1];
    return value === undefined || value === null ? '' : String(value);
  });
}

export function checkSnippet(snippet, answers) {
  const typedList = Array.isArray(answers) ? answers : [];
  const blanks = snippet.blanks.map((blank, i) => {
    const typed = String(typedList[i] ?? '');
    return { number: i + 1, typed, answer: blank.answer, accepted: blank.accepted || [], correct: isAccepted(typed, blank) };
  });
  const right = blanks.filter((b) => b.correct).length;
  return { blanks, right, total: blanks.length };
}

// Blanks marked "count mine as correct" count as right; the flag is kept.
export function tally(blanks) {
  return {
    right: blanks.filter((b) => b.correct || b.overridden).length,
    total: blanks.length,
    overridden: blanks.filter((b) => b.overridden && !b.correct).length,
  };
}

export function scorePercent(right, total) {
  return total ? Math.round((right / total) * 100) : null;
}
