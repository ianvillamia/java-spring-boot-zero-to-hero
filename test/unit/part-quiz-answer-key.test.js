// The typed phrase that unlocks a Part Quiz answer key, and the key itself (every
// question with its answers). Pure: no disk, no save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_KEY_PHRASE, isRevealPhrase, answerKeyFor } from '../../src/core/part-quiz/answer-key.js';
import { buildPartQuizCatalog } from '../../src/core/part-quiz/catalog.js';

const FILE = `# Part 2 Quiz

## application-context

- type: identification
- lesson: 2.1
- clue: Spring's main container that builds and hands out every bean.
- answer: \`ApplicationContext\`
- aliases: \`application context\`, \`the context\`
- explanation: Everything Spring manages lives in it.

## why-constructor-injection

- type: recall
- lesson: 2.3
- question: Why prefer constructor injection?
- model_answer: Dependencies are visible and final, and tests can pass fakes.
- key_points:
  - Visible dependencies
  - Final fields
  - Easy unit tests

## bean

- type: identification
- lesson: 2.2
- clue: Goes on a factory method in a config class.
- answer: \`@Bean\`
- explanation: For objects you create yourself.
`;

const quiz = () => buildPartQuizCatalog([{ path: '02-spring-core.md', text: FILE }]).parts[0];

test('"reveal answer key" passes, ignoring case and extra spaces', () => {
  assert.equal(ANSWER_KEY_PHRASE, 'reveal answer key');
  for (const text of ['reveal answer key', 'Reveal Answer Key', 'REVEAL ANSWER KEY', '  reveal answer key  ', '\treveal answer key\n', 'reveal  answer   key']) {
    assert.equal(isRevealPhrase(text), true, JSON.stringify(text));
  }
});

test('anything else fails the reveal phrase', () => {
  for (const text of ['reveal answer keys', 'reveal', 'answer key', '', '   ', 'reveal-answer-key', 'I am ready', null, undefined]) {
    assert.equal(isRevealPhrase(text), false, JSON.stringify(text));
  }
});

test('answerKeyFor lists every question in file order with answers, aliases, explanations, model answers and key points', () => {
  const cards = answerKeyFor(quiz());
  assert.deepEqual(
    cards.map((q) => [q.number, q.id, q.type, q.lesson, q.prompt]),
    [
      [1, 'application-context', 'identification', '2.1', "Spring's main container that builds and hands out every bean."],
      [2, 'why-constructor-injection', 'recall', '2.3', 'Why prefer constructor injection?'],
      [3, 'bean', 'identification', '2.2', 'Goes on a factory method in a config class.'],
    ]
  );
  assert.equal(cards[0].answer, 'ApplicationContext');
  assert.deepEqual(cards[0].aliases, ['application context', 'the context']);
  assert.equal(cards[0].explanation, 'Everything Spring manages lives in it.');
  assert.equal(cards[1].modelAnswer, 'Dependencies are visible and final, and tests can pass fakes.');
  assert.deepEqual(cards[1].keyPoints, ['Visible dependencies', 'Final fields', 'Easy unit tests']);
  assert.equal(cards[2].answer, '@Bean');
  assert.deepEqual(cards[2].aliases, []);
  assert.equal(cards[2].explanation, 'For objects you create yourself.');
});

test('answerKeyFor keeps aliases as a clean string array, never a joined blob', () => {
  const [first] = answerKeyFor(quiz());
  assert.ok(Array.isArray(first.aliases));
  assert.equal(first.aliases.join(', '), 'application context, the context');
  assert.equal(typeof first.aliases[0], 'string');
  assert.ok(!first.aliases.some((a) => a.includes('`')));
});
