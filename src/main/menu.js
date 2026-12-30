// The app menu: the only way to change modes from Learn.
// "Switch to Drill" goes straight to Drill mode (⇧⌘D).
// "Switch to Practice…" asks the window for the typed phrase; it has no shortcut.
import { Menu } from 'electron';
import { MODES } from '../core/practice-gate.js';

export function buildMenu({ appName, mode, requestPractice, enterDrill, enterLearn, isDev }) {
  const modeItems = [
    { label: 'Switch to Drill', enabled: mode !== MODES.DRILL, accelerator: 'CmdOrCtrl+Shift+D', click: enterDrill },
    { label: 'Switch to Practice…', enabled: mode !== MODES.PRACTICE, click: requestPractice },
    { label: 'Back to Learn', enabled: mode !== MODES.LEARN, accelerator: 'CmdOrCtrl+Shift+L', click: enterLearn },
  ];
  const template = [
    {
      label: appName,
      submenu: [{ role: 'about' }, { type: 'separator' }, ...modeItems, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [...(isDev ? [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }] : []), { role: 'togglefullscreen' }],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
