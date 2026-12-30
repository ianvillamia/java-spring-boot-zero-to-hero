// Where everything lives. One place, so tests and the packaged app can point elsewhere.
//
// Running from the project (npm start), everything is read from this folder.
// The installed app reads the same project folder, ~/Desktop/projects/jclaude, so
// lessons, quiz content, drills, identification items, part quizzes and history are
// never stale copies inside the app bundle.
//
//   JCLAUDE_PROJECT_DIR    use another project folder
//   JCLAUDE_RESULTS_DIR    results/, summary.json, drills.json and part-quizzes.json (self-tests use a temp folder)
//   JCLAUDE_USER_DATA_DIR  settings, drafts, reading progress (Application Support/J-Claude by default)
//   JCLAUDE_CURSOR_AGENT   the cursor-agent program used for quiz reviews
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_PROJECT_DIR = path.join(os.homedir(), 'Desktop', 'projects', 'jclaude');

const insideAppBundle = (dir) => /\.app[\\/]Contents[\\/]Resources[\\/]/.test(dir + path.sep);

export function projectDir({ env = process.env, codeDir = ROOT_DIR } = {}) {
  if (env.JCLAUDE_PROJECT_DIR) return path.resolve(env.JCLAUDE_PROJECT_DIR);
  return insideAppBundle(codeDir) ? DEFAULT_PROJECT_DIR : codeDir;
}

export function resolvePaths({ rootDir, env = process.env } = {}) {
  rootDir = rootDir || projectDir({ env });
  const quizDir = path.join(rootDir, 'quiz');
  const resultsDir = env.JCLAUDE_RESULTS_DIR ? path.resolve(env.JCLAUDE_RESULTS_DIR) : path.join(rootDir, 'results');
  return {
    rootDir,
    codeDir: ROOT_DIR,
    learningDir: path.join(rootDir, 'learning'),
    drillsDir: path.join(rootDir, 'drills'),
    identificationDir: path.join(rootDir, 'identification'),
    partQuizzesDir: path.join(rootDir, 'part-quizzes'),
    quizDir,
    questionsDir: path.join(quizDir, 'questions'),
    snippetsDir: path.join(quizDir, 'snippets'),
    graderDir: path.join(quizDir, 'grader'),
    resultsDir,
    drillProgressFile: path.join(resultsDir, 'drills.json'),
    partQuizProgressFile: path.join(resultsDir, 'part-quizzes.json'),
    userDataDir: env.JCLAUDE_USER_DATA_DIR ? path.resolve(env.JCLAUDE_USER_DATA_DIR) : null,
    cursorAgent: env.JCLAUDE_CURSOR_AGENT || path.join(os.homedir(), '.local', 'bin', 'cursor-agent'),
  };
}
