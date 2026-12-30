// Practice: quiz answers and code snippets to practise again.
import { h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { formatDate, lessonLabel } from '../shared/format.js';
import { emptyState, pageShell, setTitle, show } from '../shared/shell.js';
import { api, state } from './state.js';
import { go, register } from './router.js';
import { VERDICT_TEXT, versionName } from './labels.js';
import { openResults, pointList } from './review.js';
import { startMistakesQuiz } from './levels-and-quiz.js';
import { codeMistakesSection } from './code.js';
import { openLesson } from './lesson.js';

export async function viewMistakes() {
  setTitle('Review mistakes');
  const [items, code] = await Promise.all([api.mistakes(), codeMistakesSection()]);
  if (state.view !== 'mistakes') return;
  const unique = new Set(items.map((m) => m.id)).size;
  state.mistakesCount = unique + code.count;

  const body = items.length
    ? items.map((m) =>
        h(
          'div',
          { class: 'card mistake-card' },
          h(
            'div',
            { class: 'result-head' },
            h('span', { class: `pill ${m.verdict}`, text: `${VERDICT_TEXT[m.verdict]} · ${m.score}` }),
            h('span', { class: 'pill level', text: m.level }),
            h('span', { class: 'r-topic', text: m.topic }),
            h('button', { class: 'source-label', onclick: () => openLesson(m.source) }, svg(ICONS.book, 13), lessonLabel(m.source))
          ),
          h('p', { class: 'result-question', text: m.question }),
          m.whatYouMissed && m.whatYouMissed.length ? pointList('missed', 'What you missed', m.whatYouMissed.slice(0, 3), '') : null,
          m.tip ? h('p', { class: 'tip' }, h('strong', { text: 'Tip: ' }), m.tip) : null,
          h(
            'div',
            { class: 'button-row', style: 'justify-content:space-between' },
            h('span', { class: 'score-meta', text: `${versionName(m.version)} · ${formatDate(m.attemptTimestamp)}` }),
            h('button', { class: 'link-button', onclick: () => openMistakeAttempt(m.attemptFile, m.number), text: 'See the full review' })
          )
        )
      )
    : code.count
      ? null
      : emptyState('🌱', 'Nothing to review yet', 'Answers marked wrong or partly right, and code snippets with a missed blank, will show up here, newest first, so you can practise them again.', 'Pick a level', () => go('levels'));

  show(
    pageShell(
      { crumbs: 'Practice  /  Review mistakes', wide: true },
      h(
        'div',
        { class: 'page-head' },
        h('h1', { text: 'Review mistakes' }),
        h('p', {
          class: 'lead',
          text: items.length
            ? `${items.length} answer${items.length === 1 ? '' : 's'} marked wrong or partly right, newest first (${unique} different question${unique === 1 ? '' : 's'}). Retry them as a typed quiz, reviewed at the end like any other.`
            : code.count
              ? 'No quiz answers to review. Code snippets you missed are below.'
              : 'Your weak spots will collect here.',
        })
      ),
      items.length
        ? h(
            'div',
            { class: 'button-row', style: 'margin-bottom:24px' },
            h('button', { class: 'primary-button', onclick: startMistakesQuiz, text: `Retry these ${unique} question${unique === 1 ? '' : 's'}` }),
            code.count
              ? h('button', {
                  class: 'secondary-button',
                  onclick: () => document.querySelector('.code-mistakes').scrollIntoView({ block: 'start' }),
                  text: `Code snippets (${code.count}) ↓`,
                })
              : null
          )
        : null,
      body,
      code.node
    )
  );
}

export async function openMistakeAttempt(file, number) {
  const data = await api.attempt(file);
  if (!data) return;
  openResults(data, file, 'mistakes');
  const card = document.getElementById(`q-${number}`);
  if (card) card.scrollIntoView({ block: 'start' });
}

register('mistakes', viewMistakes);
