// The Drill typing area, the same at every level: a plain monospace textarea (no
// spellcheck, no autocomplete) where the whole answer is typed, laid over layers that
// scroll with it:
//
//   ghost  the answer as grey ghost text. Its opacity is the level's (L1 0.55, L2 0.28,
//          L3 0.12, L4 0) and it hides under what is already typed. At L4 it is empty:
//          the answer never reaches the window before Check.
//   marks  L1 to L3: the typed text drawn again over the ghost, wrong characters in red.
//          The textarea's own text is transparent then, so every character shows once, crisp.
//
// With Auto-import on, a read-only imports strip sits above the code. It starts empty and
// setImports() fills it as the typed code uses imported symbols, like an IDE adding the
// import: a new line fades in with a brief highlight, an unused one is taken out again.
// The strip is hidden while it has no lines (and never made with Auto-import off).
//
// Tab inserts four spaces and Shift-Tab removes up to four from the start of the line.
// Press Esc first to let Tab move the focus out instead. ⌘↵ submits.
import { h } from '../shared/dom.js';
import { ghostParts, liveMarks } from '../../core/drill/checker.js';

const INDENT = '    ';
const MIN_ROWS = 8;

const lineCount = (text) => String(text).split('\n').length;

// Text with some [start, end) ranges wrapped in an element; built as DOM nodes, never as HTML.
function withRanges(text, ranges, tag, cls) {
  const out = [];
  let from = 0;
  for (const [start, end] of ranges) {
    if (start > from) out.push(document.createTextNode(text.slice(from, start)));
    out.push(h(tag, { class: cls, text: text.slice(start, end) }));
    from = end;
  }
  if (from < text.length) out.push(document.createTextNode(text.slice(from)));
  return out;
}

// "import static a.B.c;" with the keywords tinted. Its text stays exactly the line.
function importLine(line) {
  const [, keyword, gap, isStatic, staticGap, rest] = line.match(/^(import)(\s+)(?:(static)(\s+))?(.*)$/) || [null, '', '', null, '', line];
  return h(
    'div',
    { class: 'import-line' },
    keyword ? h('span', { class: 'kw', text: keyword }) : null,
    gap,
    isStatic ? h('span', { class: 'kw', text: isStatic }) : null,
    isStatic ? staticGap : null,
    rest
  );
}

export function createEditor({
  ghost = null,
  opacity = 0,
  live = false,
  autoImport = false,
  placeholder = 'Type the whole answer here…',
  onChange = () => {},
  onSubmit = () => {},
}) {
  const textarea = h('textarea', {
    class: 'drill-input',
    wrap: 'off',
    spellcheck: 'false',
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    'aria-label': 'Type the whole answer here',
    placeholder: ghost === null ? placeholder : null,
  });

  const ghostInner = h('div', { class: 'drill-layer-inner' });
  const marksInner = live ? h('div', { class: 'drill-layer-inner' }) : null;
  const importsBox = autoImport
    ? h('div', { class: 'drill-imports', hidden: true, 'aria-label': 'Imports added automatically', 'aria-live': 'polite', title: 'Added automatically as you type the code that uses them' })
    : null;
  const root = h(
    'div',
    { class: `drill-editor${live ? ' live' : ''}` },
    importsBox,
    h(
      'div',
      { class: 'drill-code' },
      h('div', { class: 'drill-layer drill-ghost', 'aria-hidden': 'true' }, ghostInner),
      marksInner ? h('div', { class: 'drill-layer drill-marks', 'aria-hidden': 'true' }, marksInner) : null,
      textarea
    )
  );
  root.style.setProperty('--ghost-opacity', String(opacity));

  let tabEscapes = false;
  const importNodes = new Map(); // import line -> its element in the strip

  // Shows exactly these import lines, in this order. Lines already shown keep their element
  // (so a fade-in is not restarted by the next keystroke); new ones fade in.
  function setImports(lines) {
    if (!importsBox) return;
    const wanted = new Set(lines);
    for (const [line, el] of importNodes) {
      if (wanted.has(line)) continue;
      el.remove();
      importNodes.delete(line);
    }
    lines.forEach((line, i) => {
      let el = importNodes.get(line);
      if (!el) {
        el = importLine(line);
        el.classList.add('fresh');
        el.addEventListener('animationend', () => el.classList.remove('fresh'), { once: true });
        importNodes.set(line, el);
      }
      if (importsBox.children[i] !== el) importsBox.insertBefore(el, importsBox.children[i] || null);
    });
    importsBox.hidden = lines.length === 0;
    root.classList.toggle('has-imports', lines.length > 0);
  }

  function fit() {
    textarea.rows = Math.max(MIN_ROWS, lineCount(textarea.value) + 1, ghost === null ? 0 : lineCount(ghost) + 1);
  }

  function syncScroll() {
    const shift = `translate(${-textarea.scrollLeft}px, ${-textarea.scrollTop}px)`;
    ghostInner.style.transform = shift;
    if (marksInner) marksInner.style.transform = shift;
  }

  // The ghost answer, hidden where it is already typed over. Its text stays the whole answer.
  function renderGhost() {
    if (ghost === null) return;
    ghostInner.textContent = '';
    ghostParts(textarea.value, ghost).forEach(({ covered, rest }, i) => {
      if (i) ghostInner.append('\n');
      if (covered) ghostInner.append(h('span', { class: 'covered', text: covered }));
      if (rest) ghostInner.append(rest);
    });
  }

  function renderMarks() {
    if (!marksInner) return 0;
    const { lines, wrong } = liveMarks(textarea.value, ghost);
    marksInner.textContent = '';
    textarea.value.split('\n').forEach((line, i) => {
      if (i) marksInner.append('\n');
      marksInner.append(...withRanges(line, lines[i] || [], 'mark', 'wrong-char'));
    });
    return wrong;
  }

  function changed() {
    fit();
    renderGhost();
    const wrong = renderMarks();
    syncScroll();
    onChange({ text: textarea.value, wrong });
  }

  // execCommand keeps the textarea's own undo history (⌘Z) working.
  function insert(text) {
    if (!document.execCommand('insertText', false, text)) textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end');
  }

  function outdent() {
    const { value, selectionStart } = textarea;
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const spaces = value.slice(lineStart).match(/^ {1,4}/);
    if (!spaces) return;
    textarea.setSelectionRange(lineStart, lineStart + spaces[0].length);
    insert('');
  }

  textarea.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
      return;
    }
    if (event.key === 'Escape') {
      tabEscapes = true;
      return;
    }
    if (event.key === 'Tab' && !tabEscapes && !textarea.readOnly && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (event.shiftKey) outdent();
      else insert(INDENT);
      return;
    }
    tabEscapes = false;
  });
  textarea.addEventListener('input', changed);
  textarea.addEventListener('scroll', syncScroll);

  fit();
  renderGhost();
  renderMarks();

  return {
    root,
    textarea,
    value: () => textarea.value,
    focus: () => textarea.focus(),
    setReadOnly(readOnly) {
      textarea.readOnly = readOnly;
      root.classList.toggle('locked', readOnly);
    },
    clear() {
      textarea.value = '';
      changed();
    },
    // Puts text in the typing area as if it was typed (used to keep it when Auto-import is switched).
    setValue(text) {
      textarea.value = String(text ?? '');
      changed();
    },
    setImports: (lines) => setImports(Array.isArray(lines) ? lines : []),
    imports: () => [...importNodes.keys()],
  };
}
