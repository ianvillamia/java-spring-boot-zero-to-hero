// The four drill levels. Every level is the same screen: the Task and one full-code
// typing area where the whole answer is typed from start to finish. The answer sits
// behind the typing area as grey ghost text, and only its opacity changes:
//
//   L1 Full    0.55  clearly visible
//   L2 Dim     0.28  dimmer
//   L3 Faint   0.12  barely visible
//   L4 Blind   0     hidden: pure memory (the answer is not even sent to the window)
//
// Pure data, shared by the main process and the renderer.

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 4;

export const LEVEL_NAMES = Object.freeze({ 1: 'Full', 2: 'Dim', 3: 'Faint', 4: 'Blind' });

export const GHOST_OPACITY = Object.freeze({ 1: 0.55, 2: 0.28, 3: 0.12, 4: 0 });

// 1 -> "L1 Full"
export const levelLabel = (level) => `L${level} ${LEVEL_NAMES[level]}`;

// Whether the ghost answer is shown at all (and so whether wrong characters are marked live).
export const showsGhost = (level) => GHOST_OPACITY[level] > 0;
