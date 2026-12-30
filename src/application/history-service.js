// History and Review mistakes: every saved quiz and code try.
export function createHistoryService({ results }) {
  return {
    list: () => results.history(),
    get: (file) => results.read(file),
    quizMistakes: () => results.quizMistakes(),
    resultsDir: results.dir,
  };
}
