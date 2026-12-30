// Dialogs: a yes/no confirmation, and a "type this phrase" gate.
import { $, h } from './dom.js';

function openModal(build) {
  return new Promise((resolve) => {
    const root = $('modal-root');
    const close = (value) => {
      root.textContent = '';
      document.removeEventListener('keydown', onKey);
      resolve(value);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') close(false);
    };
    document.addEventListener('keydown', onKey);
    const { body, focus } = build(close);
    root.append(
      h('div', { class: 'modal-backdrop', onclick: (e) => e.target === e.currentTarget && close(false) }, h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, body))
    );
    if (focus) focus.focus();
  });
}

export function confirmModal({ title, body, confirm, cancel = 'Cancel', danger }) {
  return openModal((close) => {
    const ok = h('button', { class: 'primary-button', onclick: () => close(true), text: confirm });
    if (danger) ok.style.background = 'var(--text)';
    return {
      body: [h('h2', { text: title }), h('p', { text: body }), h('div', { class: 'button-row' }, h('button', { class: 'secondary-button', onclick: () => close(false), text: cancel }), ok)],
      focus: ok,
    };
  });
}

// Resolves to the typed text when the phrase matches (checked by isMatch), or false.
// Pasting and dropping text are blocked: the phrase has to be typed by hand.
export function typedPhraseModal({ title, body, phrase, confirm, cancel = 'Keep learning', isMatch }) {
  return openModal((close) => {
    const input = h('input', {
      type: 'text',
      class: 'phrase-input',
      placeholder: phrase,
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': `Type "${phrase}" to continue`,
    });
    const ok = h('button', { class: 'primary-button', disabled: true, text: confirm });
    const submit = () => {
      if (isMatch(input.value)) close(input.value);
    };
    const block = (event) => event.preventDefault();
    input.addEventListener('paste', block);
    input.addEventListener('drop', block);
    input.addEventListener('input', () => {
      ok.disabled = !isMatch(input.value);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') submit();
    });
    ok.addEventListener('click', submit);
    return {
      body: [
        h('h2', { text: title }),
        h('p', { text: body }),
        h('p', { class: 'phrase-ask' }, 'Type ', h('strong', { text: phrase }), ' to continue.'),
        input,
        h('div', { class: 'button-row' }, h('button', { class: 'secondary-button', onclick: () => close(false), text: cancel }), ok),
      ],
      focus: input,
    };
  });
}
