// Drill mode use case, with the real repository on a temp drills/ folder and a temp store.
// Levels move only with proceed() and back(); nothing else ever changes them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createDrillService } from '../../src/application/drill-service.js';
import { createDrillRepository } from '../../src/infrastructure/drill-repository.js';
import { createDrillStore } from '../../src/infrastructure/drill-store.js';
import { createUserState } from '../../src/infrastructure/user-state.js';
import { makeTemp, rmTemp } from './_helpers.js';

const FENCE = '```';
const ENTITY_ANSWER = `@Entity
public class Todo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
}`;

const drillText = ({ id, track, order, answer = ENTITY_ANSWER, blanks = ['@Entity', '@Id', '@GeneratedValue'] }) => `---
id: ${id}
title: Drill ${id}
track: ${track}
order: ${order}
---

## Task

Write the Todo entity with a generated id.

## Hint

The JPA entity annotation, the id annotation and the generated value annotation.

## Answer

${FENCE}java
${answer}
${FENCE}

## Blanks

${blanks.map((b) => `- \`${b}\``).join('\n')}
`;

const temp = makeTemp('drill-service');
test.after(() => rmTemp(temp));

let counter = 0;
// A fresh drills/ folder and results file for each test.
// userData: keep drill settings in a real user-state folder (default: in memory).
function setup({ random = () => 0, userData = false } = {}) {
  const dir = path.join(temp, String(++counter));
  const drillsDir = path.join(dir, 'drills');
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(drillsDir, rel)), { recursive: true });
    fs.writeFileSync(path.join(drillsDir, rel), text);
  };
  write('01-todo-app/01-entity.md', drillText({ id: 'todo-entity', track: '01-todo-app', order: 1 }));
  write('01-todo-app/02-repo.md', drillText({ id: 'todo-repo', track: '01-todo-app', order: 2, answer: 'public interface TodoRepository extends JpaRepository<Todo, Long> {\n}', blanks: ['JpaRepository'] }));
  write('02-other/01-x.md', drillText({ id: 'other-x', track: '02-other', order: 1 }));
  const file = path.join(dir, 'results', 'drills.json');
  const userDataDir = path.join(dir, 'userdata');
  const settings = () => {
    if (!userData) return undefined;
    const userState = createUserState({ dir: userDataDir });
    return { read: userState.readDrillSettings, write: userState.writeDrillSettings };
  };
  const make = () =>
    createDrillService({
      drills: createDrillRepository({ drillsDir }),
      store: createDrillStore({ file }),
      settings: settings(),
      now: () => new Date('2026-12-17T09:00:00.000Z'),
      random,
    });
  return { service: make(), restart: make, write, file, userDataDir };
}

const levels = (service) => Object.fromEntries(service.overview().tracks.flatMap((t) => t.drills.map((d) => [d.id, d.level])));

test('overview lists the tracks and drills in order, every drill at level 1 to start', () => {
  const { service } = setup();
  const o = service.overview();
  assert.deepEqual(o.tracks.map((t) => [t.id, t.title]), [['01-todo-app', 'Todo app'], ['02-other', 'Other']]);
  assert.deepEqual(o.tracks[0].drills.map((d) => [d.id, d.order, d.level, d.attempts]), [['todo-entity', 1, 1, 0], ['todo-repo', 2, 1, 0]]);
  assert.deepEqual(o.tracks[0].levels, { 1: 2, 2: 0, 3: 0, 4: 0 });
  assert.equal(o.total, 3);
  assert.deepEqual(o.problems, []);
  assert.equal(o.tracks[0].drills[0].answer, undefined, 'the overview does not give answers away');
});

test('a new drill file shows up in the overview without a restart', () => {
  const { service, write } = setup();
  write('01-todo-app/03-more.md', drillText({ id: 'todo-more', track: '01-todo-app', order: 3 }));
  assert.deepEqual(service.overview().tracks[0].drills.map((d) => d.id), ['todo-entity', 'todo-repo', 'todo-more']);
});

const openAt = (service, id, level) => {
  for (let n = 1; n < level; n++) service.proceed(id);
  return service.open(id);
};

test('level 1 (Full) shows the whole answer clearly behind the typing area, with live marks', () => {
  const { service } = setup();
  const view = service.open('todo-entity');
  assert.equal(view.level, 1);
  assert.equal(view.levelName, 'Full');
  assert.equal(view.levelLabel, 'L1 Full');
  assert.equal(view.ghost, ENTITY_ANSWER);
  assert.equal(view.ghostOpacity, 0.55);
  assert.equal(view.live, true);
  assert.equal(view.task, 'Write the Todo entity with a generated id.');
  assert.deepEqual(view.track, { id: '01-todo-app', code: '1', title: 'Todo app' });
  assert.equal(view.number, 1);
  assert.equal(view.count, 2);
});

test('level 2 (Dim) shows the same whole answer, dimmer, with live marks', () => {
  const { service } = setup();
  const view = openAt(service, 'todo-entity', 2);
  assert.equal(view.level, 2);
  assert.equal(view.levelName, 'Dim');
  assert.equal(view.levelLabel, 'L2 Dim');
  assert.equal(view.ghost, ENTITY_ANSWER, 'no gaps or underscores: the full answer');
  assert.equal(view.ghostOpacity, 0.28);
  assert.equal(view.live, true);
});

test('level 3 (Faint) shows the same whole answer, barely visible, with live marks', () => {
  const { service } = setup();
  const view = openAt(service, 'todo-entity', 3);
  assert.equal(view.level, 3);
  assert.equal(view.levelName, 'Faint');
  assert.equal(view.levelLabel, 'L3 Faint');
  assert.equal(view.ghost, ENTITY_ANSWER);
  assert.equal(view.ghostOpacity, 0.12);
  assert.equal(view.live, true);
});

test('level 4 (Blind) sends no answer to the window: invisible ghost, no live marks', () => {
  const { service } = setup();
  const view = openAt(service, 'todo-entity', 4);
  assert.equal(view.level, 4);
  assert.equal(view.levelName, 'Blind');
  assert.equal(view.levelLabel, 'L4 Blind');
  assert.equal(view.ghost, null);
  assert.equal(view.ghostOpacity, 0);
  assert.equal(view.live, false, 'live marks would give the answer away');
  assert.equal(view.task, 'Write the Todo entity with a generated id.');
  assert.ok(!JSON.stringify(view).includes('GenerationType.IDENTITY'), 'no answer anywhere in the view');
});

test('every level opens the same kind of view: the Task and the full-code typing area, no hint or gaps', () => {
  const { service } = setup();
  const keys = [1, 2, 3, 4].map((level) => {
    const view = service.open('todo-entity');
    assert.equal(view.level, level);
    service.proceed('todo-entity');
    return Object.keys(view).sort().join();
  });
  assert.equal(new Set(keys).size, 1, keys.join(' | '));
  for (const gone of ['hint', 'gaps', 'blanks']) assert.ok(!keys[0].split(',').includes(gone), `the view still has "${gone}"`);
});

test('submit at level 4 returns the answer for the side-by-side view after Check', () => {
  const { service } = setup();
  openAt(service, 'todo-entity', 4);
  const result = service.submit({ id: 'todo-entity', typed: '@Entity\npublic class Todo {\n}' });
  assert.equal(result.level, 4);
  assert.equal(result.clean, false);
  assert.equal(result.answer, ENTITY_ANSWER);
  assert.ok(result.rows.some((r) => r.kind === 'missing' && r.answer === '@Id'));
});

test('submit checks the attempt and returns the answer for the side-by-side view', () => {
  const { service } = setup();
  const clean = service.submit({ id: 'todo-entity', typed: ENTITY_ANSWER.replace(/^ +/gm, '') });
  assert.equal(clean.clean, true);
  assert.equal(clean.wrongLines, 0);
  assert.equal(clean.answer, ENTITY_ANSWER);
  assert.equal(clean.language, 'java');
  const wrong = service.submit({ id: 'todo-entity', typed: ENTITY_ANSWER.replace('@Id\n', '') });
  assert.equal(wrong.clean, false);
  assert.equal(wrong.wrongLines, 1);
  assert.deepEqual(wrong.rows.filter((r) => r.kind !== 'same').map((r) => [r.kind, r.answer]), [['missing', '@Id']]);
  assert.deepEqual(wrong.attempts.map((a) => [a.clean, a.wrongLines]), [[false, 1], [true, 0]], 'newest first');
});

test('submitting never changes the level, however many clean or wrong attempts', () => {
  const { service } = setup();
  service.proceed('todo-entity'); // level 2
  for (let n = 0; n < 10; n++) {
    const result = service.submit({ id: 'todo-entity', typed: ENTITY_ANSWER });
    assert.equal(result.level, 2);
    assert.equal(result.levelName, 'Dim');
  }
  assert.equal(service.open('todo-entity').level, 2, 'ten clean attempts: still level 2');
  for (let n = 0; n < 10; n++) service.submit({ id: 'todo-entity', typed: 'nonsense' });
  assert.equal(service.open('todo-entity').level, 2, 'ten wrong attempts: still level 2');
});

test('opening, the overview and "Next drill" never change a level either', () => {
  const { service } = setup({ random: () => 0.5 });
  service.proceed('todo-repo');
  const before = levels(service);
  for (let n = 0; n < 5; n++) {
    service.open('todo-entity');
    service.open('todo-repo');
    service.overview();
    service.next('todo-entity');
  }
  assert.deepEqual(levels(service), before);
});

test('proceed goes up one level at a time and stops at 4; back goes down and stops at 1', () => {
  const { service } = setup();
  assert.deepEqual(service.proceed('todo-entity'), { id: 'todo-entity', level: 2 });
  service.proceed('todo-entity');
  service.proceed('todo-entity');
  assert.deepEqual(service.proceed('todo-entity'), { id: 'todo-entity', level: 4 }, 'max 4');
  assert.equal(service.open('todo-entity').canProceed, false);
  assert.deepEqual(service.back('todo-entity'), { id: 'todo-entity', level: 3 });
  service.back('todo-entity');
  service.back('todo-entity');
  assert.deepEqual(service.back('todo-entity'), { id: 'todo-entity', level: 1 }, 'min 1');
  assert.equal(service.open('todo-entity').canGoBack, false);
});

test('"Proceed to next level" is allowed right after a wrong attempt', () => {
  const { service } = setup();
  const wrong = service.submit({ id: 'todo-entity', typed: 'wrong' });
  assert.equal(wrong.clean, false);
  assert.equal(wrong.canProceed, true);
  assert.deepEqual(service.proceed('todo-entity'), { id: 'todo-entity', level: 2 });
});

test('levels and attempts survive a restart', () => {
  const { service, restart, file } = setup();
  service.proceed('todo-entity');
  service.submit({ id: 'todo-entity', typed: ENTITY_ANSWER });
  assert.ok(fs.existsSync(file));
  const again = restart();
  assert.equal(again.open('todo-entity').level, 2);
  assert.deepEqual(again.open('todo-entity').attempts, [{ at: '2026-12-17T09:00:00.000Z', level: 2, clean: true, wrongLines: 0 }]);
  assert.equal(again.overview().tracks[0].drills[0].attempts, 1);
});

test('next picks a drill other than the one on screen', () => {
  const { service } = setup({ random: () => 0 });
  assert.deepEqual(service.next('todo-entity'), { id: 'todo-repo' });
  assert.deepEqual(service.next(null), { id: 'todo-entity' });
});

test('resetTrack puts only that track back to level 1 with no history', () => {
  const { service } = setup();
  service.proceed('todo-entity');
  service.submit({ id: 'todo-repo', typed: 'x' });
  service.proceed('other-x');
  const o = service.resetTrack('01-todo-app');
  assert.deepEqual(o.tracks[0].drills.map((d) => [d.level, d.attempts]), [[1, 0], [1, 0]]);
  assert.equal(levels(service)['other-x'], 2, 'the other track keeps its progress');
});

test('unknown drills and tracks give null', () => {
  const { service } = setup();
  assert.equal(service.open('nope'), null);
  assert.equal(service.submit({ id: 'nope', typed: 'x' }), null);
  assert.equal(service.submit(null), null);
  assert.equal(service.proceed('nope'), null);
  assert.equal(service.back('nope'), null);
  assert.equal(service.resetTrack('99-nope'), null);
});

// ---------- Auto-import ----------
// On by default and kept across restarts. With it on, a Java drill's imports are not typed:
// the ghost and Check use the answer without them, and each import line reaches the window
// only through imports(), once the typed code uses its symbol.

const MAIN_ANSWER = `package com.example.todo;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class TodoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodoApplication.class, args);
    }
}`;
const MAIN_CODE = `package com.example.todo;

