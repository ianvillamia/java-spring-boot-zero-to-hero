// Practice: the quiz levels, the version picker, and answering a typed quiz.
// Answers autosave as a draft so closing the app loses nothing.
import { h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { lessonLabel, partName, scoreText } from '../shared/format.js';
import { confirmModal } from '../shared/modal.js';
import { pageShell, setTitle, show, stat } from '../shared/shell.js';
import { api, state } from './state.js';
import { go, register } from './router.js';
import { LEVEL_TEXT, versionName } from './labels.js';
import { renderNav } from './nav.js';

export function viewLevels() {
  setTitle('Levels');
  const banner = state.quiz && !state.review
    ? h(
        'div',
        { class: 'banner' },
        h(
          'div',
          { class: 'banner-text' },
          h('strong', {
            text: `Unfinished quiz: ${state.quiz.mode === 'mistakes' ? 'Mistakes retry' : LEVEL_TEXT[state.quiz.level].name} · ${versionName(state.quiz.version)}`,
          }),
          h('span', {
            text: `${state.quiz.answers.filter((a) => a.trim()).length} of ${state.quiz.questions.length} answered. Your answers were saved as a draft.`,
          })
        ),
        h('button', { class: 'secondary-button', onclick: discardDraft, text: 'Discard' }),
        h('button', { class: 'primary-button', onclick: () => go('quiz'), text: 'Resume' })
      )
    : null;

  const cards = state.levels.map((lvl) => {
    const text = LEVEL_TEXT[lvl.level];
    return h(
      'button',
      { class: 'card level-card', onclick: () => go('version', lvl.level) },
      h(
        'div',
        { class: 'level-top' },
        h('h2', { text: text.name }),
        h('span', { class: 'level-dots', 'aria-hidden': 'true' }, [1, 2, 3].map((n) => h('span', { class: n <= text.dots ? 'on' : '' })))
      ),
      h('p', { class: 'level-desc', text: text.desc }),
      h('div', { class: 'chips' }, lvl.parts.map((p) => h('span', { class: 'chip', text: partName(p) }))),
      h('div', { class: 'stats' }, stat('Best', scoreText(lvl.bestScore)), stat('Last', scoreText(lvl.lastScore)), stat('Tries', String(lvl.attempts))),
      h('div', { class: 'start-row' }, h('span', { text: `${lvl.questionsPerVersion} questions` }), h('span', { text: 'Start →' }))
    );
  });

  show(
    pageShell(
      { crumbs: 'Practice  /  Levels', wide: true },
      h(
        'div',
        { class: 'page-head' },
        h('h1', { text: 'Pick a level' }),
        h('p', {
          class: 'lead',
          text: 'Each quiz has 25 interview-style questions. Type every answer in your own words. Nothing is graded until you submit, then an AI reviewer goes through each answer with you.',
        })
      ),
      banner,
      h('div', { class: 'level-grid' }, cards)
    )
  );
}

export async function discardDraft() {
  const ok = await confirmModal({
    title: 'Discard this quiz?',
    body: 'Your unsaved answers for this quiz will be deleted. Finished tries in History are not affected.',
    confirm: 'Discard',
    danger: true,
  });
  if (!ok) return;
  state.quiz = null;
  await api.clearDraft('quiz');
  go('levels');
}

// ---------- Version picker ----------

export function viewVersionPicker(level) {
  const text = LEVEL_TEXT[level];
  const lvl = state.levels.find((l) => l.level === level);
  setTitle(`${text.name} · choose a version`);
  const versions = [
    { id: 'v1', name: 'Version 1', desc: 'The first wording of each question.' },
    { id: 'v2', name: 'Version 2', desc: 'Same ideas, asked a different way.' },
    { id: 'v3', name: 'Version 3', desc: 'Same ideas, a third way of asking.' },
    { id: 'random', name: 'Random', desc: 'Let the app pick one of the three.' },
  ];
  show(
    pageShell(
      { crumbs: `Practice  /  Levels  /  ${text.name}`, wide: true },
      h('button', { class: 'back-link', onclick: () => go('levels') }, svg(ICONS.back), 'All levels'),
      h(
        'div',
        { class: 'page-head' },
        h('h1', { text: `${text.name}: pick a version` }),
        h('p', { class: 'lead', text: `${text.desc} ${lvl ? lvl.questionsPerVersion : 25} questions.` })
      ),
      h(
        'div',
        { class: 'version-grid' },
        versions.map((v) =>
          h(
            'button',
            { class: 'card version-card', onclick: () => startQuiz(level, v.id) },
            h('span', { class: 'v-name', text: v.name }),
            h('span', { class: 'v-desc', text: v.desc }),
            h('span', { class: 'v-meta', text: '25 typed answers' })
          )
        )
      ),
      h(
        'div',
        { class: 'note' },
        'All three versions cover the same 25 ideas in the same order, but every question is worded differently. Taking all three helps you spot the idea behind a question, whatever words an interviewer uses.'
      )
    )
  );
}

async function replaceDraftOk() {
  if (!state.quiz || state.review) return true;
  return confirmModal({
    title: 'Replace your unfinished quiz?',
    body: 'You have a quiz in progress. Starting a new one deletes its draft answers.',
    confirm: 'Start new quiz',
    cancel: 'Keep it',
  });
}

export async function startQuiz(level, version) {
  if (!(await replaceDraftOk())) return;
  const quiz = await api.loadQuiz(level, version);
  if (!quiz) return;
  beginQuiz(quiz);
}

export async function startMistakesQuiz() {
  if (!(await replaceDraftOk())) return;
  const quiz = await api.loadMistakesQuiz();
  if (!quiz || !quiz.questions.length) return;
  beginQuiz(quiz);
}

export function beginQuiz(quiz) {
  state.review = null;
  state.quiz = { ...quiz, answers: quiz.questions.map(() => ''), index: 0, startedAt: new Date().toISOString() };
  saveDraftNow();
  go('quiz');
}

// ---------- drafts ----------

let draftTimer = 0;

function draftPayload() {
  const q = state.quiz;
  return {
    level: q.level,
    version: q.version,
    chosenAs: q.chosenAs,
    mode: q.mode,
    title: q.title,
    questions: q.questions,
    answers: q.answers,
    index: q.index,
    startedAt: q.startedAt,
    savedAt: new Date().toISOString(),
  };
}

export async function saveDraftNow() {
  clearTimeout(draftTimer);
  draftTimer = 0;
  if (!state.quiz) return;
  const ok = await api.saveDraft('quiz', draftPayload());
  state.draftSaved = ok ? Date.now() : null;
  const el = document.querySelector('.saved-state');
  if (el) {
    el.classList.remove('saving');
    el.textContent = ok ? 'Draft saved' : 'Could not save draft';
  }
}

function scheduleDraftSave() {
  const el = document.querySelector('.saved-state');
  if (el) {
    el.classList.add('saving');
    el.textContent = 'Saving…';
  }
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraftNow, 400);
}

