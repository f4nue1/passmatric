/** All subjects of the student's stream, split into stream subjects and common subjects. */
import { initPage, requireStream, pageUrl, esc, icon, subjectCard, errorState, setTitle } from './app.js';
import { getStreamInfo, getSubjectsForStream, getSubtopics, getCommonSubjectIds } from './data-loader.js';
import { summarizeSubtopics } from './progress.js';

async function main() {
  if (!(await initPage({ active: 'subjects' }))) return;
  const streamId = requireStream();
  if (!streamId) return;
  setTitle('Subjects');
  const root = document.getElementById('main');

  try {
    const [stream, subjects, commonIds] = await Promise.all([
      getStreamInfo(streamId), getSubjectsForStream(streamId), getCommonSubjectIds(),
    ]);
    const lists = await Promise.all(subjects.map((s) => getSubtopics(s.id)));
    const cards = subjects.map((s, i) => ({ subject: s, html: subjectCard(s, summarizeSubtopics(lists[i])) }));
    const main = cards.filter((c) => !commonIds.includes(c.subject.id));
    const common = cards.filter((c) => commonIds.includes(c.subject.id));

    root.innerHTML = `
      <div class="page-head page-head__row">
        <div>
          <p class="eyebrow">${esc(stream?.name || '')} stream</p>
          <h1>Subjects</h1>
          <p>Each subject is organised by topic, covering everything in the Grade 9–12 textbooks.</p>
        </div>
        <a class="btn btn--secondary btn--sm" href="${pageUrl('pages/streams.html')}">${icon('swap')} Change stream</a>
      </div>
      ${group(`${stream?.name || 'Stream'} subjects`, main)}
      ${group('Common subjects', common, 'Taken by both Natural and Social Science students.')}
    `;
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

function group(title, cards, note = '') {
  if (!cards.length) return '';
  return `
    <section class="section">
      <div class="section-head"><h2>${esc(title)}</h2></div>
      ${note ? `<p class="muted">${esc(note)}</p>` : ''}
      <div class="grid">${cards.map((c) => c.html).join('')}</div>
    </section>`;
}

main();
