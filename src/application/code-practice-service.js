// Code practice: fill-in-the-blank snippets, checked locally (no AI).
import { checkSnippet } from '../core/code/answer-check.js';

export function createCodePracticeService({ snippetBank, results, highlighter }) {
  // The renderer can't run highlight.js, so snippets go out highlighted twice:
  // with empty slots for the inputs, and with the answers filled in.
  const forDisplay = (snippet) => ({ ...snippet, slotHtml: highlighter.slotHtml(snippet.code, snippet.language), answerHtml: highlighter.answerHtml(snippet) });

  function levels() {
    const summary = results.summary();
    const stats = (summary.codePractice && summary.codePractice.levels) || {};
    return snippetBank.levels.map((level) => {
      const bank = snippetBank.level(level);
      const s = stats[level] || {};
      return {
        level,
        title: bank.title,
        parts: bank.parts,
        snippetCount: bank.snippets.length,
        blankCount: bank.snippets.reduce((n, sn) => n + sn.blanks.length, 0),
        attempts: s.attempts || 0,
        bestScore: s.bestScore ?? null,
        lastScore: s.lastScore ?? null,
        lastAt: s.lastAt ?? null,
      };
    });
  }

  function load(level) {
    const bank = snippetBank.level(level);
    return bank ? { level, mode: 'level', title: bank.title, snippets: bank.snippets.map(forDisplay) } : null;
  }

  // For "Retry the ones I missed", mistake retries, and opening a saved try.
  const snippets = (ids) => (Array.isArray(ids) ? ids.map(snippetBank.snippetById).filter(Boolean).map(forDisplay) : []);

  function check({ id, answers }) {
    const snippet = snippetBank.snippetById(id);
    return snippet ? checkSnippet(snippet, answers) : null;
  }

  function save(attempt) {
    if (!attempt || attempt.kind !== 'code' || !Array.isArray(attempt.snippets)) return null;
    const file = results.save(attempt);
    return { file, attempt: results.read(file) };
  }

  return { levels, load, snippets, check, save, mistakes: () => results.codeMistakes() };
}