window.addEventListener('beforeunload', () => {
  if (draftTimer && state.quiz) api.saveDraft('quiz', draftPayload());
});

// ---------- Quiz ----------

export function viewQuiz() {
  const quiz = state.quiz;
  if (!quiz) return go('levels');
  const total = quiz.questions.length;
  const i = Math.min(quiz.index, total - 1);
  const q = quiz.questions[i];
  const isLast = i === total - 1;
  const levelName = quiz.mode === 'mistakes' ? 'Mistakes retry' : LEVEL_TEXT[quiz.level].name;
  setTitle(`${levelName} · Question ${i + 1} of ${total}`);

  const answeredCount = () => quiz.answers.filter((a) => a.trim()).length;

  const textarea = h('textarea', {
    class: 'answer-box',
    placeholder: 'Type your answer here, in your own words…',
    spellcheck: 'true',
    'aria-label': `Answer for question ${i + 1}`,
  });
  textarea.value = quiz.answers[i] || '';

  const words = h('span', {});
  const countWords = () => {
    const n = textarea.value.trim() ? textarea.value.trim().split(/\s+/).length : 0;
    words.textContent = `${n} word${n === 1 ? '' : 's'}`;
  };
  countWords();

  const metaRight = h('span', { text: `${answeredCount()} answered` });
  const navItems = [];

  textarea.addEventListener('input', () => {
    quiz.answers[i] = textarea.value;
    countWords();
    metaRight.textContent = `${answeredCount()} answered`;
    if (navItems[i]) navItems[i].classList.toggle('answered', !!textarea.value.trim());
    outlineCount.textContent = `${answeredCount()}/${total}`;
    outlineBar.style.width = `${(answeredCount() / total) * 100}%`;
    scheduleDraftSave();
    renderNavSoon();
  });

  const move = (to) => {
    quiz.answers[i] = textarea.value;
    quiz.index = Math.max(0, Math.min(total - 1, to));
    saveDraftNow();
    viewQuiz();
  };

  // Right panel: the question list, built like md-viewer's "On this page" panel.
  const outlineCount = h('span', { id: 'progress-pct', text: `${answeredCount()}/${total}` });
  const outlineBar = h('div', { id: 'progress-bar', style: `width:${(answeredCount() / total) * 100}%` });
  const list = h('ol', { id: 'outline-list' });
  quiz.questions.forEach((item, n) => {
    const li = h(
      'li',
      { class: `${quiz.answers[n].trim() ? 'answered' : ''}${n === i ? ' here' : ''}`, onclick: () => move(n), title: item.question },
      h('span', { class: 'marker', text: '✓' }),
      h('span', { class: 'q-num', text: n + 1 }),
      h('span', { class: 'q-topic', text: item.question.split(/\s+/).slice(0, 6).join(' ') + '…' })
    );
    navItems.push(li);
    list.append(li);
  });
  const aside = h(
    'aside',
    { class: 'outline' },
    h('div', { class: 'outline-head' }, h('span', { text: 'Questions' }), outlineCount),
    h('div', { class: 'progress-track' }, outlineBar),
    list,
    h('div', { class: 'outline-foot' }, h('button', { class: 'secondary-button small-button', onclick: submitQuiz, text: 'Submit for review' }))
  );

  const prev =
    i > 0
      ? h(
          'button',
          { class: 'prev', onclick: () => move(i - 1) },
          h('span', { class: 'hint', text: '← Back' }),
          h('span', { class: 'title', text: `Question ${i}` })
        )
      : h('div', { class: 'spacer' });
  const next = isLast
    ? h(
        'button',
        { class: 'next submit', onclick: submitQuiz },
        h('span', { class: 'hint', text: 'All done?' }),
        h('span', { class: 'title', text: 'Submit for review' })
      )
    : h(
        'button',
        { class: 'next', onclick: () => move(i + 1), title: 'Next (⌘↵)' },
        h('span', { class: 'hint', text: 'Next →' }),
        h('span', { class: 'title', text: `Question ${i + 2}` })
      );

  textarea.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (isLast) submitQuiz();
      else move(i + 1);
    }
  });

  show(
    pageShell(
      {
        crumbs: quiz.mode === 'mistakes' ? 'Review mistakes  /  Retry' : `${levelName}  /  ${versionName(quiz.version)}${quiz.chosenAs === 'random' ? ' (random)' : ''}`,
        aside,
      },
      h('div', { class: 'quiz-meta' }, h('span', { class: 'counter', text: `Question ${i + 1} of ${total}` }), metaRight),
      h('div', { class: 'quiz-track' }, h('div', { style: `width:${((i + 1) / total) * 100}%` })),
      h('span', { class: 'source-label', title: q.source }, svg(ICONS.book, 13), lessonLabel(q.source)),
      h('h2', { class: 'question-text', text: q.question }),
      textarea,
      h(
        'div',
        { class: 'answer-foot' },
        h('span', { class: 'saved-state', text: state.draftSaved ? 'Draft saved' : 'Answers save as you type' }),
        h('span', { text: 'Nothing is graded until you submit.' }),
        words
      ),
      h('footer', { class: 'pager' }, prev, next)
    )
  );
  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
}

