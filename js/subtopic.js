/**
 * One subtopic: where it is in the textbooks, key points, notes, formulas, worked
 * examples, the student's status, and links to its flashcards and practice questions.
 */
import {
  initPage, param, pageUrl, esc, icon, plural, emptyState, errorState, crumbs, setTitle, STATUS_LABELS,
} from './app.js';
import {
  getSubject, getSubtopic, getSubtopics, getSubtopicContent, getQuestions, sourceLabels, assetUrl,
} from './data-loader.js';
import { getSubtopicStatus, setSubtopicStatus, STATUSES } from './progress.js';

async function main() {
  if (!(await initPage({ active: 'subjects' }))) return;
  const root = document.getElementById('main');

  try {
    const st = await getSubtopic(param('id'));
    if (!st) {
      root.innerHTML = emptyState({
        title: 'Not found',
        text: 'This link may be out of date.',
        action: `<a class="btn btn--primary" href="${pageUrl('pages/subjects.html')}">See all subjects</a>`,
      });
      return;
    }
    setTitle(st.title);

    const [subject, all, content, questions] = await Promise.all([
      getSubject(st.subject), getSubtopics(st.subject), getSubtopicContent(st), getQuestions([st]),
    ]);
    const inTopic = all.filter((s) => s.topicId === st.topicId);
    const prev = all[st.index - 1];
    const next = all[st.index + 1];
    const hasContent = content.notes.length || content.keyPoints.length;

    root.innerHTML = `
      ${crumbs([
        ['Subjects', pageUrl('pages/subjects.html')],
        [subject.name, pageUrl('pages/subject.html', { id: subject.id })],
        [`Topic ${st.topicNumber}: ${st.topicTitle}`, `${pageUrl('pages/subject.html', { id: subject.id })}`],
      ])}
      <div class="page-head">
        <p class="eyebrow">Topic ${st.topicNumber} · Subtopic ${inTopic.findIndex((s) => s.id === st.id) + 1} of ${inTopic.length}</p>
        <h1>${esc(st.title)}</h1>
        ${content.summary ? `<p>${esc(content.summary)}</p>` : ''}
        <div class="source-chips" aria-label="Where this is in your textbooks">
          ${icon('book')}${sourceLabels(st).map((l) => `<span class="pill pill--plain">${esc(l)}</span>`).join('')}
        </div>
      </div>

      <div class="chapter-layout">
        <div class="notes">
          ${hasContent ? `
            ${keyPointsCard(content.keyPoints)}
            ${content.notes.map(noteCard).join('')}
            ${formulasCard(content.formulas)}
            ${examplesCard(content.examples)}`
          : emptyState({ title: 'Notes are coming soon', text: 'Study notes for this subtopic haven’t been added yet. Use the textbook sections listed above for now.' })}
        </div>

        <aside class="chapter-aside">
          <div class="card">
            <h3 id="status-label">Your status</h3>
            <div class="segmented" role="radiogroup" aria-labelledby="status-label">
              ${STATUSES.map((s) => `<button type="button" role="radio" data-status="${s}">${STATUS_LABELS[s]}</button>`).join('')}
            </div>
          </div>
          <div class="card">
            <h3>Practise this subtopic</h3>
            <div class="practice-links">
              ${practiceLink({
                href: content.flashcards.length ? pageUrl('pages/flashcards.html', { subtopic: st.id }) : '',
                iconName: 'cards', tone: 'yellow', title: 'Flashcards',
                text: content.flashcards.length ? plural(content.flashcards.length, 'card') : 'None yet',
              })}
              ${practiceLink({
                href: questions.length ? pageUrl('pages/exam.html', { subtopic: st.id }) : '',
                iconName: 'practice', tone: 'green', title: 'Practice questions',
                text: questions.length ? plural(questions.length, 'question') : 'None yet',
              })}
            </div>
          </div>
        </aside>
      </div>

      <nav class="pager" aria-label="Subtopics">
        ${prev ? `<a href="${pageUrl('pages/subtopic.html', { id: prev.id })}"><small>← Previous${prev.topicId !== st.topicId ? ` · Topic ${prev.topicNumber}` : ''}</small><strong>${esc(prev.title)}</strong></a>` : '<span></span>'}
        ${next ? `<a class="pager__next" href="${pageUrl('pages/subtopic.html', { id: next.id })}"><small>Next${next.topicId !== st.topicId ? ` · Topic ${next.topicNumber}` : ''} →</small><strong>${esc(next.title)}</strong></a>` : ''}
      </nav>
    `;

    const buttons = root.querySelectorAll('[data-status]');
    const paint = () => {
      const current = getSubtopicStatus(st.id);
      buttons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.status === current)));
    };
    buttons.forEach((b) => b.addEventListener('click', () => { setSubtopicStatus(st.id, b.dataset.status); paint(); }));

    // Opening a subtopic with notes for the first time marks it as "Studying".
    if (hasContent && getSubtopicStatus(st.id) === 'not-started') setSubtopicStatus(st.id, 'studying');
    paint();
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

