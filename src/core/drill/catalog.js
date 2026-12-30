// The drill tracks, worked out from the files under drills/. Pure: the file system
// is read elsewhere (infrastructure/drill-repository.js).
//
//   drills/01-todo-app/03-todo-entity.md   -> track "01-todo-app" (1 · Todo app), one drill
//
// A track is any NN-name folder with at least one valid NN-name.md drill in it.
// Drill files with problems are left out and listed in `problems`.
import { partInfo } from '../course/catalog.js';
import { parseDrill } from './drill-file.js';

const TRACK_FOLDER = /^\d{2}-[a-z0-9-]+$/;
const DRILL_FILE = /^\d{2}-[a-z0-9-]+\.md$/;

// "01-todo-app" -> { number: 1, code: '1', title: 'Todo app' }
export const trackInfo = (folder) => partInfo(folder);

// files: [{ path: 'NN-track/NN-name.md', text }] -> { tracks: [{ id, number, code, title, drills }], problems: [{ path, problems }] }
export function buildDrillCatalog(files) {
  const tracks = new Map();
  const problems = [];
  const usedIds = new Map();
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const { path, text } of sorted) {
    const segments = path.split('/');
    if (segments.length !== 2 || !TRACK_FOLDER.test(segments[0]) || !DRILL_FILE.test(segments[1])) continue;
    const [folder] = segments;
    const { drill, problems: found } = parseDrill(text, { path });
    if (!found.length && drill.track !== folder) found.push(`front matter: track "${drill.track}" does not match its folder "${folder}"`);
    if (!found.length && usedIds.has(drill.id)) found.push(`front matter: id "${drill.id}" is already used by ${usedIds.get(drill.id)}`);
    if (found.length) {
      problems.push({ path, problems: found });
      continue;
    }
    usedIds.set(drill.id, path);
    if (!tracks.has(folder)) tracks.set(folder, { id: folder, ...trackInfo(folder), drills: [] });
    tracks.get(folder).drills.push(drill);
  }
  const ordered = [...tracks.values()].sort((a, b) => a.number - b.number || a.id.localeCompare(b.id));
  for (const track of ordered) track.drills.sort((a, b) => a.order - b.order || a.path.localeCompare(b.path));
  return { tracks: ordered, problems };
}

// Every drill, track by track, in order.
export const allDrills = (catalog) => catalog.tracks.flatMap((t) => t.drills);

// { drill, track, index } for a drill id, or null.
export function findDrill(catalog, id) {
  for (const track of catalog.tracks) {
    const index = track.drills.findIndex((d) => d.id === id);
    if (index !== -1) return { drill: track.drills[index], track, index };
  }
  return null;
}
