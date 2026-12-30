// The typed phrase that opens Practice mode.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isReadyPhrase, READY_PHRASE, MODES } from '../../src/core/practice-gate.js';

test('"I am ready" passes, ignoring case and extra spaces', () => {
  assert.equal(READY_PHRASE, 'I am ready');
  for (const text of ['I am ready', 'i am ready', 'I AM READY', '  I   am  ready ', '\tI am\nready']) {
    assert.equal(isReadyPhrase(text), true, JSON.stringify(text));
  }
});

test('anything else fails', () => {
  for (const text of ['I am ready!', 'i am', '', '   ', 'I am not ready', 'Iamready', null, undefined]) {
    assert.equal(isReadyPhrase(text), false, JSON.stringify(text));
  }
});

test('there are three modes: learn, drill and practice', () => {
  assert.deepEqual({ ...MODES }, { LEARN: 'learn', DRILL: 'drill', PRACTICE: 'practice' });
});
