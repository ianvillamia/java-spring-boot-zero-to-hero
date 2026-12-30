// Learn mode: the Part Quiz at the end of each part. Anki-style, no AI, never locked.
//
//   Intro    the part, the breakdown (5 Identification · 5 Recall), the best so far, Start quiz
//            and Reveal answer key (behind typing "reveal answer key")
//   Taking   one question at a time, typed answers only; nothing is checked or shown until Submit
//   Review   side by side: Identification graded on this Mac (core/part-quiz/grading.js),
//            Recall graded by you (Got it / Missed it). Once every card has a grade the result
//            is saved (results/part-quizzes.json) and the sidebar badge updates.
//   Answer key  read-only: every expected / model answer. Not a run; nothing is saved.
//
// The run is kept in memory per part while the app is open, so leaving for a lesson and coming
// back picks it up where it was.
import { codeList, h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { percentText } from '../shared/format.js';
import { confirmModal, typedPhraseModal } from '../shared/modal.js';
import { pageShell, setTitle, show } from '../shared/shell.js';
import * as Run from '../../core/part-quiz/run.js';
import { ANSWER_KEY_PHRASE, isRevealPhrase } from '../../core/part-quiz/answer-key.js';
import { PASS_PERCENT } from '../../core/part-quiz/grading.js';

const api = window.api.learn;
const runs = new Map(); // partId -> the run (taking or in review)
let ctx = null; // { partId, intro, isCurrent, openLesson, pager }
let notifySaved = () => {}; // (partId, status): the sidebar badge updates

const TYPE_NAME = { identification: 'Identification', recall: 'Recall' };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const live = (partId) => ctx && ctx.partId === partId && ctx.isCurrent();
const crumbsOf = (intro) => (intro.code === 'E' ? 'Extra  /  Quiz' : `Part ${intro.code}  /  ${intro.partTitle}  /  Quiz`);

// Inline `code` in prompts and answers, shown as <code> (as text, never as HTML).
function richText(text) {
  return String(text ?? '')
    .split(/(`[^`]+`)/)
    .filter(Boolean)
    .map((part) => (/^`[^`]+`$/.test(part) ? h('code', { text: part.slice(1, -1) }) : part));
}

// Opens a part's quiz: the run in progress (or its review) if there is one, else the intro.
export async function openPartQuiz(partId, { onSaved, ...deps }) {
  ctx = { partId, intro: null, ...deps };
  if (onSaved) notifySaved = onSaved;
  const intro = await api.quizIntro(partId);
  if (!live(partId)) return;
  if (!intro) {
    setTitle('Part Quiz');
    show(pageShell({ crumbs: 'Quiz' }, h('div', { class: 'card empty-state' }, h('h2', { text: 'This quiz is not available' }), h('p', { text: `There is no valid quiz for ${partId} in part-quizzes/.` }))));
    return;
  }
  ctx.intro = intro;
  const run = runs.get(partId);
  if (run && run.phase === 'taking') viewTaking(run);
  else if (run && run.phase === 'review') viewReview(run);
  else viewIntro();
}

// ---------- Intro ----------

function viewIntro() {
  const { intro } = ctx;
  const { counts, status } = intro;
  setTitle(intro.title);
  const best = status.best === null ? null : h('span', { class: `quiz-badge big${status.passed ? ' passed' : ''}` }, status.passed ? svg(ICONS.check, 14) : null, `${status.best}%`);
  const problems = intro.problems.length
    ? h(
        'div',
        { class: 'note pq-problems' },
        h('strong', { text: `${plural(intro.problems.length, 'problem')} in part-quizzes/${intro.partId}.md. Those questions are left out:` }),
        h('ul', {}, intro.problems.map((msg) => h('li', { text: msg })))
      )
    : null;

  show(
    pageShell(
      { crumbs: crumbsOf(intro) },
      h(
        'div',
        { class: 'pq-intro' },
        h(
          'div',
          { class: 'page-head' },
          h('h1', { text: intro.title }),
          h('p', {
            class: 'lead',
            text: `How much of ${intro.partName} stuck? Type every answer from memory. Nothing is checked until you submit; then you see your answers side by side with the expected ones.`,
          })
        ),
        h(
          'div',
          { class: 'card pq-intro-card' },
          h('p', { class: 'pq-breakdown' }, h('strong', { text: plural(counts.total, 'question') }), ` · ${counts.identification} Identification · ${counts.recall} Recall`),
          h(
            'p',
            { class: 'pq-best' },
            best ? ['Best so far ', best, status.passed ? ' · passed' : ` · pass mark ${PASS_PERCENT}%`] : `Not taken yet · pass mark ${PASS_PERCENT}%`
          ),
          h(
            'div',
            { class: 'pq-start-row' },
            h('button', { class: 'primary-button pq-start', onclick: () => startRound(intro.partId, null), text: 'Start quiz' }),
            h('button', { class: 'secondary-button pq-reveal', onclick: revealAnswerKey, text: 'Reveal answer key' })
          )
        ),
        problems,
        h(
          'div',
          { class: 'note' },
          h('strong', { text: 'Identification' }),
          ': type the exact term. Checked on this Mac: case and extra spaces don’t matter, and an annotation is right with or without its “@”. ',
          h('strong', { text: 'Recall' }),
          ': explain the idea in your own words, then compare with the model answer and its key points and mark it Got it or Missed it. Nothing is locked: every lesson and every part stays open.'
        ),
        ctx.pager(intro.prev, intro.next)
      )
    )
  );
}

async function revealAnswerKey() {
  const partId = ctx.partId;
  const typed = await typedPhraseModal({
    title: 'Reveal the answer key?',
    body: 'This shows every expected answer, alias, explanation and model answer for this part. Viewing it does not count as a quiz attempt and does not change your best score.',
    phrase: ANSWER_KEY_PHRASE,
    confirm: 'Show answer key',
    cancel: 'Cancel',
    isMatch: isRevealPhrase,
  });
  if (!typed || !live(partId)) return;
  const key = await api.quizAnswerKey(partId);
  if (!live(partId)) return;
  if (!key) {
    await confirmModal({ title: 'Could not load the answer key', body: 'The questions could not be read from part-quizzes/. Check the file and try again.', confirm: 'OK', cancel: 'Close' });
    return;
  }
  viewAnswerKey(key);
}

async function startRound(partId, only) {
  const session = await api.quizStart(partId, only || undefined);
  if (!live(partId)) return;
  if (!session) {
    await confirmModal({ title: 'Could not start the quiz', body: 'The questions could not be loaded from part-quizzes/. Check the file and try again.', confirm: 'OK', cancel: 'Close' });
    return;
  }
  const run = Run.newRun(session);
  runs.set(partId, run);
  viewTaking(run);
}

// ---------- Taking the quiz ----------

function viewTaking(run) {
  const total = run.questions.length;
  const i = run.index;
  const q = run.questions[i];
  const isLast = i === total - 1;
  const answered = total - Run.blankCount(run);
  setTitle(`${ctx.intro.title} · Question ${i + 1} of ${total}`);

  const field =
    q.type === 'identification'
      ? h('input', {
          type: 'text',
          class: 'ident-input pq-input',
          autocomplete: 'off',
          autocorrect: 'off',
          autocapitalize: 'off',
          spellcheck: 'false',
          'aria-label': 'Your answer',
          placeholder: 'Type the exact term',
        })
      : h('textarea', { class: 'answer-box pq-textarea', 'aria-label': 'Your answer', placeholder: 'Explain it in your own words' });
  field.value = run.typed[i];
  field.addEventListener('input', () => {
    Run.typeAnswer(run, i, field.value);
    const counter = document.querySelector('.pq-answered');
    if (counter) counter.textContent = `${total - Run.blankCount(run)} of ${total} answered`;
  });
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat) return;
    if (q.type === 'recall' && !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    if (!isLast) moveTo(run, i + 1);
  });

  const mode = run.mode === 'missed' ? ' · Retry missed only' : '';
  show(
    pageShell(
      { crumbs: `${crumbsOf(ctx.intro)}${mode}` },
      h(
        'div',
        { class: 'pq-taking', dataset: { id: q.id } },
        h('div', { class: 'quiz-meta' }, h('span', { class: 'counter', text: `Question ${i + 1} of ${total}` }), h('span', { class: 'pq-answered', text: `${answered} of ${total} answered` })),
        h('div', { class: 'quiz-track' }, h('div', { style: `width:${((i + 1) / total) * 100}%` })),
        h(
          'div',
          { class: 'pq-tag-row' },
          h('span', { class: `pill pq-type ${q.type}`, text: TYPE_NAME[q.type] }),
          h('span', { class: 'source-label pq-lesson' }, svg(ICONS.book, 13), q.lessonLabel)
        ),
        h('p', { class: 'question-text pq-prompt' }, richText(q.prompt)),
        field,
        h('p', { class: 'pq-keys', text: q.type === 'identification' ? (isLast ? 'Answers are checked when you submit.' : 'Enter: next question') : isLast ? 'Answers are checked when you submit.' : '⌘Enter: next question' }),
        h(
          'footer',
          { class: 'pq-nav' },
          h('button', { class: 'secondary-button', onclick: () => moveTo(run, i - 1), disabled: i === 0, text: '← Previous' }),
          isLast ? h('button', { class: 'primary-button pq-submit', onclick: () => submitRun(run), text: 'Submit quiz' }) : h('button', { class: 'primary-button pq-next', onclick: () => moveTo(run, i + 1), text: 'Next →' })
        )
      )
    )
  );
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}

