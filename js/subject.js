/**
 * One subject. Two views:
 *   By topic (default): topics in learning order, each with its subtopics.
 *   By book: Grade 9–12 textbooks, unit by unit, each section linking to the subtopic that covers it.
 */
import {
  initPage, param, pageUrl, esc, icon, subjectIcon, progressBar, statusPill, percent, plural,
  emptyState, errorState, crumbs, setTitle,
} from './app.js';
import { getSubject, getTopics, getBook, sourceLabels, unitLabel } from './data-loader.js';
import { summarizeSubtopics, getSubtopicStatus, countMastered } from './progress.js';

async function main() {
  if (!(await initPage({ active: 'subjects' }))) return;
  const root = document.getElementById('main');

  try {
    const subject = await getSubject(param('id'));
    if (!subject) {
      root.innerHTML = emptyState({
        title: 'Subject not found',
        text: 'This link may be out of date.',
        action: `<a class="btn btn--primary" href="${pageUrl('pages/subjects.html')}">See all subjects</a>`,
      });
      return;
    }
    setTitle(subject.name);

    const topics = await getTopics(subject.id);
    const subtopics = topics.flatMap((t) => t.subtopics);
    const overall = summarizeSubtopics(subtopics);
    const grades = subject.grades || [];
    const state = {
      view: param('view') === 'book' ? 'book' : 'topic',
      grade: grades.includes(Number(param('grade'))) ? Number(param('grade')) : grades[0],
    };

    root.innerHTML = `
      ${crumbs([['Subjects', pageUrl('pages/subjects.html')], [subject.name]])}
      <div class="subject-head">
        ${subjectIcon(subject, 'lg')}
        <div class="subject-head__body">
          <h1>${esc(subject.name)}</h1>
          <div class="subject-head__progress">
            ${progressBar(percent(overall.done, overall.total), `${subject.name} progress`)}
            <span>${overall.done} / ${overall.total} done</span>
          </div>
        </div>
        <div class="btn-row">
          <a class="btn btn--secondary" href="${pageUrl('pages/flashcards.html', { subject: subject.id })}">${icon('cards')} Flashcards${countMastered(`${subject.id}-`) ? ` <span class="muted">${countMastered(`${subject.id}-`)} mastered</span>` : ''}</a>
          <a class="btn btn--primary" href="${pageUrl('pages/practice.html', { subject: subject.id })}">${icon('practice')} Practice</a>
        </div>
      </div>

      ${topics.length ? `
        <div class="tabs view-tabs" role="tablist" aria-label="View">
          <button type="button" role="tab" data-view="topic">By topic<small>${plural(topics.length, 'topic')} in learning order</small></button>
          <button type="button" role="tab" data-view="book">By book<small>Grade ${grades[0]}–${grades[grades.length - 1]} textbooks</small></button>
        </div>
        <div id="view"></div>` : emptyState({
          title: `${subject.name} is coming soon`,
          text: 'We’re still preparing the topics, notes and questions for this subject.',
        })}
    `;
    if (!topics.length) return;

    const viewEl = root.querySelector('#view');
    const render = async () => {
      root.querySelectorAll('[data-view]').forEach((b) => {
        const on = b.dataset.view === state.view;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      viewEl.innerHTML = state.view === 'topic'
        ? topicView(topics)
        : await bookView(subject, grades, state.grade, subtopics);
      history.replaceState(null, '', pageUrl('pages/subject.html', {
        id: subject.id, view: state.view === 'book' ? 'book' : '', grade: state.view === 'book' ? state.grade : '',
      }));
    };

    root.addEventListener('click', (e) => {
      const viewBtn = e.target.closest('[data-view]');
      const gradeBtn = e.target.closest('[data-grade]');
      if (viewBtn) { state.view = viewBtn.dataset.view; render(); }
      if (gradeBtn) { state.grade = Number(gradeBtn.dataset.grade); render(); }
    });
    await render();
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

/* ---------- By topic ---------- */
function topicView(topics) {
  // Open the first topic that isn't finished, plus any topic being studied.
  const firstOpen = topics.find((t) => summarizeSubtopics(t.subtopics).done < t.subtopics.length);
  return `<div class="topics">${topics.map((topic) => {
    const s = summarizeSubtopics(topic.subtopics);
    const open = topic === firstOpen || s.studying > 0;
    return `
      <details class="topic-block"${open ? ' open' : ''}>
        <summary>
          <span class="topic-block__num">${topic.number}</span>
          <span class="topic-block__body">
            <span class="topic-block__title">${esc(topic.title)}</span>
            ${topic.summary ? `<span class="topic-block__summary">${esc(topic.summary)}</span>` : ''}
            <span class="topic-block__meta">${progressBar(percent(s.done, s.total))}<span>${s.done}/${s.total} done</span></span>
          </span>
          <span class="topic-block__chevron">${icon('chevronRight')}</span>
        </summary>
        <ul class="row-list topic-block__list">
          ${topic.subtopics.map((st, i) => subtopicRow(st, `${topic.number}.${i + 1}`)).join('')}
        </ul>
      </details>`;
  }).join('')}</div>`;
}

function subtopicRow(st, label) {
  return `
    <li>
      <a class="row" href="${pageUrl('pages/subtopic.html', { id: st.id })}">
        <span class="row__num row__num--wide">${esc(label)}</span>
        <div class="row__body">
          <h3>${esc(st.title)}</h3>
          <p>${sourceLabels(st).map(esc).join(' · ')}</p>
        </div>
        <div class="row__end">${statusPill(getSubtopicStatus(st.id))}<span class="row__chevron">${icon('chevronRight')}</span></div>
      </a>
    </li>`;
}

/* ---------- By book ---------- */
async function bookView(subject, grades, grade, subtopics) {
  const units = await getBook(subject.id, grade);
  // Which subtopic covers each section of this grade's book.
  const covering = {};
  for (const st of subtopics) {
    for (const src of st.sources || []) {
      if (src.grade === grade) for (const n of src.sections) covering[n] = st;
    }
  }
  const tabs = `
    <div class="tabs grade-tabs" role="tablist" aria-label="Grade">
      ${grades.map((g) => `<button type="button" role="tab" data-grade="${g}" aria-selected="${g === grade}" tabindex="${g === grade ? 0 : -1}">Grade ${g}</button>`).join('')}
    </div>`;
  if (!units.length) {
    return tabs + emptyState({ title: `Grade ${grade} book coming soon`, text: `The Grade ${grade} ${subject.name} units haven’t been added yet.` });
  }
  return `${tabs}
    <div class="book-units">
      ${units.map((unit) => `
        <section class="card book-unit">
          <h2><span class="muted">${unitLabel(unit.number)}</span> ${esc(unit.title)}</h2>
          <ul class="book-sections">
            ${unit.sections.map((sec) => {
              const st = covering[sec.number];
              const inner = `<span class="book-sections__num">${esc(sec.number)}</span><span class="book-sections__title">${esc(sec.title)}</span>`;
              return st
                ? `<li><a href="${pageUrl('pages/subtopic.html', { id: st.id })}">${inner}<span class="book-sections__topic">Topic ${st.topicNumber}: ${esc(st.title)}</span>${statusPill(getSubtopicStatus(st.id))}</a></li>`
                : `<li><div>${inner}</div></li>`;
            }).join('')}
          </ul>
        </section>`).join('')}
    </div>`;
}

main();
