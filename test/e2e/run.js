// End-to-end check of the real app (Learn mode, Drill mode, the Practice gate, Practice screens,
// including the Identification quiz).
// Run with: npm run test:e2e   (on a headless Linux box it starts its own virtual display)
//
// - Results and user data go to a temporary folder (JCLAUDE_RESULTS_DIR, JCLAUDE_USER_DATA_DIR),
//   never to the real results/ folder; the folder is deleted at the end.
// - JCLAUDE_E2E=1 turns on a test-only hook that presses the "Switch to Practice…" menu item.
// - No AI is called: code practice and identification are checked locally.
// - The real results/ folder is fingerprinted before and after; any change fails the run.
// - JCLAUDE_E2E_SEED=<dir> copies existing results into the temp folder; JCLAUDE_E2E_SHOTS=<dir>
//   saves screenshots; JCLAUDE_E2E_VERBOSE=1 prints the app's own output on failure.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createCourseRepository } from '../../src/infrastructure/course-repository.js';
import { createIdentificationRepository } from '../../src/infrastructure/identification-repository.js';
import { allItems, findItem } from '../../src/core/identification/catalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const electronBinary = createRequire(import.meta.url)('electron'); // path to the Electron binary
const realResults = path.join(root, 'results');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'jclaude-e2e-'));
const resultsDir = path.join(temp, 'results');
const userData = path.join(temp, 'userdata');
const shotsDir = process.env.JCLAUDE_E2E_SHOTS;
// How many lessons the course has right now (it grows as lessons are added).
const courseParts = createCourseRepository({ learningDir: path.join(root, 'learning') }).catalog().parts;
const lessonTotal = courseParts.reduce((n, part) => n + part.lessons.length, 0);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`  ${msg}`);
const check = (ok, msg) => {
  if (!ok) throw new Error(msg);
};

function fingerprint(dir) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(dir, full)] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    }
  };
  walk(dir);
  return out;
}

// ---------- launching and driving the app ----------

let appOutput = '';
const pageProblems = []; // uncaught exceptions and console errors from the window

