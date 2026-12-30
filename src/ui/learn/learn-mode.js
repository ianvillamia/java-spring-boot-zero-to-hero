// Learn mode: the course. A sidebar of parts and lessons with read marks and progress,
// the lesson itself, and Back/Next. Each part ends with its Part Quiz (2.7 · Part 2 Quiz
// after 2.6), with the best score as a badge; nothing is ever locked. It reopens at the
// last lesson and scroll position.
import { h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { prefs } from '../shared/format.js';
import { main, nav, setNavRenderer, setTitle, setSidebarHead, setSidebarFoot, pageShell, show } from '../shared/shell.js';
import { lessonContent, onMainScroll } from '../shared/lesson-content.js';
import { sidebarEntries } from '../../core/part-quiz/course-links.js';
import { openPartQuiz } from './part-quiz.js';

const api = window.api.learn;

const state = {
  overview: null, // { catalog, read, progress, resumePath, quizzes }
  lesson: null, // the open lesson (from api.open)
  quiz: null, // the part id of the open Part Quiz (instead of a lesson)
  expanded: new Set(JSON.parse(prefs.get('learn:expanded') || '[]')),
};

let active = false;
let stopScroll = () => {};
let saveTimer = 0;

export async function startLearn({ path } = {}) {
  active = true;
  setNavRenderer(renderNav);
  setSidebarHead('Java Spring Boot: Zero to Hero');
  state.overview = await api.overview();
  await openLesson(path || state.overview.resumePath, { restoreScroll: !path });
}

export function stopLearn() {
  rememberScroll();
  active = false;
  stopScroll();
  clearTimeout(saveTimer);
}

// ---------- sidebar ----------

const isRead = (path) => state.overview.read.includes(path);

function toggleExpanded(id) {
  if (state.expanded.has(id)) state.expanded.delete(id);
  else state.expanded.add(id);
  prefs.set('learn:expanded', JSON.stringify([...state.expanded]));
  renderNav();
}

function lessonRow(lesson) {
  const here = state.lesson && state.lesson.path === lesson.path;
  return h(
    'button',
    { class: `row lesson-row${here ? ' active' : ''}${isRead(lesson.path) ? ' read' : ''}`, onclick: () => openLesson(lesson.path), title: lesson.title },
    h('span', { class: 'lesson-num', text: lesson.number || '·' }),
    h('span', { class: 'label', text: lesson.title }),
    isRead(lesson.path) ? h('span', { class: 'read-mark', 'aria-label': 'read' }, svg(ICONS.check, 14)) : null
  );
}

// A Part Quiz row: like a lesson row, with the best score as a badge (a check once it passed).
function quizRow(entry) {
  const here = state.quiz === entry.partId;
  const { badge } = entry;
  return h(
    'button',
    { class: `row lesson-row part-quiz-row${here ? ' active' : ''}`, onclick: () => openQuiz(entry.partId), title: entry.title, dataset: { part: entry.partId } },
    h('span', { class: 'lesson-num', text: entry.number }),
    h('span', { class: 'label', text: entry.title }),
    badge
      ? h(
          'span',
          { class: `quiz-badge${badge.passed ? ' passed' : ''}`, title: badge.passed ? `Passed · best ${badge.text}` : `Best ${badge.text}` },
          badge.passed ? svg(ICONS.check, 12) : null,
          badge.text
        )
      : null
  );
}

function renderNav() {
  const { catalog, progress, quizzes } = state.overview;
  const currentPart = state.quiz || (state.lesson && state.lesson.part ? state.lesson.part.id : null);
  nav.textContent = '';
  nav.append(h('div', { class: 'nav-label', text: 'Start here' }), ...catalog.start.map(lessonRow));
  nav.append(h('div', { class: 'nav-label', text: 'Course' }));
  for (const part of catalog.parts) {
    const p = progress.parts[part.id];
    const open = state.expanded.has(part.id) || part.id === currentPart;
    nav.append(
      h(
        'button',
        { class: `row part-row${open ? ' open' : ''}${p.read === p.total ? ' complete' : ''}`, onclick: () => toggleExpanded(part.id), 'aria-expanded': String(open) },
        h('span', { class: 'chevron', 'aria-hidden': 'true' }, svg('<path d="M8 5l5 5-5 5"/>', 12)),
        h('span', { class: 'label', text: part.code === 'E' ? 'Extra' : `${part.code} · ${part.title}` }),
        h('span', { class: 'part-meter', title: `${p.read} of ${p.total} read` }, h('span', { style: `width:${p.percent}%` }))
      )
    );
    if (open) nav.append(h('div', { class: 'part-lessons' }, sidebarEntries(part, quizzes).map((entry) => (entry.kind === 'quiz' ? quizRow(entry) : lessonRow(entry)))));
  }
  setSidebarFoot(
    h(
      'div',
      { class: 'learn-progress' },
      h('div', { class: 'learn-progress-text' }, h('strong', { text: `${progress.overall.read} of ${progress.overall.total}` }), ' lessons read'),
      h('div', { class: 'progress-track' }, h('div', { class: 'progress-fill', style: `width:${progress.overall.percent}%` }))
    )
  );
}

// ---------- the lesson ----------

// A pager entry is a lesson ({ path }) or a Part Quiz ({ quiz: partId }).
const goTo = (entry) => (entry.quiz ? openQuiz(entry.quiz) : openLesson(entry.path, { restoreScroll: false }));

function pager(prev, next) {
  return h(
    'footer',
    { class: 'pager' },
    prev ? h('button', { class: 'prev', onclick: () => goTo(prev) }, h('span', { class: 'hint', text: '← Back' }), h('span', { class: 'title', text: prev.title })) : h('div', { class: 'spacer' }),
    next ? h('button', { class: 'next', onclick: () => goTo(next) }, h('span', { class: 'hint', text: 'Next →' }), h('span', { class: 'title', text: next.title })) : h('div', { class: 'spacer' })
  );
}

async function openLesson(path, { restoreScroll = true, anchor = null } = {}) {
  const lesson = await api.open(path);
  if (!lesson || !active) return;
  rememberScroll();
  stopScroll();
  state.quiz = null;
  state.lesson = lesson;
  api.remember({ path: lesson.path });
  setTitle(lesson.title);

  const { article, outline, update } = lessonContent({
    html: lesson.html,
    path: lesson.path,
    onLessonLink: (next, hash) => openLesson(next, { restoreScroll: false, anchor: hash }),
    openExternal: window.api.openExternal,
  });

  const readButton = h('button', {
    class: lesson.isRead ? 'secondary-button read-toggle done' : 'primary-button read-toggle',
    onclick: () => markRead(!state.lesson.isRead),
    text: lesson.isRead ? '✓ Read · mark as unread' : 'Mark as read',
  });
  const crumbs = lesson.part ? (lesson.part.code === 'E' ? 'Extra' : `Part ${lesson.part.code}  /  ${lesson.part.title}`) : 'Start here';
  const showRead = Boolean(lesson.part);
  show(pageShell({ crumbs, aside: outline }, article, showRead ? h('div', { class: 'read-row' }, readButton) : null, pager(lesson.prev, lesson.next)));

  if (anchor) {
    const target = document.getElementById(anchor);
    if (target) target.scrollIntoView({ block: 'start' });
  } else if (restoreScroll && lesson.scroll) {
    main.scrollTop = lesson.scroll * Math.max(0, main.scrollHeight - main.clientHeight);
  }
  update();
  stopScroll = onMainScroll(() => {
    update();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(rememberScroll, 400);
  });
}

// ---------- the Part Quiz ----------

async function openQuiz(partId) {
  if (!active) return;
  rememberScroll();
  stopScroll();
  clearTimeout(saveTimer);
  state.lesson = null;
  state.quiz = partId;
  await openPartQuiz(partId, {
    isCurrent: () => active && state.quiz === partId,
    openLesson: (path) => openLesson(path, { restoreScroll: false }),
    pager,
    onSaved: quizSaved,
  });
}

// A saved result (of any part's quiz): its sidebar badge updates straight away.
function quizSaved(partId, status) {
  if (!state.overview) return;
  const quizzes = state.overview.quizzes || {};
  if (quizzes[partId]) quizzes[partId] = { ...quizzes[partId], attempts: status.attempts, best: status.best, passed: status.passed, badge: status.badge };
  if (active) renderNav();
}

function rememberScroll() {
  if (!active || !state.lesson) return;
  const max = main.scrollHeight - main.clientHeight;
  api.remember({ path: state.lesson.path, scroll: max > 0 ? main.scrollTop / max : 0 });
}

async function markRead(read) {
  const out = await api.markRead(state.lesson.path, read);
  state.overview.read = out.read;
  state.overview.progress = out.progress;
  state.lesson.isRead = read;
  const button = document.querySelector('.read-toggle');
  if (button) {
    button.className = read ? 'secondary-button read-toggle done' : 'primary-button read-toggle';
    button.textContent = read ? '✓ Read · mark as unread' : 'Mark as read';
  }
  renderNav();
}

window.addEventListener('beforeunload', rememberScroll);
