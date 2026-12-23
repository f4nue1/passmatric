/**
 * Shared helpers for every page: the header and navigation, sign-in checks,
 * links, icons and small HTML building blocks.
 */
import { getSession, verifySession, signOut } from './auth.js';
import { getStream, syncProgress, uploadProgress, clearDeviceProgress, hasUnsyncedProgress } from './progress.js';
import { getSubjectsForStream } from './data-loader.js';

export const SITE_ROOT = new URL('../', import.meta.url);

/* ---------- Links & URL parameters ---------- */

/** pageUrl('pages/subject.html', { id: 'physics' }) → full link that works from any page. */
export function pageUrl(path, params = {}) {
  const url = new URL(path, SITE_ROOT);
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') url.searchParams.set(key, value);
  }
  return url.href;
}

export const param = (name) => new URLSearchParams(location.search).get(name);

/** Only follow ?next= links that stay on this site. */
export function safeNext(next) {
  if (next && next.startsWith('/') && !next.startsWith('//') && !next.includes('/pages/login.html')) return next;
  return pageUrl('index.html');
}

const currentPath = () => location.pathname + location.search;

/* ---------- Text helpers ---------- */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const percent = (part, whole) => (whole ? Math.round((part * 100) / whole) : 0);
export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';

export function initials(name) {
  return String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
}

