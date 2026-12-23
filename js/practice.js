/** Practice papers for a subject: past exams and mock exams, with best scores. */
import {
  initPage, param, pageUrl, esc, icon, plural, percent, formatDate, scorePill, emptyState, errorState,
  crumbs, setTitle, renderSubjectPicker,
} from './app.js';
import { getSubject, getPaperList, getTopics, getQuestions } from './data-loader.js';
import { getAttempts } from './progress.js';

async function main() {
  if (!(await initPage({ active: 'practice' }))) return;
  const root = document.getElementById('main');
  const subjectId = param('subject');

  try {
    if (!subjectId) {
      setTitle('Practice');
      await renderSubjectPicker(root, {
        title: 'Practice',
        intro: 'Pick a subject to practise exam-style questions topic by topic.',
        hrefFor: (s) => pageUrl('pages/practice.html', { subject: s.id }),
        metaFor: async (s) => {
          const [topics, papers] = await Promise.all([getTopics(s.id), getPaperList(s.id)]);
          if (!topics.length && !papers.length) return 'Coming soon';
          return [topics.length ? plural(topics.length, 'topic') : '', papers.length ? plural(papers.length, 'paper') : ''].filter(Boolean).join(' · ');
        },
      });
      return;
    }

    const subject = await getSubject(subjectId);
    if (!subject) {
      root.innerHTML = emptyState({ title: 'Subject not found', action: `<a class="btn btn--primary" href="${pageUrl('pages/practice.html')}">Choose a subject</a>` });
      return;
    }
    setTitle(`${subject.name} practice`);

    const [papers, topics] = await Promise.all([getPaperList(subject.id), getTopics(subject.id)]);
    const counts = await Promise.all(topics.map((t) => getQuestions(t.subtopics).then((qs) => qs.length)));
    const byYear = (a, b) => (b.year || 0) - (a.year || 0);
    const past = papers.filter((p) => p.type === 'past').sort(byYear);
    const model = papers.filter((p) => p.type === 'model').sort(byYear);
    const school = papers.filter((p) => p.type === 'school' || p.type === 'worksheet').sort(byYear);
    const mock = papers.filter((p) => p.type === 'mock');
    const attempts = getAttempts({ subject: subject.id });

    root.innerHTML = `
      ${crumbs([['Practice', pageUrl('pages/practice.html')], [subject.name]])}
      <div class="page-head">
        <h1>${esc(subject.name)} practice</h1>
        <p>Practise one topic at a time under exam conditions. Many questions come from past national, model and school exams.</p>
      </div>
      ${topicGroup(topics, counts)}
      ${paperGroup('Past entrance exams', past, subject)}${paperGroup('Model exams', model, subject)}
      ${paperGroup('School exams and worksheets', school, subject)}${paperGroup('PassMatric practice exams', mock, subject)}
      ${!topics.length && !papers.length ? emptyState({
        title: 'Practice is coming soon',
        text: `Questions for ${subject.name} haven’t been added yet.`,
      }) : ''}
      ${attemptsTable(attempts)}
    `;
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

function topicGroup(topics, counts) {
  if (!topics.length) return '';
  return `
    <section class="section">
      <div class="section-head"><h2>Practise by topic</h2></div>
      <ul class="row-list">
        ${topics.map((t, i) => {
          if (!counts[i]) {
            return `<li><div class="row row--muted"><span class="row__num">${t.number}</span>
              <div class="row__body"><h3>${esc(t.title)}</h3><p>Coming soon</p></div></div></li>`;
          }
          const attempts = getAttempts({ paperId: `topic:${t.id}` });
          const best = attempts.length ? Math.max(...attempts.map((a) => percent(a.score, a.total))) : null;
          return `
            <li>
              <a class="row" href="${pageUrl('pages/exam.html', { topic: t.id })}">
                <span class="row__num">${t.number}</span>
                <div class="row__body"><h3>${esc(t.title)}</h3><p>${plural(counts[i], 'question')}${attempts.length ? ` · ${plural(attempts.length, 'attempt')}` : ''}</p></div>
                <div class="row__end">
                  ${best === null ? '' : scorePill(best, `Best ${best}%`)}
                  <span class="btn btn--sm ${best === null ? 'btn--primary' : 'btn--secondary'}">${best === null ? 'Start' : 'Try again'}</span>
                </div>
              </a>
            </li>`;
        }).join('')}
      </ul>
    </section>`;
}

function paperGroup(title, papers, subject) {
  if (!papers.length) return '';
  return `
    <section class="section">
      <div class="section-head"><h2>${esc(title)}</h2></div>
      <ul class="row-list">${papers.map((p) => paperRow(p, subject)).join('')}</ul>
    </section>`;
}

function paperRow(paper, subject) {
  const attempts = getAttempts({ paperId: paper.id });
  const best = attempts.length ? Math.max(...attempts.map((a) => percent(a.score, a.total))) : null;
  const kind = { mock: 'PassMatric practice exam', model: 'Model exam', school: 'School exam', worksheet: 'Worksheet' }[paper.type] || 'Past exam';
  const meta = [kind, paper.year ? `${paper.year} E.C.` : '', paper.count ? plural(paper.count, 'question') : '']
    .filter(Boolean).join(' · ');
  return `
    <li>
      <a class="row paper-row" href="${pageUrl('pages/exam.html', { subject: subject.id, paper: paper.id })}">
        <span class="row__num">${icon('file')}</span>
        <div class="row__body">
          <h3>${esc(paper.title)}</h3>
          <p>${esc(meta)}${attempts.length ? ` · ${plural(attempts.length, 'attempt')}` : ''}</p>
        </div>
        <div class="row__end">
          ${best === null ? '' : scorePill(best, `Best ${best}%`)}
          <span class="btn btn--sm ${best === null ? 'btn--primary' : 'btn--secondary'}">${best === null ? 'Start' : 'Try again'}</span>
        </div>
      </a>
    </li>`;
}

function attemptsTable(attempts) {
  if (!attempts.length) return '';
  return `
    <section class="section">
      <div class="section-head"><h2>Your attempts</h2></div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Paper</th><th>Date</th><th>Score</th></tr></thead>
          <tbody>
            ${attempts.slice(0, 10).map((a) => `
              <tr><td>${esc(a.title)}</td><td>${formatDate(a.startedAt)}</td><td>${scorePill(percent(a.score, a.total), `${a.score}/${a.total} · ${percent(a.score, a.total)}%`)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}

main();
