// Practice: fill-in-the-blank code snippets from the course's banking app.
// Blanks are checked in the main process (core/code/answer-check.js): local, no AI.
import { h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { formatDate, lessonLabel, partName, percentText, scoreText } from '../shared/format.js';
import { confirmModal } from '../shared/modal.js';
import { pageShell, setTitle, show, stat } from '../shared/shell.js';
import * as CodeSession from '../../core/code/practice-session.js';
import { api, state } from './state.js';
import { go, register } from './router.js';
import { LEVEL_TEXT } from './labels.js';
import { refreshCounts } from './nav.js';
import { renderNavSoon } from './levels-and-quiz.js';
import { openLesson } from './lesson.js';

export function codeLevelName(level) {
  return LEVEL_TEXT[level] ? LEVEL_TEXT[level].name : 'Mixed';
}

export function codeSessionName(s) {
  if (s.mode === 'mistakes') return 'Code mistakes retry';
  return `Code · ${codeLevelName(s.level)}${s.mode === 'retry' ? ' · retry of missed' : ''}`;
}

// ---------- drafts ----------

let codeDraftTimer = 0;

async function saveCodeDraftNow() {
  clearTimeout(codeDraftTimer);
  codeDraftTimer = 0;
  if (!state.code) return;
  const ok = await api.saveDraft('code', { ...state.code, savedAt: new Date().toISOString() });
  const el = document.querySelector('.code-saved-state');
  if (el) {
    el.classList.remove('saving');
    el.textContent = ok ? 'Draft saved' : 'Could not save draft';
  }
}

function scheduleCodeDraftSave() {
  const el = document.querySelector('.code-saved-state');
  if (el) {
    el.classList.add('saving');
    el.textContent = 'Saving…';
  }
  clearTimeout(codeDraftTimer);
  codeDraftTimer = setTimeout(saveCodeDraftNow, 400);
}

window.addEventListener('beforeunload', () => {
  if (codeDraftTimer && state.code) api.saveDraft('code', { ...state.code, savedAt: new Date().toISOString() });
});

// ---------- Code practice: level picker ----------

export async function viewCodeLevels() {
  setTitle('Code practice');
  const levels = await api.codeLevels();
  if (state.view !== 'code-levels') return;

  const banner = state.code
    ? h(
        'div',
        { class: 'banner' },
        h(
          'div',
          { class: 'banner-text' },
          h('strong', { text: `Unfinished: ${codeSessionName(state.code)}` }),
          h('span', {
            text: (() => {
              const c = CodeSession.counts(state.code);
              return `${c.revealed} of ${c.snippets} snippets revealed, ${c.filled} of ${c.blanks} blanks filled. Saved as a draft.`;
            })(),
          })
        ),
        h('button', { class: 'secondary-button', onclick: discardCodeDraft, text: 'Discard' }),
        h('button', { class: 'primary-button', onclick: () => go('code'), text: 'Resume' })
      )
    : null;

  const cards = levels.map((lvl) => {
    const text = LEVEL_TEXT[lvl.level];
    return h(
      'button',
      { class: 'card level-card', onclick: () => startCode(lvl.level) },
      h(
        'div',
        { class: 'level-top' },
        h('h2', { text: text.name }),
        h('span', { class: 'level-dots', 'aria-hidden': 'true' }, [1, 2, 3].map((n) => h('span', { class: n <= text.dots ? 'on' : '' })))
      ),
      h('p', { class: 'level-desc', text: text.desc }),
      h('div', { class: 'chips' }, lvl.parts.map((p) => h('span', { class: 'chip', text: partName(p) }))),
      h('div', { class: 'stats' }, stat('Best', percentText(lvl.bestScore)), stat('Last', percentText(lvl.lastScore)), stat('Tries', String(lvl.attempts))),
      h('div', { class: 'start-row' }, h('span', { text: `${lvl.snippetCount} snippets · ${lvl.blankCount} blanks` }), h('span', { text: 'Start →' }))
    );
  });

  show(
    pageShell(
      { crumbs: 'Practice  /  Code practice', wide: true },
      h(
        'div',
        { class: 'page-head' },
        h('h1', { text: 'Code practice' }),
        h('p', {
          class: 'lead',
          text: 'Fill in the missing code in short snippets from the course’s banking app: an annotation, a method call, a keyword, a config key or an assertion. Press “Reveal answer” to check each snippet on this Mac (no AI) and see the correct code with a short explanation.',
        })
      ),
      banner,
      h('div', { class: 'level-grid' }, cards),
      h(
        'div',
        { class: 'note' },
        'Spaces don’t matter and a missing or extra “;” at the end is fine. If your answer is right but written differently, use “Count mine as correct”. Every try is saved to History next to your quiz tries.'
      )
    )
  );
}

async function discardCodeDraft() {
  const ok = await confirmModal({
    title: 'Discard this code practice?',
    body: 'Your typed blanks for this practice will be deleted. Finished tries in History are not affected.',
    confirm: 'Discard',
    danger: true,
  });
  if (!ok) return;
  state.code = null;
  await api.clearDraft('code');
  go('code-levels');
}

async function replaceCodeDraftOk() {
  if (!state.code) return true;
  return confirmModal({
    title: 'Replace your unfinished code practice?',
    body: `You have “${codeSessionName(state.code)}” in progress. Starting a new one deletes its draft.`,
    confirm: 'Start new practice',
    cancel: 'Keep it',
  });
}

async function startCode(level) {
  if (!(await replaceCodeDraftOk())) return;
  const data = await api.loadCode(level);
  if (data) beginCode(data);
}

export async function startCodeRetry(ids, { level, mode }) {
  if (!ids.length) return;
  if (!(await replaceCodeDraftOk())) return;
  const snippets = await api.codeSnippets(ids);
  if (!snippets.length) return;
  beginCode({ level, mode, title: mode === 'mistakes' ? 'Mistakes' : codeLevelName(level), snippets });
}

function beginCode(data) {
  state.code = CodeSession.newSession(data);
  saveCodeDraftNow();
  go('code');
}

// ---------- Code practice: one snippet per screen ----------

export function viewCode() {
  const session = state.code;
  if (!session) return go('code-levels');
  const total = session.snippets.length;
  const i = Math.min(session.index, total - 1);
  const s = session.snippets[i];
  const e = session.entries[i];
  const isLast = i === total - 1;
  setTitle(`${codeSessionName(session)} · Snippet ${i + 1} of ${total}`);

  const move = (to) => {
    session.index = Math.max(0, Math.min(total - 1, to));
    saveCodeDraftNow();
    viewCode();
  };

  // The code with an input at each blank.
  const code = h('code', { class: `hljs language-${s.language}`, html: s.slotHtml });
  const inputs = [];
  code.querySelectorAll('.blank-slot').forEach((slot) => {
    const k = Number(slot.dataset.blank) - 1;
    const blank = s.blanks[k];
    const input = h('input', {
      type: 'text',
      class: `code-blank${e.revealed ? (e.correct[k] ? ' right' : e.overridden[k] ? ' overridden' : ' wrong') : ''}`,
      style: `width:${CodeSession.inputWidth(blank.answer)}ch`,
      spellcheck: 'false',
      autocomplete: 'off',
      autocapitalize: 'off',
      'aria-label': `Blank ${k + 1}`,
      placeholder: String(k + 1),
      disabled: e.revealed,
      title: e.revealed ? (e.correct[k] ? 'Right' : `Answer: ${blank.answer}`) : `Blank ${k + 1}`,
    });
    input.value = e.typed[k] || '';
    input.addEventListener('input', () => {
      CodeSession.type(session, i, k, input.value);
      updateCounts();
      scheduleCodeDraftSave();
      renderNavSoon();
    });
    input.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        if (!e.revealed) revealCurrent();
        else if (!isLast) move(i + 1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const next = inputs[inputs.indexOf(input) + 1];
        if (next) next.focus();
        else revealCurrent();
      }
    });
    inputs[k] = input;
    slot.replaceWith(input);
  });

  const blankRows = s.blanks.map((blank, k) => {
    const hintText = h('p', { class: 'blank-hint', text: blank.hint, hidden: !e.hintUsed[k] });
    const hintButton = e.hintUsed[k]
      ? null
      : h('button', {
          class: 'link-button',
          text: 'Show hint',
          onclick: () => {
            CodeSession.useHint(session, i, k);
            saveCodeDraftNow();
            viewCode();
          },
        });
    let status = null;
    let compare = null;
    let override = null;
    if (e.revealed) {
      const right = e.correct[k];
      status = right
        ? h('span', { class: 'pill correct', text: 'Right' })
        : e.overridden[k]
          ? h('span', { class: 'pill partly', text: 'Counted as right' })
          : h('span', { class: 'pill wrong', text: 'Not yet' });
      if (!right) {
        compare = h(
          'div',
          { class: 'blank-compare' },
          h('span', {}, 'You typed ', e.typed[k].trim() ? h('code', { text: e.typed[k] }) : h('em', { text: 'nothing' })),
          h('span', {}, 'Answer ', h('code', { text: blank.answer })),
          blank.accepted && blank.accepted.length ? h('span', {}, 'Also accepted ', blank.accepted.map((a) => h('code', { text: a }))) : null
        );
        override = h('button', {
          class: 'secondary-button small-button',
          text: e.overridden[k] ? 'Undo “count as correct”' : 'Count mine as correct',
          title: 'For answers that are right but written differently. The try records that you overrode it.',
          onclick: () => {
            CodeSession.toggleOverride(session, i, k);
            saveCodeDraftNow();
            viewCode();
          },
        });
      }
    }
    return h(
      'div',
      { class: 'blank-row' },
      h('div', { class: 'blank-row-head' }, h('span', { class: 'q-badge', text: `Blank ${k + 1}` }), status, h('span', { class: 'grow' }), hintButton, override),
      hintText,
      compare
    );
  });

  const revealButton = e.revealed
    ? null
    : h('button', { class: 'primary-button', onclick: revealCurrent, title: 'Reveal answer (⌘↵)', text: 'Reveal answer' });

  const after = e.revealed
    ? [
        h('div', { class: 'section-title', text: 'Correct code' }),
        h('pre', { class: 'code-block' }, h('code', { class: `hljs language-${s.language}`, html: s.answerHtml })),
        explanationPanel(s.explanation),
      ]
    : [];

  // Right panel: the snippet list.
  const counter = h('span', { id: 'progress-pct' });
  const bar = h('div', { id: 'progress-bar' });
  const metaRight = h('span');
  const list = h('ol', { id: 'outline-list' });
  session.snippets.forEach((item, n) => {
    const en = session.entries[n];
    const allRight = en.revealed && en.correct.every((c, k) => c || en.overridden[k]);
    const filled = en.typed.every((t) => t.trim());
    list.append(
      h(
        'li',
        { class: `${en.revealed || filled ? 'answered' : ''}${n === i ? ' here' : ''}${en.revealed && !allRight ? ' missed' : ''}`, onclick: () => move(n), title: item.title },
        h('span', { class: 'marker', text: en.revealed ? (allRight ? '✓' : '✗') : '✓' }),
        h('span', { class: 'q-num', text: n + 1 }),
        h('span', { class: 'q-topic', text: item.title })
      )
    );
  });
  function updateCounts() {
    const c = CodeSession.counts(session);
    counter.textContent = `${c.revealed}/${c.snippets}`;
    bar.style.width = `${(c.revealed / c.snippets) * 100}%`;
    metaRight.textContent = `${c.filled} of ${c.blanks} blanks filled · ${c.revealed} revealed`;
  }
  updateCounts();
  const aside = h(
    'aside',
    { class: 'outline' },
    h('div', { class: 'outline-head' }, h('span', { text: 'Snippets' }), counter),
    h('div', { class: 'progress-track' }, bar),
    list,
    h('div', { class: 'outline-foot' }, h('button', { class: 'secondary-button small-button', onclick: finishCode, text: 'Finish' }))
  );

  const prev =
    i > 0
      ? h('button', { class: 'prev', onclick: () => move(i - 1) }, h('span', { class: 'hint', text: '← Back' }), h('span', { class: 'title', text: `Snippet ${i}` }))
      : h('div', { class: 'spacer' });
  const next = isLast
    ? h('button', { class: 'next submit', onclick: finishCode }, h('span', { class: 'hint', text: 'All done?' }), h('span', { class: 'title', text: 'Finish and see results' }))
    : h('button', { class: 'next', onclick: () => move(i + 1) }, h('span', { class: 'hint', text: 'Next →' }), h('span', { class: 'title', text: `Snippet ${i + 2}` }));

  show(
    pageShell(
      { crumbs: `Code practice  /  ${codeSessionName(session).replace(/^Code · /, '')}`, aside },
      h('div', { class: 'quiz-meta' }, h('span', { class: 'counter', text: `Snippet ${i + 1} of ${total}` }), metaRight),
      h('div', { class: 'quiz-track' }, h('div', { style: `width:${((i + 1) / total) * 100}%` })),
      h('button', { class: 'source-label', onclick: () => openLesson(s.source), title: `Open ${s.source}` }, svg(ICONS.book, 13), lessonLabel(s.source)),
      h('h2', { class: 'question-text', text: s.title }),
      h('p', { class: 'code-task', text: s.task }),
      h('pre', { class: 'code-block practice' }, code),
      h('div', { class: 'blank-list' }, blankRows),
      h(
        'div',
        { class: 'answer-foot' },
        h('span', { class: 'saved-state code-saved-state', text: 'Blanks save as you type' }),
        h('span', { text: e.revealed ? 'Checked on this Mac, no AI.' : 'Enter: next blank · ⌘↵: reveal' }),
        revealButton
      ),
      ...after,
      h('footer', { class: 'pager' }, prev, next)
    )
  );

  if (!e.revealed) {
    const first = inputs.find((inp) => inp && !inp.value.trim()) || inputs[0];
    if (first) first.focus();
  }

  async function revealCurrent() {
    const result = await api.checkCode(s.id, e.typed);
    if (!result) return;
    CodeSession.reveal(session, i, result);
    await saveCodeDraftNow();
    viewCode();
  }
}

