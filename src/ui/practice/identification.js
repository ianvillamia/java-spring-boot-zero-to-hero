// Practice: Identification. Read a clue (v1 definition or v2 scenario) and type the term
// from memory. Typed answers only: no choices, no word bank. Each answer is checked in the
// main process (core/identification/checker.js), locally with no AI; the answer reaches the
// window only after checking. A finished run is saved to History.
import { codeList, h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { formatDate, partName, percentText } from '../shared/format.js';
import { confirmModal } from '../shared/modal.js';
import { emptyState, pageShell, setTitle, show, stat } from '../shared/shell.js';
import * as Run from '../../core/identification/session.js';
import { api, state } from './state.js';
import { go, register } from './router.js';
import { openLesson } from './lesson.js';

const VERSION_SHORT = { v1: 'Version 1', v2: 'Version 2', mix: 'Mix' };
const CLUE_KIND = { v1: 'Definition', v2: 'Scenario' };
const VERSION_DESC = {
  v1: 'A plain description of what the term is.',
  v2: 'A short practical situation: which annotation or class solves it?',
  mix: 'Each item shows a definition or a scenario at random.',
};

export function identScopeName(parts) {
  if (parts === 'all') return 'All parts';
  if (Array.isArray(parts) && parts.length === 1) return partName(parts[0]);
  return `${Array.isArray(parts) ? parts.length : 0} parts`;
}

export const identSessionName = (run) => `Identification · ${identScopeName(run.parts)} · ${VERSION_SHORT[run.version] || run.version}`;

// Inline `code` in clues and explanations, shown as <code> (as text, never as HTML).
function richText(text) {
  return String(text ?? '')
    .split(/(`[^`]+`)/)
    .filter(Boolean)
    .map((part) => (/^`[^`]+`$/.test(part) ? h('code', { text: part.slice(1, -1) }) : part));
}

function choices(cls, label, options, selected, onPick) {
  return h(
    'div',
    { class: 'ident-field' },
    h('span', { class: 'ident-field-label', text: label }),
    h(
      'div',
      { class: `seg ${cls}`, role: 'group', 'aria-label': label },
      options.map(([value, text, title]) =>
        h('button', {
          class: `seg-button${value === selected ? ' active' : ''}`,
          'aria-pressed': String(value === selected),
          title: title || text,
          onclick: () => onPick(value),
          text,
        })
      )
    )
  );
}

// ---------- Overview: pick parts, version and size ----------

let overview = null; // last ident:overview reply, kept while the choices change

export async function viewIdentOverview() {
  setTitle('Identification');
  overview = await api.identOverview();
  if (state.view !== 'ident' || !overview) return;
  renderOverview();
}

function renderOverview() {
  const setup = state.identSetup;
  if (setup.parts !== 'all' && !overview.parts.some((p) => p.id === setup.parts)) setup.parts = 'all';
  const pool = setup.parts === 'all' ? overview.total : overview.parts.find((p) => p.id === setup.parts).count;
  const count = setup.size === 'all' ? pool : Math.min(setup.size, pool);
  const pick = (key) => (value) => {
    state.identSetup = { ...state.identSetup, [key]: value };
    renderOverview();
  };

  const banner = state.ident
    ? h(
        'div',
        { class: 'banner' },
        h(
          'div',
          { class: 'banner-text' },
          h('strong', { text: `Unfinished: ${identSessionName(state.ident)}` }),
          h('span', {
            text: (() => {
              const c = Run.counts(state.ident);
              return `${c.checked} of ${c.total} items checked, ${c.right} right. Kept while the app is open.`;
            })(),
          })
        ),
        h('button', { class: 'secondary-button', onclick: discardRun, text: 'Discard' }),
        h('button', { class: 'primary-button', onclick: () => go('ident-quiz'), text: 'Resume' })
      )
    : null;

  const setupCard = overview.total
    ? h(
        'div',
        { class: 'card ident-setup' },
        choices(
          'ident-parts',
          'Parts',
          [['all', `All parts (${overview.total})`], ...overview.parts.map((p) => [p.id, `${p.name} (${p.count})`])],
          setup.parts,
          pick('parts')
        ),
        choices('ident-versions', 'Version', overview.versions.map((v) => [v.id, v.name, VERSION_DESC[v.id]]), setup.version, pick('version')),
        h('p', { class: 'ident-version-desc', text: VERSION_DESC[setup.version] }),
        choices('ident-sizes', 'Session size', overview.sizes.map((s) => [s, s === 'all' ? 'All' : String(s)]), setup.size, pick('size')),
        h(
          'div',
          { class: 'ident-start-row' },
          h('span', { text: `${count} item${count === 1 ? '' : 's'} from ${identScopeName(setup.parts)}, ${overview.versions.find((v) => v.id === setup.version).name}` }),
          h('button', { class: 'primary-button', onclick: startRun, text: 'Start' })
        )
      )
    : emptyState('🔤', 'No identification items yet', 'Add items to the markdown files in identification/ (see its README.md). They show up here with no code change.');

  const stats = overview.stats;
  const problems = overview.problems.length
    ? h(
        'div',
        { class: 'note ident-problems' },
        h('strong', { text: `${overview.problems.reduce((n, p) => n + p.problems.length, 0)} problem(s) in identification/. Those items are left out:` }),
        h('ul', {}, overview.problems.flatMap((p) => p.problems.map((msg) => h('li', {}, h('code', { text: p.path }), ` ${msg}`))))
      )
    : null;

  show(
    pageShell(
      { crumbs: 'Practice  /  Identification', wide: true },
      h(
        'div',
        { class: 'ident-overview' },
        h(
          'div',
          { class: 'page-head' },
          h('h1', { text: 'Identification' }),
          h('p', {
            class: 'lead',
            text: 'Read a clue and type the term from memory: an annotation, a class or a named idea from the course. No choices and no word bank. Each answer is checked on this Mac, no AI.',
          })
        ),
        banner,
        setupCard,
        overview.total
          ? h('div', { class: 'stats ident-stats' }, stat('Best', percentText(stats.bestScore)), stat('Last', percentText(stats.lastScore)), stat('Runs', String(stats.attempts)))
          : null,
        problems,
        h(
          'div',
          { class: 'note' },
          'Case and extra spaces don’t matter, and an annotation is right with or without its “@”. Enter checks, Enter again goes to the next item. “Show hint” shows the first letters and the length; “Reveal answer” counts the item as missed. Items come from the markdown files in identification/, read fresh every time.'
        )
      )
    )
  );
}

async function startRun() {
  if (state.ident) {
    const ok = await confirmModal({
      title: 'Replace your unfinished session?',
      body: `You have “${identSessionName(state.ident)}” in progress. Starting a new one discards it.`,
      confirm: 'Start new session',
      cancel: 'Keep it',
    });
    if (!ok) return;
  }
  const session = await api.identStart({ ...state.identSetup });
  if (!session) return;
  state.ident = Run.newRun(session);
  go('ident-quiz');
}

async function discardRun() {
  const ok = await confirmModal({ title: 'Discard this session?', body: 'Its answers so far are not saved. Finished runs in History are not affected.', confirm: 'Discard', danger: true });
  if (!ok) return;
  state.ident = null;
  go('ident');
}

// ---------- Quiz: one item per screen ----------

let busy = false; // an IPC call for the item on screen is in flight

export function viewIdentQuiz() {
  const run = state.ident;
  if (!run) return go('ident');
  const total = run.questions.length;
  const i = Math.min(run.index, total - 1);
  const q = run.questions[i];
  const e = run.entries[i];
  const isLast = i === total - 1;
  const c = Run.counts(run);
  setTitle(`Identification · Item ${i + 1} of ${total}`);

  const input = h('input', {
    type: 'text',
    class: `ident-input${e.checked ? (e.correct ? ' right' : ' wrong') : ''}`,
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'aria-label': 'Your answer',
    placeholder: e.checked ? '' : 'Type the term',
    disabled: e.checked,
  });
  input.value = e.typed;
  input.addEventListener('input', () => Run.type(run, i, input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.repeat || e.checked) return;
    event.preventDefault();
    if (input.value.trim()) checkCurrent(false);
  });

  const hint = e.hintUsed && e.hint ? h('p', { class: 'ident-hint' }, 'Hint: ', h('code', { text: e.hint.pattern }), ` · ${e.hint.length} characters`) : null;

  const actions = e.checked
    ? null
    : h(
        'div',
        { class: 'ident-actions' },
        h('button', { class: 'primary-button', onclick: () => input.value.trim() && checkCurrent(false), text: 'Check' }),
        e.hintUsed ? null : h('button', { class: 'secondary-button', onclick: showHint, text: 'Show hint' }),
        h('button', { class: 'secondary-button', onclick: () => checkCurrent(true), text: 'Reveal answer' }),
        h('span', { class: 'ident-keys', text: 'Enter: check' })
      );

  const result = e.checked
    ? h(
        'div',
        { class: `ident-result ${e.correct ? 'right' : 'wrong'}` },
        h(
          'div',
          { class: 'ident-result-head' },
          h('span', { class: `pill ident-verdict ${e.correct ? 'correct right' : 'wrong'}`, text: e.correct ? 'Right' : e.revealed ? 'Revealed' : 'Not yet' }),
          e.hintUsed ? h('span', { class: 'pill partly', text: 'Hint used' }) : null
        ),
        h(
          'p',
          { class: 'ident-answer' },
          'Answer ',
          h('code', { text: e.answer }),
          e.aliases && e.aliases.length ? h('span', { class: 'ident-aliases' }, ' · also right: ', codeList(e.aliases)) : null
        ),
        !e.correct && !e.revealed ? h('p', { class: 'ident-typed' }, 'You typed ', e.typed.trim() ? h('code', { text: e.typed.trim() }) : h('em', { text: 'nothing' })) : null,
        h('p', { class: 'ident-explanation' }, richText(e.explanation)),
        h(
          'div',
          { class: 'ident-next-row' },
          h('span', { class: 'ident-keys', text: 'Enter: next' }),
          h('button', { class: 'primary-button ident-next', onclick: () => advance(i), text: isLast ? 'Finish and see results' : 'Next →' })
        )
      )
    : null;

  const tag = h(
    'div',
    { class: 'ident-tag-row' },
    h(
      'button',
      {
        class: 'source-label ident-tag',
        onclick: () => q.lessonPath && openLesson(q.lessonPath),
        disabled: !q.lessonPath,
        title: q.lessonPath ? `Open ${q.lessonPath}` : `Lesson ${q.lesson}`,
      },
      svg(ICONS.book, 13),
      `${q.partTitle} · ${q.lessonLabel || `Lesson ${q.lesson}`}`
    ),
    h('span', { class: `pill ident-kind ${q.clueVersion}`, text: CLUE_KIND[q.clueVersion] })
  );

  show(
    pageShell(
      { crumbs: `Identification  /  ${identScopeName(run.parts)}  ·  ${VERSION_SHORT[run.version]}` },
      h(
        'div',
        { class: 'ident-quiz', dataset: { id: q.id } },
        h('div', { class: 'quiz-meta' }, h('span', { class: 'counter', text: `Item ${i + 1} of ${total}` }), h('span', { text: `${c.right} right · ${c.checked} checked` })),
        h('div', { class: 'quiz-track' }, h('div', { style: `width:${((i + 1) / total) * 100}%` })),
        tag,
        h('p', { class: 'question-text ident-clue' }, richText(q.clue)),
        h('div', { class: 'ident-answer-row' }, input),
        hint,
        actions,
        result,
        h(
          'footer',
          { class: 'ident-foot' },
          i > 0 ? h('button', { class: 'link-button', onclick: () => moveTo(i - 1), text: '← Previous item' }) : h('span'),
          h('button', { class: 'secondary-button small-button', onclick: endSession, text: 'End session' })
        )
      )
    )
  );

  if (e.checked) document.querySelector('.ident-next').focus();
  else {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  async function checkCurrent(revealed) {
    if (busy || e.checked) return;
    busy = true;
    try {
      const res = await api.identCheck(q.id, input.value, revealed);
      if (!res) {
        await confirmModal({ title: 'Item not found', body: `“${q.id}” is no longer in identification/. Skip it with Next, or end the session.`, confirm: 'OK', cancel: 'Close' });
        return;
      }
      Run.record(run, i, res);
    } finally {
      busy = false;
    }
    if (state.ident === run && state.view === 'ident-quiz') viewIdentQuiz();
  }

  async function showHint() {
    if (busy || e.checked) return;
    busy = true;
    try {
      const res = await api.identHint(q.id);
      if (res) Run.useHint(run, i, res);
    } finally {
      busy = false;
    }
    if (state.ident === run && state.view === 'ident-quiz') viewIdentQuiz();
  }
}

function moveTo(index) {
  const run = state.ident;
  if (!run) return;
  run.index = Math.max(0, Math.min(run.questions.length - 1, index));
  viewIdentQuiz();
}

// Next (or Finish on the last item). Only for the item on screen once it is checked, so a
// late or doubled Enter or click never skips an item.
function advance(from) {
  const run = state.ident;
  if (!run || run.index !== from || !run.entries[from].checked) return;
  if (from === run.questions.length - 1) finishRun();
  else moveTo(from + 1);
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.repeat || state.view !== 'ident-quiz' || !state.ident) return;
  if (document.querySelector('#modal-root .modal')) return;
  const run = state.ident;
  if (!run.entries[run.index] || !run.entries[run.index].checked) return;
  event.preventDefault();
  advance(run.index);
});

