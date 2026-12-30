// Drill levels: one typing area at every level; only the ghost answer's opacity changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_LEVEL, MAX_LEVEL, LEVEL_NAMES, GHOST_OPACITY, levelLabel, showsGhost } from '../../src/core/drill/levels.js';

test('there are four levels, 1 to 4', () => {
  assert.equal(MIN_LEVEL, 1);
  assert.equal(MAX_LEVEL, 4);
});

test('the levels are named Full, Dim, Faint and Blind', () => {
  assert.deepEqual(LEVEL_NAMES, { 1: 'Full', 2: 'Dim', 3: 'Faint', 4: 'Blind' });
});

test('the ghost answer is clearly visible at 1, dimmer at 2, barely visible at 3 and invisible at 4', () => {
  assert.deepEqual(GHOST_OPACITY, { 1: 0.55, 2: 0.28, 3: 0.12, 4: 0 });
});

test('the ghost fades with every level up', () => {
  for (let level = MIN_LEVEL; level < MAX_LEVEL; level++) assert.ok(GHOST_OPACITY[level] > GHOST_OPACITY[level + 1], `level ${level} should be brighter than ${level + 1}`);
});

test('levelLabel gives the short label used in the UI', () => {
  assert.deepEqual([1, 2, 3, 4].map(levelLabel), ['L1 Full', 'L2 Dim', 'L3 Faint', 'L4 Blind']);
});

test('only level 4 hides the ghost answer', () => {
  assert.deepEqual([1, 2, 3, 4].map(showsGhost), [true, true, true, false]);
});

test('the level tables cannot be changed at run time', () => {
  assert.ok(Object.isFrozen(LEVEL_NAMES));
  assert.ok(Object.isFrozen(GHOST_OPACITY));
});
