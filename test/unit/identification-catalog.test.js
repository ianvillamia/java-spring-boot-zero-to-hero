// The identification parts, worked out from the files in identification/:
// one NN-part.md file per course part, README.md and other files skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allItems, buildIdentificationCatalog, findItem } from '../../src/core/identification/catalog.js';

const item = (id, lesson, answer) => `
## ${id}

- lesson: ${lesson}
- answer: \`${answer}\`
- v1: A plain definition clue.
- v2: A short scenario clue.
- explanation: Why it matters.
`;

const file = (path, ...items) => ({ path, text: `# Title\n${items.join('')}` });

test('each NN-part.md file is a part named after its course folder, in part order', () => {
  const catalog = buildIdentificationCatalog([
    file('03-fundamentals.md', item('rest-controller', '3.2', '@RestController')),
    file('02-spring-core.md', item('bean', '2.2', '@Bean'), item('component', '2.2', '@Component')),
    { path: 'README.md', text: '# How to write items\n\n## example\n\n- lesson: 9.9' },
  ]);
  assert.deepEqual(catalog.problems, []);
  assert.deepEqual(
    catalog.parts.map((p) => [p.id, p.number, p.code, p.title, p.items.length]),
    [
      ['02-spring-core', 2, '2', 'Spring core', 2],
      ['03-fundamentals', 3, '3', 'Fundamentals', 1],
    ]
  );
  assert.deepEqual(allItems(catalog).map((i) => i.id), ['bean', 'component', 'rest-controller']);
});

test('findItem finds an item by id across parts, or null', () => {
  const catalog = buildIdentificationCatalog([file('02-spring-core.md', item('bean', '2.2', '@Bean')), file('05-data.md', item('entity', '5.1', '@Entity'))]);
  assert.equal(findItem(catalog, 'entity').answer, '@Entity');
  assert.equal(findItem(catalog, 'entity').part, '05-data');
  assert.equal(findItem(catalog, 'nope'), null);
});

test('files that are not NN-name.md, and nested paths, are skipped', () => {
  const catalog = buildIdentificationCatalog([file('notes.md', item('a', '2.1', 'A')), file('drafts/02-spring-core.md', item('b', '2.1', 'B')), file('02-spring-core.txt', item('c', '2.1', 'C'))]);
  assert.deepEqual(catalog, { parts: [], problems: [] });
});

test('an item whose lesson is in another part is reported and left out', () => {
  const catalog = buildIdentificationCatalog([file('02-spring-core.md', item('bean', '2.2', '@Bean'), item('entity', '5.1', '@Entity'))]);
  assert.deepEqual(allItems(catalog).map((i) => i.id), ['bean']);
  assert.deepEqual(catalog.problems, [{ path: '02-spring-core.md', problems: ['entity: lesson 5.1 is not in part 2'] }]);
});

test('an Extra file takes E.n lessons', () => {
  const catalog = buildIdentificationCatalog([file('extra.md', item('classpath', 'E.2', 'classpath'))]);
  assert.deepEqual(catalog.problems, []);
  assert.equal(catalog.parts[0].title, 'Extra');
});

test('an id used in two files is reported in the second one', () => {
  const catalog = buildIdentificationCatalog([file('02-spring-core.md', item('bean', '2.2', '@Bean')), file('10-common-annotations.md', item('bean', '10.2', '@Bean'))]);
  assert.deepEqual(allItems(catalog).map((i) => i.part), ['02-spring-core']);
  assert.deepEqual(catalog.problems, [{ path: '10-common-annotations.md', problems: ['bean: the id is already used in 02-spring-core.md'] }]);
});

test('a broken item is reported, the rest of the file still loads; a file with no valid item is no part', () => {
  const broken = item('broken', '2.1', '@Broken').replace(/- v2:.*\n/, '');
  const catalog = buildIdentificationCatalog([file('02-spring-core.md', item('bean', '2.2', '@Bean'), broken), file('04-common-libraries.md', broken.replace('broken', 'broken-two').replace('2.1', '4.1'))]);
  assert.deepEqual(catalog.parts.map((p) => p.id), ['02-spring-core']);
  assert.deepEqual(
    catalog.problems.map((p) => p.path),
    ['02-spring-core.md', '04-common-libraries.md']
  );
  assert.deepEqual(catalog.problems[0].problems, ['broken: missing "v2"']);
});