@SpringBootApplication
public class TodoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodoApplication.class, args);
    }
}`;
const SPRING_APPLICATION = 'import org.springframework.boot.SpringApplication;';
const SPRING_BOOT_APPLICATION = 'import org.springframework.boot.autoconfigure.SpringBootApplication;';
const YAML_ANSWER = 'spring:\n  jpa:\n    show-sql: true';

// setup() plus a drill with imports and a YAML drill in their own track. Drill settings
// live in a real user-state folder, read afresh by each restart.
function setupWithImports() {
  const base = setup({ userData: true });
  base.write('03-boot/01-main.md', drillText({ id: 'boot-main', track: '03-boot', order: 1, answer: MAIN_ANSWER }));
  base.write('03-boot/02-yaml.md', drillText({ id: 'boot-yaml', track: '03-boot', order: 2, answer: YAML_ANSWER }).replace(`${FENCE}java`, `${FENCE}yaml`));
  return base;
}

test('Auto-import is on by default, for every drill and in the view', () => {
  const { service } = setupWithImports();
  assert.equal(service.open('boot-main').autoImport, true);
  assert.equal(service.open('todo-entity').autoImport, true);
});

test('Auto-import on: the ghost is the code without its imports and the blank line after them', () => {
  const { service } = setupWithImports();
  const view = service.open('boot-main');
  assert.equal(view.ghost, MAIN_CODE);
});

test('Auto-import off: the ghost is the whole answer, imports included', () => {
  const { service } = setupWithImports();
  assert.deepEqual(service.setAutoImport(false), { autoImport: false, saved: true });
  const view = service.open('boot-main');
  assert.equal(view.autoImport, false);
  assert.equal(view.ghost, MAIN_ANSWER);
});

test('the view never carries import lines: they come only from imports(), as they are used', () => {
  const { service } = setupWithImports();
  for (let level = 1; level <= 4; level++) {
    const view = service.open('boot-main');
    assert.equal(view.level, level);
    const json = JSON.stringify(view);
    assert.ok(!json.includes('import '), `level ${level}: an import line is in the view`);
    assert.ok(!json.includes('org.springframework'), `level ${level}: an import's package is in the view`);
    service.proceed('boot-main');
  }
});