function moveTo(run, index) {
  Run.moveTo(run, index);
  if (live(run.partId) && runs.get(run.partId) === run) viewTaking(run);
}

let submitting = false;
async function submitRun(run) {
  if (submitting || run.phase !== 'taking') return;
  const blanks = Run.blankCount(run);
  if (blanks) {
    const ok = await confirmModal({
      title: 'Submit with blank answers?',
      body: `${plural(blanks, 'question')} ${blanks === 1 ? 'has' : 'have'} no answer yet. Blank answers count as missed.`,
      confirm: 'Submit quiz',
      cancel: 'Keep answering',
    });
    if (!ok) return;
  }
  submitting = true;
  let review = null;
  try {
    review = await api.quizSubmit(run.partId, Run.answersOf(run));
  } finally {
    submitting = false;
  }
  if (!review) {
    await confirmModal({ title: 'Could not check the quiz', body: 'The quiz could not be read from part-quizzes/. Your answers are still here; try again.', confirm: 'OK', cancel: 'Close' });
    return;
  }
  if (run.phase !== 'taking') return;
  Run.startReview(run, review.cards);
  if (live(run.partId) && runs.get(run.partId) === run) viewReview(run);
  saveIfComplete(run);
}

// ---------- Review: side by side ----------

function answerPanel(label, typed) {
  return h(
    'div',
    { class: 'answer-panel' },
    h('span', { class: 'panel-label', text: label }),
    String(typed).trim() ? h('p', { class: 'your-text', text: typed }) : h('p', { class: 'empty-answer', text: 'No answer' })
  );
}

