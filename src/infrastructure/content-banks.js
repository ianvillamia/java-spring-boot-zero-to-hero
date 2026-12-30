// The quiz content in quiz/: typed-answer questions and code practice snippets.
// Both are JSON files built from quiz/*/source/<level>.js by the npm scripts.
import fs from 'node:fs';
import path from 'node:path';
import { LEVELS } from '../core/history/history.js';

function lazyLevels(dir) {
  const cache = {};
  return (level) => {
    if (!LEVELS.includes(level)) return null;
    if (!cache[level]) cache[level] = JSON.parse(fs.readFileSync(path.join(dir, `${level}.json`), 'utf8'));
    return cache[level];
  };
}

// questions/<level>.json: { level, title, parts, questionsPerVersion, versions: { v1: [...], v2, v3 } }
export function createQuestionBank({ dir }) {
  const level = lazyLevels(dir);
  // Ids look like "easy-v2-q07".
  function questionById(id) {
    const [lvl, version] = String(id).split('-');
    const bank = level(lvl);
    return bank ? (bank.versions[version] || []).find((q) => q.id === id) || null : null;
  }
  return { levels: LEVELS, level, questionById };
}

// snippets/<level>.json: { level, title, parts, snippetCount, snippets: [...] }
export function createSnippetBank({ dir }) {
  const level = lazyLevels(dir);
  // Ids look like "code-medium-04".
  function snippetById(id) {
    const bank = level(String(id).split('-')[1]);
    return bank ? bank.snippets.find((s) => s.id === id) || null : null;
  }
  return { levels: LEVELS, level, snippetById };
}