test('imports() starts empty and adds each import once its symbol is typed as a whole word', () => {
  const { service } = setupWithImports();
  assert.deepEqual(service.imports({ id: 'boot-main', typed: '' }), []);
  assert.deepEqual(service.imports({ id: 'boot-main', typed: 'package com.example.todo;\n\n@SpringBoot' }), []);
  assert.deepEqual(service.imports({ id: 'boot-main', typed: 'package com.example.todo;\n\n@SpringBootApplication' }), [SPRING_BOOT_APPLICATION]);
  assert.deepEqual(service.imports({ id: 'boot-main', typed: '@SpringBootApplication\n        Spring' }), [SPRING_BOOT_APPLICATION], 'a partial prefix adds nothing');
  assert.deepEqual(service.imports({ id: 'boot-main', typed: '@SpringBootApplication\n        SpringApplication.run' }), [SPRING_APPLICATION, SPRING_BOOT_APPLICATION], 'the answer\'s order');
  assert.deepEqual(service.imports({ id: 'boot-main', typed: '@Spring\n        SpringApplication.run' }), [SPRING_APPLICATION], 'deleting a symbol removes its import');
});

test('imports() is empty with Auto-import off, for a drill with no imports, and for YAML', () => {
  const { service } = setupWithImports();
  assert.deepEqual(service.imports({ id: 'todo-entity', typed: '@Entity' }), []);
  assert.deepEqual(service.imports({ id: 'boot-yaml', typed: 'spring:\n  jpa:' }), []);
  service.setAutoImport(false);
  assert.deepEqual(service.imports({ id: 'boot-main', typed: '@SpringBootApplication' }), []);
});