function cardHead(card, n) {
  const verdict =
    card.type === 'identification'
      ? h('span', { class: `pill pq-verdict ${card.correct ? 'correct' : 'wrong'}`, text: card.correct ? 'Correct' : 'Missed' })
      : card.grade
        ? h('span', { class: `pill pq-verdict ${card.grade === 'got' ? 'correct' : 'wrong'}`, text: card.grade === 'got' ? 'Got it' : 'Missed it' })
        : h('span', { class: 'pill partly pq-verdict', text: 'To grade' });
  return h(
    'div',
    { class: 'result-head' },
    h('span', { class: 'q-badge', text: `Q${n + 1}` }),
    h('span', { class: `pill pq-type ${card.type}`, text: TYPE_NAME[card.type] }),
    h('span', { class: 'pq-card-lesson', text: card.lessonLabel }),
    verdict
  );
}

function identificationCard(card, n) {
  const aliases = card.aliases && card.aliases.length ? h('p', { class: 'pq-aliases' }, 'Also accepted: ', codeList(card.aliases)) : null;
  return h(
    'article',
    { class: `card result-card pq-card identification ${card.correct ? 'is-correct' : 'is-missed'}`, dataset: { id: card.id } },
    cardHead(card, n),
    h('p', { class: 'result-question' }, richText(card.prompt)),
    h(
      'div',
      { class: 'side-by-side' },
      answerPanel('Your answer', card.typed),
      h('div', { class: 'answer-panel model' }, h('span', { class: 'panel-label', text: 'Expected answer' }), h('p', { class: 'pq-expected' }, h('code', { text: card.answer })), aliases)
    ),
    h('p', { class: 'pq-explanation' }, richText(card.explanation))
  );
}

