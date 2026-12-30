// The installed app (/Applications/Java Spring Boot Zero to Hero.app) carries only code. Content folders are left out
// of the bundle and read at runtime from the project folder, so editing a lesson, a drill, an
// identification item or a part quiz needs no rebuild.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { projectDir, resolvePaths, DEFAULT_PROJECT_DIR } from '../../src/infrastructure/config.js';
import { root } from './_helpers.js';

const script = fs.readFileSync(path.join(root, 'scripts', 'package-mac.sh'), 'utf8');

for (const folder of ['learning', 'drills', 'identification', 'part-quizzes', 'quiz', 'results']) {
  test(`package-mac.sh leaves ${folder}/ out of the app bundle`, () => {
    assert.ok(script.includes(`--ignore='^/${folder}'`), `no --ignore for ${folder}/`);
  });
}

test('inside an app bundle the content folders, part-quizzes/ included, come from the project folder', () => {
  const codeDir = '/Applications/Java Spring Boot Zero to Hero.app/Contents/Resources/app';
  const rootDir = projectDir({ env: {}, codeDir });
  assert.equal(rootDir, DEFAULT_PROJECT_DIR);
  const paths = resolvePaths({ rootDir, env: {} });
  assert.equal(paths.partQuizzesDir, path.join(DEFAULT_PROJECT_DIR, 'part-quizzes'));
  assert.equal(paths.partQuizProgressFile, path.join(DEFAULT_PROJECT_DIR, 'results', 'part-quizzes.json'));
});
