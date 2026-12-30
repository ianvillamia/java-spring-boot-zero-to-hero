// Syntax highlighting with highlight.js, including code with input slots for
// code practice. The renderer can't load highlight.js itself, so this runs in main.
import hljs from 'highlight.js';
import { BLANK_MARKER, fillCode } from '../core/code/answer-check.js';

export function highlight(code, language) {
  const lang = language && hljs.getLanguage(language) ? language : null;
  return lang ? hljs.highlight(code, { language: lang }).value : hljs.highlightAuto(code).value;
}

// Placeholders are plain letters, so the highlighter keeps each one whole
// (a digit inside could be coloured as a number and split in two).
const slotName = (n) => 'JCQSLOT' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n - 1] + 'Z';

// The code highlighted with one empty <span class="blank-slot" data-blank="n"> per blank.
export function slotHtml(code, language) {
  const html = highlight(String(code).replace(BLANK_MARKER, (_, n) => slotName(Number(n))), language);
  return html.replace(/JCQSLOT([A-Z])Z/g, (_, letter) => `<span class="blank-slot" data-blank="${letter.charCodeAt(0) - 64}"></span>`);
}

// The code with the correct answers filled in, highlighted.
export function answerHtml(snippet) {
  return highlight(fillCode(snippet.code, snippet.blanks.map((b) => b.answer)), snippet.language);
}
