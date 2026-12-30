// Checking a drill attempt. Pure, so the renderer can use liveMarks() and ghostParts() while typing.
//
// The check ignores indentation, trailing spaces and blank lines. Everything else
// counts, including case and the spaces inside a line. Lines are lined up with a
// longest-common-subsequence diff, so one forgotten line is one wrong line, not
// every line after it.

const splitLines = (text) =>
  String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');

// Leading whitespace in columns (a tab counts as 4). Only used to show the code, never compared.
function indentWidth(line) {
  let width = 0;
  for (const ch of line.match(/^\s*/)[0]) width += ch === '\t' ? 4 : 1;
  return width;
}

// Each non-blank line: the trimmed text that is compared, and its indentation for display.
const lineInfo = (text) =>
  splitLines(text)
    .map((raw) => ({ text: raw.trim(), indent: indentWidth(raw) }))
    .filter((line) => line.text);

// The lines that are compared: trimmed, blank ones dropped.
export const normalizeLines = (text) => lineInfo(text).map((line) => line.text);

// The edit script from yours (a) to the answer (b): same / extra (only yours) / missing (only the answer).
function lineOps(a, b) {
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) ops.push({ op: 'same', i: i++, j: j++ });
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) ops.push({ op: 'extra', i: i++ });
    else ops.push({ op: 'missing', j: j++ });
  }
  while (i < n) ops.push({ op: 'extra', i: i++ });
  while (j < m) ops.push({ op: 'missing', j: j++ });
  return ops;
}

// Two lines split into the common start, the differing middle, and the common end.
export function charDiff(yours, answer) {
  const a = String(yours ?? '');
  const b = String(answer ?? '');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const parts = (s) =>
    [
      { text: s.slice(0, start), diff: false },
      { text: s.slice(start, s.length - end), diff: true },
      { text: s.slice(s.length - end), diff: false },
    ].filter((p) => p.text);
  return { yours: parts(a), answer: parts(b) };
}

// Rows for the side-by-side view. Between two matching lines, the leftover lines of
// yours and of the answer are paired up as "changed"; any rest is "extra" or "missing".
// yours and answer are lineInfo() lists; each row also carries the indentation to show.
function buildRows(yours, answer) {
  const rows = [];
  let extra = [];
  let missing = [];
  const side = (line, name) => ({ [name]: line ? line.text : null, [`${name}Indent`]: line ? line.indent : null });
  const flush = () => {
    const paired = Math.min(extra.length, missing.length);
    for (let k = 0; k < paired; k++) {
      const a = yours[extra[k]];
      const b = answer[missing[k]];
      const parts = charDiff(a.text, b.text);
      rows.push({ kind: 'changed', ...side(a, 'yours'), ...side(b, 'answer'), yoursParts: parts.yours, answerParts: parts.answer });
    }
    for (const i of extra.slice(paired)) rows.push({ kind: 'extra', ...side(yours[i], 'yours'), ...side(null, 'answer') });
    for (const j of missing.slice(paired)) rows.push({ kind: 'missing', ...side(null, 'yours'), ...side(answer[j], 'answer') });
    extra = [];
    missing = [];
  };
  const ops = lineOps(
    yours.map((l) => l.text),
    answer.map((l) => l.text)
  );
  for (const step of ops) {
    if (step.op === 'extra') extra.push(step.i);
    else if (step.op === 'missing') missing.push(step.j);
    else {
      flush();
      rows.push({ kind: 'same', ...side(yours[step.i], 'yours'), ...side(answer[step.j], 'answer') });
    }
  }
  flush();
  return rows;
}

// { clean, wrongLines, rows }. Each row that is not "same" is one wrong line.
export function checkAttempt(typed, answer) {
  const rows = buildRows(lineInfo(typed), lineInfo(answer));
  const wrongLines = rows.filter((r) => r.kind !== 'same').length;
  return { clean: wrongLines === 0, wrongLines, rows };
}

// Levels 1 to 3, while typing over the ghost answer: for each typed line, the [start, end)
// ranges of wrong characters, comparing with the same answer line position by position.
// Indentation is never marked; neither are spaces at the end of a line.
export function liveMarks(typed, answer) {
  const answerLines = splitLines(answer);
  let wrong = 0;
  const lines = splitLines(typed).map((line, i) => {
    const indent = line.length - line.trimStart().length;
    const content = line.slice(indent).trimEnd();
    const expected = (answerLines[i] ?? '').trimStart();
    const ranges = [];
    for (let k = 0; k < content.length; k++) {
      if (content[k] === expected[k]) continue;
      wrong++;
      const at = indent + k;
      const last = ranges[ranges.length - 1];
      if (last && last[1] === at) last[1] = at + 1;
      else ranges.push([at, at + 1]);
    }
    return ranges;
  });
  return { lines, wrong };
}

// Levels 1 to 3: the ghost answer behind the typing area, line by line, split into the
// part already typed over (hidden, so typed characters look crisp and never sit on top
// of a ghost character) and the rest (still shown as grey ghost text).
// A line is covered as far as the typed text reaches on screen, or as far as its typed
// content reaches in the answer line, whichever is further; so a different indentation
// never leaves ghost characters next to what is typed. Trailing spaces cover nothing.
export function ghostParts(typed, answer) {
  if (answer === null || answer === undefined) return [];
  const typedLines = splitLines(typed);
  return splitLines(answer).map((line, i) => {
    const mine = (typedLines[i] ?? '').trimEnd();
    const content = mine.trimStart();
    const answerIndent = line.length - line.trimStart().length;
    const reach = content ? Math.max(mine.length, answerIndent + content.length) : 0;
    return { covered: line.slice(0, reach), rest: line.slice(reach) };
  });
}
