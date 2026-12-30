// Identification answers are checked on this Mac: trimmed, any case, against the
// answer or an alias, and an "@" answer may be typed with or without its "@".
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, hintFor, isCorrect, leakedTerm, normalizeTerm } from '../../src/core/identification/checker.js';

const boot = { id: 'spring-boot-application', answer: '@SpringBootApplication', aliases: [] };
const repo = { id: 'jpa-repository', answer: 'JpaRepository', aliases: [] };
const osiv = { id: 'osiv', answer: 'Open Session in View', aliases: ['OSIV', 'spring.jpa.open-in-view'] };

test('normalizeTerm trims, squeezes inner spaces and ignores case', () => {
  assert.equal(normalizeTerm('  Open   Session in\tVIEW  '), 'open session in view');
  assert.equal(normalizeTerm(undefined), '');
});

test('the exact answer is right', () => {
  assert.equal(isCorrect('@SpringBootApplication', boot), true);
});

test('case and surrounding spaces do not matter', () => {
  assert.equal(isCorrect('   @springbootapplication  ', boot), true);
  assert.equal(isCorrect('JPAREPOSITORY', repo), true);
});

test('an "@" answer may be typed without its "@"', () => {
  assert.equal(isCorrect('SpringBootApplication', boot), true);
  assert.equal(isCorrect(' springBootApplication ', boot), true);
});

test('an answer without "@" is not right with a stray "@" added', () => {
  assert.equal(isCorrect('@JpaRepository', repo), false);
});

test('any alias is right too, with the same rules', () => {
  assert.equal(isCorrect('osiv', osiv), true);
  assert.equal(isCorrect('Spring.JPA.open-in-view', osiv), true);
  assert.equal(isCorrect('open session  in view', osiv), true);
  const withAtAlias = { answer: '@MockitoBean', aliases: ['@MockBean'] };
  assert.equal(isCorrect('MockBean', withAtAlias), true);
});

test('wrong, partial, blank and spaced-inside answers are not right', () => {
  assert.equal(isCorrect('@SpringBoot', boot), false);
  assert.equal(isCorrect('SpringBootApplicationX', boot), false);
  assert.equal(isCorrect('', boot), false);
  assert.equal(isCorrect('   ', boot), false);
  assert.equal(isCorrect('@', boot), false);
  assert.equal(isCorrect('Spring Boot Application', boot), false);
});

test('checkAnswer gives the verdict plus the canonical answer, aliases and explanation', () => {
  const item = { ...boot, aliases: ['SpringBootApplication'], explanation: 'Three annotations in one.' };
  assert.deepEqual(checkAnswer(item, { typed: ' springbootapplication ' }), {
    id: 'spring-boot-application',
    typed: ' springbootapplication ',
    correct: true,
    revealed: false,
    answer: '@SpringBootApplication',
    aliases: ['SpringBootApplication'],
    explanation: 'Three annotations in one.',
  });
});

test('a revealed answer always counts as wrong, even if the typed text was right', () => {
  const result = checkAnswer(boot, { typed: '@SpringBootApplication', revealed: true });
  assert.equal(result.correct, false);
  assert.equal(result.revealed, true);
  assert.equal(result.answer, '@SpringBootApplication');
});

test('the hint shows the first letter of each word and the length; "@" and punctuation stay', () => {
  assert.deepEqual(hintFor('@SpringBootApplication'), { pattern: '@S_____B___A__________', length: 22 });
  assert.equal(hintFor('JpaRepository').pattern, 'J__R_________');
  assert.equal(hintFor('Open Session in View').pattern, 'O___ S______ i_ V___');
  assert.equal(hintFor('spring.jpa.open-in-view').pattern, 's_____.j__.o___-i_-v___');
  assert.equal(hintFor('OSIV').pattern, 'O___', 'capitals in a row are one word');
});

test('the hint never gives away more than half the letters', () => {
  assert.equal(hintFor('N+1').pattern, 'N+_');
  assert.equal(hintFor('@Id').pattern, '@I_');
  assert.equal(hintFor('@Bean').pattern, '@B___');
});

test('leakedTerm finds the answer or an alias as a whole word, and nothing else', () => {
  assert.equal(leakedTerm('Put springbootapplication on it', ['@SpringBootApplication']), '@SpringBootApplication');
  assert.equal(leakedTerm('Use the N+1 fix', ['N+1']), 'N+1');
  assert.equal(leakedTerm('Read the value from YAML', ['@Value']), '@Value');
  assert.equal(leakedTerm('Read the values from YAML', ['@Value']), null);
  assert.equal(leakedTerm('Open  session in view is on', ['Open Session in View']), 'Open Session in View');
  assert.equal(leakedTerm('Nothing here', ['@Bean', 'OSIV']), null);
});