function keyPointsCard(points) {
  if (!points.length) return '';
  return `
    <section class="card">
      <h2>Key points</h2>
      <ul class="key-points">${points.map((p) => `<li>${icon('checkCircle')}<span>${esc(p)}</span></li>`).join('')}</ul>
    </section>`;
}

function noteCard(n) {
  return `
    <section class="card note">
      ${n.heading ? `<h2>${esc(n.heading)}</h2>` : ''}
      <div class="note__body">${richText(n.body)}</div>
      ${n.image ? `
        <a class="note__figure" href="${esc(assetUrl(n.image))}" target="_blank" rel="noopener">
          <img src="${esc(assetUrl(n.image))}" alt="${esc(n.heading || 'Diagram')}" loading="lazy">
          <span class="note__zoom">Tap the picture to open it full size</span>
        </a>` : ''}
    </section>`;
}

/* Note bodies: blank line = new paragraph, "- " = bullet, "1. " = numbered step, **bold**, *italic*. */
function richText(text = '') {
  const inline = (line) => esc(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s.,;:)!?]|$)/g, '$1<em>$2</em>');
  return String(text).split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const out = [];
    let list = null;
    for (const line of lines) {
      const m = line.match(/^(-|\d+\.)\s+(.*)$/);
      const tag = m ? (m[1] === '-' ? 'ul' : 'ol') : null;
      if (tag) {
        if (!list || list.tag !== tag) { list = { tag, items: [] }; out.push(list); }
        list.items.push(inline(m[2]));
      } else {
        list = null;
        out.push(`<p>${inline(line)}</p>`);
      }
    }
    return out.map((x) => (typeof x === 'string' ? x : `<${x.tag}>${x.items.map((i) => `<li>${i}</li>`).join('')}</${x.tag}>`)).join('');
  }).join('');
}

function formulasCard(formulas) {
  if (!formulas.length) return '';
  return `
    <section class="card">
      <h2>Formulas</h2>
      <div class="formula-list">
        ${formulas.map((f) => `
          <div class="formula">
            <div class="formula__name">${esc(f.name)}</div>
            <div class="formula__expr">${esc(f.formula)}</div>
            ${f.where ? `<div class="formula__where">${esc(f.where)}</div>` : ''}
          </div>`).join('')}
      </div>
    </section>`;
}

function examplesCard(examples) {
  if (!examples.length) return '';
  return `
    <section class="card">
      <h2>Worked examples</h2>
      <div class="examples">
        ${examples.map((ex, i) => `
          <div class="example">
            <p class="example__q"><strong>Example ${i + 1}.</strong> ${esc(ex.question)}</p>
            <details>
              <summary>Show solution</summary>
              <p class="example__a">${esc(ex.solution)}</p>
            </details>
          </div>`).join('')}
      </div>
    </section>`;
}

function practiceLink({ href, iconName, tone, title, text }) {
  const inner = `
    <span class="quick-card__icon--${tone}">${icon(iconName)}</span>
    <span><strong>${title}</strong><small>${esc(text)}</small></span>`;
  return href
    ? `<a class="practice-link" href="${href}">${inner}</a>`
    : `<div class="practice-link" aria-disabled="true">${inner}</div>`;
}

main();
