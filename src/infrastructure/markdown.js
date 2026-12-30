// Markdown to HTML for lessons, with code highlighted like MD Viewer.
import { Marked } from 'marked';
import { markedHighlight } from 'marked-highlight';
import { highlight } from './highlighter.js';

export function createMarkdownRenderer() {
  const marked = new Marked(
    markedHighlight({ langPrefix: 'hljs language-', highlight: (code, lang) => highlight(code, lang) }),
    { gfm: true }
  );
  return { render: (markdown) => marked.parse(String(markdown)) };
}
