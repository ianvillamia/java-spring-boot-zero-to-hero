// The Part Quiz answer key: the typed phrase that unlocks it, and every question
// with its answers. Pure: the file is read elsewhere; nothing here is saved.

export const ANSWER_KEY_PHRASE = 'reveal answer key';

// Case and extra spaces don't matter; anything else does.
export function isRevealPhrase(text) {
  const squash = (t) =>
    String(t ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  return squash(text) === ANSWER_KEY_PHRASE;
}

const promptOf = (item) => (item.type === 'identification' ? item.clue : item.question);

// Every question in file order, with the answers the review would show. Not a run:
// no typed answers, no grades.
export function answerKeyFor(quiz) {
  return quiz.items.map((item, n) => {
    const base = { number: n + 1, id: item.id, type: item.type, lesson: item.lesson, prompt: promptOf(item) };
    if (item.type === 'identification') {
      return { ...base, answer: item.answer, aliases: item.aliases, explanation: item.explanation };
    }
    return { ...base, modelAnswer: item.modelAnswer, keyPoints: item.keyPoints };
  });
}
