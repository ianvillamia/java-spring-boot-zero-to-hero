// Identification answers, checked on this Mac (no AI). Pure rules, no I/O.
//
//   isCorrect(typed, item)    trimmed, any case, the answer or any alias; an answer that
//                             starts with "@" may be typed with or without the "@"
//   checkAnswer(item, ...)    the verdict plus the canonical answer and the explanation
//   hintFor(answer)           "@S_____B___A__________": first letter of each word, the length
//   leakedTerm(clue, terms)   the answer or alias a clue gives away, or null

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const normalizeTerm = (text) =>
  String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

export function isCorrect(typed, item) {
  const mine = normalizeTerm(typed);
  if (!mine) return false;
  return [item.answer, ...(item.aliases || [])].some((option) => {
    const accepted = normalizeTerm(option);
    return mine === accepted || (accepted.startsWith('@') && mine === accepted.slice(1));
  });
}

// A revealed answer counts as wrong, whatever was typed.
export function checkAnswer(item, { typed = '', revealed = false } = {}) {
  return {
    id: item.id,
    typed: String(typed ?? ''),
    correct: !revealed && isCorrect(typed, item),
    revealed: !!revealed,
    answer: item.answer,
    aliases: item.aliases || [],
    explanation: item.explanation,
  };
}

const ALNUM = /[A-Za-z0-9]/;
const isLower = (c) => /[a-z]/.test(c);
const isUpper = (c) => /[A-Z]/.test(c);

// Each word's first letter shows ("@", spaces and punctuation too); every other letter or
// digit is "_". A word starts after a non-letter or at a capital after a small letter.
// If that would show more than half the letters, only the very first one shows.
export function hintFor(answer) {
  const chars = [...String(answer ?? '')];
  const starts = chars.map((c, i) => ALNUM.test(c) && (i === 0 || !ALNUM.test(chars[i - 1]) || (isUpper(c) && isLower(chars[i - 1]))));
  const letters = chars.filter((c) => ALNUM.test(c)).length;
  const shown = starts.filter(Boolean).length;
  const first = chars.findIndex((c) => ALNUM.test(c));
  const show = (i) => (shown > letters / 2 ? i === first : starts[i]);
  const pattern = chars.map((c, i) => (ALNUM.test(c) && !show(i) ? '_' : c)).join('');
  return { pattern, length: chars.length };
}

// A term as a whole word, any case, with an optional leading "@":
// "@Component" matches "component" and "@COMPONENT" but not "components".
function wholeWord(term) {
  const core = String(term).trim().replace(/^@/, '');
  if (!core) return null;
  const body = core.split(/\s+/).map(escape).join('\\s+');
  return new RegExp(`(?<![A-Za-z0-9_@])@?${body}(?![A-Za-z0-9_])`, 'i');
}

export function leakedTerm(clue, terms) {
  for (const term of terms) {
    const pattern = wholeWord(term);
    if (pattern && pattern.test(String(clue ?? ''))) return term;
  }
  return null;
}
