// Grading rules for typed quiz answers: pure functions, no I/O.
// The AI model only judges each key point (covered / partly / missing / wrong) and
// lists wrong claims. The score and verdict are worked out here with a fixed
// formula, so the same judging always gives the same result on any model.

export const STATUSES = new Set(['covered', 'partly', 'missing', 'wrong']);
export const POINT_VALUE = { covered: 1, partly: 0.5, missing: 0, wrong: 0 };
export const WRONG_CLAIM_PENALTY = 10;
export const MAX_WRONG_CLAIM_PENALTY = 30;
// Everything after this line in GRADER.md is sent to the model; the notes above it are not.
export const PROMPT_MARKER = '<!-- prompt starts below: everything after this line is sent to the model -->';

// ---------- models.json ----------

// Checks the parsed models.json. Adding a model is one more {key, id, label} entry.
export function parseModels(data, where = 'grader/models.json') {
  const fail = (why) => {
    throw new Error(`${where}: ${why}`);
  };
  if (!data || !Array.isArray(data.models) || data.models.length === 0) fail('needs a non-empty "models" list');
  const models = {};
  for (const entry of data.models) {
    for (const field of ['key', 'id', 'label']) {
      if (!entry || typeof entry[field] !== 'string' || !entry[field].trim()) fail(`every model needs a "${field}" text`);
    }
    if (models[entry.key]) fail(`the key "${entry.key}" is listed twice`);
    models[entry.key] = { key: entry.key.trim(), id: entry.id.trim(), label: entry.label.trim() };
  }
  if (!models[data.default]) fail(`the default "${data.default}" is not one of the listed model keys`);
  return { models, defaultKey: data.default };
}

// ---------- GRADER.md ----------

// The version is the first non-empty line: "grader-version: 1.5.0".
export function parseGraderVersion(text) {
  const first = String(text || '').split('\n').find((line) => line.trim());
  const match = first && first.trim().match(/^grader-version:\s*(\S+)$/);
  return match ? match[1] : null;
}

// Splits GRADER.md into its version and the prompt template sent to the model.
export function parseRulebook(text, where = 'grader/GRADER.md') {
  const version = parseGraderVersion(text);
  const at = String(text).indexOf(PROMPT_MARKER);
  if (!version || at === -1) throw new Error(`${where} needs a grader-version line at the top and the prompt marker`);
  return { version, template: text.slice(at + PROMPT_MARKER.length).replace(/^\s*\n/, '') };
}

// ---------- prompt ----------

export function fill(template, values) {
  // A replacer function, so "$" in an answer is never treated as a pattern.
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? values[name] : match
  );
}

export function buildPrompt(template, question, answer, lessonText) {
  return fill(template, {
    QUESTION: question.question,
    KEY_POINTS: question.keyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n'),
    KEY_POINT_COUNT: String(question.keyPoints.length),
    MODEL_WHAT: question.modelAnswer.whatItIs,
    MODEL_GOAL: question.modelAnswer.goal,
    MODEL_EXAMPLE: question.modelAnswer.bankingExample,
    LESSON_PATH: question.source,
    LESSON_TEXT: lessonText,
    ANSWER: answer,
  });
}

// ---------- parsing ----------

// Every balanced {...} block in the text, in order. Strings are respected,
// so braces inside the feedback text don't confuse it.
export function jsonCandidates(text) {
  const found = [];
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          found.push(text.slice(start, i + 1));
          break;
        }
      }
    }
  }
  return found;
}

export function extractJson(text) {
  const trimmed = String(text || '').trim();
  const attempts = [trimmed];
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) attempts.push(fence[1].trim());
  attempts.push(...jsonCandidates(trimmed));
  for (const candidate of attempts) {
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === 'object' && !Array.isArray(value) && 'points' in value) return value;
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}

export function toList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

// ---------- scoring (in code, never by the model) ----------

