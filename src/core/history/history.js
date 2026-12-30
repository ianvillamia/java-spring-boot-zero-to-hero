// History rules: naming result files, scoring code and identification tries, listing
// history and mistakes, and building summary.json. Pure functions over attempt data, no I/O.
import { tally, scorePercent } from '../code/answer-check.js';

export const LEVELS = ['easy', 'medium', 'hard'];

export const isCode = (data) => data && data.kind === 'code' && Array.isArray(data.snippets);
export const isIdentification = (data) => !!data && data.kind === 'identification' && Array.isArray(data.items);
export const isQuiz = (data) => data && data.kind !== 'code' && data.kind !== 'identification' && Array.isArray(data.questions);

const pad = (n, size = 2) => String(n).padStart(size, '0');

export function localStamp(date) {
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`,
  };
}

// Picks results/<YYYY-MM-DD>/<HHmmss>-<level>-v<version>.json for a new quiz try,
// <HHmmss>-code-<level>.json (or -code-<level>-retry / -code-mistakes) for code practice,
// and <HHmmss>-identification-<part, all or mixed>-<v1|v2|mix>.json for identification.
export function fileBase(attempt, time) {
  if (attempt.kind === 'identification') {
    const parts = attempt.parts === 'all' ? 'all' : Array.isArray(attempt.parts) && attempt.parts.length === 1 ? attempt.parts[0] : 'mixed';
    return `${time}-identification-${parts}-${attempt.version}`;
  }
  if (attempt.kind === 'code') {
    if (attempt.mode === 'mistakes') return `${time}-code-mistakes`;
    return `${time}-code-${attempt.level}${attempt.mode === 'retry' ? '-retry' : ''}`;
  }
  const version = String(attempt.version).replace(/^v/, '');
  return `${time}-${attempt.level}-v${version}`;
}

// Fills in each snippet's right/total from its blanks, plus the try's totals.
export function scoreCodeAttempt(attempt) {
  let right = 0;
  let total = 0;
  let overridden = 0;
  let snippetsAllRight = 0;
  for (const s of attempt.snippets) {
    for (const b of s.blanks) {
      b.correct = !!b.correct;
      b.overridden = !!b.overridden && !b.correct;
      b.hintUsed = !!b.hintUsed;
      b.countedCorrect = b.correct || b.overridden;
    }
    const t = tally(s.blanks);
    Object.assign(s, {
      right: t.right,
      total: t.total,
      allRight: t.right === t.total,
      hintUsed: s.blanks.some((b) => b.hintUsed),
      overridden: t.overridden > 0,
    });
    right += t.right;
    total += t.total;
    overridden += t.overridden;
    if (s.allRight) snippetsAllRight += 1;
  }
  attempt.snippetCount = attempt.snippets.length;
  attempt.totals = { right, total, score: scorePercent(right, total), overridden, snippetsAllRight };
  return attempt;
}

// Fills in an identification try's totals. Revealed and wrong items are missed.
export function scoreIdentificationAttempt(attempt) {
  const items = attempt.items;
  for (const item of items) {
    item.revealed = !!item.revealed;
    item.correct = !!item.correct && !item.revealed;
    item.hintUsed = !!item.hintUsed;
  }
  const right = items.filter((i) => i.correct).length;
  attempt.itemCount = items.length;
  attempt.totals = {
    right,
    total: items.length,
    score: scorePercent(right, items.length),
    hintsUsed: items.filter((i) => i.hintUsed).length,
    revealed: items.filter((i) => i.revealed).length,
  };
  return attempt;
}

// Every saved try as a History row. attempts: [{ file, data }], newest first.
export function historyItems(attempts) {
  return attempts.map(({ file, data }) => {
    if (isIdentification(data)) {
      const totals = data.totals || {};
      return {
        file,
        kind: 'identification',
        timestamp: data.timestamp,
        parts: data.parts,
        version: data.version,
        size: data.size,
        itemCount: data.itemCount ?? data.items.length,
        right: totals.right ?? null,
        total: totals.total ?? null,
        score: totals.score ?? null,
      };
    }
    if (isCode(data)) {
      const totals = data.totals || {};
      return {
        file,
        kind: 'code',
        timestamp: data.timestamp,
        level: data.level,
        mode: data.mode,
        snippetCount: data.snippetCount ?? data.snippets.length,
        right: totals.right ?? null,
        total: totals.total ?? null,
        score: totals.score ?? null,
      };
    }
    return quizHistoryItem(file, data);
  });
}

export function quizHistoryItem(file, data) {
  return {
    file,
    kind: 'quiz',
    timestamp: data.timestamp,
    level: data.level,
    version: data.version,
    chosenAs: data.chosenAs,
    mode: data.mode,
    graderModel: data.graderModel,
    totalScore: data.totalScore,
    complete: data.complete,
    questionCount: data.questionCount,
    gradedCount: data.gradedCount,
    counts: data.counts,
  };
}

// Every question answered wrong or partly right, newest first.
export function quizMistakes(attempts) {
  const out = [];
  for (const { file, data } of attempts) {
    if (!isQuiz(data)) continue;
    for (const q of data.questions) {
      if (q.verdict === 'wrong' || q.verdict === 'partly') {
        out.push({ ...q, attemptFile: file, attemptTimestamp: data.timestamp, attemptLevel: data.level, attemptVersion: data.version });
      }
    }
  }
  return out;
}

// Every code snippet with a wrong blank that wasn't counted as correct, newest first.
export function codeMistakes(attempts) {
  const out = [];
  for (const { file, data } of attempts) {
    if (!isCode(data)) continue;
    for (const s of data.snippets) {
      if (!s.blanks.some((b) => !b.countedCorrect)) continue;
      out.push({
        id: s.id,
        conceptId: s.conceptId,
        level: s.level,
        title: s.title,
        task: s.task,
        source: s.source,
        number: s.number,
        right: s.right,
        total: s.total,
        hintUsed: s.hintUsed,
        missed: s.blanks.filter((b) => !b.countedCorrect).map((b) => ({ number: b.number, typed: b.typed, answer: b.answer })),
        attemptFile: file,
        attemptTimestamp: data.timestamp,
        attemptLevel: data.level,
        attemptMode: data.mode,
      });
    }
  }
  return out;
}

function codePracticeSummary(attempts, relative) {
  const levels = {};
  for (const level of LEVELS) {
    levels[level] = { attempts: 0, bestScore: null, lastScore: null, lastRight: null, lastTotal: null, lastAt: null };
  }
  const concepts = {};
  let total = 0;

  for (const { file, data } of attempts) {
    total += 1;
    const level = levels[data.level];
    const totals = data.totals || {};
    if (level && data.mode === 'level' && typeof totals.score === 'number') {
      level.attempts += 1;
      level.lastScore = totals.score;
      level.lastRight = totals.right;
      level.lastTotal = totals.total;
      level.lastAt = data.timestamp;
      level.bestScore = level.bestScore === null ? totals.score : Math.max(level.bestScore, totals.score);
    }
    for (const s of data.snippets) {
      const c = (concepts[s.conceptId] ||= {
        conceptId: s.conceptId,
        snippetId: s.id,
        level: s.level,
        title: s.title,
        source: s.source,
        tries: [],
      });
      c.tries.push({
        timestamp: data.timestamp,
        mode: data.mode,
        right: s.right,
        total: s.total,
        hintUsed: !!s.hintUsed,
        overridden: !!s.overridden,
        file: relative(file),
      });
    }
  }

  for (const c of Object.values(concepts)) {
    const scores = c.tries.map((t) => scorePercent(t.right, t.total) ?? 0);
    const last = c.tries[c.tries.length - 1];
    c.attempts = c.tries.length;
    c.timesAllRight = c.tries.filter((t) => t.right === t.total).length;
    c.lastAllRight = last.right === last.total;
    c.averageScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    c.lastScore = scores[scores.length - 1];
  }

  const weakestSnippets = Object.values(concepts)
    .filter((c) => !c.lastAllRight || c.averageScore < 70)
    .sort((a, b) => a.averageScore - b.averageScore || b.attempts - a.attempts)
    .slice(0, 15)
    .map((c) => ({
      conceptId: c.conceptId,
      snippetId: c.snippetId,
      level: c.level,
      title: c.title,
      averageScore: c.averageScore,
      lastAllRight: c.lastAllRight,
      attempts: c.attempts,
      sourceLesson: c.source,
    }));

  return {
    note:
      'Code practice (fill-in-the-blank), kept apart from the quiz. Scores are blanks right out of blanks total, as a percent; "count mine as correct" overrides count as right. levels: best/last score and number of tries per level (retries of missed snippets and mistake retries excluded). concepts: every try per conceptId. weakestSnippets: last try not fully right or average below 70.',
    totalAttempts: total,
    levels,
    concepts,
    weakestSnippets,
  };
}

function identificationSummary(attempts) {
  const terms = {};
  let bestScore = null;
  let lastScore = null;
  let lastAt = null;
  for (const { data } of attempts) {
    const score = data.totals ? data.totals.score : null;
    if (typeof score === 'number') {
      bestScore = bestScore === null ? score : Math.max(bestScore, score);
      lastScore = score;
      lastAt = data.timestamp;
    }
    for (const item of data.items) {
      const t = (terms[item.id] ||= { id: item.id, answer: item.answer, part: item.part, lesson: item.lesson, attempts: 0, timesRight: 0, lastRight: null });
      t.answer = item.answer || t.answer;
      t.attempts += 1;
      if (item.correct) t.timesRight += 1;
      t.lastRight = !!item.correct;
    }
  }
  const missedTerms = Object.values(terms)
    .filter((t) => !t.lastRight)
    .sort((a, b) => a.timesRight / a.attempts - b.timesRight / b.attempts || b.attempts - a.attempts)
    .slice(0, 20);
  return {
    note: 'Identification (type the term from a clue), checked locally, kept apart from the quiz. Score = items right out of items, as a percent; a revealed answer counts as missed. terms: every item tried, by id. missedTerms: terms whose last try was missed, least often right first.',
    totalAttempts: attempts.length,
    bestScore,
    lastScore,
    lastAt,
    terms,
    missedTerms,
  };
}

// attempts: [{ file, data }] newest first; relative(file) gives the path stored in summary.json.
export function buildSummary(saved, { relative = (f) => f, now = new Date() } = {}) {
  const all = saved.slice().reverse(); // oldest first
  const attempts = all.filter(({ data }) => isQuiz(data));
  const levels = {};
  for (const level of LEVELS) levels[level] = { attempts: 0, bestScore: null, lastScore: null, lastAt: null };
  const concepts = {};

  for (const { file, data } of attempts) {
    const level = levels[data.level];
    if (level && data.mode !== 'mistakes' && typeof data.totalScore === 'number') {
      level.attempts += 1;
      level.lastScore = data.totalScore;
      level.lastAt = data.timestamp;
      level.bestScore = level.bestScore === null ? data.totalScore : Math.max(level.bestScore, data.totalScore);
    }
    for (const q of data.questions) {
      if (typeof q.score !== 'number' || !q.verdict) continue;
      const c = (concepts[q.conceptId] ||= {
        conceptId: q.conceptId,
        level: q.level,
        topic: q.topic,
        source: q.source,
        tries: [],
      });
      c.tries.push({
        timestamp: data.timestamp,
        version: q.version,
        mode: data.mode,
        score: q.score,
        verdict: q.verdict,
        file: relative(file),
      });
    }
  }

  for (const c of Object.values(concepts)) {
    const scores = c.tries.map((t) => t.score);
    c.attempts = scores.length;
    c.averageScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    c.bestScore = Math.max(...scores);
    c.lastScore = scores[scores.length - 1];
    c.lastVerdict = c.tries[c.tries.length - 1].verdict;
    c.versionsTried = [...new Set(c.tries.map((t) => t.version))].sort();
    c.byVersion = {};
    for (const t of c.tries) {
      const v = (c.byVersion[t.version] ||= { attempts: 0, scores: [] });
      v.attempts += 1;
      v.scores.push(t.score);
    }
    for (const v of Object.values(c.byVersion)) {
      v.averageScore = Math.round(v.scores.reduce((a, b) => a + b, 0) / v.scores.length);
    }
  }

  const weakestConcepts = Object.values(concepts)
    .filter((c) => c.averageScore < 70)
    .sort((a, b) => a.averageScore - b.averageScore || b.attempts - a.attempts)
    .slice(0, 15)
    .map((c) => ({
      conceptId: c.conceptId,
      level: c.level,
      topic: c.topic,
      averageScore: c.averageScore,
      lastScore: c.lastScore,
      attempts: c.attempts,
      versionsTried: c.versionsTried,
      sourceLesson: c.source,
    }));

  const summary = {
    app: 'J-Claude',
    updatedAt: now.toISOString(),
    note:
      'levels: best/last total score and number of tries per level (mistake retries excluded). concepts: every scored answer per conceptId across versions v1/v2/v3, so weak ideas show up even when the wording changed. weakestConcepts: average score below 70, weakest first, with the lesson to reread.',
    totalAttempts: attempts.length,
    levels,
    concepts,
    weakestConcepts,
    codePractice: codePracticeSummary(all.filter(({ data }) => isCode(data)), relative),
    identification: identificationSummary(all.filter(({ data }) => isIdentification(data))),
  };
  return summary;
}
