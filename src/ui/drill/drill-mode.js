// Drill mode: type Spring Boot code until you can write it from memory.
// The sidebar lists tracks and drills (from drills/) with each drill's level.
// Every level shows the same drill page: the Task and one full-code typing area with the
// answer behind it as grey ghost text. Only the ghost's opacity changes by level
// (L1 Full · L2 Dim · L3 Faint · L4 Blind, see core/drill/levels.js).
// After "Check", your code and the answer are shown side by side.
//
// Auto-import (a switch on the drill page, on by default, kept across restarts): Java
// imports are not typed. The ghost and Check leave them out, and as the typed code uses an
// imported symbol, main hands back that import line and it pops into a read-only strip at
// the top of the editor (gone again when the symbol is deleted). It starts empty at every
// level, so L4 gives nothing away. Off: imports are typed like any other line.
//
// Levels move ONLY with the buttons "Proceed to next level" and "Back a level".
import { h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { formatDate, prefs } from '../shared/format.js';
import { confirmModal } from '../shared/modal.js';
import { nav, pageShell, setNavRenderer, setSidebarFoot, setSidebarHead, setTitle, show } from '../shared/shell.js';
import { createEditor } from './editor.js';
import { GHOST_OPACITY, LEVEL_NAMES, levelLabel } from '../../core/drill/levels.js';

const api = window.api.drill;
const LEVELS = [1, 2, 3, 4];
const LEVEL_HELP = {
  1: 'Type the whole answer over the ghost. Wrong characters turn red.',
  2: 'The ghost is dimmer. Type the whole answer; wrong characters turn red.',
  3: 'The ghost is barely visible. Type the whole answer; wrong characters turn red.',
  4: 'No ghost: type the whole answer from memory. Check shows it side by side.',
};
const ghostText = (level) => (GHOST_OPACITY[level] ? `ghost answer at ${Math.round(GHOST_OPACITY[level] * 100)}% opacity` : 'ghost answer hidden');

const state = {
  overview: null, // { tracks, problems, total }
  view: 'home', // home | drill
  drill: null, // the open drill (api.open)
  result: null, // the last check of the open drill (api.submit)
  expanded: new Set(JSON.parse(prefs.get('drill:expanded') || '["01-todo-app"]')),
};

let active = false;
let editor = null;

export async function startDrill() {
  active = true;
  setNavRenderer(renderNav);
  setSidebarHead('Java Spring Boot: Zero to Hero · Drill');
  const overview = await api.overview();
  if (!overview || !active) return false; // main refused: not in Drill mode
  state.overview = overview;
  const last = prefs.get('drill:last');
  if (last && drillSummary(last)) await openDrill(last);
  else viewHome();
  return true;
}

export function stopDrill() {
  active = false;
  editor = null;
}

// ---------- helpers ----------

const allSummaries = () => state.overview.tracks.flatMap((t) => t.drills);
const drillSummary = (id) => allSummaries().find((d) => d.id === id) || null;
const trackName = (t) => `${t.code} · ${t.title}`;
const levelBadge = (level) => h('span', { class: `level-badge l${level}`, title: `${levelLabel(level)} · ${ghostText(level)}`, text: `L${level}` });

async function refreshOverview() {
  const overview = await api.overview();
  if (overview) state.overview = overview;
}

function attemptText(a) {
  return `L${a.level} · ${a.clean ? 'clean' : `${a.wrongLines} line${a.wrongLines === 1 ? '' : 's'} wrong`}`;
}

// ---------- sidebar ----------

function toggleTrack(id) {
  if (state.expanded.has(id)) state.expanded.delete(id);
  else state.expanded.add(id);
  prefs.set('drill:expanded', JSON.stringify([...state.expanded]));
  renderNav();
}

function navButton({ label, icon, active: isActive, onClick, extraClass }) {
  return h(
    'button',
    { class: `row${isActive ? ' active' : ''}${extraClass ? ' ' + extraClass : ''}`, onclick: onClick, title: label },
    h('span', { class: 'nav-icon' }, svg(icon)),
    h('span', { class: 'label', text: label })
  );
}

function renderNav() {
  if (!state.overview) return;
  nav.textContent = '';
  nav.append(
    navButton({ label: 'Overview', icon: ICONS.levels, active: state.view === 'home', onClick: viewHome }),
    navButton({ label: 'Next drill', icon: ICONS.next, onClick: nextDrill, extraClass: 'next-drill-row' })
  );
  nav.append(h('div', { class: 'nav-label', text: 'Tracks' }));
  const currentTrack = state.view === 'drill' && state.drill ? state.drill.track.id : null;
  for (const track of state.overview.tracks) {
    const open = state.expanded.has(track.id) || track.id === currentTrack;
    nav.append(
      h(
        'button',
        { class: `row part-row${open ? ' open' : ''}`, onclick: () => toggleTrack(track.id), 'aria-expanded': String(open) },
        h('span', { class: 'chevron', 'aria-hidden': 'true' }, svg('<path d="M8 5l5 5-5 5"/>', 12)),
        h('span', { class: 'label', text: trackName(track) }),
        h('span', { class: 'count', title: `${track.levels[4]} of ${track.drills.length} drills at level 4`, text: `${track.levels[4]}/${track.drills.length}` })
      )
    );
    if (!open) continue;
    nav.append(
      h(
        'div',
        { class: 'part-lessons' },
        track.drills.map((d) =>
          h(
            'button',
            { class: `row lesson-row drill-row${state.view === 'drill' && state.drill && state.drill.id === d.id ? ' active' : ''}`, onclick: () => openDrill(d.id), title: d.title },
            h('span', { class: 'lesson-num', text: String(d.order) }),
            h('span', { class: 'label', text: d.title }),
            levelBadge(d.level)
          )
        )
      )
    );
  }
  setSidebarFoot(
    h('button', { class: 'secondary-button small-button back-to-learn', onclick: () => window.api.mode.enterLearn(), title: 'Back to Learn (⇧⌘L)' }, svg(ICONS.learn, 14), 'Back to Learn'),
    h('div', { class: 'drill-foot-note', text: 'Levels change only when you press the level buttons.' })
  );
}

// ---------- overview ----------

function levelBar(levels, total) {
  return h(
    'div',
    { class: 'level-bar', title: LEVELS.map((l) => `${levelLabel(l)}: ${levels[l]}`).join(' · ') },
    LEVELS.map((l) => (levels[l] ? h('span', { class: `l${l}`, style: `width:${(levels[l] / total) * 100}%` }) : null))
  );
}

async function resetTrack(track) {
  const ok = await confirmModal({
    title: `Reset “${trackName(track)}”?`,
    body: `All ${track.drills.length} drills go back to level 1 and their attempt history is deleted. Other tracks are not affected.`,
    confirm: 'Reset progress',
    danger: true,
  });
  if (!ok) return;
  const overview = await api.resetTrack(track.id);
  if (overview) state.overview = overview;
  if (state.drill && state.drill.track.id === track.id) state.drill = null;
  viewHome();
}

function viewHome() {
  if (!active) return;
  state.view = 'home';
  state.result = null;
  editor = null;
  setTitle('Drill');
  const { tracks, problems, total } = state.overview;

  const cards = tracks.map((track) =>
    h(
      'div',
      { class: 'card drill-track-card' },
      h('div', { class: 'level-top' }, h('h2', { text: trackName(track) }), h('span', { class: 'track-count', text: `${track.drills.length} drills` })),
      levelBar(track.levels, track.drills.length),
      h('div', { class: 'chips' }, LEVELS.map((l) => h('span', { class: 'chip', title: ghostText(l), text: `${levelLabel(l)}: ${track.levels[l]}` }))),
      h(
        'div',
        { class: 'button-row' },
        h('button', { class: 'secondary-button small-button reset-track', onclick: () => resetTrack(track), text: 'Reset progress' }),
        h('button', { class: 'primary-button', onclick: () => openDrill(track.drills[0].id), text: `Start at drill ${track.drills[0].order}` })
      )
    )
  );

  const problemNote = problems.length
    ? h(
        'div',
        { class: 'note drill-problems' },
        h('strong', { text: `${problems.length} drill file${problems.length === 1 ? ' was' : 's were'} skipped:` }),
        h(
          'ul',
          {},
          problems.map((p) => h('li', {}, h('code', { text: p.path }), ' ', p.problems.join('; ')))
        )
      )
    : null;

  show(
    pageShell(
      { crumbs: 'Drill', wide: true },
      h(
        'div',
        { class: 'page-head' },
        h('h1', { text: 'Drill' }),
        h('p', {
          class: 'lead',
          text: 'Type real Spring Boot code until you can write it from memory. Every level is the same: the Task and one typing area where you type the whole answer, with the answer behind it as grey ghost text. Only the ghost fades: L1 Full · L2 Dim · L3 Faint · L4 Blind (hidden). You choose when to move a level up or down.',
        })
      ),
      total
        ? h('div', { class: 'button-row drill-home-actions' }, h('button', { class: 'primary-button', onclick: nextDrill, text: 'Next drill →' }))
        : h('div', { class: 'card empty-state' }, h('h2', { text: 'No drills yet' }), h('p', { text: 'Add a track folder with drill files to drills/ in the project folder.' })),
      h('div', { class: 'level-grid drill-track-grid' }, cards),
      problemNote,
      h(
        'div',
        { class: 'note' },
        '“Next drill” picks drills at a lower level, or with recent wrong tries, more often, and drills you typed clean at L4 Blind less often. Drills are read from the drills/ folder each time, so a new file is a new drill. With Auto-import on (the switch on a drill), Java imports are added for you as you type, like in an IDE.'
      )
    )
  );
}

// ---------- one drill ----------

async function nextDrill() {
  const pick = await api.next(state.view === 'drill' && state.drill ? state.drill.id : null);
  if (pick) await openDrill(pick.id);
}

// typed: text to put back in the typing area (when Auto-import is switched mid-drill).
async function openDrill(id, { typed = '' } = {}) {
  const drill = await api.open(id);
  if (!drill || !active) return;
  state.view = 'drill';
  state.drill = drill;
  state.result = null;
  prefs.set('drill:last', id);
  viewDrill();
  if (typed && editor) editor.setValue(typed);
}

// ---------- Auto-import ----------

let importsAsked = 0; // only the newest answer is shown when several are on their way

// Asks main which of the drill's imports the typed code uses so far and shows them.
async function refreshImports(d, ed, text) {
  const asked = ++importsAsked;
  const lines = text.trim() ? await api.imports(d.id, text) : [];
  if (asked !== importsAsked || !active || editor !== ed || state.drill !== d) return;
  ed.setImports(lines || []);
}

let switching = false;

// The switch: saves the setting, then opens the drill again (its ghost and check change),
// keeping what was typed unless it was already checked.
async function setAutoImport(on) {
  const d = state.drill;
  if (!d || switching) return;
  switching = true;
  try {
    const typed = editor && !state.result ? editor.value() : '';
    const saved = await api.setAutoImport(on);
    if (!active || state.drill !== d) return;
    if (!saved || !saved.saved) await confirmModal({ title: 'Could not save Auto-import', body: 'The drill settings file could not be saved. Auto-import is unchanged.', confirm: 'OK', cancel: 'Close' });
    await openDrill(d.id, { typed });
  } finally {
    switching = false;
  }
}

function autoImportSwitch(d) {
  return h(
    'label',
    {
      class: 'drill-switch',
      title: d.autoImport
        ? 'On: Java imports are added for you as you type the code that uses them, like an IDE. Switch off to type them yourself.'
        : 'Off: imports are typed like any other line. Switch on to have them added for you as you type.',
    },
    h('input', { type: 'checkbox', role: 'switch', class: 'auto-import-toggle', checked: d.autoImport, onchange: (event) => setAutoImport(event.target.checked) }),
    h('span', { class: 'switch-track', 'aria-hidden': 'true' }),
    h('span', { text: 'Auto-import' })
  );
}

function levelSteps(level) {
  return h(
    'div',
    { class: 'level-steps', 'aria-label': `Level ${level} of 4: ${levelLabel(level)}` },
    LEVELS.map((l) =>
      h('span', { class: `step${l === level ? ' current' : ''}${l < level ? ' done' : ''}`, title: `${levelLabel(l)} · ${ghostText(l)}` }, h('strong', { text: `L${l}` }), ` ${LEVEL_NAMES[l]}`)
    )
  );
}

function viewDrill() {
  const d = state.drill;
  setTitle(`${d.title} · Drill`);

  const status = h('span', { class: 'drill-status', text: LEVEL_HELP[d.level] });
  const checkButton = h('button', { class: 'primary-button drill-check', onclick: submit, title: 'Check (⌘↵)', text: 'Check' });
  // The same typing area at every level; only the ghost's opacity differs. At L4 there is
  // no ghost text and nothing is marked while typing, so nothing gives the answer away.
  const ed = createEditor({
    ghost: d.ghost,
    opacity: d.ghostOpacity,
    live: d.live,
    autoImport: d.autoImport,
    placeholder: 'Type the whole answer from memory…',
    onSubmit: () => {
      if (!state.result) submit();
    },
    onChange: ({ text, wrong }) => {
      if (d.autoImport) refreshImports(d, ed, text);
      if (!d.live) return;
      status.textContent = !text.trim() ? LEVEL_HELP[d.level] : wrong ? `${wrong} wrong character${wrong === 1 ? '' : 's'} so far` : 'No mistakes so far';
      status.classList.toggle('has-wrong', Boolean(wrong));
    },
  });
  editor = ed;

  const resultBox = h('div', { class: 'drill-result' });
  const neighbours = trackNeighbours(d);

  show(
    pageShell(
      { crumbs: `Drill  /  ${d.track.code} · ${d.track.title}`, wide: true },
      h(
        'div',
        { class: 'quiz-meta' },
        h('span', { class: 'counter', text: `Drill ${d.number} of ${d.count}` }),
        h('span', { class: 'drill-meta-end' }, h('span', { text: `${d.levelLabel} · ${ghostText(d.level)}` }), autoImportSwitch(d))
      ),
      levelSteps(d.level),
      h('h2', { class: 'question-text', text: d.title }),
      h('p', { class: 'drill-task', text: d.task }),
      editor.root,
      h('div', { class: 'answer-foot drill-foot' }, status, h('span', { text: `Indentation, trailing spaces and blank lines don’t count${d.autoImport ? ' · imports are added for you' : ''} · ⌘↵ to check` }), checkButton),
      resultBox,
      d.attempts.length ? attemptList(d.attempts) : null,
      h(
        'footer',
        { class: 'pager' },
        neighbours.prev
          ? h('button', { class: 'prev', onclick: () => openDrill(neighbours.prev.id) }, h('span', { class: 'hint', text: '← Previous in track' }), h('span', { class: 'title', text: neighbours.prev.title }))
          : h('div', { class: 'spacer' }),
        neighbours.next
          ? h('button', { class: 'next', onclick: () => openDrill(neighbours.next.id) }, h('span', { class: 'hint', text: 'Next in track →' }), h('span', { class: 'title', text: neighbours.next.title }))
          : h('div', { class: 'spacer' })
      )
    )
  );
  editor.focus();
}

function trackNeighbours(d) {
  const track = state.overview.tracks.find((t) => t.id === d.track.id);
  if (!track) return { prev: null, next: null };
  const at = track.drills.findIndex((x) => x.id === d.id);
  return { prev: track.drills[at - 1] || null, next: track.drills[at + 1] || null };
}

function attemptList(attempts) {
  return h(
    'div',
    { class: 'drill-attempts' },
    h('div', { class: 'section-title', text: 'Recent attempts' }),
    h(
      'div',
      { class: 'chips' },
      attempts.map((a) => h('span', { class: `pill ${a.clean ? 'correct' : 'wrong'}`, title: formatDate(a.at), text: attemptText(a) }))
    )
  );
}

let submitting = false; // a second ⌘↵ or click while the first check is on its way is ignored

async function submit() {
  if (!editor || state.result || submitting) return;
  const d = state.drill;
  submitting = true;
  let result;
  try {
    result = await api.submit(d.id, editor.value());
  } finally {
    submitting = false;
  }
  if (!result || !active || state.drill !== d) return;
  state.result = result;
  d.attempts = result.attempts;
  editor.setReadOnly(true);
  document.querySelector('.drill-check').disabled = true;
  renderResult(result);
  await refreshOverview();
  renderNav();
}

function diffCell(side, row) {
  const text = side === 'yours' ? row.yours : row.answer;
  if (text === null) return h('div', { class: `cell ${side} empty`, 'aria-hidden': 'true' });
  const parts = side === 'yours' ? row.yoursParts : row.answerParts;
  const indent = Math.min(24, (side === 'yours' ? row.yoursIndent : row.answerIndent) || 0);
  const sign = row.kind === 'same' ? ' ' : side === 'yours' ? '−' : '+';
  // Indentation is shown (as padding, so a wrapped line hangs under its start) but never counted.
  return h(
    'div',
    { class: `cell ${side} ${row.kind}` },
    h('span', { class: 'sign', 'aria-hidden': 'true', text: sign }),
    h('span', { class: 'code', style: `padding-left:${indent}ch` }, parts ? parts.map((p) => (p.diff ? h('span', { class: 'diff', text: p.text }) : p.text)) : text)
  );
}

function renderResult(result) {
  const box = document.querySelector('.drill-result');
  if (!box) return;
  const d = state.drill;
  const lines = result.rows.filter((r) => r.answer !== null).length;
  const verdict = result.clean
    ? h('div', { class: 'drill-verdict clean' }, h('span', { class: 'pill correct', text: 'Clean' }), h('span', { text: `Every line matches the answer (${lines} lines) at level ${result.level}.` }))
    : h(
        'div',
        { class: 'drill-verdict wrong' },
        h('span', { class: 'pill wrong', text: `${result.wrongLines} line${result.wrongLines === 1 ? '' : 's'} wrong` }),
        h('span', { text: `Not clean yet. The answer has ${lines} lines; the differences are marked below.` })
      );

  const grid = h(
    'div',
    { class: 'drill-diff', role: 'table', 'aria-label': 'Your code and the answer, side by side' },
    h('div', { class: 'head' }, 'Your code'),
    h('div', { class: 'head' }, 'Answer'),
    result.rows.flatMap((row) => [diffCell('yours', row), diffCell('answer', row)])
  );

  const tryAgain = h('button', { class: 'secondary-button', onclick: tryAgainSameLevel, text: 'Try again' });
  const backLevel = h('button', {
    class: 'secondary-button',
    onclick: () => changeLevel('back'),
    disabled: !result.canGoBack,
    title: result.canGoBack ? `Go to ${levelLabel(result.level - 1)}` : 'Already at L1, the first level',
    text: 'Back a level',
  });
  const proceed = h('button', {
    class: 'primary-button',
    onclick: () => changeLevel('proceed'),
    disabled: !result.canProceed,
    title: result.canProceed ? `Go to ${levelLabel(result.level + 1)}` : 'Already at L4, the top level',
    text: 'Proceed to next level',
  });

  box.textContent = '';
  box.append(
    ...[
      verdict,
      result.saved === false ? h('p', { class: 'error-box', text: 'This attempt could not be saved to results/drills.json.' }) : null,
      grid,
      h('div', { class: 'button-row drill-level-buttons' }, tryAgain, backLevel, proceed, h('span', { class: 'grow' }), h('button', { class: 'secondary-button', onclick: nextDrill, text: 'Next drill →' })),
      h('p', { class: 'drill-level-note', text: `You are at ${levelLabel(result.level)}. The level only changes if you press one of the level buttons.` }),
    ].filter(Boolean) // append() would write a null as the text "null"
  );
  const attempts = document.querySelector('.drill-attempts');
  if (attempts) attempts.replaceWith(attemptList(d.attempts));
  else box.after(attemptList(d.attempts));
  box.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function tryAgainSameLevel() {
  state.result = null;
  document.querySelector('.drill-result').textContent = '';
  document.querySelector('.drill-check').disabled = false;
  editor.setReadOnly(false);
  editor.clear();
  editor.focus();
  document.querySelector('.drill-editor').scrollIntoView({ block: 'center' });
}

async function changeLevel(direction) {
  const d = state.drill;
  const moved = direction === 'proceed' ? await api.proceed(d.id) : await api.back(d.id);
  if (!moved) {
    await confirmModal({ title: 'Could not change the level', body: 'The drill progress file could not be saved. Your level is unchanged.', confirm: 'OK', cancel: 'Close' });
    return;
  }
  await refreshOverview();
  await openDrill(d.id);
}
