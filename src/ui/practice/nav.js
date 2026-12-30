// The Practice sidebar: sections, work in progress, the way back to Learn.
import { $, h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { nav } from '../shared/shell.js';
import * as session from '../../core/code/practice-session.js';
import { api, state, modelLabel } from './state.js';
import { go } from './router.js';
import { LEVEL_TEXT } from './labels.js';
import { reviewCounts } from './review.js';
import { codeSessionName, codeCtx } from './code.js';
import { identSessionName, identSummaryBack } from './identification.js';
import * as IdentRun from '../../core/identification/session.js';

function navRow({ id, label, icon, count, onClick, extraClass }) {
  const active =
    state.view === id ||
    (id === 'levels' && state.view === 'version') ||
    (state.view === 'code-summary' && codeCtx && id === codeCtx.back) ||
    (state.view === 'ident-summary' && id === identSummaryBack());
  return h(
    'button',
    { class: `row${active ? ' active' : ''}${extraClass ? ' ' + extraClass : ''}`, onclick: onClick, title: label },
    h('span', { class: 'nav-icon' }, svg(ICONS[icon])),
    h('span', { class: 'label', text: label }),
    count ? h('span', { class: 'count', text: count }) : null
  );
}

export function renderNav() {
  nav.textContent = '';
  nav.append(
    navRow({ id: 'levels', label: 'Levels', icon: 'levels', onClick: () => go('levels') }),
    navRow({ id: 'code-levels', label: 'Code practice', icon: 'code', onClick: () => go('code-levels') }),
    navRow({ id: 'ident', label: 'Identification', icon: 'ident', onClick: () => go('ident') }),
    navRow({ id: 'history', label: 'History', icon: 'history', onClick: () => go('history') }),
    navRow({
      id: 'mistakes',
      label: 'Review mistakes',
      icon: 'mistakes',
      count: state.mistakesCount || null,
      onClick: () => go('mistakes'),
    }),
    navRow({ id: 'settings', label: 'Settings', icon: 'settings', onClick: () => go('settings') })
  );

  const current = [];
  if (state.quiz && !state.review) {
    const answered = state.quiz.answers.filter((a) => a.trim()).length;
    current.push(
      navRow({
        id: 'quiz',
        label: `${state.quiz.mode === 'mistakes' ? 'Mistakes retry' : LEVEL_TEXT[state.quiz.level].name} quiz`,
        icon: 'pen',
        count: `${answered}/${state.quiz.questions.length}`,
        extraClass: state.view === 'quiz' ? '' : 'current',
        onClick: () => go('quiz'),
      })
    );
  }
  if (state.review && state.view !== 'review') {
    const rc = reviewCounts(state.review.attempt);
    current.push(
      navRow({
        id: 'review',
        label: state.review.done ? 'Latest review' : 'Reviewing…',
        icon: 'history',
        count: state.review.done ? null : `${rc.finished}/${rc.total}`,
        extraClass: 'current',
        onClick: () => go('review'),
      })
    );
  }
  if (state.code) {
    const c = session.counts(state.code);
    current.push(
      navRow({
        id: 'code',
        label: codeSessionName(state.code),
        icon: 'code',
        count: `${c.revealed}/${c.snippets}`,
        extraClass: state.view === 'code' ? '' : 'current',
        onClick: () => go('code'),
      })
    );
  }
  if (state.ident) {
    const c = IdentRun.counts(state.ident);
    current.push(
      navRow({
        id: 'ident-quiz',
        label: identSessionName(state.ident),
        icon: 'ident',
        count: `${c.checked}/${c.total}`,
        extraClass: state.view === 'ident-quiz' ? '' : 'current',
        onClick: () => go('ident-quiz'),
      })
    );
  }
  if (current.length) nav.append(h('div', { class: 'nav-label', text: 'In progress' }), ...current);

  const foot = $('sidebar-foot');
  foot.textContent = '';
  foot.append(
    h('button', { class: 'secondary-button small-button back-to-learn', onclick: () => window.api.mode.enterLearn(), title: 'Back to Learn (⇧⌘L)' }, svg(ICONS.learn, 14), 'Back to Learn'),
    h('div', { class: 'reviewer-line' }, 'Reviewer: ', h('strong', { text: modelLabel(state.settings.graderModel) }))
  );
}

export async function refreshCounts() {
  const [levels, mistakes, codeMistakes] = await Promise.all([api.quizLevels(), api.mistakes(), api.codeMistakes()]);
  state.levels = levels;
  state.mistakesCount = new Set(mistakes.map((m) => m.id)).size + new Set(codeMistakes.map((m) => m.id)).size;
  renderNav();
}

