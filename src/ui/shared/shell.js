// The window frame shared by both modes: title bar, sidebar, text size, page layout.
// Each mode supplies its own sidebar contents through setNavRenderer().
import { $, h, svg } from './dom.js';
import { prefs } from './format.js';

export const main = $('main');
export const nav = $('nav');
const appName = 'Java Spring Boot: Zero to Hero';

let renderNav = () => {};
export function setNavRenderer(fn) {
  renderNav = fn;
}
export const refreshNav = () => renderNav();

export function setTitle(text) {
  $('titlebar-text').textContent = text || appName;
  document.title = text ? `${text} · ${appName}` : appName;
}

export function setSidebarHead(text) {
  $('folder-name').textContent = text;
}

export function setSidebarFoot(...children) {
  const foot = $('sidebar-foot');
  foot.textContent = '';
  foot.append(...children);
}

export function navRow({ label, icon, count, active, onClick, extraClass, title }) {
  return h(
    'button',
    { class: `row${active ? ' active' : ''}${extraClass ? ' ' + extraClass : ''}`, onclick: onClick, title: title || label },
    icon ? h('span', { class: 'nav-icon' }, svg(icon)) : null,
    h('span', { class: 'label', text: label }),
    count !== null && count !== undefined && count !== '' ? h('span', { class: 'count', text: count }) : null
  );
}

export function pageShell({ crumbs, wide, aside }, ...content) {
  const body = h('div', { class: `page-body${wide ? ' wide' : ''}` }, crumbs ? h('div', { class: 'crumbs', text: crumbs }) : null, ...content);
  return h('div', { class: 'page' }, body, aside || null);
}

export function show(node, { keepScroll } = {}) {
  const scroll = main.scrollTop;
  main.textContent = '';
  main.append(node);
  main.scrollTop = keepScroll ? scroll : 0;
  renderNav();
}

export function stat(label, value) {
  return h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: label }), h('span', { class: `stat-value${value === '–' ? ' muted' : ''}`, text: value }));
}

export function emptyState(emoji, title, text, action, onAction) {
  return h(
    'div',
    { class: 'card empty-state' },
    h('div', { class: 'empty-emoji', text: emoji }),
    h('h2', { text: title }),
    h('p', { text }),
    action ? h('button', { class: 'primary-button', onclick: onAction, text: action }) : null
  );
}

// ---------- sidebar and text size (like MD Viewer) ----------

const toggleButton = $('toggle-sidebar');
function setSidebar(visible) {
  document.body.classList.toggle('sidebar-hidden', !visible);
  toggleButton.setAttribute('aria-pressed', String(visible));
  toggleButton.title = (visible ? 'Hide menu' : 'Show menu') + ' (⌘\\)';
  $('sidebar').inert = !visible;
  prefs.set('ui:sidebar', visible ? 'shown' : 'hidden');
}
const sidebarVisible = () => !document.body.classList.contains('sidebar-hidden');

const SIZE = { min: 16, max: 26, step: 2, start: 20 };
const smaller = $('text-smaller');
const bigger = $('text-bigger');
function setReadingSize(px) {
  const size = Math.min(SIZE.max, Math.max(SIZE.min, px));
  document.documentElement.style.setProperty('--reading-size', size + 'px');
  smaller.disabled = size <= SIZE.min;
  bigger.disabled = size >= SIZE.max;
  smaller.title = `Smaller text (now ${size}px)`;
  bigger.title = `Bigger text (now ${size}px)`;
  prefs.set('ui:reading-size', String(size));
  return size;
}

export function initShell() {
  toggleButton.addEventListener('click', () => setSidebar(!sidebarVisible()));
  $('collapse-sidebar').addEventListener('click', () => setSidebar(false));
  $('expand-sidebar').addEventListener('click', () => setSidebar(true));
  setSidebar(prefs.get('ui:sidebar') !== 'hidden');

  let readingSize = setReadingSize(Number(prefs.get('ui:reading-size')) || SIZE.start);
  smaller.addEventListener('click', () => (readingSize = setReadingSize(readingSize - SIZE.step)));
  bigger.addEventListener('click', () => (readingSize = setReadingSize(readingSize + SIZE.step)));

  window.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === '\\') {
      event.preventDefault();
      setSidebar(!sidebarVisible());
    }
  });
}
