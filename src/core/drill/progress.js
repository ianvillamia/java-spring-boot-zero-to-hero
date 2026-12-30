// Drill progress as plain data: the level of each drill and its recent attempts.
//
//   { drills: { [drillId]: { level: 1..4, attempts: [{ at, level, clean, wrongLines }] } } }
//
// Levels change ONLY through proceed() and back() (the learner's buttons).
// recordAttempt() stores the result and never touches the level.
// Every function returns a new object; the input is never changed.
// What each level shows is in levels.js.
import { MIN_LEVEL, MAX_LEVEL } from './levels.js';

export { MIN_LEVEL, MAX_LEVEL, LEVEL_NAMES } from './levels.js';
export const MAX_HISTORY = 50;

const clampLevel = (n) => (Number.isInteger(n) ? Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, n)) : MIN_LEVEL);

export const emptyProgress = () => ({ drills: {} });

export function entryOf(progress, id) {
  const entry = progress && progress.drills && progress.drills[id];
  return entry ? { level: entry.level, attempts: [...entry.attempts] } : { level: MIN_LEVEL, attempts: [] };
}

export const levelOf = (progress, id) => entryOf(progress, id).level;

function withEntry(progress, id, change) {
  const next = change(entryOf(progress, id));
  return { ...progress, drills: { ...(progress && progress.drills), [id]: next } };
}

// "Proceed to next level": one up, at most 4.
export const proceed = (progress, id) => withEntry(progress, id, (e) => ({ ...e, level: clampLevel(e.level + 1) }));

// "Back a level": one down, at least 1.
export const back = (progress, id) => withEntry(progress, id, (e) => ({ ...e, level: clampLevel(e.level - 1) }));

// Stores one submitted attempt at the drill's current level. The level stays as it is.
export function recordAttempt(progress, id, { clean, wrongLines, at }) {
  return withEntry(progress, id, (e) => ({
    level: e.level,
    attempts: [...e.attempts, { at, level: e.level, clean: Boolean(clean), wrongLines: Number(wrongLines) || 0 }].slice(-MAX_HISTORY),
  }));
}

// "Reset progress" for a track: its drills go back to level 1 with no history.
export function resetDrills(progress, ids) {
  const drills = { ...(progress && progress.drills) };
  for (const id of ids) delete drills[id];
  return { ...progress, drills };
}

const isAttempt = (a) => a && typeof a === 'object' && typeof a.clean === 'boolean';

// Whatever was read from disk, made safe to use.
export function normalizeProgress(raw) {
  const out = emptyProgress();
  const drills = raw && typeof raw === 'object' && raw.drills && typeof raw.drills === 'object' ? raw.drills : {};
  for (const [id, entry] of Object.entries(drills)) {
    if (!entry || typeof entry !== 'object') continue;
    out.drills[id] = {
      level: clampLevel(entry.level),
      attempts: Array.isArray(entry.attempts) ? entry.attempts.filter(isAttempt).slice(-MAX_HISTORY) : [],
    };
  }
  return out;
}
