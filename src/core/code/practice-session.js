// Code practice session: what the learner typed, hints, reveals and overrides.
// A session is plain data so it can be saved as a draft and restored after a restart.

export function newSession({ level, mode, title, snippets }, now) {
  return {
    kind: 'code',
    level,
    mode: mode || 'level',
    title,
    snippets,
    entries: snippets.map((s) => ({
      typed: s.blanks.map(() => ''),
      hintUsed: s.blanks.map(() => false),
      revealed: false,
      correct: null,
      overridden: s.blanks.map(() => false),
    })),
    index: 0,
    startedAt: now || new Date().toISOString(),
  };
}

export function counts(session) {
  let filled = 0;
  let blanks = 0;
  for (const e of session.entries) {
    blanks += e.typed.length;
    filled += e.typed.filter((t) => String(t).trim()).length;
  }
  return { filled, blanks, revealed: session.entries.filter((e) => e.revealed).length, snippets: session.entries.length };
}

export function type(session, index, blank, value) {
  const e = session.entries[index];
  if (!e || e.revealed) return false;
  e.typed[blank] = String(value ?? '');
  return true;
}

export function useHint(session, index, blank) {
  const e = session.entries[index];
  if (e) e.hintUsed[blank] = true;
}

// result is lib/codecheck checkSnippet(...) output, computed in the main process.
export function reveal(session, index, result) {
  const e = session.entries[index];
  if (!e || !result) return false;
  e.revealed = true;
  e.correct = result.blanks.map((b) => !!b.correct);
  e.overridden = e.overridden.map((o, k) => o && !e.correct[k]);
  return true;
}

export function toggleOverride(session, index, blank) {
  const e = session.entries[index];
  if (!e || !e.revealed || e.correct[blank]) return false;
  e.overridden[blank] = !e.overridden[blank];
  return true;
}

export const countedRight = (b) => !!b.correct || !!b.overridden;

export function buildAttempt(session, now) {
  if (session.entries.some((e) => !e.revealed)) throw new Error('some snippets are not revealed yet');
  return {
    app: 'J-Claude',
    schemaVersion: 1,
    kind: 'code',
    timestamp: now || new Date().toISOString(),
    startedAt: session.startedAt,
    level: session.level,
    mode: session.mode,
    checking: 'local: whitespace normalized, trailing semicolon ignored, compared with the answer and accepted alternatives',
    snippets: session.snippets.map((s, i) => {
      const e = session.entries[i];
      return {
        number: i + 1,
        id: s.id,
        conceptId: s.conceptId,
        level: s.level,
        title: s.title,
        task: s.task,
        source: s.source,
        language: s.language,
        code: s.code,
        blanks: s.blanks.map((b, k) => ({
          number: k + 1,
          typed: e.typed[k],
          answer: b.answer,
          accepted: b.accepted || [],
          correct: !!e.correct[k],
          overridden: !!e.overridden[k] && !e.correct[k],
          hintUsed: !!e.hintUsed[k],
        })),
      };
    }),
  };
}

export function missedIds(attempt) {
  return attempt.snippets.filter((s) => s.blanks.some((b) => !countedRight(b))).map((s) => s.id);
}

export function restore(draft) {
  if (!draft || !Array.isArray(draft.snippets) || !draft.snippets.length) return null;
  if (!Array.isArray(draft.entries) || draft.entries.length !== draft.snippets.length) return null;
  const ok = draft.entries.every((e, i) => e && Array.isArray(e.typed) && e.typed.length === draft.snippets[i].blanks.length);
  if (!ok) return null;
  return { ...draft, index: Math.min(Math.max(0, draft.index || 0), draft.snippets.length - 1) };
}

// Input width in characters: the expected answer plus a little room.
export function inputWidth(answer) {
  return Math.min(44, Math.max(6, String(answer || '').length + 2));
}
