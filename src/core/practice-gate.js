// Practice mode is hard to reach on purpose: the learner types this phrase by hand.
export const READY_PHRASE = 'I am ready';

// Case and extra spaces don't matter; anything else does.
export function isReadyPhrase(text) {
  const squash = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return squash(text) === squash(READY_PHRASE);
}

// Learn is the default. Drill (typing code from memory) needs no phrase; Practice does.
export const MODES = Object.freeze({ LEARN: 'learn', DRILL: 'drill', PRACTICE: 'practice' });
