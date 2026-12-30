// Small JSON file helpers. Writes go to a temp file first, then a rename,
// so a crash never leaves half a file behind.
import fs from 'node:fs';
import path from 'node:path';

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, data, { pretty = true } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, pretty ? JSON.stringify(data, null, 2) + '\n' : JSON.stringify(data));
  fs.renameSync(temp, file);
}

export function removeFile(file) {
  fs.rmSync(file, { force: true });
}
