// Learn, Drill and Practice. The app always starts in Learn mode; Drill is one
// step from the menu; Practice needs the typed phrase ("I am ready"); going back
// to Learn is always one step.
import { MODES, isReadyPhrase, READY_PHRASE } from '../core/practice-gate.js';

export function createModeService({ onChange = () => {} } = {}) {
  let mode = MODES.LEARN;
  const set = (next) => {
    if (mode !== next) {
      mode = next;
      onChange(mode);
    }
    return { ok: true, mode };
  };
  return {
    phrase: READY_PHRASE,
    current: () => mode,
    enterPractice: (typed) => (isReadyPhrase(typed) ? set(MODES.PRACTICE) : { ok: false, mode }),
    enterDrill: () => set(MODES.DRILL),
    enterLearn: () => set(MODES.LEARN),
  };
}