async function endSession() {
  const run = state.ident;
  if (!run) return;
  const left = Run.unchecked(run).length;
  if (left) {
    const ok = await confirmModal({
      title: `${left} item${left === 1 ? ' is' : 's are'} not checked yet`,
      body: 'They are checked now as they are, so empty ones count as missed. End the session and save it to History?',
      confirm: 'Finish anyway',
      cancel: 'Keep going',
    });
    if (!ok) return;
  }
  finishRun();
}

let finishing = false;

async function finishRun() {
  const run = state.ident;
  if (!run || finishing) return;
  finishing = true;
  try {
    for (const n of Run.unchecked(run)) {
      const res = await api.identCheck(run.questions[n].id, run.entries[n].typed, false);
      Run.record(run, n, res || { typed: run.entries[n].typed, correct: false, revealed: false, answer: '(no longer in identification/)', aliases: [], explanation: '' });
    }
    const saved = await api.saveIdentAttempt(Run.buildAttempt(run));
    if (!saved) {
      await confirmModal({ title: 'Could not save this run', body: 'Your answers are still here. Try again in a moment.', confirm: 'OK', cancel: 'Close' });
      return;
    }
    state.ident = null;
    await openIdentAttempt(saved.attempt, saved.file, 'ident', true);
  } finally {
    finishing = false;
  }
}

