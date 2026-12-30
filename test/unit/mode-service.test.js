// Learn vs Practice: the app starts in Learn, and Practice needs the typed phrase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createModeService } from '../../src/application/mode-service.js';

test('the app starts in learn mode', () => {
  assert.equal(createModeService().current(), 'learn');
});

test('the wrong phrase is refused and nothing changes', () => {
  const changes = [];
  const modes = createModeService({ onChange: (m) => changes.push(m) });
  assert.deepEqual(modes.enterPractice('I am ready!'), { ok: false, mode: 'learn' });
  assert.deepEqual(modes.enterPractice(''), { ok: false, mode: 'learn' });
  assert.equal(modes.current(), 'learn');
  assert.deepEqual(changes, []);
});

test('the right phrase switches to practice and calls onChange once', () => {
  const changes = [];
  const modes = createModeService({ onChange: (m) => changes.push(m) });
  assert.deepEqual(modes.enterPractice(' i AM  ready '), { ok: true, mode: 'practice' });
  assert.deepEqual(modes.enterPractice('I am ready'), { ok: true, mode: 'practice' });
  assert.equal(modes.current(), 'practice');
  assert.deepEqual(changes, ['practice']);
  assert.equal(modes.phrase, 'I am ready');
});

test('enterLearn always works, and only notifies when the mode changes', () => {
  const changes = [];
  const modes = createModeService({ onChange: (m) => changes.push(m) });
  assert.deepEqual(modes.enterLearn(), { ok: true, mode: 'learn' });
  assert.deepEqual(changes, []);
  modes.enterPractice('I am ready');
  assert.deepEqual(modes.enterLearn(), { ok: true, mode: 'learn' });
  assert.deepEqual(changes, ['practice', 'learn']);
});

test('drill mode is a third mode, reached without a phrase', () => {
  const changes = [];
  const modes = createModeService({ onChange: (m) => changes.push(m) });
  assert.deepEqual(modes.enterDrill(), { ok: true, mode: 'drill' });
  assert.equal(modes.current(), 'drill');
  assert.deepEqual(modes.enterDrill(), { ok: true, mode: 'drill' });
  assert.deepEqual(changes, ['drill'], 'onChange only when the mode changes');
});

test('from drill mode, Practice still needs the phrase and Learn is one step', () => {
  const modes = createModeService();
  modes.enterDrill();
  assert.deepEqual(modes.enterPractice('nope'), { ok: false, mode: 'drill' });
  assert.deepEqual(modes.enterLearn(), { ok: true, mode: 'learn' });
  modes.enterDrill();
  assert.deepEqual(modes.enterPractice('I am ready'), { ok: true, mode: 'practice' });
  assert.deepEqual(modes.enterDrill(), { ok: true, mode: 'drill' });
});