export function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** 5400 → "1 h 30 min", 300 → "5 min", 40 → "40 s" */
export function formatMinutes(seconds) {
  if (seconds < 60) return `${seconds} s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

/** Timer display: 5400 → "1:30:00", 75 → "01:15" */
export function formatClock(seconds) {
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/* ---------- Icons (inline SVG, no downloads) ---------- */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  book: '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v14H6.5A2.5 2.5 0 0 0 4 19.5Zm0 0A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  cards: '<rect x="3" y="7" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/>',
  practice: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-4"/>',
  chart: '<path d="M3 21h18"/><path d="M6 17v-5M11 17V6M16 17v-8M20 17v-3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  swap: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  flask: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* Logo: an open book with a star rising out of it. The opening animation plays once per visit. */
const LOGO_SVG = `<svg class="logo" viewBox="0 0 40 40" aria-hidden="true">
  <g class="logo__book">
    <path class="logo__page logo__page--l" d="M20 30C15.5 27 11.5 26.3 8 26.8V14.5C11.5 14 15.5 14.8 20 18Z"/>
    <path class="logo__page logo__page--r" d="M20 30C24.5 27 28.5 26.3 32 26.8V14.5C28.5 14 24.5 14.8 20 18Z"/>
  </g>
  <g class="logo__star-wrap"><path class="logo__star" d="M20 5.5L21.3 8.7L24.5 10L21.3 11.3L20 14.5L18.7 11.3L15.5 10L18.7 8.7Z"/></g>
</svg>`;

function logoIntroOnce() {
  try {
    if (sessionStorage.getItem('passmatric.logoIntro')) return '';
    sessionStorage.setItem('passmatric.logoIntro', '1');
  } catch { /* storage blocked: just animate */ }
  return ' brand__mark--intro';
}

export const brandMark = () => `<span class="brand__mark${logoIntroOnce()}" aria-hidden="true">${LOGO_SVG}</span>`;

/* ---------- Page setup ---------- */
const NAV = [
  { id: 'home', label: 'Home', href: 'index.html', icon: 'home' },
  { id: 'subjects', label: 'Subjects', href: 'pages/subjects.html', icon: 'book' },
  { id: 'flashcards', label: 'Flashcards', href: 'pages/flashcards.html', icon: 'cards' },
  { id: 'practice', label: 'Practice', href: 'pages/practice.html', icon: 'practice' },
  { id: 'progress', label: 'Progress', href: 'pages/progress.html', icon: 'chart' },
];

const goToLogin = () => location.replace(pageUrl('pages/login.html', { next: currentPath() }));

/**
 * Call first on every signed-in page (with await). Sends visitors who are not signed in
 * to the login page, draws the header, checks the sign-in with Supabase and brings the
 * student's progress up to date. Returns the session, or null if redirecting.
 */
export async function initPage({ active = null } = {}) {
  if (!getSession()) {
    goToLogin();
    return null;
  }
  renderHeader(getSession(), active);

  const session = await verifySession();
  if (!session) {
    goToLogin();
    return null;
  }

  // Download progress once per visit (so a new device gets it); after that, only upload changes.
  const syncedFlag = `passmatric.synced.${session.id}`;
  if (!sessionStorage.getItem(syncedFlag)) {
    await syncProgress();
    sessionStorage.setItem(syncedFlag, '1');
  } else if (hasUnsyncedProgress()) {
    uploadProgress().catch((err) => console.warn('Progress upload failed; will retry.', err));
  }
  return session;
}

/** Returns the student's stream, or sends them to choose one first. */
export function requireStream() {
  const stream = getStream();
  if (!stream) {
    location.replace(pageUrl('pages/streams.html', { next: currentPath() }));
    return null;
  }
  return stream;
}

function renderHeader(session, active) {
  const header = document.createElement('header');
  header.className = 'site-header';
  header.innerHTML = `
    <div class="site-header__inner">
      <a class="brand" href="${pageUrl('index.html')}">${brandMark()}<span>PassMatric</span></a>
      <nav class="main-nav" aria-label="Main">
        ${NAV.map((item) => `
          <a href="${pageUrl(item.href)}"${item.id === active ? ' aria-current="page"' : ''}>
            ${icon(item.icon)}<span>${item.label}</span>
          </a>`).join('')}
      </nav>
      <details class="user-menu">
        <summary aria-label="Account menu"><span class="avatar">${esc(initials(session.name))}</span></summary>
        <div class="user-menu__panel">
          <div class="user-menu__who">
            <div class="user-menu__name">${esc(session.name)}</div>
            <div class="user-menu__id">${esc(session.login || '')}</div>
          </div>
          <a href="${pageUrl('pages/account.html')}">${icon('key')} Account and password</a>
          <a href="${pageUrl('pages/streams.html')}">${icon('swap')} Change stream</a>
          <button type="button" data-signout>${icon('logout')} Sign out</button>
        </div>
      </details>
    </div>`;
  document.body.prepend(header);
  document.body.classList.add('has-tabbar');

  const menu = header.querySelector('.user-menu');
  header.querySelector('[data-signout]').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    // Upload any last changes first. Only wipe this device's copy if that worked,
    // so nothing is lost when signing out without internet.
    try {
      await uploadProgress();
      clearDeviceProgress();
    } catch (err) {
      console.warn('Signed out with progress not yet uploaded; it stays on this device.', err);
    }
    await signOut();
    location.href = pageUrl('pages/login.html');
  });
  document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.open = false; });
}

export function setTitle(text) {
  document.title = `${text} · PassMatric`;
}

/* ---------- HTML building blocks ---------- */
/* One white line drawing per subject, shown on its coloured tile. */
const DOT = (x, y) => `<circle cx="${x}" cy="${y}" r="1" fill="currentColor" stroke="none"/>`;
const SUBJECT_ICONS = {
  english: '<path d="M4 4.5h16v11.5H10l-5 4v-4H4z"/><path d="M8 8.5h8M8 12h5"/>',
  mathematics: `<path d="M7 3.5v6M4 6.5h6M14 6.5h6M4.5 14.5l5 5M9.5 14.5l-5 5M14 17h6"/>${DOT(17, 14.3)}${DOT(17, 19.7)}`,
  physics: `<ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>${DOT(12, 12)}`,
  chemistry: `<path d="M9 3h6M10 3v6.5L4.6 18.4A1.7 1.7 0 0 0 6.1 21h11.8a1.7 1.7 0 0 0 1.5-2.6L14 9.5V3"/><path d="M7.2 15h9.6"/>${DOT(11, 18)}${DOT(14, 17.5)}`,
  biology: '<path d="M8 2.5c0 4.7 8 4.7 8 9.5s-8 4.8-8 9.5"/><path d="M16 2.5c0 4.7-8 4.7-8 9.5s8 4.8 8 9.5"/><path d="M9.3 4.8h5.4M9.3 10.2h5.4M9.3 13.8h5.4M9.3 19.2h5.4"/>',
  geography: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M4.6 7.5h14.8M4.6 16.5h14.8"/>',
  history: '<path d="M3 9.5L12 4l9 5.5z"/><path d="M6 12v6M10 12v6M14 12v6M18 12v6M4 18h16M3 21h18"/>',
  economics: '<path d="M4 20.5h16M6 20.5v-4M11 20.5v-6M16 20.5v-8"/><path d="M4 10.5l5-4.2 3 2.5L19 3"/><path d="M15.2 3H19v3.8"/>',
  'scholastic-aptitude': '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2v.1h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
};

export function subjectIcon(subject, size = '') {
  const art = SUBJECT_ICONS[subject.id];
  const inner = art
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${art}</svg>`
    : esc(subject.short || subject.name.slice(0, 2));
  return `<span class="subject-icon${size ? ` subject-icon--${size}` : ''}" style="--subject:${esc(subject.color || '#14805a')}" aria-hidden="true">${inner}</span>`;
}

