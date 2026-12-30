// One identification file (identification/NN-part.md) as data. Pure: the file is read elsewhere.
//
//   ## spring-boot-application          the item's id: lowercase words joined by "-"
//
//   - lesson: 3.1                       the lesson it comes from (part.lesson, or E.n)
//   - answer: `@SpringBootApplication`  the exact term; backticks are optional
//   - aliases: `SpringBootApplication`  optional; each `backticked` term, or a comma list
//   - v1: ...                           Version 1, the definition clue
//   - v2: ...                           Version 2, the scenario clue
//   - explanation: ...                  one or two sentences, shown after answering
//
// A value may go on over indented lines below its field. Text before the first "## "
// heading (the file's title and intro) is ignored. Neither clue may contain the
// answer or an alias as a whole word (any case, with or without "@").
//
// parseIdentificationFile never throws: it returns the valid items plus a list of
// problems ("<id>: <what is wrong>"). An item with a problem is left out.
import { leakedTerm } from './checker.js';

export const FIELDS = ['lesson', 'answer', 'aliases', 'v1', 'v2', 'explanation'];
const REQUIRED = ['lesson', 'answer', 'v1', 'v2', 'explanation'];
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LESSON = /^(\d+|E)\.\d+$/;
const FENCE = /^\s*(```|~~~)/;
const FIELD = /^-\s+([A-Za-z0-9_]+)\s*:\s*(.*)$/;

// "02-spring-core.md" -> "02-spring-core"
const partOf = (path) => String(path).split('/').pop().replace(/\.md$/, '');

const unwrap = (value) => {
  const v = value.trim();
  return /^`[^`]+`$/.test(v) ? v.slice(1, -1).trim() : v;
};

function readAliases(value) {
  const ticked = [...value.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
  const list = ticked.length ? ticked : value.split(',');
  return list.map((a) => a.trim()).filter(Boolean);
}

// "## id" headings outside code fences start an item; its lines follow.
function splitItems(lines) {
  const items = [];
  let current = null;
  let inFence = false;
  for (const line of lines) {
    if (FENCE.test(line)) inFence = !inFence;
    const heading = !inFence && line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      current = { id: heading[1], lines: [] };
      items.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return items;
}

function readFields(lines, problems, id) {
  const fields = {};
  let last = null;
  for (const line of lines) {
    const field = line.match(FIELD);
    if (field) {
      const [, key, value] = field;
      last = null;
      if (!FIELDS.includes(key)) problems.push(`${id}: unknown field "${key}"`);
      else if (key in fields) problems.push(`${id}: "${key}" is given twice`);
      else {
        fields[key] = value.trim();
        last = key;
      }
    } else if (last && /^\s+\S/.test(line)) {
      fields[last] = `${fields[last]} ${line.trim()}`.trim();
    } else if (!line.trim()) {
      last = null;
    }
  }
  return fields;
}

export function parseIdentificationFile(text, { path = '' } = {}) {
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const part = partOf(path);
  const items = [];
  const problems = [];
  const seen = new Set();

  for (const raw of splitItems(lines)) {
    const { id } = raw;
    const found = [];
    const fields = readFields(raw.lines, found, id);
    if (!ID.test(id)) found.push(`${id}: the id must be lowercase words joined by "-"`);
    if (seen.has(id)) found.push(`${id}: the id is used twice in this file`);
    seen.add(id);
    for (const key of REQUIRED) if (!fields[key]) found.push(`${id}: missing "${key}"`);
    if (fields.lesson && !LESSON.test(fields.lesson)) found.push(`${id}: "lesson" must look like 2.1 or E.1`);

    const answer = unwrap(fields.answer || '');
    const aliases = readAliases(fields.aliases || '');
    for (const clue of ['v1', 'v2']) {
      const leak = fields[clue] && answer && leakedTerm(fields[clue], [answer, ...aliases]);
      if (leak) found.push(`${id}: ${clue} gives away the answer ("${leak}")`);
    }

    if (found.length) {
      problems.push(...found);
      continue;
    }
    items.push({ id, part, path, lesson: fields.lesson, answer, aliases, v1: fields.v1, v2: fields.v2, explanation: fields.explanation });
  }
  return { items, problems };
}
