// Starts the window in Learn mode and switches modes.
// Drill and Practice are reached only from the app menu. Drill opens straight away;
// Practice only after typing the phrase by hand. Going back to Learn is one click.
import { initShell, setTitle } from './shared/shell.js';
import { typedPhraseModal } from './shared/modal.js';
import { isReadyPhrase } from '../core/practice-gate.js';
import { startLearn, stopLearn } from './learn/learn-mode.js';

const modeApi = window.api.mode;
let current = null;
let practice = null; // loaded the first time Practice opens, never before
let drill = null; // loaded the first time Drill opens
let pendingLesson = null;

async function show(mode) {
  if (mode === current) return;
  document.body.dataset.mode = mode;
  if (current === 'learn') stopLearn();
  if (current === 'drill' && drill) drill.stopDrill();
  current = mode;
  if (mode === 'practice') {
    practice ||= await import('./practice/practice-mode.js');
    await practice.startPractice();
  } else if (mode === 'drill') {
    setTitle('Drill');
    drill ||= await import('./drill/drill-mode.js');
    await drill.startDrill();
  } else {
    setTitle('');
    await startLearn({ path: pendingLesson });
    pendingLesson = null;
  }
}

async function askForPractice() {
  if (current === 'practice') return;
  const { phrase } = await modeApi.get();
  const typed = await typedPhraseModal({
    title: 'Are you done studying for now?',
    body: 'Practice has the quiz and code practice. Switch only when you’re ready to test yourself. You can come back to Learn with one click.',
    phrase,
    confirm: 'Switch to Practice',
    isMatch: isReadyPhrase,
  });
  if (typed) await modeApi.enterPractice(typed);
}

initShell();
modeApi.onChanged(({ mode }) => show(mode));
modeApi.onPracticeRequested(askForPractice);
window.addEventListener('jclaude:study', (event) => {
  pendingLesson = event.detail.path;
  modeApi.enterLearn();
});
modeApi.get().then(({ mode }) => show(mode));