export function progressBar(value, label = '', extraClass = '') {
  return `<div class="progress ${extraClass}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"${label ? ` aria-label="${esc(label)}"` : ''}><span style="width:${value}%"></span></div>`;
}

export const STATUS_LABELS = { 'not-started': 'Not started', studying: 'Studying', done: 'Done' };
export const statusPill = (status) => `<span class="pill pill--${status}">${STATUS_LABELS[status]}</span>`;

/** Green / yellow / red pill for a percentage score. */
export function scorePill(value, text = `${value}%`) {
  const tone = value >= 70 ? 'good' : value >= 50 ? 'ok' : 'low';
  return `<span class="pill pill--plain pill--${tone}">${esc(text)}</span>`;
}

export function emptyState({ title, text = '', action = '' }) {
  return `
    <div class="empty">
      <div class="empty__icon">${icon('inbox')}</div>
      <h3>${esc(title)}</h3>
      ${text ? `<p>${esc(text)}</p>` : ''}
      ${action}
    </div>`;
}

export function errorState(err) {
  console.error(err);
  return emptyState({
    title: 'Something went wrong',
    text: 'We couldn’t load this page. Check your internet connection and try again.',
    action: '<button class="btn btn--primary" type="button" onclick="location.reload()">Try again</button>',
  });
}

export function crumbs(items) {
  return `<ol class="crumbs">${items.map(([label, href]) => `<li>${href ? `<a href="${href}">${esc(label)}</a>` : esc(label)}</li>`).join('')}</ol>`;
}

/** A subject card with progress. `summary` comes from summarizeSubtopics(). */
export function subjectCard(subject, summary) {
  const value = percent(summary.done, summary.total);
  const meta = summary.total
    ? `${summary.done} of ${plural(summary.total, 'subtopic')} done`
    : 'Coming soon';
  return `
    <a class="card card--link subject-card" href="${pageUrl('pages/subject.html', { id: subject.id })}">
      <div class="subject-card__top">
        ${subjectIcon(subject)}
        <div><h3>${esc(subject.name)}</h3><p>${meta}</p></div>
      </div>
      ${progressBar(value, `${subject.name} progress`)}
    </a>`;
}

/**
 * The "pick a subject" screen used by Flashcards and Practice when no subject is chosen.
 * hrefFor(subject) → link; metaFor(subject) → Promise of a short line, e.g. "12 cards".
 */
export async function renderSubjectPicker(container, { eyebrow, title, intro, hrefFor, metaFor }) {
  const stream = requireStream();
  if (!stream) return;
  const subjects = await getSubjectsForStream(stream);
  const metas = await Promise.all(subjects.map(metaFor));
  container.innerHTML = `
    <div class="page-head">
      ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
      <h1>${esc(title)}</h1>
      <p>${esc(intro)}</p>
    </div>
    <div class="grid">
      ${subjects.map((s, i) => `
        <a class="card card--link subject-card" href="${hrefFor(s)}">
          <div class="subject-card__top">
            ${subjectIcon(s)}
            <div><h3>${esc(s.name)}</h3><p>${esc(metas[i])}</p></div>
          </div>
        </a>`).join('')}
    </div>`;
}
