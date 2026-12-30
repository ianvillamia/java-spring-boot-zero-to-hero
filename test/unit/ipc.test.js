// The IPC map, with a fake ipcMain: Drill channels answer only in Drill mode,
// like Practice channels answer only in Practice mode.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerIpc } from '../../src/main/ipc.js';
import { createModeService } from '../../src/application/mode-service.js';

function fakeIpc() {
  const handlers = new Map();
  return {
    handle: (channel, fn) => handlers.set(channel, fn),
    call: (channel, arg) => handlers.get(channel)({}, arg),
    has: (channel) => handlers.has(channel),
  };
}

function setup() {
  const ipc = fakeIpc();
  const mode = createModeService();
  const calls = [];
  const drills = {
    overview: () => (calls.push('overview'), { tracks: [] }),
    open: (id) => (calls.push(['open', id]), { id }),
    imports: (arg) => (calls.push(['imports', arg]), ['import a.B;']),
    setAutoImport: (on) => (calls.push(['auto-import', on]), { autoImport: on, saved: true }),
    submit: (arg) => (calls.push(['submit', arg]), { clean: true }),
    proceed: (id) => (calls.push(['proceed', id]), { id, level: 2 }),
    back: (id) => (calls.push(['back', id]), { id, level: 1 }),
    next: (id) => (calls.push(['next', id]), { id: 'b' }),
    resetTrack: (id) => (calls.push(['reset', id]), { tracks: [] }),
  };
  const identification = {
    overview: () => (calls.push('ident-overview'), { parts: [] }),
    start: (arg) => (calls.push(['ident-start', arg]), { questions: [] }),
    check: (arg) => (calls.push(['ident-check', arg]), { correct: true }),
    hint: (id) => (calls.push(['ident-hint', id]), { pattern: '@B___', length: 5 }),
    save: (arg) => (calls.push(['ident-save', arg]), { file: 'f' }),
  };
  const partQuizzes = {
    intro: (id) => (calls.push(['quiz-intro', id]), { partId: id }),
    start: (arg) => (calls.push(['quiz-start', arg]), { questions: [] }),
    answerKey: (id) => (calls.push(['quiz-answer-key', id]), { partId: id, questions: [] }),
    submit: (arg) => (calls.push(['quiz-submit', arg]), { cards: [] }),
    save: (arg) => (calls.push(['quiz-save', arg]), { saved: true }),
  };
  registerIpc(ipc, { mode, drills, identification, partQuizzes });
  return { ipc, mode, calls };
}

const DRILL_CHANNELS = ['drill:overview', 'drill:open', 'drill:imports', 'drill:set-auto-import', 'drill:submit', 'drill:proceed', 'drill:back', 'drill:next', 'drill:reset-track'];

test('every drill channel is registered, plus mode:enter-drill', () => {
  const { ipc } = setup();
  for (const channel of [...DRILL_CHANNELS, 'mode:enter-drill']) assert.ok(ipc.has(channel), channel);
});

test('drill channels answer null outside Drill mode and never reach the service', async () => {
  const { ipc, mode, calls } = setup();
  for (const channel of DRILL_CHANNELS) assert.equal(await ipc.call(channel, 'x'), null, `${channel} in learn`);
  mode.enterPractice('I am ready');
  for (const channel of DRILL_CHANNELS) assert.equal(await ipc.call(channel, 'x'), null, `${channel} in practice`);
  assert.deepEqual(calls, []);
});

test('in Drill mode the channels reach the drill service', async () => {
  const { ipc, calls } = setup();
  assert.deepEqual(await ipc.call('mode:enter-drill'), { ok: true, mode: 'drill' });
  assert.deepEqual(await ipc.call('drill:open', 'todo-01'), { id: 'todo-01' });
  assert.deepEqual(await ipc.call('drill:submit', { id: 'todo-01', typed: 'x' }), { clean: true });
  assert.deepEqual(await ipc.call('drill:proceed', 'todo-01'), { id: 'todo-01', level: 2 });
  assert.deepEqual(await ipc.call('drill:back', 'todo-01'), { id: 'todo-01', level: 1 });
  assert.deepEqual(await ipc.call('drill:next', 'todo-01'), { id: 'b' });
  assert.deepEqual(await ipc.call('drill:reset-track', '01-todo-app'), { tracks: [] });
  assert.equal(calls.length, 6);
});