test('imports() gives null for an unknown drill or no argument', () => {
  const { service } = setupWithImports();
  assert.equal(service.imports({ id: 'nope', typed: 'x' }), null);
  assert.equal(service.imports(null), null);
});

test('level 4 (Blind) with Auto-import on: no import leaks before its symbol is typed', () => {
  const { service } = setupWithImports();
  const view = openAt(service, 'boot-main', 4);
  assert.equal(view.ghost, null);
  assert.ok(!/import|SpringApplication|SpringBootApplication|springframework/.test(JSON.stringify(view)), 'nothing about the imports in the view');
  assert.deepEqual(service.imports({ id: 'boot-main', typed: '' }), [], 'empty at the start');
  assert.deepEqual(service.imports({ id: 'boot-main', typed: 'package com.example.todo;\n\npublic class TodoApplication {\n    public static void main(String[] args) {' }), [], 'code that uses no imported symbol gets no import');
  assert.deepEqual(service.imports({ id: 'boot-main', typed: 'package com.example.todo;\n\n@SpringBootApp' }), [], 'not even for a partial symbol');
  assert.deepEqual(service.imports({ id: 'boot-main', typed: 'package com.example.todo;\n\n@SpringBootApplication' }), [SPRING_BOOT_APPLICATION], 'only the typed symbol\'s import');
});