async function launch() {
  const port = 9300 + Math.floor(Math.random() * 600);
  const env = { ...process.env, JCLAUDE_RESULTS_DIR: resultsDir, JCLAUDE_USER_DATA_DIR: userData, JCLAUDE_E2E: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [root, `--remote-debugging-port=${port}`];
  if (process.platform === 'linux') args.unshift('--no-sandbox');
  // A headless Linux box has no display: borrow a virtual one.
  const virtual = process.platform === 'linux' && !process.env.DISPLAY;
  const child = virtual
    ? spawn('xvfb-run', ['-a', '-s', '-screen 0 1440x960x24', electronBinary, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    : spawn(electronBinary, args, { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  child.stdout.on('data', (d) => (appOutput += d));
  child.stderr.on('data', (d) => (appOutput += d));

  let page = null;
  for (let i = 0; i < 120 && !page; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      page = targets.find((t) => t.type === 'page' && t.url.includes('ui/index.html'));
    } catch {
      /* not up yet */
    }
    if (!page) await sleep(250);
  }
  check(page, 'the app did not start');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      pageProblems.push('exception: ' + ((d.exception && d.exception.description) || d.text));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      pageProblems.push('console.error: ' + msg.params.args.map((a) => a.value || a.description).join(' '));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      pageProblems.push(`log: ${msg.params.entry.text} ${msg.params.entry.url || ''}`);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const n = ++id;
      pending.set(n, resolve);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  await send('Runtime.enable');
  await send('Log.enable');

  const run = async (js) => {
    const res = await send('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true });
    if (res.result.exceptionDetails) throw new Error('page error: ' + JSON.stringify(res.result.exceptionDetails).slice(0, 600));
    return res.result.result.value;
  };
  const waitFor = async (js, what) => {
    for (let i = 0; i < 100; i++) {
      if (await run(`return !!(${js});`)) return;
      await sleep(150);
    }
    throw new Error('timed out waiting for ' + what);
  };
  const click = (selector, text) =>
    run(`
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
      const el = els.find((e) => e.textContent.includes(${JSON.stringify(text)}));
      if (!el) throw new Error(${JSON.stringify(`no ${selector} with text "${text}"`)});
      el.click();
      return true;`);
  const text = (selector) => run(`const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.textContent : null;`);
  const shot = async (name) => {
    if (!shotsDir) return;
    await sleep(250);
    const res = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(shotsDir, { recursive: true });
    fs.writeFileSync(path.join(shotsDir, name + '.png'), Buffer.from(res.result.data, 'base64'));
  };
  const close = async () => {
    try {
      ws.close();
    } catch {
      /* ignore */
    }
    try {
      process.kill(-child.pid); // the whole group: xvfb-run starts Electron as a child
    } catch {
      /* already gone */
    }
    await sleep(700);
  };
  return { run, waitFor, click, text, shot, close };
}

// The sidebar and page chrome, without the course's own text (part and lesson titles,
// the lesson article and its outline), as one string.
const CHROME_TEXT = `
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('#main article, aside.outline, .lesson-row, .part-row .label, .pager .title, .crumbs, #modal-root, script').forEach((n) => n.remove());
  const attrs = [...clone.querySelectorAll('[title], [aria-label], [placeholder]')].map((n) => [n.title, n.getAttribute('aria-label'), n.placeholder].join(' ')).join(' ');
  return (clone.innerText || clone.textContent) + ' ' + attrs;`;

// ---------- the checks ----------

async function main() {
  const before = fingerprint(realResults);
  if (process.env.JCLAUDE_E2E_SEED) fs.cpSync(process.env.JCLAUDE_E2E_SEED, resultsDir, { recursive: true });

  let failed = null;
  let app = null;
  try {
    app = await launch();
    let { run, waitFor, click, text, shot } = app;

    // a. Learn mode first, with no hint of practice
    await waitFor(`document.querySelector('#nav .part-row')`, 'the course sidebar');
    check((await run(`return document.body.dataset.mode;`)) === 'learn', 'did not start in Learn mode');
    const parts = await run(`return document.querySelectorAll('#nav .part-row').length;`);
    check(parts === courseParts.length, `expected ${courseParts.length} parts (Extra included), got ${parts}`);
    check((await run(`return document.querySelectorAll('#nav .nav-label').length;`)) === 2, 'sidebar should have Start here + Course');
    const chrome = await run(CHROME_TEXT);
    const banned = chrome.match(/quiz|practice|score|reviewer|code practice|history/gi);
    check(!banned, 'Learn mode chrome mentions: ' + (banned && banned.join(', ')));
    log(`Learn mode on start: ${parts} parts in the sidebar, nothing about quizzes, scores or practice`);
    await shot('learn-01-start');

    // b. Practice channels refuse in Learn
    const refused = await run(`return [await window.api.practice.init(), await window.api.practice.history(), await window.api.practice.loadQuiz('easy', 'v1')];`);
    check(refused.every((v) => v === null), 'practice IPC answered in Learn mode: ' + JSON.stringify(refused).slice(0, 200));
    log('practice IPC refused in Learn mode (init, history, loadQuiz resolve null)');
    const drillRefused = await run(`return [await window.api.drill.overview(), await window.api.drill.open('todo-01-main-class'), await window.api.drill.proceed('todo-01-main-class')];`);
    check(drillRefused.every((v) => v === null), 'drill IPC answered in Learn mode: ' + JSON.stringify(drillRefused).slice(0, 200));
    log('drill IPC refused in Learn mode (overview, open, proceed resolve null)');

    // c. lessons: internal link, mark read, Back/Next
    const welcomeTitle = await text('#titlebar-text');
    const linkTarget = await run(`
      const a = [...document.querySelectorAll('#content a')].find((x) => /\\.md(#|$)/.test(x.getAttribute('href') || '') && !/^https?:/.test(x.getAttribute('href')));
      if (!a) return null;
      a.click();
      return a.getAttribute('href');`);
    check(linkTarget, 'no internal lesson link on the first page');
    await waitFor(`document.getElementById('titlebar-text').textContent !== ${JSON.stringify(welcomeTitle)}`, 'the linked lesson');
    log(`internal link ${linkTarget} opened "${await text('#titlebar-text')}"`);

    await click('#nav .part-row', '1 ·');
    await waitFor(`document.querySelector('#nav .part-lessons .lesson-row')`, 'part 1 lessons');
    await run(`document.querySelector('#nav .part-lessons .lesson-row').click(); return true;`);
    await waitFor(`document.querySelector('.read-toggle')`, 'the first lesson of part 1');
    const lessonOne = await text('#titlebar-text');
    await shot('learn-02-lesson');
    await click('.read-toggle', 'Mark as read');
    await waitFor(`document.querySelector('#nav .lesson-row.active.read .read-mark')`, 'the read checkmark');
    await waitFor(`document.querySelector('.learn-progress-text').textContent.startsWith('1 of ${lessonTotal} lessons read')`, 'the progress foot');
    check((await text('.read-toggle')).includes('Read'), 'button did not change to Read');
    log(`Mark as read: checkmark in the sidebar, foot says "${await text('.learn-progress-text')}"`);
    await shot('learn-03-read');

    await click('.pager .next', 'Next');
    await waitFor(`document.getElementById('titlebar-text').textContent !== ${JSON.stringify(lessonOne)}`, 'the next lesson');
    const lessonTwo = await text('#titlebar-text');
    await click('.pager .prev', 'Back');
    await waitFor(`document.getElementById('titlebar-text').textContent === ${JSON.stringify(lessonOne)}`, 'back to the first lesson');
    log(`Next opened "${lessonTwo}", Back returned to "${lessonOne}"`);

    // d. the gate
    await run(`await window.api.test.menuPractice(); return true;`);
    await waitFor(`document.querySelector('.modal .phrase-input')`, 'the typed gate');
    await shot('learn-04-gate');
    const typeIn = (value) => run(`const i = document.querySelector('.phrase-input'); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true;`);
    const confirmDisabled = () => run(`return document.querySelector('.modal .primary-button').disabled;`);
    check(await confirmDisabled(), 'confirm button should start disabled');
    await typeIn('I am');
    check(await confirmDisabled(), '"I am" should keep the button disabled');
    // A paste event must be cancelled, so the value stays as typed.
    const pasteBlocked = await run(`
      const i = document.querySelector('.phrase-input');
      const data = new DataTransfer();
      data.setData('text/plain', 'I am ready');
      const paste = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
      i.dispatchEvent(paste);
      const drop = new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true });
      i.dispatchEvent(drop);
      return paste.defaultPrevented && drop.defaultPrevented && i.value === 'I am';`);
    check(pasteBlocked, 'paste/drop was not blocked');
    check(await confirmDisabled(), 'button enabled after a paste');
    await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return true;`);
    await waitFor(`!document.querySelector('.modal')`, 'the gate to close on Escape');
    check((await run(`return document.body.dataset.mode;`)) === 'learn', 'Escape left Learn mode');
    await run(`await window.api.test.menuPractice(); return true;`);
    await waitFor(`document.querySelector('.modal .phrase-input')`, 'the gate again');
    await click('.modal .secondary-button', 'Keep learning');
    await waitFor(`!document.querySelector('.modal')`, 'the gate to close');
    check((await run(`return (await window.api.mode.get()).mode;`)) === 'learn', '"Keep learning" left Learn mode');
    log('gate: opens from the menu hook, "I am" keeps the button disabled, paste/drop blocked, Escape and Keep learning stay in Learn');
    await run(`await window.api.test.menuPractice(); return true;`);
    await waitFor(`document.querySelector('.modal .phrase-input')`, 'the gate a third time');
    await typeIn('I am ready');
    check(!(await confirmDisabled()), 'button still disabled after "I am ready"');
    await click('.modal .primary-button', 'Switch to Practice');
    await waitFor(`document.body.dataset.mode === 'practice' && document.querySelector('#nav .row .label')`, 'Practice mode');
    await waitFor(`document.querySelector('.level-card')`, 'the Levels screen');
    log('typing "I am ready" opened Practice mode');
    await shot('practice-01-levels');

    // e. Code practice (the old end-to-end flow)
    await codePractice(app);

    // e2. Identification: typed answers from markdown, checked locally, saved to History
    await identification(app);

    // f. quiz screens
    await click('#nav .row', 'Levels');
    await waitFor(`document.querySelectorAll('.level-card').length === 3`, 'Levels');
    await click('.level-card', 'Easy');
    await waitFor(`document.querySelector('.version-card')`, 'the version picker');
    await shot('practice-10-versions');
    await click('.version-card', 'Version 1');
    await waitFor(`document.querySelector('textarea.answer-box')`, 'the quiz');
    await shot('practice-11-quiz');
    await click('#nav .row', 'Settings');
    await waitFor(`document.querySelector('.option')`, 'Settings');
    await shot('practice-12-settings');
    const quiz = await run(`
      const out = {};
      for (const level of ['easy', 'medium', 'hard'])
        for (const v of ['v1', 'v2', 'v3']) out[level + v] = (await window.api.practice.loadQuiz(level, v)).questions.length;
      return out;`);
    check(Object.keys(quiz).length === 9 && Object.values(quiz).every((n) => n === 25), 'quiz banks: ' + JSON.stringify(quiz));
    log('quiz: Levels, version picker, quiz screen, Settings open; 3 levels x v1-v3 with 25 questions each');

    // g. practice lesson reader -> Learn mode at that lesson
    await click('#nav .row', 'Code practice');
    await waitFor(`document.querySelectorAll('.level-card').length === 3`, 'code levels');
    await click('.level-card', 'Easy');
    // The mistakes retry is still unfinished, so Practice asks before replacing it.
    await waitFor(`document.querySelector('.modal')`, 'the replace-draft dialog');
    await click('.modal button', 'Start new practice');
    await waitFor(`document.querySelector('.source-label')`, 'a snippet source');
    const sourceTitle = await run(`return document.querySelector('.source-label').title;`);
    await run(`document.querySelector('.source-label').click(); return true;`);
    await waitFor(`document.querySelector('.lesson-bar')`, 'the lesson reader');
    await shot('practice-13-lesson');
    await click('.lesson-bar button', 'Study this in Learn mode');
    await waitFor(`document.body.dataset.mode === 'learn' && document.querySelector('#content') && document.querySelector('#nav .lesson-row.active')`, 'Learn at that lesson');
    const studied = await text('#titlebar-text');
    check(sourceTitle.includes('.md'), 'unexpected source title ' + sourceTitle);
    log(`practice lesson reader: "Study this in Learn mode" opened "${studied}" in Learn (${sourceTitle.replace('Open ', '')})`);
    await shot('learn-05-from-practice');
    const lastLesson = studied;

    // g2. Drill mode (from Learn, no phrase), then back to Learn at the same lesson
    await drillMode(app);
    await waitFor(`document.body.dataset.mode === 'learn' && document.querySelector('#content')`, 'Learn after Drill');
    check((await text('#titlebar-text')) === lastLesson, 'Learn did not come back to the last lesson after Drill');
    log('"Back to Learn" from Drill returned to the same lesson');

    // h. Practice again, "Back to Learn", then a restart
    await run(`await window.api.test.menuPractice(); return true;`);
    await waitFor(`document.querySelector('.modal .phrase-input')`, 'the gate');
    await run(`const i = document.querySelector('.phrase-input'); i.value = 'i am READY'; i.dispatchEvent(new Event('input', { bubbles: true })); return true;`);
    await click('.modal .primary-button', 'Switch to Practice');
    await waitFor(`document.body.dataset.mode === 'practice' && document.querySelector('.back-to-learn')`, 'Practice again');
    await click('.back-to-learn', 'Back to Learn');
    await waitFor(`document.body.dataset.mode === 'learn' && document.querySelector('#content')`, 'Learn after Back to Learn');
    check((await text('#titlebar-text')) === lastLesson, 'Learn did not return to the last lesson');
    log('"Back to Learn" returned to Learn in one click');

    await app.close();
    app = await launch();
    ({ run, waitFor, click, text, shot } = app);
    await waitFor(`document.querySelector('#content') && document.querySelector('#nav .part-row')`, 'the restarted app');
    check((await run(`return document.body.dataset.mode;`)) === 'learn', 'restart did not open Learn mode');
    check((await text('#titlebar-text')) === lastLesson, `restart opened "${await text('#titlebar-text')}", expected "${lastLesson}"`);
    check((await text('.learn-progress-text')).startsWith(`1 of ${lessonTotal}`), 'read mark lost after restart');
    await click('#nav .part-row', '1 ·').catch(() => {});
    await run(`document.querySelector('#nav .part-row[aria-expanded="false"]')?.click(); return true;`);
    await waitFor(`document.querySelector('#nav .lesson-row.read .read-mark')`, 'the read mark in the sidebar');
    log(`restart: Learn mode, last lesson "${lastLesson}", read mark kept (${await text('.learn-progress-text')})`);

    // scroll restore: scroll a lesson, quit, start again
    await click('.pager .prev', 'Back');
    await waitFor(`document.getElementById('titlebar-text').textContent === ${JSON.stringify(lessonOne)}`, 'the first lesson');
    await run(`const m = document.getElementById('main'); m.scrollTop = (m.scrollHeight - m.clientHeight) * 0.5; return true;`);
    await sleep(900);
    check((await run(`return document.getElementById('main').scrollTop;`)) > 50, 'the lesson did not scroll (too short?)');
    await app.close();
    app = await launch();
    ({ run, waitFor, click, text, shot } = app);
    await waitFor(`document.querySelector('#content')`, 'the second restart');
    await sleep(500);
    check((await text('#titlebar-text')) === lessonOne, 'second restart opened another lesson');
    const restored = await run(`return document.getElementById('main').scrollTop;`);
    check(restored > 50, `scroll not restored (${restored})`);
    log(`restart: scroll position restored (${Math.round(restored)}px)`);
    await shot('learn-06-restored');

    // Drill levels survive the restarts.
    await run(`await window.api.mode.enterDrill(); return true;`);
    await waitFor(`document.body.dataset.mode === 'drill' && document.querySelector('#nav .drill-row')`, 'Drill after the restarts');
    const kept = await run(`return (await window.api.drill.open('todo-01-main-class')).level;`);
    check(kept === 2, `drill 1 should still be at level 2 after the restarts, got ${kept}`);
    await waitFor(`document.querySelector('.level-steps .step.current')`, 'the last drill to reopen');
    check((await text('.level-steps .step.current')) === 'L2 Dim', 'Drill did not reopen the last drill at L2 Dim');
    log('restart: Drill reopened the last drill, still at level 2 (results/drills.json)');
    check((await run(`const t = document.querySelector('.auto-import-toggle'); return t && t.checked;`)) === false, 'Auto-import off was not kept across the restarts');
    check((await text('.drill-ghost')).includes('import org.springframework.boot.SpringApplication;'), 'Auto-import off after the restarts: the ghost should have the imports');
    await run(`document.querySelector('.auto-import-toggle').click(); return true;`);
    await waitFor(`document.querySelector('.auto-import-toggle') && document.querySelector('.auto-import-toggle').checked && !document.querySelector('.drill-ghost').textContent.includes('import ')`, 'Auto-import back on');
    check((await run(`return (await window.api.drill.open('todo-01-main-class')).autoImport;`)) === true, 'Auto-import on was not saved');
    log('restart: Auto-import stayed off; switched back on, the imports left the ghost again');
    await click('.back-to-learn', 'Back to Learn');
    await waitFor(`document.body.dataset.mode === 'learn' && document.querySelector('#content')`, 'Learn at the end');
  } catch (error) {
    failed = error;
  } finally {
    if (app) await app.close();
  }

  const problems = [...new Set(pageProblems)];
  if (!failed && problems.length) failed = new Error('the window logged errors:\n    ' + problems.join('\n    '));
  else if (failed && problems.length) failed.message += '\n  window errors:\n    ' + problems.join('\n    ');
  const after = fingerprint(realResults);
  fs.rmSync(temp, { recursive: true, force: true });
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    console.error('FAIL: the real results/ folder changed during the test');
    process.exit(1);
  }
  log('real results/ folder unchanged; temp folder deleted');
  if (failed) {
    console.error('FAIL: ' + failed.message);
    if (process.env.JCLAUDE_E2E_VERBOSE) console.error(appOutput);
    process.exit(1);
  }
  console.log('e2e: OK');
}

// Code practice, Easy: right/wrong/hint/override, finish, result file, History, Review mistakes.
async function codePractice({ run, waitFor, click, shot }) {
  const typeInto = (n, value) =>
    run(`
      const input = document.querySelectorAll('input.code-blank')[${n}];
      input.value = ${JSON.stringify(value)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;`);

  const resultsShown = await run('return (await window.api.practice.init()).resultsDir;');
  check(path.resolve(resultsShown) === path.resolve(resultsDir), 'app is not using the temp results folder: ' + resultsShown);
  log('Practice uses the temp results folder');

  await click('#nav .row', 'Code practice');
  await waitFor(`document.querySelectorAll('.level-card').length === 3`, 'code levels');
  await shot('practice-02-code-levels');
  await click('.level-card', 'Easy');
  await waitFor(`document.querySelector('input.code-blank')`, 'the first snippet');
  const counter = await run(`return document.querySelector('.quiz-meta .counter').textContent;`);
  check(counter === 'Snippet 1 of 15', 'counter: ' + counter);
  log('Easy practice opened: ' + counter);

  // Snippet 1: two blanks right (odd spacing and a ";"), one wrong; use a hint.
  const answers = await run(`return (await window.api.practice.loadCode('easy')).snippets[0].blanks.map((b) => b.answer);`);
  await typeInto(0, answers[0] + ';  ');
  await typeInto(1, '  ' + answers[1]);
  await run(`document.querySelectorAll('.blank-row')[2].querySelector('.link-button').click(); return true;`);
  await waitFor(`document.querySelectorAll('.blank-hint:not([hidden])').length === 1`, 'the hint');
  await typeInto(2, 'assertTrue');
  await shot('practice-03-snippet-typed');
  await click('button', 'Reveal answer');
  await waitFor(`document.querySelector('input.code-blank.right')`, 'the reveal');
  const marks = await run(`return [...document.querySelectorAll('input.code-blank')].map((i) => i.className);`);
  check(/right/.test(marks[0]) && /right/.test(marks[1]) && /wrong/.test(marks[2]), 'marks: ' + marks);
  check((await run(`return document.querySelectorAll('.code-explanation dd').length;`)) === 3, 'explanation not shown');
  log('reveal: blanks 1-2 green, blank 3 red, correct code and explanation shown');
  await shot('practice-04-snippet-revealed');

  await sleep(600);
  const draft = JSON.parse(fs.readFileSync(path.join(userData, 'code-draft.json'), 'utf8'));
  check(draft.entries[0].revealed, 'draft was not saved');
  log('draft saved to the temp user data folder');

  // Snippet 2: count a wrong answer as correct.
  await click('button.next', 'Next');
  await waitFor(`document.querySelector('.quiz-meta .counter').textContent === 'Snippet 2 of 15'`, 'snippet 2');
  await typeInto(0, '@Configuration()');
  await click('button', 'Reveal answer');
  await waitFor(`document.querySelector('.blank-row .pill')`, 'reveal 2');
  const override = await run(`return [...document.querySelectorAll('button')].some((b) => b.textContent === 'Count mine as correct');`);
  if (override) {
    await click('button', 'Count mine as correct');
    await waitFor(`[...document.querySelectorAll('.pill')].some((p) => p.textContent === 'Counted as right')`, 'the override');
  }

  // Finish: the other 13 snippets are checked as they are (empty = wrong).
  await click('.outline-foot button', 'Finish');
  await waitFor(`document.querySelector('.modal')`, 'the finish dialog');
  await click('.modal button', 'Finish anyway');
  await waitFor(`document.querySelector('.score-card')`, 'the summary');
  await shot('practice-05-summary');
  log('summary: ' + (await run(`return document.querySelector('.page-head h1').textContent;`)));
  check(await run(`return [...document.querySelectorAll('button')].some((b) => b.textContent.startsWith('Retry the ones I missed'));`), 'no "Retry the ones I missed" button');
  check(!fs.existsSync(path.join(userData, 'code-draft.json')), 'the draft was not cleared after finishing');

  // The result file and summary.json are in the temp folder.
  const days = fs.readdirSync(resultsDir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const files = days.flatMap((d) => fs.readdirSync(path.join(resultsDir, d)).map((f) => path.join(resultsDir, d, f)));
  const codeFile = files.find((f) => /\d{6}-code-easy\.json$/.test(f));
  check(codeFile, 'no code result file in ' + resultsDir + ': ' + files.join(', '));
  const saved = JSON.parse(fs.readFileSync(codeFile, 'utf8'));
  const s1 = saved.snippets[0];
  check(saved.kind === 'code' && saved.snippets.length === 15, 'bad result file');
  check(s1.blanks[0].correct && s1.blanks[1].correct && !s1.blanks[2].correct && s1.blanks[2].hintUsed, 'snippet 1 not saved right: ' + JSON.stringify(s1.blanks));
  check(!override || saved.snippets[1].blanks[0].overridden, 'override not saved');
  const summary = JSON.parse(fs.readFileSync(path.join(resultsDir, 'summary.json'), 'utf8'));
  check(summary.codePractice && summary.codePractice.levels.easy.attempts === 1, 'summary.json has no codePractice entry');
  log(`saved ${path.relative(temp, codeFile)}: ${saved.totals.right}/${saved.totals.total} blanks, summary.json updated`);

  // History: All, Quiz, Code filters; open the code try.
  await click('#nav .row', 'History');
  await waitFor(`document.querySelector('.seg')`, 'history');
  await shot('practice-06-history-all');
  await click('.seg-button', 'Quiz');
  await waitFor(`!document.querySelector('.list-row') || ![...document.querySelectorAll('.list-row')].some((r) => r.textContent.includes('Code'))`, 'Quiz filter');
  if (await run(`return !!document.querySelector('.list-row');`)) {
    // Seeded quiz tries: open one (results page with the reviewer's feedback).
    await run(`document.querySelector('.list-row').click(); return true;`);
    await waitFor(`document.querySelector('.result-question, .score-card')`, 'a saved quiz try');
    await shot('practice-06b-history-quiz-try');
    await click('#nav .row', 'History');
    await waitFor(`document.querySelector('.seg')`, 'history again');
    await click('.seg-button', 'Quiz');
  }
  await click('.seg-button', 'Code');
  await waitFor(`document.querySelectorAll('.list-row').length === 1`, 'one code try in History');
  await shot('practice-07-history-code');
  await click('.list-row', 'Code');
  await waitFor(`document.querySelector('.typed-blank')`, 'the saved try');
  check(await run(`return document.querySelectorAll('.typed-blank.wrong').length > 0 && document.querySelectorAll('.typed-blank.right').length >= 2;`), 'saved try does not show typed answers');
  await shot('practice-08-history-open');
  log('History: All/Quiz/Code filters work; the code try opens with answers next to the correct code');

  // Review mistakes lists the missed snippets with a retry button.
  await click('#nav .row', 'Review mistakes');
  await waitFor(`document.querySelector('.code-mistakes')`, 'code mistakes');
  await shot('practice-09-mistakes');
  if (await run(`return [...document.querySelectorAll('.button-row .secondary-button')].some((b) => b.textContent.includes('Code snippets'));`)) await click('.button-row .secondary-button', 'Code snippets');
  await click('.code-mistakes .primary-button', 'Retry these');
  await waitFor(`document.querySelector('input.code-blank')`, 'the mistakes retry');
  log('Review mistakes: quiz and code sections, missed snippets listed, retry opens them');
}

// Identification: the sidebar row right below Code practice; the overview picker (part, version,
// size); a typed-only quiz (one plain text input, no choices or word bank, no answer in the
// window before checking); Enter to check and Enter for Next; "@" optional and any case;
// Show hint; Reveal answer; finishing early; the result file; History with its own filter.
async function identification({ run, waitFor, click, text, shot }) {
  const catalog = createIdentificationRepository({ identificationDir: path.join(root, 'identification') }).catalog();
  const answerOf = (id) => findItem(catalog, id).answer;
  const counter = () => text('.ident-quiz .counter');
  const currentId = () => run(`return document.querySelector('.ident-quiz').dataset.id;`);
  const typeAnswer = (value) =>
    run(`const i = document.querySelector('.ident-input'); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true;`);
  const pressEnter = (target) =>
    run(`const el = ${target}; el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true;`);

  // The sidebar: Identification right below Code practice.
  const rows = await run(`return [...document.querySelectorAll('#nav .row .label')].map((l) => l.textContent);`);
  check(rows.indexOf('Identification') === rows.indexOf('Code practice') + 1, 'Identification is not right below Code practice: ' + rows.join(' | '));
  await click('#nav .row', 'Identification');
  await waitFor(`document.querySelector('.ident-overview')`, 'the Identification overview');
  await shot('practice-20-ident-overview');

  // The picker: All parts plus every part file, the three versions, the three sizes.
  const options = await run(`return {
    parts: [...document.querySelectorAll('.ident-parts .seg-button')].map((b) => b.textContent),
    versions: [...document.querySelectorAll('.ident-versions .seg-button')].map((b) => b.textContent),
    sizes: [...document.querySelectorAll('.ident-sizes .seg-button')].map((b) => b.textContent),
  };`);
  check(options.parts[0].startsWith('All parts') && options.parts.length === catalog.parts.length + 1, 'part choices: ' + JSON.stringify(options.parts));
  check(JSON.stringify(options.versions) === JSON.stringify(['Version 1 (Definitions)', 'Version 2 (Scenarios)', 'Mix (random v1/v2)']), 'version choices: ' + JSON.stringify(options.versions));
  check(JSON.stringify(options.sizes) === JSON.stringify(['10', '20', 'All']), 'size choices: ' + JSON.stringify(options.sizes));
  const all = await run(`return await window.api.practice.identStart({ parts: 'all', version: 'mix', size: 'all' });`);
  check(all.questions.length === allItems(catalog).length, `All parts / All gave ${all.questions.length} questions`);
  check(all.questions.every((q) => !('answer' in q) && !('aliases' in q) && !('explanation' in q)), 'questions reach the window with their answers');
  check(new Set(all.questions.map((q) => q.clueVersion)).size === 2, 'Mix did not use both versions');
  log(`Identification overview: ${options.parts.length - 1} parts + All parts, 3 versions, sizes 10/20/All; All parts Mix All = ${all.questions.length} items, no answers sent`);

  // Part 2, Version 1, 10 items.
  await click('.ident-parts .seg-button', '2 · Spring core');
  await click('.ident-versions .seg-button', 'Version 1');
  await click('.ident-sizes .seg-button', '10');
  await click('.ident-overview .primary-button', 'Start');
  await waitFor(`document.querySelector('.ident-input')`, 'the first item');
  check((await counter()) === 'Item 1 of 10', 'counter: ' + (await counter()));
  const input = await run(`const i = document.querySelector('.ident-input'); return {
    type: i.type, autocomplete: i.getAttribute('autocomplete'), spellcheck: i.getAttribute('spellcheck'), autocapitalize: i.getAttribute('autocapitalize'),
    font: getComputedStyle(i).fontFamily, list: i.getAttribute('list'), focused: document.activeElement === i,
    inputs: document.querySelectorAll('#main input, #main textarea, #main select').length,
    choices: document.querySelectorAll('#main datalist, #main [type=radio], #main [type=checkbox], .ident-choice, .word-bank').length,
  };`);
  check(input.type === 'text' && input.autocomplete === 'off' && input.spellcheck === 'false' && input.autocapitalize === 'off' && !input.list, 'the answer input: ' + JSON.stringify(input));
  check(/mono|menlo|courier/i.test(input.font), 'the answer input is not monospace: ' + input.font);
  check(input.inputs === 1 && input.choices === 0, 'not a typed-only screen: ' + JSON.stringify(input));
  check(input.focused, 'the answer input should have focus');
  check(await run(`return !!document.querySelector('.ident-clue') && !!document.querySelector('.ident-tag') && document.querySelector('.ident-tag').textContent.includes('Lesson 2.');`), 'no clue or part/lesson tag');
  const first = answerOf(await currentId());
  check(!(await run(`return document.body.innerHTML.includes(${JSON.stringify(first)});`)), 'the answer is in the window before checking');
  await shot('practice-21-ident-item');

  // Item 1: right, typed in lower case with spaces and without the "@"; Enter checks.
  await typeAnswer(`  ${first.replace(/^@/, '').toLowerCase()}  `);
  await pressEnter(`document.querySelector('.ident-input')`);
  await waitFor(`document.querySelector('.ident-verdict')`, 'the first check');
  check(await run(`return !!document.querySelector('.ident-verdict.right');`), `"${first}" typed without "@" in lower case was not right`);
  check((await text('.ident-answer code')) === first, 'the canonical answer is not shown: ' + (await text('.ident-answer code')));
  check((await text('.ident-explanation')).trim().length > 10, 'no explanation after checking');
  await shot('practice-22-ident-right');
  await pressEnter('document.activeElement || document.body');
  await waitFor(`document.querySelector('.ident-quiz .counter').textContent === 'Item 2 of 10'`, 'Enter to go to item 2');
  log(`item 1: "${first}" typed lower case without "@" is right; canonical answer and explanation shown; Enter checks, Enter goes Next`);

  // Item 2: Show hint, then a wrong answer.
  const second = answerOf(await currentId());
  await click('.ident-actions button', 'Show hint');
  await waitFor(`document.querySelector('.ident-hint')`, 'the hint');
  const hint = await text('.ident-hint code');
  check(hint.length === second.length && hint[0] === second[0] && hint.includes('_'), `hint "${hint}" for "${second}"`);
  await typeAnswer('definitely wrong');
  await pressEnter(`document.querySelector('.ident-input')`);
  await waitFor(`document.querySelector('.ident-verdict.wrong')`, 'a wrong verdict');
  check((await text('.ident-answer code')) === second, 'the canonical answer is not shown after a wrong try');
  await shot('practice-23-ident-wrong');
  await click('.ident-next', 'Next');
  await waitFor(`document.querySelector('.ident-quiz .counter').textContent === 'Item 3 of 10'`, 'item 3');
  log(`item 2: Show hint "${hint}", a wrong answer shows "${second}"`);

  // Item 3: Reveal answer counts as missed.
  const third = answerOf(await currentId());
  await click('.ident-actions button', 'Reveal answer');
  await waitFor(`document.querySelector('.ident-verdict.wrong')`, 'the revealed answer');
  check((await text('.ident-answer code')) === third, 'Reveal answer did not show the answer');
  log(`item 3: Reveal answer shows "${third}" and counts as missed`);

  // Finish early: the rest count as missed.
  await click('.ident-quiz .secondary-button', 'End session');
  await waitFor(`document.querySelector('.modal')`, 'the end-session dialog');
  await click('.modal button', 'Finish anyway');
  await waitFor(`document.querySelector('.ident-summary .score-card')`, 'the summary');
  check((await text('.ident-summary .score-big')).replace(/\s/g, '') === '1/10', 'score: ' + (await text('.ident-summary .score-big')));
  const missed = await run(`return [...document.querySelectorAll('.ident-missed .ident-miss')].map((m) => m.querySelector('.ident-miss-answer code').textContent);`);
  check(missed.length === 9 && missed.includes(second) && missed.includes(third), 'missed list: ' + JSON.stringify(missed));
  await shot('practice-24-ident-summary');

  const days = fs.readdirSync(resultsDir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const files = days.flatMap((d) => fs.readdirSync(path.join(resultsDir, d)).map((f) => path.join(resultsDir, d, f)));
  const identFile = files.find((f) => /\d{6}-identification-02-spring-core-v1\.json$/.test(f));
  check(identFile, 'no identification result file: ' + files.map((f) => path.basename(f)).join(', '));
  const saved = JSON.parse(fs.readFileSync(identFile, 'utf8'));
  check(saved.kind === 'identification' && saved.items.length === 10 && saved.totals.right === 1, 'result file: ' + JSON.stringify(saved.totals));
  check(saved.items[0].correct && saved.items[1].hintUsed && !saved.items[1].correct && saved.items[2].revealed && !saved.items[2].correct, 'items 1-3 not saved right');
  const summary = JSON.parse(fs.readFileSync(path.join(resultsDir, 'summary.json'), 'utf8'));
  check(summary.identification && summary.identification.totalAttempts === 1, 'summary.json has no identification section');
  log(`summary: 1 of 10 right, 9 missed with answers; saved ${path.relative(temp, identFile)}, summary.json updated`);

  // History: an Identification filter with this try; it opens the summary again.
  await click('#nav .row', 'History');
  await waitFor(`document.querySelector('.seg')`, 'history');
  await click('.seg-button', 'Identification');
  await waitFor(`document.querySelectorAll('.list-row').length === 1`, 'one identification try in History');
  await shot('practice-25-ident-history');
  await click('.list-row', 'Identification');
  await waitFor(`document.querySelector('.ident-summary .score-card')`, 'the saved identification try');
  check((await text('.ident-summary .score-big')).replace(/\s/g, '') === '1/10', 'the saved try shows another score');
  await click('#nav .row', 'History');
  await waitFor(`document.querySelector('.seg')`, 'history again');
  await click('.seg-button', 'All');
  log('History: Identification filter lists the try next to quiz and code tries, and it opens');
}

// Drill mode: overview; the same full-code typing area at every level with only the ghost
// answer's opacity changing (L1 Full 0.55, L2 Dim 0.28, L3 Faint 0.12, L4 Blind 0, nothing
// leaked); live wrong marks at L1 to L3; a clean check; the manual level buttons (nothing moves
// by itself); wrong checks side by side; Next drill; Reset progress; and results/drills.json
// in the temp folder. Auto-import (on by default): no imports in the ghost, each import
// pops into the strip once its symbol is typed and goes when it is deleted, nothing leaks
// at L4; switched off, the imports are typed and checked like any line.
async function drillMode({ run, waitFor, click, text, shot }) {
  const ID = 'todo-01-main-class';
  const levelOf = () => run(`return (await window.api.drill.open(${JSON.stringify(ID)})).level;`);
  const badges = () => run(`return [...document.querySelectorAll('#nav .drill-row .level-badge')].map((b) => b.textContent);`);
  const typeAll = (value) =>
    run(`const t = document.querySelector('.drill-input'); t.value = ${JSON.stringify(value)}; t.dispatchEvent(new Event('input', { bubbles: true })); return true;`);
  const currentStep = () => text('.level-steps .step.current');
  const atLevel = (label, what) => waitFor(`document.querySelector('.level-steps .step.current') && document.querySelector('.level-steps .step.current').textContent === ${JSON.stringify(label)}`, what);
  const checkAndWait = async (what) => {
    await click('.drill-check', 'Check');
    await waitFor(`document.querySelector('.drill-verdict')`, what);
  };
  // The typing area: one editor with the ghost layer and the textarea, the Task above it, no hint, no gaps.
  const typingArea = () =>
    run(`return {
      editors: document.querySelectorAll('.drill-editor').length,
      inputs: document.querySelectorAll('.drill-editor .drill-input').length,
      ghosts: document.querySelectorAll('.drill-editor .drill-ghost').length,
      task: !!(document.querySelector('.drill-task') && document.querySelector('.drill-task').textContent.trim()),
      hint: !!document.querySelector('.drill-hint'),
      gaps: !!document.querySelector('.drill-ghost .gap'),
      opacity: Number(getComputedStyle(document.querySelector('.drill-ghost')).opacity),
      ghost: document.querySelector('.drill-ghost').textContent,
    };`);
  const sameTypingArea = (area, opacity, where) => {
    check(area.editors === 1 && area.inputs === 1 && area.ghosts === 1 && area.task, `${where}: not the one full-code typing area under the Task: ` + JSON.stringify(area));
    check(!area.hint && !area.gaps, `${where}: still shows a hint or gaps`);
    check(Math.abs(area.opacity - opacity) < 0.001, `${where}: ghost opacity ${area.opacity}, expected ${opacity}`);
  };
  const wrongMarks = () => run(`return document.querySelectorAll('.drill-marks .wrong-char').length;`);
  const IMPORT_SA = 'import org.springframework.boot.SpringApplication;';
  const IMPORT_SBA = 'import org.springframework.boot.autoconfigure.SpringBootApplication;';
  const IMPORT_LINES = `[...document.querySelectorAll('.drill-imports .import-line')].map((l) => l.textContent)`;
  const importLines = () => run(`return ${IMPORT_LINES};`);
  const importsShown = () => run(`const s = document.querySelector('.drill-imports'); return !!s && !s.hidden && getComputedStyle(s).display !== 'none';`);
  const waitForImports = (lines, what) => waitFor(`JSON.stringify(${IMPORT_LINES}) === ${JSON.stringify(JSON.stringify(lines))}`, what);
  const autoImportOn = () => run(`const t = document.querySelector('.auto-import-toggle'); return t ? t.checked : null;`);

  await run(`await window.api.mode.enterDrill(); return true;`);
  await waitFor(`document.body.dataset.mode === 'drill' && document.querySelector('.drill-track-card')`, 'the Drill overview');
  const start = await badges();
  check(start.length === 34, `expected 34 drills in the sidebar, got ${start.length}`);
  check(start.every((b) => b === 'L1'), 'every drill should start at L1: ' + start.join(','));
  const chips = await run(`return [...document.querySelectorAll('.drill-track-card .chip')].map((c) => c.textContent.replace(/:.*/, ''));`);
  check(JSON.stringify(chips) === JSON.stringify(['L1 Full', 'L2 Dim', 'L3 Faint', 'L4 Blind']), 'overview level chips: ' + JSON.stringify(chips));
  check((await run(`return await window.api.practice.init();`)) === null, 'practice IPC answered in Drill mode');
  log('Drill mode (no phrase): overview, 34 drills in the sidebar, all at L1, levels L1 Full · L2 Dim · L3 Faint · L4 Blind; practice IPC refused');
  await shot('drill-01-overview');

  // L1 Full: type over the clearly visible ghost answer.
  await click('.drill-track-card .primary-button', 'Start at drill 1');
  await waitFor(`document.querySelector('.drill-input') && document.querySelector('.drill-ghost')`, 'drill 1 at level 1');
  check((await text('.question-text')) === 'Main class', 'drill 1 is not "Main class"');
  await atLevel('L1 Full', 'drill 1 at L1 Full');
  const steps = await run(`return [...document.querySelectorAll('.level-steps .step')].map((s) => s.textContent);`);
  check(JSON.stringify(steps) === JSON.stringify(['L1 Full', 'L2 Dim', 'L3 Faint', 'L4 Blind']), 'level steps: ' + JSON.stringify(steps));
  const l1 = await typingArea();
  sameTypingArea(l1, 0.55, 'L1');
  const answer = l1.ghost;
  check(answer.startsWith('package com.example.todo;') && answer.includes('SpringApplication.run(TodoApplication.class, args);'), 'L1 ghost is not the full answer');
  check((await autoImportOn()) === true, 'Auto-import should be on by default');
  check(!answer.includes('import ') && answer.startsWith('package com.example.todo;\n\n@SpringBootApplication'), 'with Auto-import on the ghost should have no imports: ' + JSON.stringify(answer.slice(0, 120)));
  check((await importLines()).length === 0 && !(await importsShown()), 'the imports strip should start empty and hidden');
  await typeAll('package com.example.todo;\n\n@SpringBootApplication');
  await waitForImports([IMPORT_SBA], 'the SpringBootApplication import to pop in');
  check(await importsShown(), 'the imports strip is not shown once it has an import');
  check((await wrongMarks()) === 0, '@SpringBootApplication on line 3 should match the ghost (no import lines to type)');
  const partial = 'package com.example.todo;\n\n@SpringBootApplication\npublic class TodoApplication {\n    public static void main(String[] args) {\n        Spring';
  await typeAll(partial);
  await sleep(400);
  check(JSON.stringify(await importLines()) === JSON.stringify([IMPORT_SBA]), '"Spring" alone should not import SpringApplication: ' + JSON.stringify(await importLines()));
  await typeAll(partial + 'Application.run(');
  await waitForImports([IMPORT_SA, IMPORT_SBA], 'SpringApplication to be imported, in the answer\'s order');
  await shot('drill-02a-auto-import');
  await typeAll(partial.replace('@SpringBootApplication\n', '') + 'Application.run(');
  await waitForImports([IMPORT_SA], 'the unused SpringBootApplication import to go');
  await typeAll('');
  await waitFor(`!document.querySelector('.drill-imports .import-line') && document.querySelector('.drill-imports').hidden`, 'the imports strip to empty and hide');
  log('Auto-import on by default: no imports in the ghost; @SpringBootApplication and SpringApplication.run pop their imports in (answer order), "Spring" alone does not, deleting a symbol removes its import');
  const tab = await run(`const t = document.querySelector('.drill-input'); t.focus(); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); return t.value;`);
  check(tab === '    ', `Tab should insert four spaces, got ${JSON.stringify(tab)}`);
  await typeAll('package com.exampel');
  await waitFor(`document.querySelector('.drill-marks .wrong-char')`, 'a live wrong-character mark');
  check((await text('.drill-status')).includes('wrong character'), 'no live wrong count');
  check((await run(`return [...document.querySelectorAll('.drill-ghost .covered')].map((c) => c.textContent).join('');`)) === 'package com.example', 'the ghost should hide under what is typed');
  check((await text('.drill-marks')) === 'package com.exampel', 'the typed text is not what is drawn over the ghost');
  check((await run(`return getComputedStyle(document.querySelector('.drill-marks .wrong-char')).color;`)) !== (await run(`return getComputedStyle(document.querySelector('.drill-marks')).color;`)), 'wrong characters should be drawn in another colour (red)');
  await shot('drill-02-level1-typing');
  await typeAll(answer.replace(/^ {4}/gm, '  '));
  check((await wrongMarks()) === 0, 'marks left after typing the answer');
  await waitForImports([IMPORT_SA, IMPORT_SBA], 'both imports after typing the whole answer');
  await checkAndWait('the clean result');
  check(await run(`return !!document.querySelector('.drill-verdict.clean');`), 'typing the answer with other indentation was not clean');
  check(await run(`return [...document.querySelector('.drill-result').childNodes].every((n) => n.nodeType === Node.ELEMENT_NODE);`), 'stray text (like "null") in the result');
  check(await run(`return !getComputedStyle(document.querySelector('.drill-ghost')).display.includes('block');`), 'the ghost answer should step aside after Check');
  const buttons = await run(`return [...document.querySelectorAll('.drill-level-buttons button')].map((b) => [b.textContent, b.disabled]);`);
  check(JSON.stringify(buttons.slice(0, 3)) === JSON.stringify([['Try again', false], ['Back a level', true], ['Proceed to next level', false]]), 'level buttons: ' + JSON.stringify(buttons));
  check((await levelOf()) === 1 && (await badges())[0] === 'L1', 'a clean try moved the level by itself');
  log('L1 Full: ghost 0.55, Tab inserts spaces, ghost hides under typed text, live red marks, clean check; Try again / Back a level (off at 1) / Proceed; level still 1');
  await shot('drill-03-clean');

  // L2 Dim: the same typing area and the same full answer, dimmer; a wrong try keeps the level.
  await click('.drill-level-buttons button', 'Proceed to next level');
  await atLevel('L2 Dim', 'L2 Dim');
  const l2 = await typingArea();
  sameTypingArea(l2, 0.28, 'L2');
  check(l2.ghost === answer && !l2.ghost.includes('___'), 'L2 ghost is not the same full answer');
  check((await badges())[0] === 'L2', 'sidebar badge did not change to L2');
  await typeAll('package con');
  await waitFor(`document.querySelector('.drill-marks .wrong-char')`, 'a live mark at L2');
  await typeAll('');
  await checkAndWait('the wrong result');
  check(await run(`return !!document.querySelector('.drill-verdict.wrong') && !!document.querySelector('.drill-diff .cell.answer.missing');`), 'an empty try was not wrong with missing lines');
  await click('.drill-level-buttons button', 'Try again');
  await waitFor(`!document.querySelector('.drill-verdict') && !document.querySelector('.drill-input').readOnly && document.querySelector('.drill-input').value === ''`, 'Try again to clear the typing area');
  await typeAll(answer.replace('SpringApplication.run', 'SpringApplication.start'));
  await checkAndWait('the second wrong result');
  check((await text('.drill-verdict .pill')) === '1 line wrong', 'expected "1 line wrong", got ' + (await text('.drill-verdict .pill')));
  check(await run(`return !!document.querySelector('.drill-diff .cell.yours.changed .diff') && !!document.querySelector('.drill-diff .cell.answer.changed .diff');`), 'the changed line is not marked');
  check((await levelOf()) === 2, 'a wrong try moved the level by itself');
  log('L2 Dim: same typing area, same full answer at 0.28 (no gaps), live marks, wrong tries side by side ("1 line wrong"), Try again clears, level still 2');
  await shot('drill-04-side-by-side');

  // Back a level, then up through L3 Faint to L4 Blind.
  await click('.drill-level-buttons button', 'Back a level');
  await atLevel('L1 Full', 'back to L1');
  await checkAndWait('a check at L1');
  await click('.drill-level-buttons button', 'Proceed to next level');
  await atLevel('L2 Dim', 'L2 again');
  await checkAndWait('a check at L2');
  await click('.drill-level-buttons button', 'Proceed to next level');
  await atLevel('L3 Faint', 'L3 Faint');
  const l3 = await typingArea();
  sameTypingArea(l3, 0.12, 'L3');
  check(l3.ghost === answer, 'L3 ghost is not the same full answer');
  await typeAll('package com.examplX');
  await waitFor(`document.querySelector('.drill-marks .wrong-char')`, 'a live mark at L3');
  await shot('drill-05-level3-faint');
  await checkAndWait('a check at L3');
  await click('.drill-level-buttons button', 'Proceed to next level');
  await atLevel('L4 Blind', 'L4 Blind');
  const l4 = await typingArea();
  sameTypingArea(l4, 0, 'L4');
  check(l4.ghost === '', 'L4 has ghost text in the page');
  const leaked = await run(`return JSON.stringify(await window.api.drill.open(${JSON.stringify(ID)})).includes('SpringApplication.run') || document.body.innerHTML.includes('SpringApplication.run');`);
  check(!leaked, 'L4 leaked the answer to the window before Check');
  check((await importLines()).length === 0 && !(await importsShown()), 'L4: the imports strip should start empty and hidden');
  const importLeak = await run(`return JSON.stringify(await window.api.drill.open(${JSON.stringify(ID)})).includes('springframework') || document.body.innerHTML.includes('springframework');`);
  check(!importLeak, 'L4 leaked an import before its symbol was typed');
  await typeAll('package com.examplX;\nSpringApplication.go();');
  await waitForImports([IMPORT_SA], 'L4: only the typed symbol\'s import');
  check(!(await run(`return document.body.innerHTML.includes('SpringBootApplication');`)), 'L4 leaked the SpringBootApplication import before it was typed');
  check((await run(`return !!document.querySelector('.drill-marks');`)) === false && (await wrongMarks()) === 0, 'L4 marks wrong characters live (that gives the answer away)');
  check(!(await run(`return document.body.innerHTML.includes('SpringApplication.run');`)), 'L4 leaked the answer while typing');
  check((await run(`return getComputedStyle(document.querySelector('.drill-input')).color;`)) !== 'rgba(0, 0, 0, 0)', 'L4: the typed text is not visible');
  await shot('drill-06-level4-blind');
  await checkAndWait('a check at L4');
  check(await run(`return !!document.querySelector('.drill-verdict.wrong') && [...document.querySelectorAll('.drill-diff .cell.answer')].some((c) => c.textContent.includes('SpringApplication.run(TodoApplication.class, args);'));`), 'L4: no side-by-side answer after Check');
  check(JSON.stringify((await run(`return [...document.querySelectorAll('.drill-level-buttons button')].map((b) => [b.textContent, b.disabled]);`)).slice(0, 3)) === JSON.stringify([['Try again', false], ['Back a level', false], ['Proceed to next level', true]]), 'L4 level buttons');
  await shot('drill-07-level4-checked');
  const saved = JSON.parse(fs.readFileSync(path.join(resultsDir, 'drills.json'), 'utf8'));
  const entry = saved.drills[ID];
  check(entry && entry.level === 4 && entry.attempts.length === 7, 'results/drills.json: ' + JSON.stringify(entry));
  check(entry.attempts.map((a) => a.clean).join() === 'true,false,false,false,false,false,false', 'attempt history: ' + JSON.stringify(entry.attempts));
  check(entry.attempts.map((a) => a.level).join() === '1,2,2,1,2,3,4', 'attempt levels: ' + JSON.stringify(entry.attempts));
  log('Back a level / Proceed work; L3 Faint: ghost 0.12 with live marks; L4 Blind: ghost 0, no answer or import in the window, an import only once its symbol is typed, no live marks, side by side after Check; temp results/drills.json has level 4 and 7 attempts');

  // Next drill opens another drill.
  await click('#nav .row', 'Next drill');
  await waitFor(`document.querySelector('.question-text') && document.querySelector('.question-text').textContent !== 'Main class'`, 'another drill from Next drill');
  log(`Next drill opened "${await text('.question-text')}"`);

  // Reset progress for the track.
  await click('#nav .row', 'Overview');
  await waitFor(`document.querySelector('.drill-track-card')`, 'the overview again');
  await click('.drill-track-card button', 'Reset progress');
  await waitFor(`document.querySelector('.modal')`, 'the reset dialog');
  await click('.modal button', 'Reset progress');
  await waitFor(`!document.querySelector('.modal')`, 'the reset dialog to close');
  check((await levelOf()) === 1 && (await badges()).every((b) => b === 'L1'), 'Reset progress did not put the track back to L1');
  log('Reset progress: the track is back to L1');

  // Auto-import off: the imports are back in the ghost and must be typed; the switch keeps
  // what was typed so far, and the setting is saved (it is checked again after the restarts).
  await click('#nav .drill-row', 'Main class');
  await waitFor(`document.querySelector('.question-text') && document.querySelector('.question-text').textContent === 'Main class'`, 'drill 1 again');
  await typeAll('package com.example.todo;');
  await run(`document.querySelector('.auto-import-toggle').click(); return true;`);
  await waitFor(`document.querySelector('.auto-import-toggle') && !document.querySelector('.auto-import-toggle').checked && document.querySelector('.drill-ghost').textContent.includes(${JSON.stringify(IMPORT_SA)})`, 'Auto-import to switch off');
  check((await run(`return document.querySelector('.drill-input').value;`)) === 'package com.example.todo;', 'switching Auto-import lost what was typed');
  check(!(await run(`return !!document.querySelector('.drill-imports');`)), 'Auto-import off still has an imports strip');
  const fullAnswer = (await typingArea()).ghost;
  check(fullAnswer.includes(`${IMPORT_SA}\n${IMPORT_SBA}\n\n@SpringBootApplication`), 'Auto-import off: the ghost is not the whole answer with imports');
  check((await run(`return (await window.api.drill.open(${JSON.stringify(ID)})).autoImport;`)) === false, 'Auto-import off was not saved');
  await typeAll(answer);
  await checkAndWait('a check without imports, Auto-import off');
  check((await text('.drill-verdict .pill')) === '2 lines wrong', 'Auto-import off: leaving out the imports should be 2 lines wrong, got ' + (await text('.drill-verdict .pill')));
  check(await run(`return [...document.querySelectorAll('.drill-diff .cell.answer.missing .code')].map((c) => c.textContent).join('|') === ${JSON.stringify(`${IMPORT_SA}|${IMPORT_SBA}`)};`), 'Auto-import off: the missing lines should be the imports');
  await click('.drill-level-buttons button', 'Try again');
  await waitFor(`!document.querySelector('.drill-verdict') && document.querySelector('.drill-input').value === ''`, 'Try again with Auto-import off');
  await typeAll(fullAnswer);
  await checkAndWait('a clean check with imports, Auto-import off');
  check(await run(`return !!document.querySelector('.drill-verdict.clean');`), 'Auto-import off: typing the imports too was not clean');
  await shot('drill-08-auto-import-off');
  log('Auto-import off: imports back in the ghost and typed, no strip, leaving them out is "2 lines wrong", typing them is clean; the switch kept the typed text');

  // Leave drill 1 at level 2 (and Auto-import off) for the restart check at the end.
  await click('.drill-level-buttons button', 'Try again');
  await waitFor(`!document.querySelector('.drill-verdict')`, 'Try again before the restart');
  await checkAndWait('a check before the restart');
  await click('.drill-level-buttons button', 'Proceed to next level');
  await atLevel('L2 Dim', 'L2 before the restart');
  check((await currentStep()) === 'L2 Dim', 'drill 1 is not at L2 Dim before the restart');
  await click('.back-to-learn', 'Back to Learn');
}

main().catch((error) => {
  console.error('FAIL: ' + error.message);
  fs.rmSync(temp, { recursive: true, force: true });
  process.exit(1);
});
