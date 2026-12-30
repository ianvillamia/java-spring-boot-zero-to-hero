// Composition root: builds every adapter and use case, then wires them to Electron.
// Nothing else in the app creates its own dependencies.
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

import { resolvePaths } from '../infrastructure/config.js';
import { createCourseRepository } from '../infrastructure/course-repository.js';
import { createDrillRepository } from '../infrastructure/drill-repository.js';
import { createDrillStore } from '../infrastructure/drill-store.js';
import { createIdentificationRepository } from '../infrastructure/identification-repository.js';
import { createPartQuizRepository } from '../infrastructure/part-quiz-repository.js';
import { createPartQuizStore } from '../infrastructure/part-quiz-store.js';
import { createMarkdownRenderer } from '../infrastructure/markdown.js';
import * as highlighter from '../infrastructure/highlighter.js';
import { createQuestionBank, createSnippetBank } from '../infrastructure/content-banks.js';
import { createResultsStore } from '../infrastructure/results-store.js';
import { createUserState } from '../infrastructure/user-state.js';
import { createGrader } from '../infrastructure/grader/cursor-grader.js';

import { createLearnService } from '../application/learn-service.js';
import { createPartQuizService } from '../application/part-quiz-service.js';
import { createDrillService } from '../application/drill-service.js';
import { createModeService } from '../application/mode-service.js';
import { createQuizService } from '../application/quiz-service.js';
import { createCodePracticeService } from '../application/code-practice-service.js';
import { createIdentificationService } from '../application/identification-service.js';
import { createHistoryService } from '../application/history-service.js';
import { createSettingsService } from '../application/settings-service.js';

import { registerIpc } from './ipc.js';
import { buildMenu } from './menu.js';
import { createMainWindow } from './window.js';

const APP_NAME = 'Java Spring Boot: Zero to Hero';
app.setName(APP_NAME);

const paths = resolvePaths();
// The user data folder keeps the app's first name, so reading progress, settings and drafts
// saved before the rename are still found.
app.setPath('userData', paths.userDataDir || path.join(app.getPath('appData'), 'J-Claude'));

let win = null;
const send = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};

// ---------- adapters ----------
const course = createCourseRepository(paths);
const results = createResultsStore(paths);
const userState = createUserState({ dir: app.getPath('userData') });
const grader = createGrader(paths);

// ---------- use cases ----------
const mode = createModeService({
  onChange: (next) => {
    refreshMenu();
    send('mode:changed', { mode: next });
  },
});
const settings = createSettingsService({ userState, grader });
const partQuizzes = createPartQuizService({
  bank: createPartQuizRepository(paths),
  store: createPartQuizStore({ file: paths.partQuizProgressFile }),
  course,
});
const services = {
  mode,
  learn: createLearnService({ course, markdown: createMarkdownRenderer(), userState, partQuizzes }),
  partQuizzes,
  drills: createDrillService({
    drills: createDrillRepository(paths),
    store: createDrillStore({ file: paths.drillProgressFile }),
    settings: { read: userState.readDrillSettings, write: userState.writeDrillSettings },
  }),
  quiz: createQuizService({ questionBank: createQuestionBank({ dir: paths.questionsDir }), results, grader, course, settings, emit: send }),
  code: createCodePracticeService({ snippetBank: createSnippetBank({ dir: paths.snippetsDir }), results, highlighter }),
  identification: createIdentificationService({ bank: createIdentificationRepository(paths), results, course }),
  history: createHistoryService({ results }),
  settings,
  userState,
  grader,
  shell,
  paths,
};

// What the "Switch to Practice…" menu item does: ask the window to show the typed gate.
const requestPractice = () => send('mode:practice-requested');

function refreshMenu() {
  buildMenu({
    appName: APP_NAME,
    mode: mode.current(),
    isDev: !app.isPackaged,
    requestPractice,
    enterDrill: () => mode.enterDrill(),
    enterLearn: () => mode.enterLearn(),
  });
}

registerIpc(ipcMain, services);
// Test-only: lets the end-to-end test press the menu item (native menus can't be clicked from CDP).
if (process.env.JCLAUDE_E2E === '1') ipcMain.handle('test:menu-practice', () => requestPractice());

app.whenReady().then(() => {
  // The installed app gets its icon from the bundle; `npm start` needs it set.
  if (!app.isPackaged && process.platform === 'darwin') {
    const icon = path.join(paths.codeDir, 'build', 'icon.png');
    if (fs.existsSync(icon)) app.dock.setIcon(icon);
  }
  refreshMenu();
  win = createMainWindow({ srcDir: path.join(paths.codeDir, 'src'), title: APP_NAME });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win = createMainWindow({ srcDir: path.join(paths.codeDir, 'src'), title: APP_NAME });
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
