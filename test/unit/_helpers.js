// Shared paths for the self-tests. Not a test file (the test glob only matches *.test.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const learningDir = path.join(root, 'learning');
export const questionsDir = path.join(root, 'quiz', 'questions');
export const snippetsDir = path.join(root, 'quiz', 'snippets');
export const graderDir = path.join(root, 'quiz', 'grader');
export const realResults = path.join(root, 'results');

export const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));

// A throwaway folder under the OS temp folder; remove it with rmTemp in test.after.
export const makeTemp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `jclaude-${name}-`));
export const rmTemp = (dir) => fs.rmSync(dir, { recursive: true, force: true });