function recallCard(run, card, n) {
  const button = (grade, label, icon) =>
    h(
      'button',
      {
        class: `pq-grade-button ${grade}${card.grade === grade ? ' on' : ''}`,
        'aria-pressed': String(card.grade === grade),
        title: card.grade === grade ? 'Click again to clear' : label,
        onclick: () => gradeCard(run, card.id, grade),
      },
      svg(icon, 14),
      label
    );
  return h(
    'article',
    { class: `card result-card pq-card recall${card.grade ? ` is-${card.grade === 'got' ? 'correct' : 'missed'}` : ' is-ungraded'}`, dataset: { id: card.id } },
    cardHead(card, n),
    h('p', { class: 'result-question' }, richText(card.prompt)),
    h(
      'div',
      { class: 'side-by-side' },
      answerPanel('Your answer', card.typed),
      h(
        'div',
        { class: 'answer-panel model' },
        h('span', { class: 'panel-label', text: 'Model answer' }),
        h('p', { class: 'pq-model' }, richText(card.modelAnswer)),
        h('span', { class: 'panel-label pq-points-label', text: 'Key points' }),
        h('ul', { class: 'pq-points' }, card.keyPoints.map((point) => h('li', {}, h('span', { class: 'pq-point-box', 'aria-hidden': 'true' }), h('span', {}, richText(point)))))
      )
    ),
    h('div', { class: 'pq-grade', role: 'group', 'aria-label': 'Grade your answer' }, h('span', { class: 'pq-grade-ask', text: 'Did your answer cover the key points?' }), button('got', 'Got it', ICONS.check), button('missed', 'Missed it', ICONS.cross))
  );
}

function gradeCard(run, id, grade) {
  Run.setGrade(run, id, grade);
  if (live(run.partId) && runs.get(run.partId) === run) viewReview(run, { keepScroll: true });
  saveIfComplete(run);
}

function resultBanner(run, score) {
  const saved = run.saveResult;
  const need = Math.ceil((PASS_PERCENT / 100) * score.total);
  const best = saved && saved.status && saved.status.best !== null ? ` Best so far: ${saved.status.best}%.` : '';
  const detail = score.passed ? `${score.correct} of ${score.total} correct (${score.percent}%).${best}` : `${score.correct} of ${score.total} correct (${score.percent}%). Passing needs ${need} of ${score.total}.${best}`;
  const focused = run.mode === 'missed' ? h('span', { class: 'pq-result-note', text: 'A “Retry missed only” round: kept with your results, but it doesn’t change your best score.' }) : null;
  const saving = !saved ? h('span', { class: 'pq-result-note', text: 'Saving…' }) : saved.saved ? null : h('span', { class: 'pq-result-note warn', text: 'This result could not be saved to results/part-quizzes.json.' });
  return h(
    'div',
    { class: `pq-result ${score.passed ? 'passed' : 'below'}`, role: 'status' },
    h('span', { class: 'pq-result-icon', 'aria-hidden': 'true' }, svg(score.passed ? ICONS.check : ICONS.cross, 22)),
    h('div', { class: 'pq-result-text' }, h('strong', { text: score.passed ? `Passed — ${PASS_PERCENT}%+` : `Below ${PASS_PERCENT}%` }), h('span', { text: detail }), focused, saving)
  );
}

function viewReview(run, { keepScroll = false } = {}) {
  const score = Run.runScore(run);
  const { intro } = ctx;
  const missed = score.complete ? Run.missedIds(run) : [];
  setTitle(`${intro.title} · Review`);

  const summary = h(
    'div',
    { class: `pq-summary${score.complete ? (score.passed ? ' passed' : ' below') : ''}`, role: 'status' },
    h('span', { class: 'pq-summary-score' }, h('strong', { text: `${score.correct} / ${score.total}` }), ` — ${score.percent}%`),
    h('div', { class: 'progress-track pq-summary-track' }, h('div', { class: 'progress-fill', style: `width:${score.percent}%` })),
    h('span', {
      class: 'pq-summary-left',
      text: score.ungraded ? `${plural(score.ungraded, 'Recall question')} left to self-grade` : score.passed ? 'All graded · passed' : 'All graded',
    })
  );

  const retryMissed = h('button', {
    class: 'secondary-button pq-retry-missed',
    disabled: !score.complete || !missed.length,
    title: !score.complete ? 'Grade every Recall card first' : missed.length ? `Retry the ${plural(missed.length, 'missed question')}` : 'Nothing was missed',
    onclick: () => startRound(run.partId, missed),
    text: missed.length ? `Retry missed only (${missed.length})` : 'Retry missed only',
  });
  const next = intro.nextPart
    ? h('button', { class: 'primary-button pq-continue', onclick: () => ctx.openLesson(intro.nextPart.path), text: `Continue to Part ${intro.nextPart.code} →` })
    : null;

  show(
    pageShell(
      { crumbs: `${crumbsOf(intro)}${run.mode === 'missed' ? ' · Retry missed only' : ''}  ·  Review`, wide: true },
      h(
        'div',
        { class: 'pq-review' },
        summary,
        h('div', { class: 'page-head pq-review-head' }, h('h1', { text: `${intro.title} · Review` }), h('p', { class: 'lead', text: 'Your answers next to the expected ones. Identification is already graded; mark each Recall card Got it or Missed it.' })),
        score.complete ? resultBanner(run, score) : null,
        run.cards.map((card, n) => (card.type === 'identification' ? identificationCard(card, n) : recallCard(run, card, n))),
        h(
          'div',
          { class: 'pq-actions' },
          retryMissed,
          h('button', { class: 'secondary-button pq-retake', onclick: () => retakeFull(run), text: 'Retake full quiz' }),
          h('span', { class: 'pq-actions-gap' }),
          next
        )
      )
    ),
    { keepScroll }
  );
}

