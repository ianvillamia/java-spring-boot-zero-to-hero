// The drill repository reads drills/ fresh every time: a new drill file or a new
// track folder shows up without a code change or a restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createDrillRepository } from '../../src/infrastructure/drill-repository.js';
import { makeTemp, rmTemp } from './_helpers.js';

const FENCE = '```';
const drillText = (id, track, order) => `---
id: ${id}
title: Drill ${id}
track: ${track}
order: ${order}
---

## Task

Write the repository.

## Hint

Extend the Spring Data interface.

## Answer

${FENCE}java
public interface TodoRepository extends JpaRepository<Todo, Long> {
}
${FENCE}

## Blanks

- JpaRepository
`;

function write(dir, rel, text) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}

test('a missing drills folder gives an empty catalog', () => {
  const temp = makeTemp('drills');
  try {
    const repo = createDrillRepository({ drillsDir: path.join(temp, 'nope') });
    assert.deepEqual(repo.catalog(), { tracks: [], problems: [] });
  } finally {
    rmTemp(temp);
  }
});

test('a new drill file shows up without a restart', () => {
  const temp = makeTemp('drills');
  try {
    write(temp, 'README.md', '# Drills');
    write(temp, '01-todo-app/01-repo.md', drillText('todo-repo', '01-todo-app', 1));
    const repo = createDrillRepository({ drillsDir: temp });
    assert.deepEqual(repo.catalog().tracks[0].drills.map((d) => d.id), ['todo-repo']);
    write(temp, '01-todo-app/02-repo-again.md', drillText('todo-repo-again', '01-todo-app', 2));
    assert.deepEqual(repo.catalog().tracks[0].drills.map((d) => d.id), ['todo-repo', 'todo-repo-again']);
  } finally {
    rmTemp(temp);
  }
});

test('a new track folder is picked up without a code change', () => {
  const temp = makeTemp('drills');
  try {
    write(temp, '01-todo-app/01-repo.md', drillText('todo-repo', '01-todo-app', 1));
    const repo = createDrillRepository({ drillsDir: temp });
    assert.deepEqual(repo.catalog().tracks.map((t) => t.id), ['01-todo-app']);
    write(temp, '02-security-with-jwt/01-filter.md', drillText('jwt-filter', '02-security-with-jwt', 1));
    const tracks = repo.catalog().tracks;
    assert.deepEqual(tracks.map((t) => t.id), ['01-todo-app', '02-security-with-jwt']);
    assert.equal(tracks[1].title, 'Security with jwt');
    assert.deepEqual(tracks[1].drills.map((d) => d.id), ['jwt-filter']);
  } finally {
    rmTemp(temp);
  }
});

test('a broken drill file is reported, the rest still load', () => {
  const temp = makeTemp('drills');
  try {
    write(temp, '01-todo-app/01-repo.md', drillText('todo-repo', '01-todo-app', 1));
    write(temp, '01-todo-app/02-broken.md', 'no front matter');
    const catalog = createDrillRepository({ drillsDir: temp }).catalog();
    assert.deepEqual(catalog.tracks[0].drills.map((d) => d.id), ['todo-repo']);
    assert.deepEqual(catalog.problems.map((p) => p.path), ['01-todo-app/02-broken.md']);
  } finally {
    rmTemp(temp);
  }
});
