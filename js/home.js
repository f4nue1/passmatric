/** Home: greeting, what to study next, overall stats and the student's subjects. */
import {
  initPage, requireStream, pageUrl, esc, icon, subjectIcon, subjectCard, percent, plural,
  firstName, formatDate, scorePill, errorState, setTitle,
} from './app.js';
import { getStreamInfo, getSubjectsForStream, getSubtopics } from './data-loader.js';
import { hasRecoveryCode, knownToHaveRecoveryCode } from './auth.js';
import { summarizeSubtopics, countMastered, getAttempts, getSubtopicStatus } from './progress.js';

async function main() {
  const session = await initPage({ active: 'home' });
  if (!session) return;
  const streamId = requireStream();
  if (!streamId) return;
  setTitle('Home');
  const root = document.getElementById('main');

  try {
    const [stream, subjects] = await Promise.all([getStreamInfo(streamId), getSubjectsForStream(streamId)]);
    const lists = await Promise.all(subjects.map((s) => getSubtopics(s.id)));

    const summaries = lists.map(summarizeSubtopics);
    const totals = summaries.reduce((t, s) => ({ done: t.done + s.done, total: t.total + s.total }), { done: 0, total: 0 });
    const mastered = subjects.reduce((n, s) => n + countMastered(`${s.id}-`), 0);
    const attempts = getAttempts();
    const average = attempts.length
      ? Math.round(attempts.reduce((sum, a) => sum + percent(a.score, a.total), 0) / attempts.length)
      : null;

    root.innerHTML = `
      <section class="hero">
        <div>
          <p class="eyebrow">${esc(stream?.name || '')}</p>
          <h1>Selam, ${esc(firstName(session.name))}!</h1>
          <p>${totals.done ? 'Keep going. Every subtopic counts.' : 'Pick a subject and start with its first topic.'}</p>
        </div>
        <a class="btn btn--secondary btn--sm" href="${pageUrl('pages/streams.html')}">${icon('swap')} Change stream</a>
      </section>

      <div data-recovery-reminder></div>
      ${continueCard(subjects, lists)}

      <section class="stats" aria-label="Your numbers">
        ${stat(`${totals.done}<small> / ${totals.total}</small>`, 'Subtopics done')}
        ${stat(mastered, 'Flashcards mastered')}
        ${stat(attempts.length, 'Tests taken')}
        ${stat(average === null ? '–' : `${average}<small>%</small>`, 'Average score')}
      </section>

      <section class="section">
        <div class="section-head"><h2>Your subjects</h2><a href="${pageUrl('pages/subjects.html')}">See all</a></div>
        <div class="grid">${subjects.map((s, i) => subjectCard(s, summaries[i])).join('')}</div>
      </section>

      <section class="section grid grid--2">
        ${quickCard('flashcards', 'yellow', 'cards', 'Flashcards', 'Quick review of key facts and terms')}
        ${quickCard('practice', 'green', 'practice', 'Practice', 'Exam-style questions by topic, with a timer')}
      </section>

      ${recentAttempts(attempts.slice(0, 3))}
    `;
    remindAboutRecoveryCode(root.querySelector('[data-recovery-reminder]'));
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

/** Suggests what to study next: a subtopic in progress, otherwise the first not started. */
function continueCard(subjects, lists) {
  let pick = null;
  for (const status of ['studying', 'not-started']) {
    for (let i = 0; i < subjects.length && !pick; i += 1) {
      const subtopic = lists[i].find((st) => getSubtopicStatus(st.id) === status);
      if (subtopic) pick = { subject: subjects[i], subtopic, status };
    }
    if (pick) break;
  }
  if (!pick) return '';
  const { subject, subtopic, status } = pick;
  return `
    <a class="continue-card" href="${pageUrl('pages/subtopic.html', { id: subtopic.id })}">
      ${subjectIcon(subject, 'lg')}
      <div class="continue-card__body">
        <p class="eyebrow">${status === 'studying' ? 'Continue studying' : 'Up next'}</p>
        <h2>${esc(subtopic.title)}</h2>
        <p>${esc(subject.name)} · Topic ${subtopic.topicNumber}: ${esc(subtopic.topicTitle)}</p>
      </div>
      <span class="btn">${status === 'studying' ? 'Continue' : 'Start'} ${icon('arrowRight')}</span>
    </a>`;
}

const stat = (value, label) => `
  <div class="card stat"><div class="stat__value">${value}</div><div class="stat__label">${label}</div></div>`;

const quickCard = (page, tone, iconName, title, text) => `
  <a class="card card--link quick-card" href="${pageUrl(`pages/${page}.html`)}">
    <span class="quick-card__icon quick-card__icon--${tone}">${icon(iconName)}</span>
    <div><h3>${title}</h3><p>${text}</p></div>
  </a>`;

function recentAttempts(attempts) {
  if (!attempts.length) return '';
  return `
    <section class="section">
      <div class="section-head"><h2>Recent results</h2><a href="${pageUrl('pages/progress.html')}">All progress</a></div>
      <ul class="row-list">
        ${attempts.map((a) => `
          <li class="row">
            <span class="row__num">${icon('file')}</span>
            <div class="row__body"><h3>${esc(a.title)}</h3><p>${formatDate(a.startedAt)} · ${plural(a.score, 'correct answer')} of ${a.total}</p></div>
            <div class="row__end">${scorePill(percent(a.score, a.total))}</div>
          </li>`).join('')}
      </ul>
    </section>`;
}

/** Students who signed up before recovery codes existed are asked to make one. */
async function remindAboutRecoveryCode(slot) {
  if (!slot || knownToHaveRecoveryCode()) return;
  if ((await hasRecoveryCode()) !== false) return;
  slot.innerHTML = `
    <div class="alert alert--info reminder">
      ${icon('key')}
      <span>Make a recovery code, so you can set a new password if you ever forget yours.</span>
      <a class="btn btn--primary btn--sm" href="${pageUrl('pages/account.html')}#recovery">Make one</a>
    </div>`;
}

main();
