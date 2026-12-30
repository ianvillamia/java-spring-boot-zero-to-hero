// Drill mode: typing Spring Boot code from memory, with four fading levels.
// Every level is the same screen: the Task and one full-code typing area. The answer
// sits behind it as grey ghost text, and only the ghost's opacity changes:
//
//   L1 Full    0.55   wrong characters are marked live at levels 1 to 3
//   L2 Dim     0.28
//   L3 Faint   0.12
//   L4 Blind   0      the answer is not sent to the window at all, and nothing is marked live
//
// Levels change ONLY when the learner presses "Proceed to next level" or "Back a level".
// Submitting, opening, the overview and "Next drill" never move a level.
// The answer is only sent to the window when the level shows it, or after a submit.
//
// Auto-import (on by default, kept in the drill settings): a Java drill's import lines are
// not typed. The ghost and Check use the answer without them (core/drill/imports.js), and
// the view never carries them: imports() hands the window an import line only once the
// typed code uses its symbol, like an IDE adding it. So nothing leaks at L4 either.
import { allDrills, findDrill } from '../core/drill/catalog.js';
import { checkAttempt } from '../core/drill/checker.js';
import { answerToType, resolveImports, splitImports } from '../core/drill/imports.js';
import { GHOST_OPACITY, LEVEL_NAMES, MAX_LEVEL, MIN_LEVEL, levelLabel, showsGhost } from '../core/drill/levels.js';
import { pickNext } from '../core/drill/picker.js';
import * as Progress from '../core/drill/progress.js';

const SHOWN_ATTEMPTS = 10;
const MAX_TYPED = 20000;

// Drill settings kept only in memory, for when no settings store is given (the self-tests).
function memorySettings() {
  let saved = {};
  return { read: () => saved, write: (next) => ((saved = { ...next }), true) };
}

// settings: { read() -> { autoImport }, write(settings) -> boolean }, a small per-user file.
export function createDrillService({ drills, store, settings = memorySettings(), now = () => new Date(), random = Math.random }) {
  const newestFirst = (attempts) => [...attempts].reverse().slice(0, SHOWN_ATTEMPTS);
  const levelFlags = (level) => ({ levelName: LEVEL_NAMES[level], levelLabel: levelLabel(level), canProceed: level < MAX_LEVEL, canGoBack: level > MIN_LEVEL });

  const readSettings = () => {
    const saved = settings.read();
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  };
  // On unless it was turned off.
  const autoImportOn = () => readSettings().autoImport !== false;
  // What is typed, shown as the ghost and compared for this drill right now.
  const answerFor = (drill, autoImport) => answerToType(drill.answer, { language: drill.language, autoImport });

  function overview() {
    const catalog = drills.catalog();
    const progress = store.read();
    const tracks = catalog.tracks.map((track) => {
      const levels = { 1: 0, 2: 0, 3: 0, 4: 0 };
      const list = track.drills.map((d) => {
        const entry = Progress.entryOf(progress, d.id);
        levels[entry.level]++;
        const last = entry.attempts[entry.attempts.length - 1] || null;
        return { id: d.id, title: d.title, order: d.order, path: d.path, level: entry.level, attempts: entry.attempts.length, last };
      });
      return { id: track.id, number: track.number, code: track.code, title: track.title, drills: list, levels };
    });
    return { tracks, problems: catalog.problems, total: allDrills(catalog).length };
  }

  function open(id) {
    const found = findDrill(drills.catalog(), id);
    if (!found) return null;
    const { drill, track, index } = found;
    const entry = Progress.entryOf(store.read(), drill.id);
    const level = entry.level;
    const autoImport = autoImportOn();
    return {
      id: drill.id,
      title: drill.title,
      order: drill.order,
      path: drill.path,
      number: index + 1,
      count: track.drills.length,
      track: { id: track.id, code: track.code, title: track.title },
      task: drill.task,
      language: drill.language,
      level,
      ...levelFlags(level),
      ghost: showsGhost(level) ? answerFor(drill, autoImport) : null,
      ghostOpacity: GHOST_OPACITY[level],
      live: showsGhost(level),
      autoImport,
      attempts: newestFirst(entry.attempts),
    };
  }

  // Auto-import while typing: the drill's import lines that the typed code uses so far, in
  // the answer's order. [] with Auto-import off, before anything is typed, and for a drill
  // without imports (like YAML). null for an unknown drill.
  function imports(arg) {
    const found = arg && findDrill(drills.catalog(), arg.id);
    if (!found) return null;
    if (!autoImportOn()) return [];
    const { drill } = found;
    const typed = String(arg.typed ?? '').slice(0, MAX_TYPED);
    return resolveImports(splitImports(drill.answer, { language: drill.language }).imports, typed);
  }

  // The Auto-import toggle. Only false turns it off. { autoImport, saved }
  function setAutoImport(on) {
    const autoImport = on !== false;
    const saved = settings.write({ ...readSettings(), autoImport });
    return { autoImport, saved: saved !== false };
  }

  // Checks the typed code, records the attempt at the current level, and returns the
  // side-by-side rows plus the answer. The level stays where it is.
  function submit(arg) {
    const found = arg && findDrill(drills.catalog(), arg.id);
    if (!found) return null;
    const { drill } = found;
    const typed = String(arg.typed ?? '').slice(0, MAX_TYPED);
    const autoImport = autoImportOn();
    const result = checkAttempt(typed, answerFor(drill, autoImport));
    const progress = Progress.recordAttempt(store.read(), drill.id, { clean: result.clean, wrongLines: result.wrongLines, at: now().toISOString() });
    const saved = store.write(progress);
    const entry = Progress.entryOf(progress, drill.id);
    return {
      id: drill.id,
      ...result,
      answer: drill.answer,
      language: drill.language,
      autoImport,
      level: entry.level,
      ...levelFlags(entry.level),
      attempts: newestFirst(entry.attempts),
      saved,
    };
  }

  // The two manual level buttons. null for an unknown drill or when it could not be saved.
  function move(id, change) {
    if (!findDrill(drills.catalog(), id)) return null;
    const progress = change(store.read(), id);
    if (!store.write(progress)) return null;
    return { id, level: Progress.levelOf(progress, id) };
  }

  // "Next drill": weighted pick over every drill in every track.
  function next(currentId) {
    const ids = allDrills(drills.catalog()).map((d) => d.id);
    const id = pickNext(ids, store.read(), { random, avoid: currentId || null });
    return id ? { id } : null;
  }

  function resetTrack(trackId) {
    const track = drills.catalog().tracks.find((t) => t.id === trackId);
    if (!track) return null;
    store.write(Progress.resetDrills(store.read(), track.drills.map((d) => d.id)));
    return overview();
  }

  return {
    overview,
    open,
    imports,
    setAutoImport,
    submit,
    proceed: (id) => move(id, Progress.proceed),
    back: (id) => move(id, Progress.back),
    next,
    resetTrack,
  };
}
