// Practice: reading a question's source lesson without leaving Practice.
// "Study this in Learn mode" goes back to Learn at that lesson.
import { h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';

import { confirmModal } from '../shared/modal.js';
import { main, pageShell, setTitle, show } from '../shared/shell.js';
import { lessonContent, onMainScroll } from '../shared/lesson-content.js';
import { state } from './state.js';
import { go } from './router.js';

let ctx = null; // { path, returnTo: { view, scroll }, stop }

export async function openLesson(source) {
  const lesson = await window.api.learn.open(source);
  if (!lesson) {
    await confirmModal({ title: 'Lesson not found', body: `Couldn’t open ${source} in learning/.`, confirm: 'OK', cancel: 'Close' });
    return;
  }
  const returnTo = ctx ? ctx.returnTo : { view: state.view, scroll: main.scrollTop };
  if (ctx) ctx.stop();
  ctx = { path: lesson.path, returnTo, stop: () => {} };
  state.view = 'lesson';
  setTitle(lesson.label);

  const { article, outline, update } = lessonContent({
    html: lesson.html,
    path: lesson.path,
    onLessonLink: (next) => openLesson(next),
    openExternal: window.api.openExternal,
  });
  const study = h(
    'button',
    {
      class: 'secondary-button small-button',
      title: 'Leave Practice and open this lesson in Learn mode',
      onclick: () => window.dispatchEvent(new CustomEvent('jclaude:study', { detail: { path: lesson.path } })),
    },
    svg(ICONS.learn, 14),
    'Study this in Learn mode'
  );
  const crumbs = ['Course', ...lesson.path.split('/').slice(0, -1)].map((p) => p.replace(/[-_]+/g, ' ')).join('  /  ');
  show(pageShell({ crumbs, aside: outline }, h('div', { class: 'lesson-bar' }, h('button', { class: 'back-link', onclick: closeLesson }, svg(ICONS.back), 'Back'), study), article));
  update();
  ctx.stop = onMainScroll(update);
}

export function closeLesson() {
  const current = ctx;
  ctx = null;
  if (current) current.stop();
  const to = current ? current.returnTo : { view: 'levels', scroll: 0 };
  go(to.view);
  main.scrollTop = to.scroll || 0;
}

