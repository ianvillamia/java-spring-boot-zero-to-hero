// The question banks (Phase 1) and the code snippet banks (Phase 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as check from '../../src/core/code/answer-check.js';
import { slotHtml } from '../../src/infrastructure/highlighter.js';
import { learningDir as COURSE, questionsDir, snippetsDir } from './_helpers.js';

const LEVELS = ['easy', 'medium', 'hard'];
const PARTS = {
  easy: ['01', '02', '03', '04', '10'],
  medium: ['05', '06', '07', '09'],
  hard: ['05', '06', '07', '08', '09'],
};
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));

// ---------- Phase 1: quiz questions ----------

for (const level of LEVELS) {
  test(`quiz ${level}: v1, v2 and v3 each have 25 questions`, () => {
    const bank = readJson(questionsDir, `${level}.json`);
    assert.deepEqual(Object.keys(bank.versions).sort(), ['v1', 'v2', 'v3']);
    for (const v of ['v1', 'v2', 'v3']) {
      const qs = bank.versions[v];
      assert.equal(qs.length, 25, `${level} ${v}`);
      assert.equal(new Set(qs.map((q) => q.id)).size, 25);
      for (const q of qs) {
        assert.equal(q.version, v);
        assert.equal(q.level, level);
        assert.ok(q.question && q.keyPoints.length >= 3 && q.modelAnswer.whatItIs, q.id);
      }
    }
    // the same 25 ideas in the same order
    const concepts = (v) => bank.versions[v].map((q) => q.conceptId);
    assert.deepEqual(concepts('v2'), concepts('v1'));
    assert.deepEqual(concepts('v3'), concepts('v1'));
  });
}

// ---------- Phase 2: code snippets ----------

for (const level of LEVELS) {
  test(`code ${level}: 15 snippets with ids, concepts and levels`, () => {
    const bank = readJson(snippetsDir, `${level}.json`);
    assert.equal(bank.level, level);
    assert.equal(bank.snippets.length, 15);
    assert.equal(new Set(bank.snippets.map((s) => s.id)).size, 15);
    assert.equal(new Set(bank.snippets.map((s) => s.conceptId)).size, 15);
    bank.snippets.forEach((s, i) => {
      assert.equal(s.level, level);
      assert.equal(s.number, i + 1);
      assert.equal(s.id, `code-${level}-${String(i + 1).padStart(2, '0')}`);
      assert.ok(s.title && s.task, `${s.id} needs a title and a task`);
    });
  });

  test(`code ${level}: every snippet comes from a lesson in the level's parts`, () => {
    const bank = readJson(snippetsDir, `${level}.json`);
    for (const s of bank.snippets) {
      assert.ok(fs.existsSync(path.join(COURSE, s.source)), `${s.id}: missing lesson ${s.source}`);
      assert.ok(PARTS[level].includes(s.source.slice(0, 2)), `${s.id}: ${s.source} is not in ${level}`);
    }
    if (level === 'hard') {
      assert.ok(bank.snippets.filter((s) => s.source.startsWith('08')).length >= 5, 'hard needs several part 08 snippets');
    }
  });

  test(`code ${level}: snippets are short with 1 to 3 blanks`, () => {
    const bank = readJson(snippetsDir, `${level}.json`);
    for (const s of bank.snippets) {
      const lines = s.code.split('\n').length;
      assert.ok(lines >= 5 && lines <= 25, `${s.id}: ${lines} lines`);
      const numbers = check.blankNumbers(s.code);
      assert.ok(numbers.length >= 1 && numbers.length <= 3, `${s.id}: ${numbers.length} blanks`);
      assert.deepEqual(numbers, numbers.map((_, i) => i + 1), `${s.id}: blanks must be numbered 1, 2, 3 in order`);
      assert.equal(s.blanks.length, numbers.length, `${s.id}: one entry per blank`);
    }
  });

  test(`code ${level}: every blank has an answer, alternatives and a hint`, () => {
    const bank = readJson(snippetsDir, `${level}.json`);
    for (const s of bank.snippets) {
      s.blanks.forEach((b, i) => {
        const where = `${s.id} blank ${i + 1}`;
        assert.ok(b.answer && b.answer.trim(), `${where}: answer`);
        assert.ok(Array.isArray(b.accepted), `${where}: accepted list`);
        assert.ok(b.hint && b.hint.length > 10, `${where}: hint`);
        assert.ok(!b.hint.includes(b.answer) || b.answer.length < 4, `${where}: hint gives the answer away`);
        assert.equal(check.isAccepted(b.answer, b), true, `${where}: own answer`);
        for (const alt of b.accepted) assert.equal(check.isAccepted(alt, b), true, `${where}: ${alt}`);
        assert.equal(check.isAccepted('', b), false);
      });
    }
  });

  test(`code ${level}: explanations follow what it is / goal / banking example`, () => {
    const bank = readJson(snippetsDir, `${level}.json`);
    for (const s of bank.snippets) {
      const e = s.explanation || {};
      for (const key of ['whatItIs', 'goal', 'bankingExample']) {
        assert.ok(e[key] && e[key].length > 30, `${s.id}: explanation.${key}`);
      }
    }
  });

  test(`code ${level}: every snippet renders with one input slot per blank`, () => {
    const bank = readJson(snippetsDir, `${level}.json`);
    for (const s of bank.snippets) {
      const html = slotHtml(s.code, s.language);
      s.blanks.forEach((_, i) => {
        const slot = `<span class="blank-slot" data-blank="${i + 1}"></span>`;
        assert.equal(html.split(slot).length - 1, 1, `${s.id}: slot ${i + 1}`);
      });
      assert.doesNotMatch(html, /\[\[\d+\]\]|JCQSLOT/, s.id);
    }
  });

  test(`code ${level}: the correct code appears in the lesson`, () => {
    // Guards against invented APIs: every filled-in line must be in the source lesson.
    const bank = readJson(snippetsDir, `${level}.json`);
    const squash = (t) => t.replace(/\s+/g, '');
    for (const s of bank.snippets) {
      const lesson = squash(fs.readFileSync(path.join(COURSE, s.source), 'utf8'));
      const filled = check.fillCode(s.code, s.blanks.map((b) => b.answer));
      for (const line of filled.split('\n')) {
        const l = squash(line.replace(/(^|\s)\/\/.*$/, '').replace(/(^|\s)#\s.*$/, ''));
        if (l.length < 6) continue;
        assert.ok(lesson.includes(l), `${s.id}: line not in ${s.source}: ${line.trim()}`);
      }
    }
  });
}
