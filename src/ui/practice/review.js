// Practice: the live reviewer screen and the results page of a quiz try.
import { h, svg } from '../shared/dom.js';
import { ICONS } from '../shared/icons.js';
import { formatDate, lessonLabel, scoreText } from '../shared/format.js';
import { pageShell, setTitle, show } from '../shared/shell.js';
import { reviewedByText } from '../../core/quiz/attempt.js';
import { api, state } from './state.js';
import { go, register } from './router.js';
import { VERDICT_TEXT, attemptName } from './labels.js';
import { renderNav, refreshCounts } from './nav.js';
import { openLesson } from './lesson.js';

const finishedStatus = (s) => s === 'done' || s === 'error' || s === 'blank';

// Counts only the answers that go to the reviewer; blank answers are marked locally.
export function reviewCounts(attempt) {
  const qs = attempt.questions;
  const sent = qs.filter((q) => q.status !== 'blank');
  return {
    total: sent.length,
    blanks: qs.length - sent.length,
    finished: sent.filter((q) => finishedStatus(q.status)).length,
    errors: sent.filter((q) => q.status === 'error').length,
  };
}

function rowState(q) {
  switch (q.status) {
    case 'waiting':
      return [h('span', { text: 'Waiting' }), h('span', { class: 'state-dot' })];
    case 'reviewing':
      return [h('span', { text: 'Reviewing…' }), h('span', { class: 'state-dot reviewing' })];
    case 'blank':
      return [h('span', { class: 'pill wrong', text: 'Blank · 0' }), h('span', { class: 'state-dot done' })];
    case 'error':
      return [
        h('span', { text: 'Couldn’t review' }),
        h('button', { class: 'secondary-button small-button', onclick: () => retryInSession(q.number - 1), text: 'Retry' }),
        h('span', { class: 'state-dot error' }),
      ];
    default:
      return [h('span', { class: `pill ${q.verdict}`, text: `${VERDICT_TEXT[q.verdict]} · ${q.score}` }), h('span', { class: 'state-dot done' })];
  }
}

export function viewReview() {
  const review = state.review;
  if (!review) return go('levels');
  const { attempt } = review;
  const c = reviewCounts(attempt);
  const allFinished = c.finished === c.total;
  const blankNote = c.blanks ? ` ${c.blanks} blank answer${c.blanks === 1 ? ' was' : 's were'} marked 0 without a review.` : '';
  setTitle(allFinished ? 'Review finished' : `Reviewing ${Math.min(c.finished + 1, c.total)} of ${c.total}`);

  const title = allFinished
    ? c.errors
      ? `Reviewed ${c.total - c.errors} of ${c.total}`
      : `All ${c.total} answer${c.total === 1 ? '' : 's'} reviewed`
    : `Reviewing ${Math.min(c.finished + 1, c.total)} of ${c.total}…`;
  const sub = allFinished
    ? c.errors
      ? `${c.errors} couldn’t be reviewed. Press Retry on those rows, or open your results now.`
      : 'Your results are saved. Take a look at what went well and what to add next time.' + blankNote
    : `${(attempt.graderModel && attempt.graderModel.label) || 'The reviewer'} is reading your answers, ${state.maxParallel} at a time. Each one can take up to ${state.timeoutSeconds / 60} minutes. You can browse other pages meanwhile.${blankNote}`;

  const widget = h(
    'div',
    { class: `card reviewer${allFinished ? ' finished' : ''}` },
    h('div', { class: 'reviewer-orb', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'reviewer-text' },
      h('p', { class: 'reviewer-title', text: title }),
      h('p', { class: 'reviewer-sub', text: sub }),
      h('div', { class: 'progress-track' }, h('div', { class: 'progress-fill', style: `width:${c.total ? (c.finished / c.total) * 100 : 100}%` }))
    ),
    allFinished ? h('button', { class: 'primary-button', onclick: () => openResults(attempt, review.file, 'review'), text: 'See results' }) : null
  );

  const rows = attempt.questions.map((q) =>
    h(
      'li',
      { class: 'review-row' },
      h('span', { class: 'r-num', text: q.number }),
      h('span', { class: 'r-topic', text: q.topic, title: q.question }),
      h('span', { class: 'r-state' }, rowState(q))
    )
  );

  show(
    pageShell(
      { crumbs: `Review  /  ${attemptName(attempt)}` },
      h('div', { class: 'page-head' }, h('h1', { text: allFinished ? 'Review finished' : 'Reviewing your answers' })),
      review.failed ? h('div', { class: 'error-box' }, h('span', { text: review.failed })) : null,
      widget,
      h('div', { class: 'card list-card' }, h('ol', { class: 'review-list' }, rows))
    ),
    { keepScroll: true }
  );
}

