// "Next drill": lower levels and recent misses come up more often, recent clean
// level-4 attempts less often. The picker never changes a level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drillWeight, pickNext, RECENT } from '../../src/core/drill/picker.js';
import { emptyProgress, levelOf } from '../../src/core/drill/progress.js';

const attempt = (level, clean) => ({ at: 't', level, clean, wrongLines: clean ? 0 : 2 });

// A small seeded random number generator, so the counts are the same on every run.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function countPicks(ids, progress, times = 4000) {
  const random = seeded(42);
  const counts = Object.fromEntries(ids.map((id) => [id, 0]));
  for (let n = 0; n < times; n++) counts[pickNext(ids, progress, { random })]++;
  return counts;
}

test('a lower level weighs more than a higher one', () => {
  const weights = [1, 2, 3, 4].map((level) => drillWeight({ level, attempts: [] }));
  assert.deepEqual([...weights].sort((a, b) => b - a), weights);
  assert.ok(weights[0] > weights[3]);
});

test('a drill nobody has tried weighs the same as level 1', () => {
  assert.equal(drillWeight(undefined), drillWeight({ level: 1, attempts: [] }));
});

test('recent wrong attempts make a drill weigh more', () => {
  const none = drillWeight({ level: 3, attempts: [attempt(3, true)] });
  const one = drillWeight({ level: 3, attempts: [attempt(3, false)] });
  const two = drillWeight({ level: 3, attempts: [attempt(3, false), attempt(3, false)] });
  assert.ok(one > none);
  assert.ok(two > one);
});

test('only the last few attempts count as recent', () => {
  const old = [attempt(3, false), attempt(3, false), ...Array.from({ length: RECENT }, () => attempt(3, true))];
  assert.equal(drillWeight({ level: 3, attempts: old }), drillWeight({ level: 3, attempts: [] }));
});

test('recent clean level-4 attempts make a drill weigh less', () => {
  const fresh = drillWeight({ level: 4, attempts: [] });
  const one = drillWeight({ level: 4, attempts: [attempt(4, true)] });
  const three = drillWeight({ level: 4, attempts: [attempt(4, true), attempt(4, true), attempt(4, true)] });
  assert.ok(one < fresh);
  assert.ok(three < one);
  assert.ok(three > 0, 'a mastered drill can still come up');
});

test('clean attempts at a lower level do not lower the weight', () => {
  assert.equal(drillWeight({ level: 4, attempts: [attempt(2, true)] }), drillWeight({ level: 4, attempts: [] }));
});

test('pickNext follows the weights: low levels and misses often, clean level 4 rarely', () => {
  const progress = {
    drills: {
      low: { level: 1, attempts: [] },
      missed: { level: 3, attempts: [attempt(3, false), attempt(3, false)] },
      steady: { level: 3, attempts: [attempt(3, true)] },
      mastered: { level: 4, attempts: [attempt(4, true), attempt(4, true), attempt(4, true)] },
    },
  };
  const counts = countPicks(['low', 'missed', 'steady', 'mastered'], progress);
  assert.ok(counts.low > counts.steady, JSON.stringify(counts));
  assert.ok(counts.missed > counts.steady, JSON.stringify(counts));
  assert.ok(counts.steady > counts.mastered, JSON.stringify(counts));
  assert.ok(counts.mastered > 0, 'mastered drills still come up now and then');
});

test('pickNext maps the random number onto the weights in order', () => {
  const progress = { drills: { a: { level: 1, attempts: [] }, b: { level: 1, attempts: [] } } };
  assert.equal(pickNext(['a', 'b'], progress, { random: () => 0 }), 'a');
  assert.equal(pickNext(['a', 'b'], progress, { random: () => 0.49 }), 'a');
  assert.equal(pickNext(['a', 'b'], progress, { random: () => 0.51 }), 'b');
  assert.equal(pickNext(['a', 'b'], progress, { random: () => 0.9999 }), 'b');
});

test('pickNext avoids the drill you are on, unless it is the only one', () => {
  const random = seeded(7);
  for (let n = 0; n < 50; n++) assert.notEqual(pickNext(['a', 'b', 'c'], emptyProgress(), { random, avoid: 'b' }), 'b');
  assert.equal(pickNext(['a'], emptyProgress(), { random, avoid: 'a' }), 'a');
});

test('pickNext returns null when there are no drills', () => {
  assert.equal(pickNext([], emptyProgress()), null);
});

test('pickNext does not change any level', () => {
  const progress = { drills: { a: { level: 2, attempts: [attempt(2, false)] } } };
  const before = JSON.stringify(progress);
  for (let n = 0; n < 20; n++) pickNext(['a', 'b'], progress, { random: seeded(n) });
  assert.equal(JSON.stringify(progress), before);
  assert.equal(levelOf(progress, 'a'), 2);
});