let navTimer = 0;
export function renderNavSoon() {
  clearTimeout(navTimer);
  navTimer = setTimeout(renderNav, 300);
}

export async function submitQuiz() {
  const quiz = state.quiz;
  if (!quiz) return;
  const blanks = quiz.answers.map((a, n) => (a.trim() ? null : n + 1)).filter(Boolean);
  if (blanks.length) {
    const list = blanks.length > 8 ? `${blanks.slice(0, 8).join(', ')} and ${blanks.length - 8} more` : blanks.join(', ');
    const ok = await confirmModal({
      title: `${blanks.length} ${blanks.length === 1 ? 'answer is' : 'answers are'} blank`,
      body: `Question${blanks.length === 1 ? '' : 's'} ${list} ${blanks.length === 1 ? 'has' : 'have'} no answer. Blank answers are marked "not yet" with a score of 0. Submit anyway?`,
      confirm: 'Submit anyway',
      cancel: 'Keep writing',
    });
    if (!ok) return;
  }
  await saveDraftNow();
  const payload = {
    level: quiz.level,
    version: quiz.version,
    chosenAs: quiz.chosenAs,
    mode: quiz.mode,
    questions: quiz.questions.map((q, n) => ({ ...q, answer: quiz.answers[n] })),
  };
  const { sessionId, attempt } = await api.startReview(payload);
  state.review = { sessionId, attempt, file: null, done: false, failed: null };
  go('review');
}

register('levels', viewLevels);
register('version', viewVersionPicker);
register('quiz', viewQuiz);
