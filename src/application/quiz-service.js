// The typed-answer quiz: loading quizzes, and reviewing a submitted try with the
// AI grader (at most maxParallel at a time), saving progress as it goes.
// emit(channel, payload) sends live progress to the window.
import { recount } from '../core/quiz/attempt.js';
import { blankResult } from '../core/quiz/grading.js';

const VERSIONS = ['v1', 'v2', 'v3'];

export function createQuizService({ questionBank, results, grader, course, settings, emit = () => {}, maxParallel = 2, random = Math.random }) {
  function levels() {
    const summary = results.summary();
    return questionBank.levels.map((level) => {
      const bank = questionBank.level(level);
      const stats = (summary.levels && summary.levels[level]) || {};
      return {
        level,
        title: bank.title,
        parts: bank.parts,
        questionsPerVersion: bank.questionsPerVersion,
        attempts: stats.attempts || 0,
        bestScore: stats.bestScore ?? null,
        lastScore: stats.lastScore ?? null,
        lastAt: stats.lastAt ?? null,
      };
    });
  }

  function load({ level, version }) {
    const bank = questionBank.level(level);
    if (!bank) return null;
    const actual = version === 'random' ? VERSIONS[Math.floor(random() * VERSIONS.length)] : version;
    if (!VERSIONS.includes(actual)) return null;
    return { level, version: actual, chosenAs: version, mode: 'level', title: bank.title, questions: bank.versions[actual] };
  }

  function mistakesQuiz() {
    const seen = new Set();
    const questions = [];
    for (const m of results.quizMistakes()) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      const q = questionBank.questionById(m.id);
      if (q) questions.push(q);
    }
    return { level: 'mistakes', version: 'mixed', chosenAs: 'mixed', mode: 'mistakes', title: 'Mistakes', questions };
  }

  const sessions = new Map();
  let nextSessionId = 1;

  function persist(session) {
    recount(session.attempt);
    const { file, ...data } = session.attempt;
    session.file = results.save(data, session.file);
    session.attempt.file = session.file;
    return session.file;
  }

  async function gradeIndex(session, index) {
    const q = session.attempt.questions[index];
    q.status = 'reviewing';
    delete q.error;
    emit('review:progress', { sessionId: session.id, index, status: 'reviewing' });

    const outcome = await grader.gradeOne({
      template: session.template,
      question: q,
      answer: q.answer,
      lessonText: course.readLesson(q.source) || '(lesson file not found)',
      modelKey: session.attempt.graderModel.key,
      graderVersion: session.graderVersion,
    });

    if (outcome.ok) {
      Object.assign(q, outcome.result, { status: 'done', reviewSeconds: outcome.seconds });
    } else {
      Object.assign(q, { status: 'error', error: outcome.error, verdict: null, score: null });
    }
    emit('review:progress', { sessionId: session.id, index, status: q.status, question: q });
  }

  async function runReview(session) {
    const queue = [];
    session.attempt.questions.forEach((q, index) => {
      if (q.status === 'waiting') queue.push(index);
    });
    const worker = async () => {
      while (queue.length) await gradeIndex(session, queue.shift());
    };
    await Promise.all(Array.from({ length: Math.min(maxParallel, queue.length || 1) }, worker));
    session.attempt.finishedAt = new Date().toISOString();
    persist(session);
    emit('review:done', { sessionId: session.id, attempt: session.attempt, file: session.file });
  }

  function startReview(payload) {
    const model = grader.modelFor(settings.get().graderModel);
    const { template, version: graderVersion } = grader.rulebook();

    const questions = (payload.questions || []).map((input, i) => {
      const q = questionBank.questionById(input.id) || input;
      const answer = String(input.answer || '');
      const base = {
        number: i + 1,
        id: q.id,
        conceptId: q.conceptId,
        version: q.version,
        level: q.level,
        topic: q.topic,
        question: q.question,
        source: q.source,
        answer,
        keyPoints: q.keyPoints,
        modelAnswer: q.modelAnswer,
      };
      if (!answer.trim()) return { ...base, ...blankResult(q, graderVersion), status: 'blank' };
      return { ...base, status: 'waiting', verdict: null, score: null };
    });

    const attempt = {
      app: 'J-Claude',
      schemaVersion: 1,
      timestamp: new Date().toISOString(),
      level: payload.level,
      version: payload.version,
      chosenAs: payload.chosenAs || payload.version,
      mode: payload.mode === 'mistakes' ? 'mistakes' : 'level',
      graderModel: model,
      graderVersion,
      reviewSettings: {
        command: '~/.local/bin/cursor-agent -p --mode ask --trust --workspace <empty temp folder> --model <model> "<grading prompt>"',
        promptTemplate: 'quiz/grader/GRADER.md',
        timeoutSeconds: grader.timeoutMs / 1000,
        maxParallel,
        output: '{"points":[{"index":1,"status":"covered|partly|missing|wrong","evidence":""}],"wrongClaims":[],"offTopic":false,"whatYouGotRight":[],"whatYouMissed":[],"feedback":"","tip":""}',
        scoring: 'covered = 1, partly = 0.5, missing/wrong = 0; score = round(100 x sum / key points) - 10 per wrong claim (max 30); off-topic or blank = 0; 80-100 correct, 40-79 partly, 0-39 wrong',
      },
      questionCount: questions.length,
      questions,
    };

    const session = { id: nextSessionId++, attempt, template, graderVersion, file: null };
    sessions.set(session.id, session);
    runReview(session).catch((error) => {
      emit('review:failed', { sessionId: session.id, message: String(error && error.message) });
    });
    return { sessionId: session.id, attempt };
  }

  async function retry({ sessionId, index }) {
    const session = sessions.get(sessionId);
    if (!session) return null;
    const q = session.attempt.questions[index];
    if (!q || q.status !== 'error') return session.attempt;
    await gradeIndex(session, index);
    persist(session);
    emit('review:updated', { sessionId, attempt: session.attempt, file: session.file });
    return session.attempt;
  }

  // Retry a failed grading inside a saved try opened from History.
  async function retryInFile({ file, index }) {
    const data = results.read(file);
    if (!data) return null;
    // A retry always uses the current rulebook; that answer records the new grader version.
    const { template, version: graderVersion } = grader.rulebook();
    const session = { id: nextSessionId++, attempt: data, template, graderVersion, file };
    sessions.set(session.id, session);
    await gradeIndex(session, index);
    persist(session);
    return { sessionId: session.id, attempt: session.attempt, file };
  }

  return {
    levels,
    load,
    mistakesQuiz,
    startReview,
    retry,
    retryInFile,
    reviewInfo: () => ({ timeoutSeconds: grader.timeoutMs / 1000, maxParallel, graderVersion: grader.rulebook().version }),
  };
}