test('submit with Auto-import on checks the code without imports', () => {
  const { service } = setupWithImports();
  const clean = service.submit({ id: 'boot-main', typed: MAIN_CODE });
  assert.equal(clean.clean, true);
  assert.equal(clean.autoImport, true);
  assert.ok(clean.rows.every((r) => !String(r.answer).startsWith('import ')), 'no import rows side by side');
  const typedImports = service.submit({ id: 'boot-main', typed: MAIN_ANSWER });
  assert.equal(typedImports.wrongLines, 2, 'typed imports are extra lines');
});

test('submit with Auto-import off checks the whole answer, imports included', () => {
  const { service } = setupWithImports();
  service.setAutoImport(false);
  assert.equal(service.submit({ id: 'boot-main', typed: MAIN_ANSWER }).clean, true);
  const missing = service.submit({ id: 'boot-main', typed: MAIN_CODE });
  assert.equal(missing.autoImport, false);
  assert.equal(missing.wrongLines, 2);
  assert.deepEqual(missing.rows.filter((r) => r.kind !== 'same').map((r) => r.answer), [SPRING_APPLICATION, SPRING_BOOT_APPLICATION]);
});

test('Auto-import does not change a YAML drill', () => {
  const { service } = setupWithImports();
  assert.equal(service.open('boot-yaml').ghost, YAML_ANSWER);
  assert.equal(service.submit({ id: 'boot-yaml', typed: YAML_ANSWER }).clean, true);
});

test('the Auto-import setting survives a restart, and turning it back on sticks too', () => {
  const { service, restart, userDataDir } = setupWithImports();
  service.setAutoImport(false);
  assert.ok(fs.existsSync(path.join(userDataDir, 'drill-settings.json')));
  assert.equal(restart().open('boot-main').autoImport, false);
  restart().setAutoImport(true);
  const again = restart();
  assert.equal(again.open('boot-main').autoImport, true);
  assert.equal(again.open('boot-main').ghost, MAIN_CODE);
});

test('setAutoImport takes only a real true or false', () => {
  const { service } = setupWithImports();
  assert.deepEqual(service.setAutoImport('no'), { autoImport: true, saved: true }, 'anything but false keeps it on');
  assert.deepEqual(service.setAutoImport(0), { autoImport: true, saved: true });
  assert.deepEqual(service.setAutoImport(false), { autoImport: false, saved: true });
});

test('setAutoImport says when the setting could not be saved', () => {
  const service = createDrillService({
    drills: { catalog: () => ({ tracks: [], problems: [] }) },
    store: { read: () => ({ drills: {} }), write: () => true },
    settings: { read: () => ({}), write: () => false },
  });
  assert.deepEqual(service.setAutoImport(false), { autoImport: false, saved: false });
});
