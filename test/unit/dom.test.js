// The tiny DOM helpers in src/ui/shared/dom.js, run against a small fake DOM (the app has no
// DOM library; these tests only need elements, text nodes and textContent).
//
// Guards the "Also accepted: ,[object HTMLElement]" bug: the Part Quiz review and the Practice
// Identification result built their alias lists as nested [separator, <code>] pairs, and h()
// stringified each pair instead of appending it.
import test from 'node:test';
import assert from 'node:assert/strict';

class FakeNode {}

class FakeText extends FakeNode {
  constructor(text) {
    super();
    this.data = String(text);
  }
  get textContent() {
    return this.data;
  }
}

class FakeElement extends FakeNode {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.childNodes = [];
    this.attributes = {};
    this.dataset = {};
    this.className = '';
  }
  // So String(element) reads like a real browser element would.
  get [Symbol.toStringTag]() {
    return 'HTMLElement';
  }
  append(...nodes) {
    for (const node of nodes) this.childNodes.push(node instanceof FakeNode ? node : new FakeText(node));
  }
  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(value) {
    this.childNodes = value === '' ? [] : [new FakeText(value)];
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  addEventListener() {}
  get children() {
    return this.childNodes.filter((n) => n instanceof FakeElement);
  }
}

globalThis.Node = FakeNode;
globalThis.document = {
  createElement: (tag) => new FakeElement(tag),
  createTextNode: (text) => new FakeText(text),
};

const { h, codeList } = await import('../../src/ui/shared/dom.js');

const codesIn = (el) => el.children.filter((c) => c.tagName === 'CODE').map((c) => c.textContent);

test('h appends elements nested two arrays deep instead of stringifying them', () => {
  // The exact shape the alias lists used: [[separator, <code>], [separator, <code>]].
  const aliases = ['DI', 'constructor injection'];
  const p = h('p', {}, 'Also accepted: ', aliases.map((a, k) => [k ? ', ' : '', h('code', { text: a })]));

  assert.equal(p.textContent, 'Also accepted: DI, constructor injection');
  assert.doesNotMatch(p.textContent, /\[object /);
  assert.deepEqual(codesIn(p), ['DI', 'constructor injection']);
});

test('h skips null, undefined and false at any depth', () => {
  const p = h('p', {}, 'a', [null, ['b', undefined, [false, 'c']]]);
  assert.equal(p.textContent, 'abc');
});

test('codeList: one alias is a single <code> with no separator', () => {
  const p = h('p', { class: 'pq-aliases' }, 'Also accepted: ', codeList(['DI']));

  assert.equal(p.textContent, 'Also accepted: DI');
  assert.deepEqual(codesIn(p), ['DI']);
});

test('codeList: several aliases are <code> tags joined by ", " with no leading comma', () => {
  const p = h('p', { class: 'pq-aliases' }, 'Also accepted: ', codeList(['DI', 'constructor injection', 'IoC']));

  assert.equal(p.textContent, 'Also accepted: DI, constructor injection, IoC');
  assert.doesNotMatch(p.textContent, /\[object /);
  assert.doesNotMatch(p.textContent, /:\s*,/);
  assert.deepEqual(codesIn(p), ['DI', 'constructor injection', 'IoC']);
});

test('codeList: the Practice Identification wording reads cleanly too', () => {
  const span = h('span', { class: 'ident-aliases' }, ' · also right: ', codeList(['@Autowired', 'autowiring']));

  assert.equal(span.textContent, ' · also right: @Autowired, autowiring');
  assert.deepEqual(codesIn(span), ['@Autowired', 'autowiring']);
});

test('codeList: an empty or missing list renders nothing', () => {
  assert.deepEqual(codeList([]), []);
  assert.deepEqual(codeList(undefined), []);
});

test('codeList keeps alias text as text, never as HTML', () => {
  const p = h('p', {}, codeList(['<b>x</b>']));
  assert.equal(p.textContent, '<b>x</b>');
  assert.deepEqual(codesIn(p), ['<b>x</b>']);
});