// Lowercase, straight quotes, single spaces: so case and spacing never matter.
export function squash(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[‘’‛`]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// True when the quoted evidence really appears in the answer. Quote marks, a
// trailing "..." or full stop around the quote are ignored.
export function evidenceInAnswer(evidence, answer) {
  const quote = squash(evidence)
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/(\.\.\.|…)$/, '')
    .replace(/^(\.\.\.|…)/, '')
    .replace(/[.,;:!?]+$/, '')
    .trim();
  return quote.length > 0 && squash(answer).includes(quote);
}

// covered = 1, partly = 0.5, missing/wrong = 0; score = round(100 x sum / points);
// minus 10 per wrong claim (at most 30); off-topic or blank = 0.
export function computeScore({ points, wrongClaims = [], offTopic = false, blank = false }) {
  if (offTopic || blank || !points || points.length === 0) return 0;
  const sum = points.reduce((total, p) => total + (POINT_VALUE[p.status] || 0), 0);
  const penalty = Math.min(MAX_WRONG_CLAIM_PENALTY, WRONG_CLAIM_PENALTY * wrongClaims.length);
  return Math.max(0, Math.round((100 * sum) / points.length) - penalty);
}

export function verdictFor(score) {
  if (score >= 80) return 'correct';
  if (score >= 40) return 'partly';
  return 'wrong';
}

// Checks the model's reply and scores it. Throws when the reply doesn't match the
// format (wrong number of points, unknown status...), which counts as a failed review.
export function normalize(raw, question, answer) {
  const count = question.keyPoints.length;
  if (!raw || !Array.isArray(raw.points) || raw.points.length !== count) {
    throw new Error(`expected ${count} points`);
  }
  const seen = new Set();
  const points = raw.points.map((p, position) => {
    if (!p || typeof p !== 'object') throw new Error('bad point');
    const index = p.index === undefined ? position + 1 : Number(p.index);
    if (!Number.isInteger(index) || index < 1 || index > count || seen.has(index)) throw new Error('bad point index');
    seen.add(index);
    const status = String(p.status || '').toLowerCase().trim();
    if (!STATUSES.has(status)) throw new Error('unknown point status');
    const evidence = typeof p.evidence === 'string' ? p.evidence.trim() : '';
    const point = { index, status, evidence };
    // "Covered" needs a real quote from the answer; otherwise it only counts as partly.
    if (status === 'covered' && !evidenceInAnswer(evidence, answer)) {
      point.status = 'partly';
      point.downgraded = true;
    }
    return point;
  });
  points.sort((a, b) => a.index - b.index);

  const wrongClaims = toList(raw.wrongClaims);
  const offTopic = raw.offTopic === true || String(raw.offTopic).toLowerCase() === 'true';
  const score = computeScore({ points, wrongClaims, offTopic });
  return {
    verdict: verdictFor(score),
    score,
    points,
    wrongClaims,
    offTopic,
    whatYouGotRight: toList(raw.whatYouGotRight),
    whatYouMissed: toList(raw.whatYouMissed),
    feedback: String(raw.feedback || '').trim(),
    tip: String(raw.tip || '').trim(),
  };
}

// ---------- failures ----------

export function friendlyFailure(run) {
  if (run.spawnError && run.spawnError.code === 'ENOENT') {
    return 'The reviewer program (cursor-agent) wasn\'t found. Check that the Cursor CLI is installed.';
  }
  if (run.timedOut) return 'The reviewer took longer than 2 minutes and was stopped. Press Retry to try again.';
  const text = (run.stderr + ' ' + run.stdout).toLowerCase();
  if (/not (logged|signed) in|login required|unauthori[sz]ed|authenticat/.test(text)) {
    return 'The Cursor CLI isn\'t logged in. Run "cursor-agent login" in Terminal, then press Retry.';
  }
  if (run.code !== 0) return `The reviewer stopped with an error (exit code ${run.code}). Press Retry to try again.`;
  return 'The reviewer replied, but not with the JSON we asked for. Press Retry to try again.';
}

// A blank answer has nothing to review, so it's marked locally instead of
// spending two minutes of a model's time on it.
export function blankResult(question, graderVersion) {
  return {
    verdict: 'wrong',
    score: computeScore({ points: [], blank: true }),
    points: question.keyPoints.map((_p, i) => ({ index: i + 1, status: 'missing', evidence: '' })),
    wrongClaims: [],
    offTopic: false,
    whatYouGotRight: [],
    whatYouMissed: question.keyPoints.slice(),
    feedback:
      'No answer was written for this one, so there was nothing to review. Read the model answer below: what it is, the goal, and the banking example. Then try saying it out loud in your own words.',
    tip: 'Even a rough, short answer is worth writing. You get feedback on the parts you already know.',
    ...(graderVersion ? { graderVersion } : {}),
  };
}
