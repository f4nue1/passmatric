/** Progress: totals, progress per subject, weakest subtopics and every result. */
import {
  initPage, requireStream, pageUrl, esc, icon, subjectIcon, progressBar, percent, plural,
  formatDate, formatMinutes, scorePill, emptyState, errorState, setTitle,
} from './app.js';
import { getSubjectsForStream, getSubtopics, getSubtopic } from './data-loader.js';
import { summarizeSubtopics, countMastered, getAttempts, subtopicAccuracy } from './progress.js';

/** A subtopic shows up as "needs work" below this accuracy, once enough questions were answered. */
const WEAK_BELOW = 60;
const MIN_ANSWERED = 3;

async function main() {
  if (!(await initPage({ active: 'progress' }))) return;
  const streamId = requireStream();
  if (!streamId) return;
  setTitle('Your progress');
  const root = document.getElementById('main');

  try {
    const subjects = await getSubjectsForStream(streamId);
    const lists = await Promise.all(subjects.map((s) => getSubtopics(s.id)));
    const attempts = getAttempts();

    const rows = subjects.map((subject, i) => {
      const subtopics = summarizeSubtopics(lists[i]);
      const mastered = countMastered(`${subject.id}-`);
      const mine = attempts.filter((a) => a.subject === subject.id);
      const best = mine.length ? Math.max(...mine.map((a) => percent(a.score, a.total))) : null;
      return { subject, subtopics, mastered, papers: mine.length, best };
    });

    const totals = rows.reduce((t, r) => ({
      done: t.done + r.subtopics.done,
      total: t.total + r.subtopics.total,
      mastered: t.mastered + r.mastered,
    }), { done: 0, total: 0, mastered: 0 });
    const average = attempts.length
      ? Math.round(attempts.reduce((s, a) => s + percent(a.score, a.total), 0) / attempts.length)
      : null;
    const studyTime = attempts.reduce((s, a) => s + (a.durationSeconds || 0), 0);

    root.innerHTML = `
      <div class="page-head">
        <h1>Your progress</h1>
        <p>See how far you’ve come and what to focus on next.</p>
      </div>

      <section class="stats" aria-label="Totals">
        ${stat(`${percent(totals.done, totals.total)}<small>%</small>`, `Subtopics done (${totals.done}/${totals.total})`)}
        ${stat(totals.mastered, 'Flashcards mastered')}
        ${stat(attempts.length, `Tests taken${studyTime ? ` · ${formatMinutes(studyTime)}` : ''}`)}
        ${stat(average === null ? '–' : `${average}<small>%</small>`, 'Average score')}
      </section>

      <section class="section">
        <div class="section-head"><h2>By subject</h2></div>
        <div class="subject-progress">${rows.map(subjectRow).join('')}</div>
      </section>

      ${await weakSubtopics()}

      <section class="section">
        <div class="section-head"><h2>All results</h2></div>
        ${attempts.length ? resultsTable(attempts) : emptyState({
          title: 'No results yet',
          text: 'Take a practice paper and your scores will show up here.',
          action: `<a class="btn btn--primary" href="${pageUrl('pages/practice.html')}">${icon('practice')} Go to practice papers</a>`,
        })}
      </section>
    `;
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

const stat = (value, label) => `
  <div class="card stat"><div class="stat__value">${value}</div><div class="stat__label">${label}</div></div>`;

function subjectRow({ subject, subtopics, mastered, papers, best }) {
  const value = percent(subtopics.done, subtopics.total);
  return `
    <a class="card card--link subject-progress__row" href="${pageUrl('pages/subject.html', { id: subject.id })}">
      ${subjectIcon(subject)}
      <div class="subject-progress__main">
        <h3>${esc(subject.name)} <span>${subtopics.total ? `${value}%` : 'Coming soon'}</span></h3>
        ${progressBar(value, `${subject.name} subtopics done`)}
        ${subtopics.total ? `
        <div class="subject-progress__meta">
          <span>${subtopics.done}/${subtopics.total} subtopics done${subtopics.studying ? ` · ${subtopics.studying} in progress` : ''}</span>
          <span>${mastered} cards mastered</span>
          <span>${papers ? `${plural(papers, 'test')} · best ${best}%` : 'No tests yet'}</span>
        </div>` : ''}
      </div>
    </a>`;
}

async function weakSubtopics() {
  const weak = Object.entries(subtopicAccuracy())
    .filter(([, r]) => r.total >= MIN_ANSWERED && percent(r.correct, r.total) < WEAK_BELOW)
    .sort(([, a], [, b]) => percent(a.correct, a.total) - percent(b.correct, b.total))
    .slice(0, 5);
  if (!weak.length) return '';
  const subtopics = await Promise.all(weak.map(([id]) => getSubtopic(id)));
  return `
    <section class="section">
      <div class="section-head"><h2>Subtopics that need work</h2></div>
      <p class="muted">Based on your answers in practice papers.</p>
      <ul class="row-list">
        ${weak.map(([id, r], i) => {
          const c = subtopics[i];
          if (!c) return '';
          return `
            <li class="row">
              <span class="row__num">${icon('target')}</span>
              <div class="row__body"><h3>${esc(c.title)}</h3><p>Topic ${c.topicNumber}: ${esc(c.topicTitle)} · ${r.correct} of ${r.total} correct</p></div>
              <div class="row__end">
                ${scorePill(percent(r.correct, r.total))}
                <a class="btn btn--sm btn--secondary" href="${pageUrl('pages/subtopic.html', { id })}">Study</a>
                <a class="btn btn--sm btn--primary" href="${pageUrl('pages/exam.html', { subtopic: id })}">Practise</a>
              </div>
            </li>`;
        }).join('')}
      </ul>
    </section>`;
}

function resultsTable(attempts) {
  return `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>Paper</th><th>Date</th><th>Time</th><th>Score</th></tr></thead>
        <tbody>
          ${attempts.map((a) => `
            <tr>
              <td>${esc(a.title)}</td>
              <td>${formatDate(a.startedAt)}</td>
              <td>${formatMinutes(a.durationSeconds || 0)}</td>
              <td>${scorePill(percent(a.score, a.total), `${a.score}/${a.total} · ${percent(a.score, a.total)}%`)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

main();