// ---------- Summary of a finished run (also opened from History) ----------

let summaryCtx = null; // { attempt, file, back, fresh, lessons: Map(number -> path) }

// Where the open summary came from ('ident' or 'history'), so the sidebar can light that row.
export const identSummaryBack = () => (summaryCtx ? summaryCtx.back : null);

export async function openIdentAttempt(attempt, file, back, fresh = false) {
  const learn = await window.api.learn.overview();
  const lessons = new Map(((learn && learn.catalog.parts) || []).flatMap((p) => p.lessons).map((l) => [l.number, l]));
  summaryCtx = { attempt, file, back, fresh, lessons };
  state.view = 'ident-summary';
  viewIdentSummary();
}

export async function openIdentHistoryItem(file) {
  const data = await api.attempt(file);
  if (data) openIdentAttempt(data, file, 'history');
}

function lessonButton(number) {
  const lesson = summaryCtx.lessons.get(number);
  return lesson
    ? h('button', { class: 'source-label', onclick: () => openLesson(lesson.path), title: `Open ${lesson.path}` }, svg(ICONS.book, 13), lesson.label)
    : h('span', { class: 'source-label', text: `Lesson ${number}` });
}

export function viewIdentSummary() {
  if (!summaryCtx) return go('ident');
  const { attempt, back, fresh } = summaryCtx;
  const totals = attempt.totals || {};
  const missed = Run.missedItems(attempt);
  const right = attempt.items.filter((item) => item.correct);
  const name = identSessionName(attempt);
  setTitle(`Results · ${name}`);

  const backLink =
    back === 'history'
      ? h('button', { class: 'back-link', onclick: () => go('history') }, svg(ICONS.back), 'History')
      : h('button', { class: 'back-link', onclick: () => go('ident') }, svg(ICONS.back), 'Identification');

  const scoreCard = h(
    'div',
    { class: 'card score-card' },
    h('div', { class: 'score-big' }, String(totals.right ?? right.length), h('small', { text: ` / ${totals.total ?? attempt.items.length}` })),
    h(
      'div',
      { class: 'score-detail' },
      h(
        'div',
        { class: 'chips' },
        h('span', { class: 'pill correct', text: `${right.length} right` }),
        missed.length ? h('span', { class: 'pill wrong', text: `${missed.length} missed` }) : null,
        totals.hintsUsed ? h('span', { class: 'pill partly', text: `${totals.hintsUsed} hint${totals.hintsUsed === 1 ? '' : 's'} used` }) : null,
        totals.revealed ? h('span', { class: 'pill ident-kind v1', text: `${totals.revealed} revealed` }) : null
      ),
      h('div', { class: 'progress-track' }, h('div', { class: 'progress-fill', style: `width:${totals.score || 0}%` })),
      h('div', { class: 'score-meta', text: `Score ${percentText(totals.score)} · ${Run.VERSION_NAMES[attempt.version] || attempt.version} · checked on this Mac, no AI · ${formatDate(attempt.timestamp)}` })
    )
  );

  const missCard = (item) =>
    h(
      'div',
      { class: 'card ident-miss' },
      h('div', { class: 'result-head' }, h('span', { class: 'q-badge', text: `#${item.number}` }), h('span', { class: `pill ident-kind ${item.clueVersion}`, text: CLUE_KIND[item.clueVersion] }), lessonButton(item.lesson)),
      h('p', { class: 'ident-miss-clue' }, richText(item.clue)),
      h(
        'p',
        { class: 'ident-miss-answer' },
        'Answer ',
        h('code', { text: item.answer }),
        ' · ',
        item.revealed ? h('em', { text: 'revealed' }) : item.typed && item.typed.trim() ? ['you typed ', h('code', { text: item.typed.trim() })] : h('em', { text: 'nothing typed' }),
        item.hintUsed ? ' · hint used' : ''
      ),
      item.explanation ? h('p', { class: 'ident-explanation' }, richText(item.explanation)) : null
    );

  const rightList = right.length
    ? h(
        'details',
        { class: 'ident-right-list' },
        h('summary', { text: `Right (${right.length})` }),
        h('ul', {}, right.map((item) => h('li', {}, h('code', { text: item.answer }), item.hintUsed ? ' · hint used' : '', h('span', { class: 'ident-right-clue', text: ` · ${item.clue}` }))))
      )
    : null;

  show(
    pageShell(
      { crumbs: `Results  /  ${name}`, wide: true },
      h(
        'div',
        { class: 'ident-summary' },
        backLink,
        h('div', { class: 'page-head' }, h('h1', { text: fresh ? `You got ${totals.right} of ${totals.total}` : name })),
        scoreCard,
        h('div', { class: 'button-row', style: 'margin-bottom:24px' }, h('button', { class: 'primary-button', onclick: () => go('ident'), text: 'New session' })),
        missed.length
          ? h('div', { class: 'ident-missed' }, h('div', { class: 'section-title', text: `Missed (${missed.length})` }), missed.map(missCard))
          : h('p', { class: 'lead', text: 'Every item right. Nice.' }),
        rightList
      )
    )
  );
}

// ---------- History ----------

export function identHistoryRow(item) {
  return h(
    'button',
    { class: 'list-row', onclick: () => openIdentHistoryItem(item.file) },
    h('span', { class: 'pill level ident-pill', text: `id · ${VERSION_SHORT[item.version] || item.version}` }),
    h(
      'span',
      { class: 'lr-main' },
      h('span', { class: 'lr-title', text: `Identification · ${identScopeName(item.parts)} · ${item.itemCount} item${item.itemCount === 1 ? '' : 's'}` }),
      h('span', { class: 'lr-sub', text: [formatDate(item.timestamp), `${item.right ?? '–'} of ${item.total ?? '–'} right`, 'checked locally'].join('  ·  ') })
    ),
    h('span', { class: 'lr-score' }, item.score === null || item.score === undefined ? '–' : String(item.score), h('small', { text: ' %' }))
  );
}

register('ident', viewIdentOverview);
register('ident-quiz', viewIdentQuiz);
register('ident-summary', viewIdentSummary);