async function retakeFull(run) {
  await startRound(run.partId, null);
}

// ---------- Answer key: read-only, not a run ----------

function keyCardHead(q, n) {
  return h(
    'div',
    { class: 'result-head' },
    h('span', { class: 'q-badge', text: `Q${n + 1}` }),
    h('span', { class: `pill pq-type ${q.type}`, text: TYPE_NAME[q.type] }),
    h('span', { class: 'pq-card-lesson', text: q.lessonLabel })
  );
}

function keyIdentificationCard(q, n) {
  const aliases = q.aliases && q.aliases.length ? h('p', { class: 'pq-aliases' }, 'Also accepted: ', codeList(q.aliases)) : null;
  return h(
    'article',
    { class: 'card result-card pq-card identification pq-key-card', dataset: { id: q.id } },
    keyCardHead(q, n),
    h('p', { class: 'result-question' }, richText(q.prompt)),
    h('div', { class: 'answer-panel model' }, h('span', { class: 'panel-label', text: 'Expected answer' }), h('p', { class: 'pq-expected' }, h('code', { text: q.answer })), aliases),
    h('p', { class: 'pq-explanation' }, richText(q.explanation))
  );
}

function keyRecallCard(q, n) {
  return h(
    'article',
    { class: 'card result-card pq-card recall pq-key-card', dataset: { id: q.id } },
    keyCardHead(q, n),
    h('p', { class: 'result-question' }, richText(q.prompt)),
    h(
      'div',
      { class: 'answer-panel model' },
      h('span', { class: 'panel-label', text: 'Model answer' }),
      h('p', { class: 'pq-model' }, richText(q.modelAnswer)),
      h('span', { class: 'panel-label pq-points-label', text: 'Key points' }),
      h('ul', { class: 'pq-points' }, q.keyPoints.map((point) => h('li', {}, h('span', { class: 'pq-point-box', 'aria-hidden': 'true' }), h('span', {}, richText(point)))))
    )
  );
}

function viewAnswerKey(key) {
  const { intro } = ctx;
  setTitle(`${key.title} · Answer key`);
  show(
    pageShell(
      { crumbs: `${crumbsOf(intro)}  ·  Answer key`, wide: true },
      h(
        'div',
        { class: 'pq-review pq-answer-key' },
        h(
          'div',
          { class: 'page-head pq-key-head' },
          h(
            'div',
            { class: 'pq-key-head-text' },
            h('h1', { text: `${key.title} · Answer key` }),
            h('p', { class: 'lead', text: `${plural(key.counts.total, 'question')} · ${key.counts.identification} Identification · ${key.counts.recall} Recall` })
          ),
          h(
            'div',
            { class: 'pq-key-head-actions' },
            h('button', { class: 'secondary-button pq-key-back', onclick: viewIntro, text: 'Back' }),
            h('button', { class: 'primary-button pq-key-start', onclick: () => startRound(key.partId, null), text: 'Start quiz' })
          )
        ),
        key.questions.map((q, n) => (q.type === 'identification' ? keyIdentificationCard(q, n) : keyRecallCard(q, n)))
      )
    )
  );
}

// Saves once every card has a grade, and again if a Recall grade changes afterwards
// (the same run is replaced, never counted twice).
async function saveIfComplete(run) {
  if (!Run.runScore(run).complete) return;
  const attempt = Run.attemptOf(run);
  const key = JSON.stringify(attempt.entries.map((e) => e.grade));
  if (run.savedKey === key) return;
  run.savedKey = key;
  run.saveResult = null;
  const out = await api.quizSave(attempt);
  if (run.savedKey !== key) return; // a newer grade is being saved
  run.saveResult = out || { saved: false };
  if (out && out.status) {
    if (ctx && ctx.partId === run.partId && ctx.intro) ctx.intro.status = out.status;
    notifySaved(run.partId, out.status);
  }
  if (live(run.partId) && runs.get(run.partId) === run && run.phase === 'review') viewReview(run, { keepScroll: true });
}
