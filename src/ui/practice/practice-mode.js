// Practice mode: loads the setup data, restores drafts, and shows the Levels page.
// Every screen module registers itself with the router when imported.
import { setNavRenderer, setSidebarHead } from '../shared/shell.js';
import * as session from '../../core/code/practice-session.js';
import { api, state } from './state.js';
import { go } from './router.js';
import { renderNav, refreshCounts } from './nav.js';
import './levels-and-quiz.js';
import './review.js';
import './code.js';
import './identification.js';
import './history.js';
import './mistakes.js';
import './settings.js';

export async function startPractice() {
  setNavRenderer(renderNav);
  setSidebarHead('Java Spring Boot: Zero to Hero · Practice');
  const init = await api.init();
  if (!init) return false; // main refused: not in Practice mode
  Object.assign(state, {
    levels: init.levels,
    models: init.models,
    defaultModel: init.defaultModel || state.defaultModel,
    graderVersion: init.graderVersion || '',
    settings: init.settings,
    resultsDir: init.resultsDir,
    courseDir: init.courseDir,
    timeoutSeconds: init.timeoutSeconds,
    maxParallel: init.maxParallel,
    ready: true,
  });
  const d = init.draft;
  if (!state.quiz && d && Array.isArray(d.questions) && d.questions.length) {
    state.quiz = {
      level: d.level,
      version: d.version,
      chosenAs: d.chosenAs,
      mode: d.mode,
      title: d.title,
      questions: d.questions,
      answers: d.questions.map((_, n) => (d.answers && d.answers[n]) || ''),
      index: d.index || 0,
      startedAt: d.startedAt,
    };
    state.draftSaved = Date.parse(d.savedAt) || null;
  }
  if (!state.code) state.code = session.restore(init.codeDraft);
  go('levels');
  refreshCounts();
  return true;
}
