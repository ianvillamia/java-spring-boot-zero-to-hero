// The drill catalog: tracks and drills worked out from the files under drills/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDrillCatalog, trackInfo, allDrills, findDrill } from '../../src/core/drill/catalog.js';

const FENCE = '```';
const drillText = ({ id, title = 'A drill', track, order, token = '@Entity' }) => `---
id: ${id}
title: ${title}
track: ${track}
order: ${order}
---

## Task

Write it.

## Hint

The annotation.

## Answer

${FENCE}java
${token}
public class Todo {
}
${FENCE}

## Blanks

- \`${token}\`
`;

const file = (path, fields) => ({ path, text: drillText(fields) });

test('trackInfo reads the number and title from a folder name', () => {
  assert.deepEqual(trackInfo('01-todo-app'), { number: 1, code: '1', title: 'Todo app' });
  assert.deepEqual(trackInfo('02-security-with-jwt'), { number: 2, code: '2', title: 'Security with jwt' });
});

test('buildDrillCatalog sorts tracks by number and drills by order', () => {
  const catalog = buildDrillCatalog([
    file('02-more/01-x.md', { id: 'more-x', track: '02-more', order: 1 }),
    file('01-todo-app/10-later.md', { id: 'todo-later', track: '01-todo-app', order: 10 }),
    file('01-todo-app/02-second.md', { id: 'todo-second', track: '01-todo-app', order: 2 }),
    file('01-todo-app/01-first.md', { id: 'todo-first', track: '01-todo-app', order: 1 }),
  ]);
  assert.deepEqual(catalog.problems, []);
  assert.deepEqual(catalog.tracks.map((t) => t.id), ['01-todo-app', '02-more']);
  assert.deepEqual(catalog.tracks[0].drills.map((d) => d.id), ['todo-first', 'todo-second', 'todo-later']);
  assert.equal(catalog.tracks[0].title, 'Todo app');
  assert.equal(catalog.tracks[0].drills[0].path, '01-todo-app/01-first.md');
});

test('files that are not NN-name.md inside an NN-name folder are ignored', () => {
  const catalog = buildDrillCatalog([
    { path: 'README.md', text: '# Drills' },
    { path: '01-todo-app/README.md', text: '# notes' },
    { path: 'notes/01-x.md', text: drillText({ id: 'x', track: 'notes', order: 1 }) },
    { path: '01-todo-app/deep/01-x.md', text: drillText({ id: 'y', track: '01-todo-app', order: 1 }) },
    { path: '01-todo-app/01-x.txt', text: 'not markdown' },
  ]);
  assert.deepEqual(catalog, { tracks: [], problems: [] });
});

test('a drill file with problems is left out and its problems are listed', () => {
  const catalog = buildDrillCatalog([
    file('01-todo-app/01-ok.md', { id: 'todo-ok', track: '01-todo-app', order: 1 }),
    { path: '01-todo-app/02-broken.md', text: '## Task\n\nNo front matter.' },
  ]);
  assert.deepEqual(catalog.tracks[0].drills.map((d) => d.id), ['todo-ok']);
  assert.equal(catalog.problems.length, 1);
  assert.equal(catalog.problems[0].path, '01-todo-app/02-broken.md');
  assert.ok(catalog.problems[0].problems.length > 0);
});

test('the track in the front matter must match the folder', () => {
  const catalog = buildDrillCatalog([file('01-todo-app/01-x.md', { id: 'x', track: '02-other', order: 1 })]);
  assert.deepEqual(catalog.tracks, []);
  assert.deepEqual(catalog.problems, [{ path: '01-todo-app/01-x.md', problems: ['front matter: track "02-other" does not match its folder "01-todo-app"'] }]);
});

test('a drill id can only be used once', () => {
  const catalog = buildDrillCatalog([
    file('01-todo-app/01-a.md', { id: 'same', track: '01-todo-app', order: 1 }),
    file('01-todo-app/02-b.md', { id: 'same', track: '01-todo-app', order: 2 }),
  ]);
  assert.deepEqual(catalog.tracks[0].drills.map((d) => d.path), ['01-todo-app/01-a.md']);
  assert.deepEqual(catalog.problems, [{ path: '01-todo-app/02-b.md', problems: ['front matter: id "same" is already used by 01-todo-app/01-a.md'] }]);
});

test('allDrills lists every drill in track order, and findDrill finds one with its track and position', () => {
  const catalog = buildDrillCatalog([
    file('02-more/01-x.md', { id: 'more-x', track: '02-more', order: 1 }),
    file('01-todo-app/01-first.md', { id: 'todo-first', track: '01-todo-app', order: 1 }),
    file('01-todo-app/02-second.md', { id: 'todo-second', track: '01-todo-app', order: 2 }),
  ]);
  assert.deepEqual(allDrills(catalog).map((d) => d.id), ['todo-first', 'todo-second', 'more-x']);
  const found = findDrill(catalog, 'todo-second');
  assert.equal(found.drill.id, 'todo-second');
  assert.equal(found.track.id, '01-todo-app');
  assert.equal(found.index, 1);
  assert.equal(findDrill(catalog, 'nope'), null);
});
