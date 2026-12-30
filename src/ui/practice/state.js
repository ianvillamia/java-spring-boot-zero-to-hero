// Practice state shared by the screens, and the setup data from the main process.
export const api = window.api.practice;

export const state = {
  ready: false,
  levels: [],
  models: [],
  defaultModel: 'grok',
  graderVersion: '',
  settings: { graderModel: 'grok' },
  resultsDir: '',
  courseDir: '',
  timeoutSeconds: 120,
  maxParallel: 2,
  mistakesCount: 0,
  view: 'levels',
  quiz: null, // { level, version, chosenAs, mode, title, questions, answers, index }
  draftSaved: null,
  review: null, // { sessionId, attempt, file, done, failed }
  code: null, // code practice session (core/code/practice-session.js), saved as code-draft.json
  ident: null, // identification run (core/identification/session.js), kept while the app is open
  identSetup: { parts: 'all', version: 'v1', size: 10 }, // the overview's last choices
  historyFilter: 'all', // all | quiz | code | identification
};

export function modelLabel(key) {
  const m = state.models.find((x) => x.key === key);
  return m ? m.label : key;
}
