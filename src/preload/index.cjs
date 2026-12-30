// The window's only door to the app: a fixed list of calls, no Node access.
// (CommonJS on purpose: Electron loads preload scripts this way.)
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (arg) => ipcRenderer.invoke(channel, arg);
const on = (channel) => (callback) => {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('api', {
  // Only in the end-to-end test (JCLAUDE_E2E=1): presses the "Switch to Practice…" menu item.
  ...(process.env.JCLAUDE_E2E === '1' ? { test: { menuPractice: call('test:menu-practice') } } : {}),
  mode: {
    get: call('mode:get'),
    enterPractice: call('mode:enter-practice'),
    enterDrill: call('mode:enter-drill'),
    enterLearn: call('mode:enter-learn'),
    onChanged: on('mode:changed'),
    onPracticeRequested: on('mode:practice-requested'),
  },
  learn: {
    overview: call('learn:overview'),
    open: call('learn:open'),
    markRead: (path, read) => ipcRenderer.invoke('learn:mark-read', { path, read }),
    remember: call('learn:remember'),
    quizIntro: call('learn:quiz-intro'),
    quizStart: (partId, only) => ipcRenderer.invoke('learn:quiz-start', { partId, only }),
    quizAnswerKey: call('learn:quiz-answer-key'),
    quizSubmit: (partId, answers) => ipcRenderer.invoke('learn:quiz-submit', { partId, answers }),
    quizSave: call('learn:quiz-save'),
  },
  drill: {
    overview: call('drill:overview'),
    open: call('drill:open'),
    imports: (id, typed) => ipcRenderer.invoke('drill:imports', { id, typed }),
    setAutoImport: call('drill:set-auto-import'),
    submit: (id, typed) => ipcRenderer.invoke('drill:submit', { id, typed }),
    proceed: call('drill:proceed'),
    back: call('drill:back'),
    next: call('drill:next'),
    resetTrack: call('drill:reset-track'),
  },
  practice: {
    init: call('practice:init'),
    setSettings: call('settings:set'),
    saveDraft: (kind, draft) => ipcRenderer.invoke('draft:save', { kind, draft }),
    clearDraft: call('draft:clear'),
    quizLevels: call('quiz:levels'),
    loadQuiz: (level, version) => ipcRenderer.invoke('quiz:load', { level, version }),
    loadMistakesQuiz: call('quiz:mistakes'),
    startReview: call('review:start'),
    retryReview: (sessionId, index) => ipcRenderer.invoke('review:retry', { sessionId, index }),
    retryReviewInFile: (file, index) => ipcRenderer.invoke('review:retry-file', { file, index }),
    onReviewProgress: on('review:progress'),
    onReviewDone: on('review:done'),
    onReviewUpdated: on('review:updated'),
    onReviewFailed: on('review:failed'),
    codeLevels: call('code:levels'),
    loadCode: call('code:load'),
    codeSnippets: call('code:snippets'),
    checkCode: (id, answers) => ipcRenderer.invoke('code:check', { id, answers }),
    saveCodeAttempt: call('code:save'),
    codeMistakes: call('code:mistakes'),
    identOverview: call('ident:overview'),
    identStart: call('ident:start'),
    identCheck: (id, typed, revealed = false) => ipcRenderer.invoke('ident:check', { id, typed, revealed }),
    identHint: call('ident:hint'),
    saveIdentAttempt: call('ident:save'),
    history: call('history:list'),
    attempt: call('history:get'),
    mistakes: call('mistakes:list'),
    showResults: call('results:show'),
  },
  openExternal: call('open-external'),
});
