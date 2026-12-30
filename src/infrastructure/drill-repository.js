// Reads the drills in drills/. Read only: nothing here ever writes to it.
// Read fresh on every call (like the course), so a new drill file or a new
// track folder shows up without a code change or a restart.
import fs from 'node:fs';
import path from 'node:path';
import { buildDrillCatalog } from '../core/drill/catalog.js';

export function createDrillRepository({ drillsDir }) {
  const root = path.resolve(drillsDir);

  const entries = (dir) => {
    try {
      return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.'));
    } catch {
      return [];
    }
  };

  // Every .md one folder down: [{ path: 'NN-track/NN-name.md', text }]. Core decides what counts.
  function files() {
    const out = [];
    for (const folder of entries(root)) {
      if (!folder.isDirectory()) continue;
      for (const file of entries(path.join(root, folder.name))) {
        if (!file.isFile() || !file.name.endsWith('.md')) continue;
        try {
          out.push({ path: `${folder.name}/${file.name}`, text: fs.readFileSync(path.join(root, folder.name, file.name), 'utf8') });
        } catch {
          /* unreadable: skip it */
        }
      }
    }
    return out;
  }

  return { dir: root, catalog: () => buildDrillCatalog(files()) };
}