function explanationPanel(x) {
  if (!x) return null;
  return h(
    'div',
    { class: 'answer-panel model code-explanation' },
    h('span', { class: 'panel-label', text: 'Explanation' }),
    h('dl', {}, h('dt', { text: 'What it is' }), h('dd', { text: x.whatItIs }), h('dt', { text: 'The goal' }), h('dd', { text: x.goal }), h('dt', { text: 'Banking example' }), h('dd', { text: x.bankingExample }))
  );
}

async function finishCode() {
  const session = state.code;
  if (!session) return;
  const hidden = session.entries.filter((e) => !e.revealed).length;
  if (hidden) {
    const ok = await confirmModal({
      title: `${hidden} snippet${hidden === 1 ? ' is' : 's are'} not revealed`,
      body: `They will be checked now as they are. Empty blanks count as wrong. Finish anyway?`,
      confirm: 'Finish anyway',
      cancel: 'Keep going',
    });
    if (!ok) return;
  }
  for (let n = 0; n < session.entries.length; n++) {
    if (session.entries[n].revealed) continue;
    const result = await api.checkCode(session.snippets[n].id, session.entries[n].typed);
    if (!result) {
      await confirmModal({ title: 'Could not check a snippet', body: `Snippet ${n + 1} is missing from the code bank. Your draft is kept.`, confirm: 'OK', cancel: 'Close' });
      return;
    }
    CodeSession.reveal(session, n, result);
  }
  await saveCodeDraftNow();
  const saved = await api.saveCodeAttempt(CodeSession.buildAttempt(session));
  if (!saved) {
    await confirmModal({ title: 'Could not save this try', body: 'Your draft is kept, so nothing is lost. Try Finish again.', confirm: 'OK', cancel: 'Close' });
    return;
  }
  state.code = null;
  await api.clearDraft('code');
  openCodeAttempt(saved.attempt, saved.file, 'code-levels', true);
  refreshCounts();
}

