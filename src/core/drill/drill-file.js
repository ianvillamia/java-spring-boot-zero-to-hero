// One drill file (drills/NN-track/NN-name.md) as data. Pure: the file is read elsewhere.
//
//   ---
//   id: todo-03-todo-entity          lowercase words joined by "-", unique across all drills
//   title: Todo entity
//   track: 01-todo-app               the track folder it lives in
//   order: 3                         position in the track
//   ---
//   ## Task      one or two plain sentences: what to write
//   ## Answer    exactly one ```java or ```yaml code block
//
// Any other "## " section is ignored. Older drill files still have a "## Hint" and a
// "## Blanks" section (from the removed hint and gaps levels); they are left alone.
//
// parseDrill never throws: it returns the drill plus a list of problems (empty when valid).

export const LANGUAGES = ['java', 'yaml'];
const FIELDS = ['id', 'title', 'track', 'order'];
const SECTIONS = ['Task', 'Answer'];
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FENCE = /^\s*(```|~~~)\s*([\w-]*)\s*$/;

function unquote(value) {
  const v = value.trim();
  return /^(["']).*\1$/.test(v) ? v.slice(1, -1) : v;
}

function splitFrontMatter(lines) {
  if (lines[0] === undefined || lines[0].trim() !== '---') return { meta: null, body: lines };
  const end = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
  if (end === -1) return { meta: null, body: lines };
  const meta = {};
  for (const line of lines.slice(1, end)) {
    const match = line.match(/^\s*([A-Za-z]\w*)\s*:(.*)$/);
    if (match) meta[match[1]] = unquote(match[2]);
  }
  return { meta, body: lines.slice(end + 1) };
}

// "## Name" headings outside code fences start a section.
function splitSections(lines) {
  const sections = {};
  let current = null;
  let inFence = false;
  for (const line of lines) {
    if (FENCE.test(line)) inFence = !inFence;
    const heading = !inFence && line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      current = heading[1];
      sections[current] = [];
    } else if (current) {
      sections[current].push(line);
    }
  }
  return sections;
}

const paragraph = (lines) =>
  lines
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ');

function readAnswer(lines, problems) {
  const blocks = [];
  let open = null;
  for (const line of lines) {
    const fence = line.match(FENCE);
    if (fence && !open) open = { language: fence[2].toLowerCase(), lines: [] };
    else if (fence && open) {
      blocks.push(open);
      open = null;
    } else if (open) open.lines.push(line);
  }
  if (open) {
    problems.push('Answer code block is not closed');
    return { language: open.language, answer: '' };
  }
  if (blocks.length !== 1) {
    problems.push(`Answer must have exactly one code block (found ${blocks.length})`);
    return { language: blocks[0] ? blocks[0].language : '', answer: blocks[0] ? blocks[0].lines.join('\n').trimEnd() : '' };
  }
  const [block] = blocks;
  if (!LANGUAGES.includes(block.language)) problems.push(`Answer code block must be ${LANGUAGES.join(' or ')} (found "${block.language}")`);
  return { language: block.language, answer: block.lines.join('\n').trimEnd() };
}

export function parseDrill(text, { path = '' } = {}) {
  const problems = [];
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const { meta, body } = splitFrontMatter(lines);
  if (!meta) problems.push('front matter: missing (start the file with a --- block)');
  const fm = meta || {};
  for (const field of FIELDS) if (meta && !fm[field]) problems.push(`front matter: missing "${field}"`);
  if (fm.id && !ID.test(fm.id)) problems.push('front matter: "id" must be lowercase words joined by "-"');
  const order = /^\d+$/.test(fm.order || '') ? Number(fm.order) : null;
  if (fm.order && order === null) problems.push('front matter: "order" must be a whole number');

  const sections = splitSections(body);
  for (const name of SECTIONS) if (!sections[name]) problems.push(`missing "## ${name}"`);

  const task = paragraph(sections.Task || []);
  if (sections.Task && !task) problems.push('Task is empty');

  const { language, answer } = sections.Answer ? readAnswer(sections.Answer, problems) : { language: '', answer: '' };

  return {
    drill: {
      id: fm.id || '',
      title: fm.title || '',
      track: fm.track || '',
      order,
      path,
      task,
      language,
      answer,
    },
    problems,
  };
}
