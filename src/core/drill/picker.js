// "Next drill": a simple spaced repetition. Each drill gets a weight, and one is
// drawn at random in proportion to the weights. Pure; the random source is passed in.
//
//   base weight by level      1 → 8, 2 → 6, 3 → 4, 4 → 2
//   each recent wrong try     + 4
//   each recent clean try at level 4   halves the weight
//
// "Recent" is the last RECENT attempts of that drill. The picker only reads
// progress: it never changes a level.

export const RECENT = 3;
const LEVEL_WEIGHT = { 1: 8, 2: 6, 3: 4, 4: 2 };
const WRONG_BONUS = 4;

export function drillWeight(entry) {
  const level = entry && LEVEL_WEIGHT[entry.level] ? entry.level : 1;
  const recent = ((entry && entry.attempts) || []).slice(-RECENT);
  const wrong = recent.filter((a) => !a.clean).length;
  const cleanAtTop = recent.filter((a) => a.clean && a.level === 4).length;
  return (LEVEL_WEIGHT[level] + wrong * WRONG_BONUS) / 2 ** cleanAtTop;
}

// One drill id from ids, or null. `avoid` (the drill on screen) is skipped when there is another choice.
export function pickNext(ids, progress, { random = Math.random, avoid = null } = {}) {
  const candidates = ids.length > 1 ? ids.filter((id) => id !== avoid) : [...ids];
  if (!candidates.length) return null;
  const drills = (progress && progress.drills) || {};
  const weights = candidates.map((id) => drillWeight(drills[id]));
  let left = random() * weights.reduce((sum, w) => sum + w, 0);
  for (let k = 0; k < candidates.length; k++) {
    left -= weights[k];
    if (left < 0) return candidates[k];
  }
  return candidates[candidates.length - 1];
}