// ---------- Code practice: summary of a finished try (also used from History) ----------

export let codeCtx = null; // { attempt, file, back, fresh, snippets: Map(id -> bank snippet) }

export async function openCodeAttempt(attempt, file, back, fresh = false) {
  const bank = await api.codeSnippets(attempt.snippets.map((s) => s.id));
  codeCtx = { attempt, file, back, fresh, snippets: new Map(bank.map((s) => [s.id, s])) };
  state.view = 'code-summary';
  viewCodeSummary();
}

export function viewCodeSummary() {
  if (!codeCtx) return go('code-levels');
  const { attempt, back, fresh } = codeCtx;
  const totals = attempt.totals || {};
  const missed = CodeSession.missedIds(attempt);
  const name = codeSessionName(attempt);
  setTitle(`Results · ${name}`);

  const backLink =
    back === 'history'
      ? h('button', { class: 'back-link', onclick: () => go('history') }, svg(ICONS.back), 'History')
      : back === 'mistakes'
        ? h('button', { class: 'back-link', onclick: () => go('mistakes') }, svg(ICONS.back), 'Review mistakes')
        : h('button', { class: 'back-link', onclick: () => go('code-levels') }, svg(ICONS.back), 'Code practice');

  const allRight = attempt.snippets.filter((s) => !missed.includes(s.id)).length;
  const scoreCard = h(
    'div',
    { class: 'card score-card' },
    h('div', { class: 'score-big' }, String(totals.right ?? '–'), h('small', { text: ` / ${totals.total ?? '–'}` })),
    h(
      'div',
      { class: 'score-detail' },
      h(
        'div',
        { class: 'chips' },
        h('span', { class: 'pill correct', text: `${allRight} snippet${allRight === 1 ? '' : 's'} all right` }),
        missed.length ? h('span', { class: 'pill wrong', text: `${missed.length} with a miss` }) : null,
        totals.overridden ? h('span', { class: 'pill partly', text: `${totals.overridden} counted by you` }) : null
      ),
      h('div', { class: 'progress-track' }, h('div', { class: 'progress-fill', style: `width:${totals.score || 0}%` })),
      h('div', { class: 'score-meta', text: `Blanks right ${percentText(totals.score)} · checked on this Mac, no AI · ${formatDate(attempt.timestamp)}` })
    )
  );

  const actions = h(
    'div',
    { class: 'button-row', style: 'margin-bottom:24px' },
    missed.length
      ? h('button', {
          class: 'primary-button',
          onclick: () => startCodeRetry(missed, { level: attempt.mode === 'mistakes' ? 'mixed' : attempt.level, mode: attempt.mode === 'mistakes' ? 'mistakes' : 'retry' }),
          text: `Retry the ones I missed (${missed.length})`,
        })
      : null,
    h('button', { class: 'secondary-button', onclick: () => go('code-levels'), text: 'Code practice' })
  );

  show(
    pageShell(
      { crumbs: `Results  /  ${name}`, wide: true },
      backLink,
      h('div', { class: 'page-head' }, h('h1', { text: fresh ? `You got ${totals.right} of ${totals.total} blanks` : name })),
      scoreCard,
      actions,
      h('div', { class: 'section-title', text: 'Snippet by snippet' }),
      attempt.snippets.map(codeResultCard)
    )
  );
}