async function retryInSession(index) {
  const review = state.review;
  if (!review) return;
  review.attempt.questions[index].status = 'reviewing';
  if (state.view === 'review') viewReview();
  if (state.view === 'results') rerenderResults();
  await api.retryReview(review.sessionId, index);
}

api.onReviewProgress(({ sessionId, index, status, question }) => {
  const review = state.review;
  if (!review || review.sessionId !== sessionId) return;
  if (question) review.attempt.questions[index] = question;
  else review.attempt.questions[index].status = status;
  if (state.view === 'review') viewReview();
  else if (state.view === 'results' && resultsCtx && resultsCtx.sessionId === sessionId) rerenderResults();
  else renderNav();
});

api.onReviewDone(async ({ sessionId, attempt, file }) => {
  const review = state.review;
  if (!review || review.sessionId !== sessionId) return;
  review.attempt = attempt;
  review.file = file;
  review.done = true;
  state.quiz = null;
  await api.clearDraft('quiz');
  await refreshCounts();
  if (state.view === 'review') viewReview();
});

api.onReviewUpdated(async ({ sessionId, attempt, file }) => {
  const review = state.review;
  if (review && review.sessionId === sessionId) {
    review.attempt = attempt;
    review.file = file;
  }
  if (resultsCtx && resultsCtx.sessionId === sessionId) {
    resultsCtx.attempt = attempt;
    resultsCtx.file = file;
    if (state.view === 'results') rerenderResults();
  }
  if (state.view === 'review') viewReview();
  refreshCounts();
});

api.onReviewFailed(({ sessionId, message }) => {
  const review = state.review;
  if (!review || review.sessionId !== sessionId) return;
  review.failed = `Something went wrong while saving the review: ${message}`;
  if (state.view === 'review') viewReview();
});

// ---------- Results ----------

let resultsCtx = null; // { attempt, file, back, sessionId }

export function openResults(attempt, file, back) {
  const sessionId = state.review && state.review.file === file ? state.review.sessionId : null;
  resultsCtx = { attempt, file, back, sessionId };
  state.view = 'results';
  rerenderResults(false);
}

export function rerenderResults(keepScroll = true) {
  if (!resultsCtx) return;
  const { attempt, back } = resultsCtx;
  const graded = attempt.questions.filter((q) => typeof q.score === 'number');
  const total = graded.length ? Math.round(graded.reduce((s, q) => s + q.score, 0) / graded.length) : null;
  const counts = { correct: 0, partly: 0, wrong: 0 };
  for (const q of graded) counts[q.verdict] += 1;
  const errors = attempt.questions.filter((q) => q.status === 'error' || q.status === 'reviewing' || q.status === 'waiting').length;
  setTitle(`Results · ${attemptName(attempt)}`);

  const backLink =
    back === 'history'
      ? h('button', { class: 'back-link', onclick: () => go('history') }, svg(ICONS.back), 'History')
      : back === 'mistakes'
        ? h('button', { class: 'back-link', onclick: () => go('mistakes') }, svg(ICONS.back), 'Review mistakes')
        : h('button', { class: 'back-link', onclick: () => go('levels') }, svg(ICONS.back), 'Levels');

  const scoreCard = h(
    'div',
    { class: 'card score-card' },
    h('div', { class: 'score-big' }, scoreText(total), h('small', { text: ' / 100' })),
    h(
      'div',
      { class: 'score-detail' },
      h(
        'div',
        { class: 'chips' },
        h('span', { class: 'pill correct', text: `${counts.correct} correct` }),
        h('span', { class: 'pill partly', text: `${counts.partly} partly` }),
        h('span', { class: 'pill wrong', text: `${counts.wrong} not yet` }),
        errors ? h('span', { class: 'pill error', text: `${errors} not reviewed` }) : null
      ),
      h('div', { class: 'progress-track' }, h('div', { class: 'progress-fill', style: `width:${total || 0}%` })),
      h('div', { class: 'score-meta', text: `${reviewedByText(attempt)} · ${formatDate(attempt.timestamp)}${errors ? ' · total counts reviewed answers only' : ''}` })
    )
  );

  const cards = attempt.questions.map((q, index) => resultCard(q, index));

  const node = pageShell(
    { crumbs: `Results  /  ${attemptName(attempt)}`, wide: true },
    backLink,
    h('div', { class: 'page-head' }, h('h1', { text: total === null ? 'Your results' : `You scored ${total}` })),
    scoreCard,
    h('div', { class: 'section-title', text: 'Answer by answer' }),
    cards
  );
  show(node, { keepScroll });
}

export function pointList(kind, title, items, emptyText) {
  return h(
    'div',
    { class: `point-list ${kind}` },
    h('h4', { text: title }),
    items && items.length ? h('ul', {}, items.map((t) => h('li', { text: t }))) : h('p', { class: 'none', text: emptyText })
  );
}

