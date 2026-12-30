// Small per-user files (Electron's userData folder, or JCLAUDE_USER_DATA_DIR):
// settings, the open quiz and code drafts, reading progress in Learn mode, and the
// Drill mode settings.
import path from 'node:path';
import { readJson, writeJson, removeFile } from './json-file.js';

const DRAFTS = { quiz: 'draft.json', code: 'code-draft.json' };

export function createUserState({ dir }) {
  const file = (name) => path.join(dir, name);
  const safeWrite = (name, data) => {
    try {
      writeJson(file(name), data, { pretty: false });
      return true;
    } catch {
      return false;
    }
  };

  return {
    dir,
    readSettings: () => readJson(file('settings.json'), {}),
    writeSettings: (settings) => safeWrite('settings.json', settings),

    readDraft: (kind) => (DRAFTS[kind] ? readJson(file(DRAFTS[kind]), null) : null),
    saveDraft: (kind, draft) => (DRAFTS[kind] ? safeWrite(DRAFTS[kind], draft) : false),
    clearDraft: (kind) => {
      if (DRAFTS[kind]) removeFile(file(DRAFTS[kind]));
      return true;
    },

    // { read: [paths], lastPath, scroll: { [path]: fraction } }
    readLearning: () => ({ read: [], lastPath: null, scroll: {}, ...readJson(file('learning.json'), {}) }),
    writeLearning: (state) => safeWrite('learning.json', state),

    // Drill mode: { autoImport } (missing means the default, on). Its own file, so the
    // Practice settings (settings.json) never overwrite it.
    readDrillSettings: () => readJson(file('drill-settings.json'), {}),
    writeDrillSettings: (settings) => safeWrite('drill-settings.json', settings),
  };
}