// The code with your typed answers in the blanks, coloured right / wrong.
function typedCode(s, bankSnippet) {
  const code = h('code', { class: `hljs language-${s.language}`, html: bankSnippet ? bankSnippet.slotHtml : '' });
  if (!bankSnippet) {
    code.textContent = String(s.code).replace(/\[\[(\d+)\]\]/g, (_, n) => {
      const b = s.blanks[Number(n) - 1];
      return b && b.typed ? b.typed : '____';
    });
    return code;
  }
  code.querySelectorAll('.blank-slot').forEach((slot) => {
    const b = s.blanks[Number(slot.dataset.blank) - 1];
    const cls = b.correct ? 'right' : b.overridden ? 'overridden' : 'wrong';
    slot.replaceWith(h('span', { class: `typed-blank ${cls}`, title: b.correct ? 'Right' : `Answer: ${b.answer}`, text: b.typed && b.typed.trim() ? b.typed : '(empty)' }));
  });
  return code;
}

function codeResultCard(s) {
  const bankSnippet = codeCtx.snippets.get(s.id);
  const pillClass = s.allRight ? 'correct' : s.right > 0 ? 'partly' : 'wrong';
  const head = h(
    'div',
    { class: 'result-head' },
    h('span', { class: 'q-badge', text: `S${s.number}` }),
    h('span', { class: 'r-topic', text: s.title }),
    h('span', { class: `pill ${pillClass}`, text: `${s.right} / ${s.total} right` }),
    h('button', { class: 'source-label', onclick: () => openLesson(s.source), title: `Open ${s.source}` }, svg(ICONS.book, 13), lessonLabel(s.source))
  );
  const yours = h('div', { class: 'answer-panel' }, h('span', { class: 'panel-label', text: 'Your code' }), h('pre', { class: 'code-block small' }, typedCode(s, bankSnippet)));
  const correct = h(
    'div',
    { class: 'answer-panel model' },
    h('span', { class: 'panel-label', text: 'Correct code' }),
    bankSnippet
      ? h('pre', { class: 'code-block small' }, h('code', { class: `hljs language-${s.language}`, html: bankSnippet.answerHtml }))
      : h('pre', { class: 'code-block small' }, h('code', { text: String(s.code).replace(/\[\[(\d+)\]\]/g, (_, n) => (s.blanks[Number(n) - 1] || {}).answer || '') }))
  );
  const rows = s.blanks.map((b) =>
    h(
      'li',
      {},
      h('strong', { text: `Blank ${b.number}: ` }),
      b.correct ? 'right' : b.overridden ? 'counted as right by you' : 'not yet',
      b.correct ? null : h('span', {}, ' · you typed ', b.typed && b.typed.trim() ? h('code', { text: b.typed }) : h('em', { text: 'nothing' }), ' · answer ', h('code', { text: b.answer })),
      b.hintUsed ? ' · hint used' : ''
    )
  );
  return h(
    'div',
    { class: 'card result-card', id: `s-${s.number}` },
    head,
    s.task ? h('p', { class: 'code-task', text: s.task }) : null,
    h('div', { class: 'side-by-side code-side' }, yours, correct),
    h('ul', { class: 'blank-results' }, rows),
    bankSnippet && bankSnippet.explanation ? h('details', { class: 'code-why' }, h('summary', { text: 'Explanation' }), explanationPanel(bankSnippet.explanation)) : null
  );
}

