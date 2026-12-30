// An identification session as plain data. Pure; the random source is passed in.
//
//   pickQuestions(catalog, { parts, version, size })   the items to ask, and which clue
//   newRun / type / useHint / record / buildAttempt     the run the window keeps while typing
//
// Questions carry the clue only: the answer, aliases and explanation come back from the
// main process when an item is checked (core/identification/checker.js).
import { partName } from '../course/catalog.js';
import { allItems } from './catalog.js';

export const VERSIONS = ['v1', 'v2', 'mix'];
export const VERSION_NAMES = { v1: 'Version 1 (Definitions)', v2: 'Version 2 (Scenarios)', mix: 'Mix (random v1/v2)' };
export const SIZES = [10, 20, 'all'];

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// parts: 'all', one part id, or a list of part ids. Null for anything unknown or empty.
function chooseParts(catalog, parts) {
  if (parts === 'all') return { parts: 'all', pool: allItems(catalog) };
  const wanted = typeof parts === 'string' ? [parts] : Array.isArray(parts) ? parts : [];
  if (!wanted.length) return null;
  const chosen = wanted.map((id) => catalog.parts.find((p) => p.id === id));
  if (chosen.some((p) => !p)) return null;
  return { parts: [...wanted], pool: chosen.flatMap((p) => p.items) };
}

export function pickQuestions(catalog, options, { random = Math.random } = {}) {
  if (!options || !VERSIONS.includes(options.version) || !SIZES.includes(options.size)) return null;
  const chosen = chooseParts(catalog, options.parts);
  if (!chosen || !chosen.pool.length) return null;
  const { version, size } = options;
  const picked = shuffle(chosen.pool, random).slice(0, size === 'all' ? undefined : size);
  const questions = picked.map((item, n) => {
    const clueVersion = version === 'mix' ? (random() < 0.5 ? 'v1' : 'v2') : version;
    return { number: n + 1, id: item.id, part: item.part, partTitle: partName(item.part), lesson: item.lesson, clueVersion, clue: item[clueVersion] };
  });
  return { parts: chosen.parts, version, size, questions };
}

// ---------- the run in the window ----------

export function newRun({ parts, version, size, questions }, now) {
  return {
    kind: 'identification',
    parts,
    version,
    size,
    questions,
    entries: questions.map(() => ({ typed: '', hintUsed: false, hint: null, checked: false, correct: null, revealed: false, answer: null, aliases: [], explanation: null })),
    index: 0,
    startedAt: now || new Date().toISOString(),
  };
}

export function type(run, index, value) {
  const e = run.entries[index];
  if (!e || e.checked) return false;
  e.typed = String(value ?? '');
  return true;
}

// hint: { pattern, length } from the main process.
export function useHint(run, index, hint) {
  const e = run.entries[index];
  if (!e || e.checked) return false;
  e.hintUsed = true;
  e.hint = hint || null;
  return true;
}

// result: checkAnswer(...) from the main process. An item is checked once.
export function record(run, index, result) {
  const e = run.entries[index];
  if (!e || e.checked || !result) return false;
  Object.assign(e, {
    checked: true,
    typed: String(result.typed ?? e.typed),
    correct: !!result.correct,
    revealed: !!result.revealed,
    answer: result.answer,
    aliases: result.aliases || [],
    explanation: result.explanation,
  });
  return true;
}

export function counts(run) {
  return {
    checked: run.entries.filter((e) => e.checked).length,
    right: run.entries.filter((e) => e.correct).length,
    total: run.entries.length,
  };
}

export const unchecked = (run) => run.entries.flatMap((e, n) => (e.checked ? [] : [n]));

export function buildAttempt(run, now) {
  if (unchecked(run).length) throw new Error('some items are not checked yet');
  return {
    app: 'J-Claude',
    schemaVersion: 1,
    kind: 'identification',
    timestamp: now || new Date().toISOString(),
    startedAt: run.startedAt,
    parts: run.parts,
    version: run.version,
    size: run.size,
    checking: 'local: trimmed, any case, the answer or an alias; an "@" answer with or without the "@"; a revealed answer counts as missed',
    items: run.questions.map((q, n) => {
      const e = run.entries[n];
      return {
        number: q.number,
        id: q.id,
        part: q.part,
        lesson: q.lesson,
        clueVersion: q.clueVersion,
        clue: q.clue,
        typed: e.typed,
        answer: e.answer,
        correct: !!e.correct,
        revealed: !!e.revealed,
        hintUsed: !!e.hintUsed,
        explanation: e.explanation,
      };
    }),
  };
}

export const missedItems = (attempt) => attempt.items.filter((item) => !item.correct);