export function resultCard(q, index) {
  const head = h(
    'div',
    { class: 'result-head' },
    h('span', { class: 'q-badge', text: `Q${q.number}` }),
    h('span', { class: 'r-topic', text: q.topic }),
    typeof q.score === 'number'
      ? h('span', { class: `pill ${q.verdict}`, text: `${VERDICT_TEXT[q.verdict]} · ${q.score}` })
      : h('span', { class: 'pill error', text: q.status === 'reviewing' ? 'Reviewing…' : 'Not reviewed' }),
    h('button', { class: 'source-label', onclick: () => openLesson(q.source), title: `Open ${q.source}` }, svg(ICONS.book, 13), lessonLabel(q.source))
  );

  const yours = h(
    'div',
    { class: 'answer-panel' },
    h('span', { class: 'panel-label', text: 'Your answer' }),
    q.answer && q.answer.trim() ? h('p', { class: 'your-text', text: q.answer }) : h('p', { class: 'empty-answer', text: 'No answer written.' })
  );
  const model = h(
    'div',
    { class: 'answer-panel model' },
    h('span', { class: 'panel-label', text: 'Model answer' }),
    h(
      'dl',
      {},
      h('dt', { text: 'What it is' }),
      h('dd', { text: q.modelAnswer.whatItIs }),
      h('dt', { text: 'The goal' }),
      h('dd', { text: q.modelAnswer.goal }),
      h('dt', { text: 'Banking example' }),
      h('dd', { text: q.modelAnswer.bankingExample })
    )
  );

  const errorBox =
    q.status === 'error'
      ? h(
          'div',
          { class: 'error-box' },
          h('span', { text: q.error || 'This answer could not be reviewed.' }),
          h('button', { class: 'secondary-button small-button', onclick: () => retryFromResults(index), text: 'Retry' })
        )
      : null;

  const reviewed = typeof q.score === 'number';
  return h(
    'div',
    { class: 'card result-card', id: `q-${q.number}` },
    head,
    h('p', { class: 'result-question', text: q.question }),
    errorBox,
    h('div', { class: 'side-by-side' }, yours, model),
    reviewed
      ? h(
          'div',
          { class: 'point-lists' },
          pointList('got', 'What you got right', q.whatYouGotRight, 'Nothing yet. That’s fine: start from the model answer.'),
          pointList('missed', 'What you missed', q.whatYouMissed, 'Nothing important missing. Nice work.')
        )
      : null,
    reviewed && q.feedback ? h('p', { class: 'feedback', text: q.feedback }) : null,
    reviewed && q.tip ? h('p', { class: 'tip' }, h('strong', { text: 'Tip: ' }), q.tip) : null,
    keyPointDetails(q, reviewed)
  );
}

const POINT_TEXT = { covered: 'Covered', partly: 'Partly', missing: 'Missing', wrong: 'Wrong' };

// Grader v1.5.0+ results carry a status per key point; older results just list the points.
export function keyPointDetails(q, reviewed) {
  const judged = reviewed && Array.isArray(q.points) && q.points.length === q.keyPoints.length;
  const items = q.keyPoints.map((text, i) => {
    const p = judged ? q.points.find((x) => x.index === i + 1) : null;
    if (!p) return h('li', { text });
    return h(
      'li',
      { class: 'judged' },
      h('span', { class: `point-status ${p.status}`, text: POINT_TEXT[p.status] || p.status }),
      h('span', { text }),
      p.evidence ? h('span', { class: 'point-evidence', text: `“${p.evidence}”` }) : null
    );
  });
  const claims = judged && Array.isArray(q.wrongClaims) && q.wrongClaims.length ? q.wrongClaims : null;
  return h(
    'details',
    { class: 'key-points' },
    h('summary', { text: judged ? 'How each key point was judged' : 'Key points the reviewer checked' }),
    h('ul', {}, items),
    claims ? h('p', { class: 'point-claims' }, h('strong', { text: 'Not quite right: ' }), claims.join(' · ')) : null
  );
}

async function retryFromResults(index) {
  const ctx = resultsCtx;
  if (!ctx) return;
  ctx.attempt.questions[index].status = 'reviewing';
  rerenderResults();
  if (ctx.sessionId) {
    await api.retryReview(ctx.sessionId, index);
    return; // onReviewUpdated refreshes the page
  }
  const out = await api.retryReviewInFile(ctx.file, index);
  if (out && resultsCtx === ctx) {
    ctx.attempt = out.attempt;
    ctx.sessionId = out.sessionId;
    if (state.view === 'results') rerenderResults();
    refreshCounts();
  }
}

register('review', viewReview);
register('results', () => rerenderResults(false));
