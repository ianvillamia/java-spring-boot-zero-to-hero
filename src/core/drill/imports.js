// Mocked IDE auto-import for Drill mode. Pure, shared by the main process and the tests.
//
// With Auto-import on, a Java drill's import lines are not typed. splitImports() takes
// them out of the Answer at runtime (no drill file is changed), and the rest is the code
// to type, the ghost, and what Check compares. While typing, resolveImports() says which
// import lines the typed code needs so far: an import appears once its symbol is typed as
// a whole word (`@SpringBootApplication` brings in SpringBootApplication), and goes again
// when the symbol is deleted. A wildcard import (`import java.util.*;`) has no single
// symbol, so it appears as soon as anything is typed.

// import [static] a.b.C;   import [static] a.b.*;
const IMPORT = /^\s*import\s+(static\s+)?([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*)(\s*\.\s*\*)?\s*;\s*$/;

const splitLines = (text) =>
  String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function parseImport(line) {
  const match = String(line ?? '').match(IMPORT);
  if (!match) return null;
  const wildcard = Boolean(match[3]);
  return {
    line: line.trim(),
    symbol: wildcard ? null : match[2].split('.').pop().trim(),
    static: Boolean(match[1]),
    wildcard,
  };
}

// The simple name an import line brings in: the last identifier before ";"
// ("SpringBootApplication", "assertThat"). null for a wildcard import or a non-import line.
export const importSymbol = (line) => {
  const parsed = parseImport(line);
  return parsed ? parsed.symbol : null;
};

// { imports: [{ line, symbol, static, wildcard }], code }. code is the answer without its
// import lines, the blank lines between groups of imports, and the one blank line right
// after the last import. Only Java has imports; any other language comes back unchanged.
export function splitImports(answer, { language = 'java' } = {}) {
  const text = String(answer ?? '');
  if (language !== 'java') return { imports: [], code: text };
  const lines = splitLines(text);
  const parsed = lines.map(parseImport);
  const first = parsed.findIndex(Boolean);
  if (first === -1) return { imports: [], code: text };
  const last = parsed.findLastIndex(Boolean);
  const blank = (i) => lines[i] !== undefined && !lines[i].trim();
  const dropped = (i) => Boolean(parsed[i]) || (i > first && i < last && blank(i)) || (i === last + 1 && blank(i));
  return {
    imports: parsed.filter(Boolean),
    code: lines.filter((_, i) => !dropped(i)).join('\n'),
  };
}

// The code that is typed, shown as the ghost and compared by Check: the answer without
// its imports when Auto-import is on, the whole answer when it is off.
export const answerToType = (answer, { language = 'java', autoImport = true } = {}) =>
  autoImport ? splitImports(answer, { language }).code : String(answer ?? '');

// Whether the typed code uses the symbol as a whole Java word: "SpringApplication.run"
// uses SpringApplication; "Spring", "@SpringBootApplication" and "SpringApplicationRunner" don't.
export function usesSymbol(typed, symbol) {
  if (!symbol || !typed) return false;
  return new RegExp(`(?<![\\w$])${escapeRegExp(symbol)}(?![\\w$])`).test(typed);
}

// The import lines the typed code needs so far, in the answer's own order. Empty until
// something is typed, so nothing is given away before the code uses a symbol.
export function resolveImports(imports, typed) {
  const text = String(typed ?? '');
  if (!imports || !text.trim()) return [];
  return imports.filter((imp) => (imp.wildcard ? true : usesSymbol(text, imp.symbol))).map((imp) => imp.line);
}
