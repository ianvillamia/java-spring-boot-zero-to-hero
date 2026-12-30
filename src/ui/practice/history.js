// Practice: every quiz, code and identification try, newest first, with an
// All / Quiz / Code / Identification filter.
import { h } from '../shared/dom.js';
import { formatDate, scoreText } from '../shared/format.js';
import { emptyState, pageShell, setTitle, show } from '../shared/shell.js';
import { api, state } from './state.js';
import { go, register } from './router.js';
import { attemptName } from './labels.js';
import { openResults } from './review.js';
import { codeHistoryRow } from './code.js';
import { identHistoryRow } from './identification.js';

const FILTERS = [
  ['all', 'All'],
  ['quiz', 'Quiz'],
  ['code', 'Code'],
  ['identification', 'Identification'],
];
const matches = (key) => (item) => key === 'all' || item.kind === key;

export async function viewHistory() {
  setTitle('History');
  const all = await api.history();
  if (state.view !== 'history') return;
  const filter = state.historyFilter || 'all';
  const items = all.filter(matches(filter));
  const filterBar = h(
    'div',
    { class: 'seg', role: 'group', 'aria-label': 'Show' },
    FILTERS.map(([key, label]) =>
      h('button', {
        class: `seg-button${filter === key ? ' active' : ''}`,
        'aria-pressed': String(filter === key),
        onclick: () => {
          state.historyFilter = key;
          viewHistory();
        },
        text: `${label} (${all.filter(matches(key)).length})`,
      })
    )
  );
  const body = items.length
    ? h(
        'div',
        { class: 'card list-card' },
        items.map((item) =>
          item.kind === 'code' ? codeHistoryRow(item) : item.kind === 'identification' ? identHistoryRow(item) : h(
            'button',
            { class: 'list-row', onclick: () => openHistoryItem(item.file) },
            h('span', { class: `pill level`, text: item.mode === 'mistakes' ? 'mistakes' : item.level }),
            h(
              'span',
              { class: 'lr-main' },
              h('span', { class: 'lr-title', text: attemptName(item) }),
              h('span', {
                class: 'lr-sub',
                text: [formatDate(item.timestamp), item.graderModel ? item.graderModel.label : '', item.complete ? null : `${item.questionCount - item.gradedCount} not reviewed`]
                  .filter(Boolean)
                  .join('  ·  '),
              })
            ),
            h('span', { class: 'lr-score' }, scoreText(item.totalScore), h('small', { text: ' /100' }))
          )
        )
      )
    : filter === 'code'
      ? emptyState('🧩', 'No code practice yet', 'Finish a Code practice try. Every try is saved here, newest first.', 'Code practice', () => go('code-levels'))
      : filter === 'identification'
        ? emptyState('🔤', 'No identification runs yet', 'Finish an Identification session. Every run is saved here, newest first.', 'Identification', () => go('ident'))
        : emptyState('🗂️', 'No tries yet', 'Finish a quiz and submit it for review. Every try is saved here, newest first.', 'Pick a level', () => go('levels'));

  show(
    pageShell(
      { crumbs: 'Practice  /  History', wide: true },
      h(
        'div',
        { class: 'page-head' },
        h('h1', { text: 'History' }),
        h('p', { class: 'lead', text: `Every try, newest first. Open one to see your answers side by side with the model answers and the review. Files are saved in ${state.resultsDir}.` })
      ),
      all.length ? filterBar : null,
      body
    )
  );
}

export async function openHistoryItem(file) {
  const data = await api.attempt(file);
  if (data) openResults(data, file, 'history');
}

register('history', viewHistory);
