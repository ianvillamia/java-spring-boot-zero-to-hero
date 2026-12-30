// Practice: which AI model reviews quiz answers, and where files live.
import { h } from '../shared/dom.js';
import { pageShell, setTitle, show } from '../shared/shell.js';
import { api, state } from './state.js';
import { register } from './router.js';

export function viewSettings() {
  setTitle('Settings');
  const options = state.models.map((m) => {
    const selected = state.settings.graderModel === m.key;
    const input = h('input', { type: 'radio', name: 'grader', value: m.key, checked: selected });
    const choose = async () => {
      state.settings = await api.setSettings({ graderModel: m.key });
      viewSettings();
    };
    input.addEventListener('change', choose);
    return h(
      'label',
      { class: `card option${selected ? ' selected' : ''}` },
      input,
      h(
        'span',
        {},
        h('span', { class: 'o-title', text: `${m.label}${m.key === state.defaultModel ? ' (default)' : ''}` }),
        h('span', { class: 'o-desc' }, 'Runs ', h('code', { text: `--model ${m.id}` }))
      )
    );
  });

  show(
    pageShell(
      { crumbs: 'Practice  /  Settings' },
      h('div', { class: 'page-head' }, h('h1', { text: 'Settings' }), h('p', { class: 'lead', text: 'Choose which AI model reviews your answers.' })),
      h('div', { class: 'section-title', text: 'Reviewer model' }),
      h('div', { class: 'option-list' }, options),
      h(
        'div',
        { class: 'note' },
        'Every model gets identical review settings: the same rulebook ',
        h('code', { text: 'grader/GRADER.md' }),
        `${state.graderVersion ? ` (v${state.graderVersion})` : ''}, the same lesson text, the same `,
        `${state.timeoutSeconds}-second timeout and the same JSON format, at most ${state.maxParallel} at a time. The model only judges each key point; the app works out the score with a fixed formula, so the same judging gives the same score on any model. Switching the model changes only the `,
        h('code', { text: '--model' }),
        ' value. The list comes from ',
        h('code', { text: 'grader/models.json' }),
        '. The new choice applies to the next quiz you submit.'
      ),
      h('div', { class: 'section-title', text: 'Files' }),
      h(
        'div',
        { class: 'card path-row' },
        h('span', { class: 'pr-main' }, h('span', { class: 'pr-title', text: 'Results and history' }), h('code', { text: state.resultsDir, title: state.resultsDir })),
        h('button', { class: 'secondary-button small-button', onclick: () => api.showResults(), text: 'Show in Finder' })
      ),
      h(
        'div',
        { class: 'card path-row', style: 'margin-top:10px' },
        h('span', { class: 'pr-main' }, h('span', { class: 'pr-title', text: 'Course lessons (read only)' }), h('code', { text: state.courseDir, title: state.courseDir }))
      )
    )
  );
}

register('settings', viewSettings);
