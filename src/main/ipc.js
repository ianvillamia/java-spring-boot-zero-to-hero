// Every IPC channel the window can call, mapped to a use case.
// Practice channels answer only in Practice mode and Drill channels only in Drill
// mode, so Learn mode can't reach either. Learn channels (lessons and Part Quizzes)
// answer in every mode.
import { MODES } from '../core/practice-gate.js';

export function registerIpc(ipcMain, { mode, learn, partQuizzes, drills, quiz, code, identification, history, settings, userState, grader, shell, paths }) {
  const handle = (channel, fn) => ipcMain.handle(channel, (_event, arg) => fn(arg));
  const only = (wanted) => (channel, fn) => handle(channel, (arg) => (mode.current() === wanted ? fn(arg) : null));
  const practice = only(MODES.PRACTICE);
  const drill = only(MODES.DRILL);

  // ---------- mode ----------
  handle('mode:get', () => ({ mode: mode.current(), phrase: mode.phrase }));
  handle('mode:enter-practice', (typed) => mode.enterPractice(typed));
  handle('mode:enter-drill', () => mode.enterDrill());
  handle('mode:enter-learn', () => mode.enterLearn());

  // ---------- Learn ----------
  handle('learn:overview', () => learn.overview());
  handle('learn:open', (lessonPath) => learn.open(lessonPath));
  handle('learn:mark-read', ({ path, read }) => learn.markRead(path, read));
  handle('learn:remember', (where) => learn.remember(where || {}));

  // ---------- Learn: Part Quizzes (graded locally, never locked) ----------
  handle('learn:quiz-intro', (partId) => partQuizzes.intro(partId));
  handle('learn:quiz-start', (options) => partQuizzes.start(options));
  handle('learn:quiz-answer-key', (partId) => partQuizzes.answerKey(partId));
  handle('learn:quiz-submit', (arg) => partQuizzes.submit(arg));
  handle('learn:quiz-save', (attempt) => partQuizzes.save(attempt));

  // ---------- Drill ----------
  drill('drill:overview', () => drills.overview());
  drill('drill:open', (id) => drills.open(id));
  drill('drill:imports', (attempt) => drills.imports(attempt));
  drill('drill:set-auto-import', (on) => drills.setAutoImport(on));
  drill('drill:submit', (attempt) => drills.submit(attempt));
  drill('drill:proceed', (id) => drills.proceed(id));
  drill('drill:back', (id) => drills.back(id));
  drill('drill:next', (currentId) => drills.next(currentId));
  drill('drill:reset-track', (trackId) => drills.resetTrack(trackId));

  // ---------- Practice: setup ----------
  practice('practice:init', () => ({
    levels: quiz.levels(),
    settings: settings.get(),
    models: Object.values(grader.models),
    defaultModel: grader.defaultModel,
    ...quiz.reviewInfo(),
    draft: userState.readDraft('quiz'),
    codeDraft: userState.readDraft('code'),
    resultsDir: paths.resultsDir,
    courseDir: paths.learningDir,
  }));
  practice('settings:set', (next) => settings.set(next));
  practice('draft:save', ({ kind, draft }) => userState.saveDraft(kind, draft));
  practice('draft:clear', (kind) => userState.clearDraft(kind));

  // ---------- Practice: typed-answer quiz ----------
  practice('quiz:levels', () => quiz.levels());
  practice('quiz:load', (arg) => quiz.load(arg));
  practice('quiz:mistakes', () => quiz.mistakesQuiz());
  practice('review:start', (payload) => quiz.startReview(payload));
  practice('review:retry', (arg) => quiz.retry(arg));
  practice('review:retry-file', (arg) => quiz.retryInFile(arg));

  // ---------- Practice: code ----------
  practice('code:levels', () => code.levels());
  practice('code:load', (level) => code.load(level));
  practice('code:snippets', (ids) => code.snippets(ids));
  practice('code:check', (arg) => code.check(arg));
  practice('code:save', (attempt) => code.save(attempt));
  practice('code:mistakes', () => code.mistakes());

  // ---------- Practice: identification ----------
  practice('ident:overview', () => identification.overview());
  practice('ident:start', (options) => identification.start(options));
  practice('ident:check', (arg) => identification.check(arg));
  practice('ident:hint', (id) => identification.hint(id));
  practice('ident:save', (attempt) => identification.save(attempt));

  // ---------- Practice: history ----------
  practice('history:list', () => history.list());
  practice('history:get', (file) => history.get(file));
  practice('mistakes:list', () => history.quizMistakes());
  practice('results:show', () => shell.openPath(paths.resultsDir));

  handle('open-external', (url) => {
    if (typeof url === 'string' && /^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
  });
}
