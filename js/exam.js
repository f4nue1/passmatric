/**
 * Taking a paper or practising. Three ways in:
 *   exam.html?subject=physics&paper=physics-2016   a full past or mock paper, with a timer
 *   exam.html?topic=physics-heat                    all questions of one topic, untimed
 *   exam.html?subtopic=physics-friction             questions of one subtopic, untimed
 * Flow: intro screen → questions → results with a full answer review.
 */
import {
  initPage, param, pageUrl, esc, icon, plural, percent, formatClock, formatMinutes, scorePill,
  emptyState, errorState, crumbs, setTitle, progressBar,
} from './app.js';
import { getSubject, getPaper, getTopic, getSubtopic, getQuestions, assetUrl } from './data-loader.js';
import { addAttempt } from './progress.js';

const root = document.getElementById('main');

async function main() {
  if (!(await initPage({ active: 'practice' }))) return;
  try {
    const exam = await loadExam();
    if (!exam) return;
    setTitle(exam.title);
    if (!exam.questions.length) {
      root.innerHTML = emptyState({
        title: 'No questions yet',
        text: 'Questions for this practice haven’t been added yet.',
        action: `<a class="btn btn--primary" href="${exam.backHref}">${esc(exam.backLabel)}</a>`,
      });
      return;
    }
    renderIntro(exam);
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

async function loadExam() {
  // Practice for one subtopic, or for a whole topic (untimed)
  const subtopicId = param('subtopic');
  const topicId = param('topic');
  if (subtopicId || topicId) {
    const one = subtopicId ? await getSubtopic(subtopicId) : null;
    const topic = await getTopic(one ? one.topicId : topicId);
    if (!topic || (subtopicId && !one)) return notFound();
    const subject = await getSubject(topic.subtopics[0].subject);
    const questions = await getQuestions(one ? [one] : topic.subtopics);
    return {
      id: one ? `subtopic:${one.id}` : `topic:${topic.id}`,
      kind: 'practice',
      title: one ? one.title : `Topic ${topic.number}: ${topic.title}`,
      subject,
      durationMinutes: null,
      instructions: '',
      questions,
      backHref: one ? pageUrl('pages/subtopic.html', { id: one.id }) : pageUrl('pages/practice.html', { subject: subject.id }),
      backLabel: one ? 'Back to subtopic' : 'Back to practice',
    };
  }

  // A full past or mock paper (timed)
  const subject = await getSubject(param('subject'));
  const paper = subject && await getPaper(subject.id, param('paper'));
  if (!paper) return notFound();
  return {
    id: paper.id,
    kind: 'paper',
    title: paper.title,
    subject,
    durationMinutes: paper.durationMinutes || null,
    instructions: paper.instructions || '',
    questions: paper.questions || [],
    backHref: pageUrl('pages/practice.html', { subject: subject.id }),
    backLabel: 'Back to papers',
  };
}

function notFound() {
  root.innerHTML = emptyState({
    title: 'Paper not found',
    text: 'This link may be out of date.',
    action: `<a class="btn btn--primary" href="${pageUrl('pages/practice.html')}">See practice papers</a>`,
  });
  return null;
}

/* ---------- 1. Intro ---------- */
function renderIntro(exam) {
  root.innerHTML = `
    ${crumbs([['Practice', pageUrl('pages/practice.html')], [exam.subject.name, pageUrl('pages/practice.html', { subject: exam.subject.id })], ['Exam']])}
    <div class="card exam-intro">
      <p class="eyebrow">${esc(exam.subject.name)}</p>
      <h1>${esc(exam.title)}</h1>
      <ul class="exam-intro__facts">
        <li>${icon('list')} ${plural(exam.questions.length, 'question')}</li>
        <li>${icon('clock')} ${exam.durationMinutes ? `${formatMinutes(exam.durationMinutes * 60)}` : 'No time limit'}</li>
      </ul>
      ${exam.instructions ? `<p>${esc(exam.instructions)}</p>` : ''}
      <ul class="exam-intro__tips">
        <li>Choose one answer for each question. You can change answers until you submit.</li>
        <li>Use <strong>Flag</strong> to mark questions you want to come back to.</li>
        ${exam.durationMinutes ? '<li>The paper is submitted automatically when time runs out.</li>' : ''}
      </ul>
      <div class="btn-row">
        <button type="button" class="btn btn--primary btn--lg" data-start>Start ${exam.kind === 'paper' ? 'exam' : 'practice'} ${icon('arrowRight')}</button>
        <a class="btn btn--ghost btn--lg" href="${exam.backHref}">${esc(exam.backLabel)}</a>
      </div>
    </div>`;
  root.querySelector('[data-start]').addEventListener('click', () => runExam(exam));
}

/* ---------- 2. Taking the exam ---------- */
function runExam(exam) {
  const { questions } = exam;
  const state = { index: 0, answers: {}, flagged: new Set(), startedAt: new Date(), finished: false };
  const endsAt = exam.durationMinutes ? Date.now() + exam.durationMinutes * 60_000 : null;
  let timerId = null;

  const warnBeforeLeaving = (e) => { e.preventDefault(); e.returnValue = ''; };
  window.addEventListener('beforeunload', warnBeforeLeaving);

  root.innerHTML = `
    <div class="exam-bar">
      <span class="exam-bar__title">${esc(exam.title)}</span>
      ${endsAt ? `<span class="timer" role="timer" aria-label="Time left">${icon('clock')}<span data-time></span></span>` : ''}
      <button type="button" class="btn btn--primary btn--sm" data-submit>Submit</button>
    </div>
    <div class="exam-layout">
      <section class="card question-card" aria-live="polite"></section>
      <aside class="card palette">
        <h3>Questions</h3>
        <p class="muted" data-answered></p>
        ${progressBar(0, 'Answered')}
        <div class="palette__grid"></div>
        <div class="palette__legend">
          <span><i class="l-answered"></i>Answered</span>
          <span><i class="l-flagged"></i>Flagged</span>
          <span><i></i>Not answered</span>
        </div>
        <button type="button" class="btn btn--secondary btn--block" data-submit>Submit ${exam.kind === 'paper' ? 'exam' : 'answers'}</button>
      </aside>
    </div>
    <dialog class="dialog" id="confirm-submit">
      <h2>Submit your answers?</h2>
      <p data-confirm-text></p>
      <div class="btn-row">
        <button type="button" class="btn btn--secondary" data-cancel>Keep working</button>
        <button type="button" class="btn btn--primary" data-confirm>Submit</button>
      </div>
    </dialog>`;

  const card = root.querySelector('.question-card');
  const grid = root.querySelector('.palette__grid');
  const dialog = root.querySelector('#confirm-submit');

  function renderQuestion() {
    const q = questions[state.index];
    const chosen = state.answers[q.id];
    const flagged = state.flagged.has(q.id);
    card.innerHTML = `
      <div class="question-card__head">
        <span class="question-card__count">Question ${state.index + 1} of ${questions.length}</span>
        <button type="button" class="btn btn--ghost btn--sm flag-btn" aria-pressed="${flagged}" data-flag>${icon('flag')} ${flagged ? 'Flagged' : 'Flag'}</button>
      </div>
      ${questionBody(q, state.index)}
      <div class="options" role="radiogroup" aria-labelledby="q-text">
        ${Object.entries(q.options || {}).map(([key, text]) => `
          <button type="button" class="option" role="radio" aria-checked="${chosen === key}" data-option="${esc(key)}">
            <span class="option__key">${esc(key)}</span>${text ? `<span>${esc(text)}</span>` : ''}
          </button>`).join('')}
      </div>
      <div class="question-nav">
        <button type="button" class="btn btn--secondary" data-prev ${state.index === 0 ? 'disabled' : ''}>${icon('arrowLeft')} Previous</button>
        ${state.index < questions.length - 1
          ? `<button type="button" class="btn btn--primary" data-next>Next ${icon('arrowRight')}</button>`
          : `<button type="button" class="btn btn--primary" data-submit-last>Finish ${icon('check')}</button>`}
      </div>`;
    renderPalette();
  }

  function renderPalette() {
    grid.innerHTML = questions.map((q, i) => {
      const classes = [state.answers[q.id] ? 'is-answered' : '', state.flagged.has(q.id) ? 'is-flagged' : '', i === state.index ? 'is-current' : '']
        .filter(Boolean).join(' ');
      return `<button type="button" class="${classes}" data-goto="${i}" aria-label="Question ${i + 1}${state.answers[q.id] ? ', answered' : ''}${state.flagged.has(q.id) ? ', flagged' : ''}">${i + 1}</button>`;
    }).join('');
    const answered = Object.keys(state.answers).length;
    root.querySelector('[data-answered]').textContent = `${answered} of ${questions.length} answered`;
    const bar = root.querySelector('.palette .progress');
    bar.setAttribute('aria-valuenow', percent(answered, questions.length));
    bar.firstElementChild.style.width = `${percent(answered, questions.length)}%`;
  }

  function goTo(i) {
    state.index = Math.max(0, Math.min(questions.length - 1, i));
    renderQuestion();
    if (window.innerWidth < 900) card.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function choose(key) {
    state.answers[questions[state.index].id] = key;
    card.querySelectorAll('[data-option]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.option === key)));
    renderPalette();
  }

  function askToSubmit() {
    const unanswered = questions.length - Object.keys(state.answers).length;
    root.querySelector('[data-confirm-text]').textContent = unanswered
      ? `You have ${plural(unanswered, 'unanswered question')}. Unanswered questions count as wrong.`
      : 'You’ve answered every question. You can’t change your answers after submitting.';
    dialog.showModal();
  }

  function tick() {
    const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    const timer = root.querySelector('.timer');
    root.querySelector('[data-time]').textContent = formatClock(left);
    timer.classList.toggle('timer--warn', left <= 600 && left > 120);
    timer.classList.toggle('timer--danger', left <= 120);
    if (left === 0) finish(true);
  }

  function finish(timeUp = false) {
    if (state.finished) return;
    state.finished = true;
    clearInterval(timerId);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('beforeunload', warnBeforeLeaving);
    if (dialog.open) dialog.close();
    const result = score(exam, state);
    addAttempt(result.attempt);
    renderResults(exam, state, result, timeUp);
  }

  function onKey(e) {
    if (dialog.open || e.target.closest?.('input, textarea, select')) return;
    const keys = Object.keys(questions[state.index].options || {});
    const letter = e.key.toUpperCase();
    if (keys.includes(letter) && !e.ctrlKey && !e.metaKey) choose(letter);
    else if (e.key === 'ArrowRight') goTo(state.index + 1);
    else if (e.key === 'ArrowLeft') goTo(state.index - 1);
  }

  root.addEventListener('click', (e) => {
    if (state.finished) return;
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.option) choose(t.dataset.option);
    else if ('next' in t.dataset) goTo(state.index + 1);
    else if ('prev' in t.dataset) goTo(state.index - 1);
    else if (t.dataset.goto) goTo(Number(t.dataset.goto));
    else if ('flag' in t.dataset) {
      const id = questions[state.index].id;
      if (state.flagged.has(id)) state.flagged.delete(id); else state.flagged.add(id);
      renderQuestion();
    } else if ('submit' in t.dataset || 'submitLast' in t.dataset) askToSubmit();
    else if ('cancel' in t.dataset) dialog.close();
    else if ('confirm' in t.dataset) finish();
  });
  document.addEventListener('keydown', onKey);

  renderQuestion();
  if (endsAt) {
    tick();
    timerId = setInterval(tick, 1000);
  }
}

function score(exam, state) {
  const bySubtopic = {};
  let correct = 0;
  for (const q of exam.questions) {
    const right = state.answers[q.id] === q.answer;
    if (right) correct += 1;
    if (q.subtopic) {
      const entry = bySubtopic[q.subtopic] || (bySubtopic[q.subtopic] = { correct: 0, total: 0 });
      entry.total += 1;
      if (right) entry.correct += 1;
    }
  }
  return {
    correct,
    attempt: {
      paperId: exam.id,
      subject: exam.subject.id,
      title: exam.title,
      startedAt: state.startedAt.toISOString(),
      durationSeconds: Math.round((Date.now() - state.startedAt.getTime()) / 1000),
      score: correct,
      total: exam.questions.length,
      answers: state.answers,
      bySubtopic,
    },
  };
}

/* ---------- 3. Results ---------- */
async function renderResults(exam, state, { correct, attempt }, timeUp) {
  const total = exam.questions.length;
  const value = percent(correct, total);
  const ringColor = value >= 70 ? 'var(--green-600)' : value >= 50 ? 'var(--yellow-500)' : 'var(--red-500)';
  const heading = value >= 80 ? 'Excellent work!' : value >= 50 ? 'Good effort!' : 'Keep practising!';
  const unanswered = exam.questions.filter((q) => !state.answers[q.id]).length;

  const subtopicIds = Object.keys(attempt.bySubtopic);
  const subtopics = await Promise.all(subtopicIds.map(getSubtopic));

  root.innerHTML = `
    ${crumbs([['Practice', pageUrl('pages/practice.html')], [exam.subject.name, pageUrl('pages/practice.html', { subject: exam.subject.id })], ['Results']])}
    ${timeUp ? `<div class="alert alert--info">${icon('clock')} Time’s up! Your answers were submitted automatically.</div>` : ''}
    <section class="card results-hero">
      <div class="score-ring" style="--value:${value};--ring:${ringColor}"><strong>${value}%</strong></div>
      <div class="results-hero__body">
        <p class="eyebrow">${esc(exam.title)}</p>
        <h1>${heading}</h1>
        <p>You got <strong>${correct} of ${total}</strong> correct${unanswered ? `, with ${unanswered} left unanswered` : ''}, in ${formatMinutes(attempt.durationSeconds)}.</p>
        <div class="btn-row">
          <button type="button" class="btn btn--primary" data-retry>${icon('refresh')} Try again</button>
          <a class="btn btn--secondary" href="${exam.backHref}">${esc(exam.backLabel)}</a>
        </div>
      </div>
    </section>

    ${subtopicIds.length > 1 ? `
      <section class="card">
        <h2>By subtopic</h2>
        <div class="chapter-breakdown">
          ${subtopicIds.map((id, i) => {
            const r = attempt.bySubtopic[id];
            const c = subtopics[i];
            const p = percent(r.correct, r.total);
            return `<div class="chapter-breakdown__row">
              ${c ? `<a href="${pageUrl('pages/subtopic.html', { id })}">${esc(c.title)}</a>` : `<span>${esc(id)}</span>`}
              ${scorePill(p, `${r.correct}/${r.total}`)}
              ${progressBar(p)}
            </div>`;
          }).join('')}
        </div>
      </section>` : ''}

    <section class="section">
      <div class="section-head">
        <h2>Review your answers</h2>
      </div>
      <div class="tabs" role="tablist" aria-label="Filter questions" style="margin-bottom:16px;max-width:460px">
        <button type="button" role="tab" aria-selected="true" data-filter="all">All ${total}</button>
        <button type="button" role="tab" aria-selected="false" data-filter="wrong">Wrong ${total - correct - unanswered}</button>
        <button type="button" role="tab" aria-selected="false" data-filter="skipped">Unanswered ${unanswered}</button>
      </div>
      <div class="review-list"></div>
    </section>`;

  const list = root.querySelector('.review-list');
  const renderReview = (filter) => {
    const items = exam.questions
      .map((q, i) => ({ q, i, chosen: state.answers[q.id] }))
      .filter(({ q, chosen }) => (filter === 'wrong' ? chosen && chosen !== q.answer : filter === 'skipped' ? !chosen : true));
    list.innerHTML = items.length ? items.map(reviewItem).join('') : emptyState({ title: 'Nothing here', text: filter === 'wrong' ? 'No wrong answers. Well done!' : 'You answered every question.' });
  };
  root.querySelectorAll('[data-filter]').forEach((tab) => tab.addEventListener('click', () => {
    root.querySelectorAll('[data-filter]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    renderReview(tab.dataset.filter);
  }));
  root.querySelector('[data-retry]').addEventListener('click', () => location.reload());
  renderReview('all');
  window.scrollTo({ top: 0 });
}

/* The passage or table a question depends on, its picture, then the question itself. */
function questionBody(q, i, lazy = false) {
  return `
    ${q.context ? `<div class="question-context">${esc(q.context)}</div>` : ''}
    ${q.image ? `
      <div class="question-figure" tabindex="0" aria-label="Question picture. Scroll sideways to read all of it.">
        <img class="question-image" src="${esc(assetUrl(q.image))}" alt="Question ${i + 1}${q.context ? '' : ' as printed in the paper'}"${lazy ? ' loading="lazy"' : ''}>
      </div>
      <p class="question-figure__hint">Swipe the picture sideways to read all of it.</p>` : ''}
    <p class="question-text"${lazy ? '' : ' id="q-text"'}>${esc(q.text)}</p>`;
}

function reviewItem({ q, i, chosen }) {
  const status = !chosen ? scorePill(0, 'Not answered') : chosen === q.answer ? scorePill(100, 'Correct') : scorePill(0, 'Wrong');
  return `
    <article class="card review-item">
      <div class="review-item__head"><strong>Question ${i + 1}</strong>${status}</div>
      ${questionBody(q, i, true)}
      <div class="options">
        ${Object.entries(q.options || {}).map(([key, text]) => {
          const isAnswer = key === q.answer;
          const isWrongPick = key === chosen && !isAnswer;
          const cls = isAnswer ? ' option--correct' : isWrongPick ? ' option--wrong' : '';
          const tag = isAnswer ? (key === chosen ? 'Your answer ✓' : 'Correct answer') : isWrongPick ? 'Your answer' : '';
          return `<div class="option${cls}"><span class="option__key">${esc(key)}</span>${text ? `<span>${esc(text)}</span>` : ''}${tag ? `<span class="option__tag">${tag}</span>` : ''}</div>`;
        }).join('')}
      </div>
      ${q.explanation ? `<div class="explanation"><strong>Explanation:</strong> ${esc(q.explanation)}</div>` : ''}
      ${q.answerSource === 'worked' ? '<p class="hint answer-source">This answer was worked out by PassMatric, not taken from an official answer key.</p>' : ''}
      ${q.source ? `<p class="hint">From: ${esc(q.source)}</p>` : ''}
    </article>`;
}


// Small question pictures already fit a phone screen: don't enlarge them or offer sideways scrolling.
document.addEventListener('load', (e) => {
  const img = e.target;
  if (img instanceof HTMLImageElement && img.classList.contains('question-image') && img.naturalWidth < 760) {
    img.closest('.question-figure')?.classList.add('question-figure--fits');
  }
}, true);

main();
