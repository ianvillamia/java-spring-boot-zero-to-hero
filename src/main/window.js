// The single app window. Navigation away from the page is blocked: links are
// handled inside the app.
import { BrowserWindow } from 'electron';
import path from 'node:path';

export function createMainWindow({ srcDir, title }) {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 760,
    minHeight: 520,
    title,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#242424',
    trafficLightPosition: { x: 16, y: 13 },
    webPreferences: {
      preload: path.join(srcDir, 'preload', 'index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(srcDir, 'ui', 'index.html'));
  return win;
}
