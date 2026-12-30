// Code practice service: checking answers and saving tries, against a temp results store.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCodePracticeService } from '../../src/application/code-practice-service.js';
import { createSnippetBank } from '../../src/infrastructure/content-banks.js';
import { createResultsStore } from '../../src/infrastructure/results-store.js';
import * as highlighter from '../../src/infrastructure/highlighter.js';
import * as S from '../../src/core/code/practice-session.js';
import { checkSnippet } from '../../src/core/code/answer-check.js';
import { snippetsDir, realResults, makeTemp, rmTemp } from './_helpers.js';

const tempRoot = makeTemp('code-service');
const resultsDir = path.join(tempRoot, 'results');
test.after(() => rmTemp(tempRoot));

const snippetBank = createSnippetBank({ dir: snippetsDir });
const results = createResultsStore({ resultsDir });
assert.notEqual(results.dir, realResults);
const service = createCodePracticeService({ snippetBank, results, highlighter });
const first = snippetBank.level('easy').snippets[0];

test('check marks each blank, and returns null for an unknown snippet', () => {
  const right = first.blanks.map((b) => b.answer);
  const good = service.check({ id: first.id, answers: right });
  assert.equal(good.right, first.blanks.length);
  assert.equal(good.total, first.blanks.length);
  const bad = service.check({ id: first.id, answers: [] });
  assert.equal(bad.right, 0);
  assert.equal(service.check({ id: 'code-easy-99', answers: [] }), null);
});

test('load sends snippets with highlighted slot and answer html', () => {
  const loaded = service.load('easy');
  assert.equal(loaded.snippets.length, 15);
  assert.match(loaded.snippets[0].slotHtml, /class="blank-slot" data-blank="1"/);
  assert.doesNotMatch(loaded.snippets[0].answerHtml, /\[\[/);
  assert.equal(service.load('nope'), null);
  assert.deepEqual(service.snippets(['code-easy-01', 'nope']).map((s) => s.id), ['code-easy-01']);
});

test('save refuses anything that is not a code try', () => {
  assert.equal(service.save(null), null);
  assert.equal(service.save({ kind: 'quiz', snippets: [] }), null);
  assert.equal(service.save({ kind: 'code' }), null);
  assert.equal(fs.existsSync(resultsDir), false);
});

test('save writes the try to the temp results folder, scored, and updates the summary', () => {
  const [snippet] = service.load('easy').snippets.slice(0, 1);
  const session = S.newSession({ level: 'easy', mode: 'level', title: 'Easy', snippets: [snippet] });
  snippet.blanks.forEach((b, i) => S.type(session, 0, i, b.answer));
  S.reveal(session, 0, checkSnippet(snippet, session.entries[0].typed));
  const saved = service.save(S.buildAttempt(session));

  assert.ok(saved.file.startsWith(resultsDir + path.sep));
  assert.ok(fs.existsSync(saved.file));
  assert.equal(saved.attempt.kind, 'code');
  assert.equal(saved.attempt.totals.score, 100);
  assert.equal(results.summary().codePractice.levels.easy.attempts, 1);
  assert.equal(service.levels().find((l) => l.level === 'easy').attempts, 1);
  assert.equal(service.levels().find((l) => l.level === 'easy').bestScore, 100);
  assert.deepEqual(service.mistakes(), []);
});

test('a try with a wrong blank shows up in the code mistakes', () => {
  const snippet = service.load('easy').snippets[1];
  const session = S.newSession({ level: 'easy', mode: 'level', title: 'Easy', snippets: [snippet] });
  S.type(session, 0, 0, 'definitely wrong');
  S.reveal(session, 0, checkSnippet(snippet, session.entries[0].typed));
  service.save(S.buildAttempt(session));
  assert.deepEqual(service.mistakes().map((m) => m.id), [snippet.id]);
});