test('in Drill mode the Auto-import channels reach the drill service', async () => {
  const { ipc, calls } = setup();
  await ipc.call('mode:enter-drill');
  assert.deepEqual(await ipc.call('drill:imports', { id: 'todo-01', typed: 'B' }), ['import a.B;']);
  assert.deepEqual(await ipc.call('drill:set-auto-import', false), { autoImport: false, saved: true });
  assert.deepEqual(calls, [
    ['imports', { id: 'todo-01', typed: 'B' }],
    ['auto-import', false],
  ]);
});

test('practice channels still refuse in Drill mode', async () => {
  const { ipc } = setup();
  await ipc.call('mode:enter-drill');
  assert.equal(await ipc.call('practice:init'), null);
  assert.equal(await ipc.call('history:list'), null);
});

const IDENT_CHANNELS = ['ident:overview', 'ident:start', 'ident:check', 'ident:hint', 'ident:save'];

test('identification channels answer null outside Practice mode and never reach the service', async () => {
  const { ipc, mode, calls } = setup();
  for (const channel of IDENT_CHANNELS) assert.ok(ipc.has(channel), channel);
  for (const channel of IDENT_CHANNELS) assert.equal(await ipc.call(channel, 'x'), null, `${channel} in learn`);
  mode.enterDrill();
  for (const channel of IDENT_CHANNELS) assert.equal(await ipc.call(channel, 'x'), null, `${channel} in drill`);
  assert.deepEqual(calls, []);
});

test('in Practice mode the identification channels reach the service', async () => {
  const { ipc, mode, calls } = setup();
  mode.enterPractice('I am ready');
  assert.deepEqual(await ipc.call('ident:overview'), { parts: [] });
  assert.deepEqual(await ipc.call('ident:start', { parts: 'all', version: 'mix', size: 10 }), { questions: [] });
  assert.deepEqual(await ipc.call('ident:check', { id: 'bean', typed: 'bean', revealed: false }), { correct: true });
  assert.deepEqual(await ipc.call('ident:hint', 'bean'), { pattern: '@B___', length: 5 });
  assert.deepEqual(await ipc.call('ident:save', { kind: 'identification' }), { file: 'f' });
  assert.deepEqual(calls, [
    'ident-overview',
    ['ident-start', { parts: 'all', version: 'mix', size: 10 }],
    ['ident-check', { id: 'bean', typed: 'bean', revealed: false }],
    ['ident-hint', 'bean'],
    ['ident-save', { kind: 'identification' }],
  ]);
});

const QUIZ_CHANNELS = ['learn:quiz-intro', 'learn:quiz-start', 'learn:quiz-answer-key', 'learn:quiz-submit', 'learn:quiz-save'];

test('the Part Quiz channels answer in Learn mode and reach the part-quiz service', async () => {
  const { ipc, calls } = setup();
  for (const channel of QUIZ_CHANNELS) assert.ok(ipc.has(channel), channel);
  assert.deepEqual(await ipc.call('learn:quiz-intro', '02-spring-core'), { partId: '02-spring-core' });
  assert.deepEqual(await ipc.call('learn:quiz-start', { partId: '02-spring-core', only: ['bean'] }), { questions: [] });
  assert.deepEqual(await ipc.call('learn:quiz-answer-key', '02-spring-core'), { partId: '02-spring-core', questions: [] });
  assert.deepEqual(await ipc.call('learn:quiz-submit', { partId: '02-spring-core', answers: [] }), { cards: [] });
  assert.deepEqual(await ipc.call('learn:quiz-save', { partId: '02-spring-core', runId: 'r1', entries: [] }), { saved: true });
  assert.deepEqual(calls, [
    ['quiz-intro', '02-spring-core'],
    ['quiz-start', { partId: '02-spring-core', only: ['bean'] }],
    ['quiz-answer-key', '02-spring-core'],
    ['quiz-submit', { partId: '02-spring-core', answers: [] }],
    ['quiz-save', { partId: '02-spring-core', runId: 'r1', entries: [] }],
  ]);
});
