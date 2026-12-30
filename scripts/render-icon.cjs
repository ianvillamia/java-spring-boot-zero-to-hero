// Renders build/icon.svg to build/icon.png (1024x1024) with Chromium, so the
// PNG matches the SVG exactly. Run with: npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'build', 'icon.svg'), 'utf8');
const html = `<!doctype html><html><head><style>
  html, body { margin: 0; overflow: hidden; background: transparent; }
  ::-webkit-scrollbar { display: none; }
  svg { display: block; }
</style></head><body>${svg}</body></html>`;

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    transparent: true,
    frame: false,
    useContentSize: true,
    webPreferences: { offscreen: true },
  });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise((resolve) => setTimeout(resolve, 300));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  const out = path.join(root, 'build', 'icon.png');
  fs.writeFileSync(out, image.resize({ width: 1024, height: 1024 }).toPNG());
  console.log('Rendered: ' + out);
  app.quit();
});
