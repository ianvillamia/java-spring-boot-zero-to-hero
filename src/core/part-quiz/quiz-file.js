// One Part Quiz file (part-quizzes/NN-part.md) as data. Pure: the file is read elsewhere.
//
//   ## application-context              the question's id: lowercase words joined by "-"
//
//   - type: identification              identification (type the exact term) or recall
//   - lesson: 2.1                       the lesson it comes from (part.lesson, or E.n)
//
//   identification only:
//   - clue: ...                         what the term is; must not contain the answer
//   - answer: `ApplicationContext`      the exact term; backticks are optional
//   - aliases: `application context`    optional; each `backticked` term, or a comma list
//   - explanation: ...                  one or two sentences, shown in the review
//
//   recall only:
//   - question: ...                     an open question about a concept
//   - model_answer: ...                 a short model answer, shown in the review
//   - key_points:                       2 to 4 bullets, the self-grading checklist
//     - first point
//     - second point
//
// A value may go on over indented lines below its field. Text before the first "## "
// heading (the file's title and intro) is ignored.
//
// parsePartQuizFile never throws: it returns the valid items plus a list of problems
// ("<id>: <what is wrong>"). An item with a problem is left out.
import { leakedTerm } from '../identification/checker.js';

export const TYPES = ['identification', 'recall'];

const COMMON = ['type', 'lesson'];
const FIELDS_BY_TYPE = {
  identification: { required: ['clue', 'answer', 'explanation'], optional: ['aliases'] },
  recall: { required: ['question', 'model_answer', 'key_points'], optional: [] },
};
export const FIELDS = [...COMMON, ...new Set(TYPES.flatMap((t) => [...FIELDS_BY_TYPE[t].required, ...FIELDS_BY_TYPE[t].optional]))];
export const KEY_POINTS = { min: 2, max: 4 };

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LESSON = /^(\d+|E)\.\d+$/;
const FENCE = /^\s*(```|~~~)/;
const FIELD = /^-\s+([A-Za-z0-9_]+)\s*:\s*(.*)$/;
const BULLET = /^\s+[-*]\s+(.*)$/;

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

// { fields: { key: 'text' }, points: ['bullet', ...] }. key_points takes indented bullets;
// any other field takes indented lines as more of its value.
function readFields(lines, problems, id) {
  const fields = {};
  const points = [];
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
      continue;
    }
    if (!line.trim()) {
      last = null;
      continue;
    }
    if (!last || !/^\s+\S/.test(line)) continue;
    if (last === 'key_points') {
      const bullet = line.match(BULLET);
      if (bullet) points.push(bullet[1].trim());
      else if (points.length) points[points.length - 1] = `${points[points.length - 1]} ${line.trim()}`;
    } else {
      fields[last] = `${fields[last]} ${line.trim()}`.trim();
    }
  }
  if ('key_points' in fields) fields.key_points = points.length ? points : fields.key_points;
  return { fields, points };
}

function checkType(id, fields, found) {
  const { type } = fields;
  if (!type) {
    found.push(`${id}: missing "type"`);
    return null;
  }
  if (!TYPES.includes(type)) {
    found.push(`${id}: "type" must be ${TYPES.join(' or ')}`);
    return null;
  }
  const own = FIELDS_BY_TYPE[type];
  for (const key of Object.keys(fields)) {
    if (!COMMON.includes(key) && !own.required.includes(key) && !own.optional.includes(key)) found.push(`${id}: "${key}" is not a ${type} field`);
  }
  for (const key of own.required) if (!fields[key] || (Array.isArray(fields[key]) && !fields[key].length)) found.push(`${id}: missing "${key}"`);
  return type;
}

function build(id, type, fields, points, path, found) {
  const base = { id, type, part: partOf(path), path, lesson: fields.lesson };
  if (type === 'identification') {
    const answer = unwrap(fields.answer || '');
    const aliases = readAliases(fields.aliases || '');
    const leak = fields.clue && answer && leakedTerm(fields.clue, [answer, ...aliases]);
    if (leak) found.push(`${id}: the clue gives away the answer ("${leak}")`);
    return { ...base, clue: fields.clue, answer, aliases, explanation: fields.explanation };
  }
  if (fields.key_points && (points.length < KEY_POINTS.min || points.length > KEY_POINTS.max)) {
    found.push(`${id}: "key_points" needs ${KEY_POINTS.min} to ${KEY_POINTS.max} bullets (found ${points.length})`);
  }
  return { ...base, question: fields.question, modelAnswer: fields.model_answer, keyPoints: points };
}

export function parsePartQuizFile(text, { path = '' } = {}) {
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const items = [];
  const problems = [];
  const seen = new Set();

  for (const raw of splitItems(lines)) {
    const { id } = raw;
    const found = [];
    const { fields, points } = readFields(raw.lines, found, id);
    if (!ID.test(id)) found.push(`${id}: the id must be lowercase words joined by "-"`);
    if (seen.has(id)) found.push(`${id}: the id is used twice in this file`);
    seen.add(id);
    if (!fields.lesson) found.push(`${id}: missing "lesson"`);
    else if (!LESSON.test(fields.lesson)) found.push(`${id}: "lesson" must look like 2.1 or E.1`);
    const type = checkType(id, fields, found);
    const item = type ? build(id, type, fields, points, path, found) : null;

    if (found.length) {
      problems.push(...found);
      continue;
    }
    items.push(item);
  }
  return { items, problems };
}
