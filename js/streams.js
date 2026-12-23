/** Choose Natural or Social stream. */
import { initPage, param, safeNext, esc, icon, errorState, setTitle } from './app.js';
import { getStreams, getSubjects } from './data-loader.js';
import { getStream, setStream } from './progress.js';

const STREAM_ICONS = { natural: 'flask', social: 'globe' };

async function main() {
  if (!(await initPage())) return;
  setTitle('Choose your stream');
  const root = document.getElementById('main');

  try {
    const [streams, subjects] = await Promise.all([getStreams(), getSubjects()]);
    const nameOf = (id) => subjects.find((s) => s.id === id)?.name || id;
    const current = getStream();

    root.innerHTML = `
      <div class="page-head">
        <h1>Choose your stream</h1>
        <p>This decides which subjects you see. You can change it any time from the account menu.</p>
      </div>
      <div class="stream-grid">
        ${streams.map((s) => `
          <button type="button" class="stream-card stream-card--${esc(s.id)}${s.id === current ? ' is-selected' : ''}" data-stream="${esc(s.id)}">
            ${s.id === current ? '<span class="pill pill--done stream-card__selected">Current</span>' : ''}
            <span class="stream-card__icon">${icon(STREAM_ICONS[s.id] || 'book')}</span>
            <h2>${esc(s.name)}</h2>
            ${s.description ? `<p>${esc(s.description)}</p>` : ''}
            <span class="stream-card__chips">
              ${s.subjects.map((id) => `<span class="pill pill--plain">${esc(nameOf(id))}</span>`).join('')}
            </span>
            <span class="stream-card__cta">${s.id === current ? 'Keep this stream' : `Choose ${esc(s.name)}`} ${icon('arrowRight')}</span>
          </button>`).join('')}
      </div>`;

    root.querySelectorAll('[data-stream]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setStream(btn.dataset.stream);
        location.href = safeNext(param('next'));
      });
    });
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

main();