// ---------- History and Review mistakes support ----------

export function codeHistoryRow(item) {
  return h(
    'button',
    { class: 'list-row', onclick: () => openCodeHistoryItem(item.file, 'history') },
    h('span', { class: 'pill level code-pill', text: item.mode === 'mistakes' ? 'code · mixed' : `code · ${item.level}` }),
    h(
      'span',
      { class: 'lr-main' },
      h('span', { class: 'lr-title', text: `${codeSessionName(item)} · ${item.snippetCount} snippet${item.snippetCount === 1 ? '' : 's'}` }),
      h('span', { class: 'lr-sub', text: [formatDate(item.timestamp), `${item.right ?? '–'} of ${item.total ?? '–'} blanks right`, 'checked locally'].join('  ·  ') })
    ),
    h('span', { class: 'lr-score' }, scoreText(item.score), h('small', { text: ' %' }))
  );
}

export async function openCodeHistoryItem(file, back) {
  const data = await api.attempt(file);
  if (data) openCodeAttempt(data, file, back);
}

export async function codeMistakesSection() {
  const items = await api.codeMistakes();
  const seen = new Set();
  const unique = items.filter((m) => !seen.has(m.id) && seen.add(m.id));
  if (!unique.length) return { count: 0, node: null };
  const cards = unique.map((m) =>
    h(
      'div',
      { class: 'card mistake-card' },
      h(
        'div',
        { class: 'result-head' },
        h('span', { class: 'pill wrong', text: `${m.right} / ${m.total} right` }),
        h('span', { class: 'pill level code-pill', text: `code · ${m.level}` }),
        h('span', { class: 'r-topic', text: m.title }),
        h('button', { class: 'source-label', onclick: () => openLesson(m.source) }, svg(ICONS.book, 13), lessonLabel(m.source))
      ),
      m.task ? h('p', { class: 'code-task', text: m.task }) : null,
      h(
        'ul',
        { class: 'blank-results' },
        m.missed.map((b) => h('li', {}, h('strong', { text: `Blank ${b.number}: ` }), 'you typed ', b.typed && b.typed.trim() ? h('code', { text: b.typed }) : h('em', { text: 'nothing' }), ' · answer ', h('code', { text: b.answer })))
      ),
      h(
        'div',
        { class: 'button-row', style: 'justify-content:space-between' },
        h('span', { class: 'score-meta', text: formatDate(m.attemptTimestamp) }),
        h('span', {}, h('button', { class: 'link-button', onclick: () => openCodeHistoryItem(m.attemptFile, 'mistakes'), text: 'See the full try' }), ' ', h('button', { class: 'secondary-button small-button', onclick: () => startCodeRetry([m.id], { level: m.level, mode: 'retry' }), text: 'Retry' }))
      )
    )
  );
  const node = h(
    'div',
    { class: 'code-mistakes' },
    h('div', { class: 'section-title', text: `Code snippets (${unique.length})` }),
    h('p', { class: 'lead', text: 'Snippets with a blank you missed and didn’t count as correct, newest first.' }),
    h('div', { class: 'button-row', style: 'margin-bottom:18px' }, h('button', { class: 'primary-button', onclick: () => startCodeRetry(unique.map((m) => m.id), { level: 'mixed', mode: 'mistakes' }), text: `Retry these ${unique.length} snippet${unique.length === 1 ? '' : 's'}` })),
    cards
  );
  return { count: unique.length, node };
}

register('code-levels', viewCodeLevels);
register('code', viewCode);
register('code-summary', viewCodeSummary);
