// Turns a rendered lesson into the MD Viewer look: heading ids, wrapped tables,
// bold "quoted" terms, an "On this page" outline with reading progress, and
// in-app links between lessons.
import { h } from './dom.js';
import { main } from './shell.js';

function slug(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

export function decorate(root) {
  const seen = new Map();
  for (const heading of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const base = slug(heading.textContent) || 'section';
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    heading.id = n ? `${base}-${n}` : base;
  }
  for (const table of root.querySelectorAll('table')) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    table.replaceWith(wrap);
    wrap.append(table);
  }
  for (const box of root.querySelectorAll('input[type="checkbox"]')) {
    box.addEventListener('click', (event) => event.preventDefault());
  }
  wrapQuoted(root);
}

// Lesson text uses "quotes" for speech and terms. Show those in bold (as md-viewer does).
function wrapQuoted(root) {
  const skip = new Set(['PRE', 'CODE', 'KBD', 'SAMP', 'SCRIPT', 'STYLE', 'TEXTAREA', 'STRONG', 'B']);
  const quoted = /"([^"\n]+)"|“([^”\n]+)”|«([^»\n]+)»/g;
  const nodes = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!/["“«]/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
      for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
        if (skip.has(el.tagName)) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
  for (const node of nodes) {
    const text = node.nodeValue;
    quoted.lastIndex = 0;
    if (!quoted.test(text)) continue;
    quoted.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let match;
    while ((match = quoted.exec(text))) {
      if (match.index > last) frag.append(text.slice(last, match.index));
      const strong = document.createElement('strong');
      strong.textContent = match[0];
      frag.append(strong);
      last = match.index + match[0].length;
    }
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

// Builds the article and its outline. onLessonLink(path) opens another lesson;
// returns { article, outline, update } where update() refreshes progress on scroll.
export function lessonContent({ html, path, onLessonLink, openExternal }) {
  const article = h('article', { id: 'content', class: 'md', html });
  decorate(article);

  const list = h('ol', { id: 'outline-list' });
  const pct = h('span', { id: 'progress-pct', text: '0%' });
  const bar = h('div', { id: 'progress-bar' });
  const outline = h(
    'aside',
    { class: 'outline' },
    h('div', { class: 'outline-head' }, h('span', { text: 'On this page' }), pct),
    h('div', { class: 'progress-track' }, bar),
    list
  );
  const items = [];
  for (const heading of article.querySelectorAll('h2')) {
    const item = h('li', { onclick: () => heading.scrollIntoView({ block: 'start' }) }, h('span', { class: 'marker', text: '✓' }), h('span', { text: heading.textContent }));
    list.append(item);
    items.push({ heading, item });
  }
  outline.hidden = items.length < 2;

  const update = () => {
    const top = main.scrollTop;
    const max = main.scrollHeight - main.clientHeight;
    const value = max > 0 ? Math.min(100, Math.round((top / max) * 100)) : 100;
    bar.style.width = value + '%';
    pct.textContent = value + '%';
    const mainTop = main.getBoundingClientRect().top;
    let here = -1;
    items.forEach(({ heading }, index) => {
      if (heading.getBoundingClientRect().top - mainTop <= 120) here = index;
    });
    if (value === 100) here = items.length - 1;
    items.forEach(({ item }, index) => {
      item.classList.toggle('done', index <= here);
      item.classList.toggle('here', index === here);
    });
    return value;
  };

  article.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute('href');
    if (!href) return;
    if (/^(https?:|mailto:)/i.test(href)) return void openExternal(href);
    if (href.startsWith('#')) {
      const target = document.getElementById(decodeURIComponent(href.slice(1)));
      if (target) target.scrollIntoView({ block: 'start' });
      return;
    }
    const url = new URL(href, new URL('file:///course/' + path));
    if (url.pathname.startsWith('/course/') && url.pathname.endsWith('.md')) {
      onLessonLink(decodeURIComponent(url.pathname.slice('/course/'.length)), url.hash ? decodeURIComponent(url.hash.slice(1)) : null);
    }
  });

  return { article, outline, update };
}

// Calls fn at most once per frame while #main scrolls. Returns a stop function.
export function onMainScroll(fn) {
  let frame = 0;
  const listener = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      fn();
    });
  };
  main.addEventListener('scroll', listener);
  return () => main.removeEventListener('scroll', listener);
}
