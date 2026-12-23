/**
 * Combines two copies of a student's progress (this device's and the database's),
 * keeping the newest of each item, so nothing is lost when a student studies on
 * two devices or goes offline for a while. No browser or network code here.
 */

export const PROGRESS_VERSION = 1;

export function emptyProgress() {
  return { version: PROGRESS_VERSION, updatedAt: null, stream: null, subtopics: {}, flashcards: {}, attempts: [] };
}

/** Fills in missing fields so older or partial saves are safe to read. */
export function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  return {
    version: PROGRESS_VERSION,
    updatedAt: d.updatedAt || null,
    stream: d.stream || null,
    subtopics: d.subtopics && typeof d.subtopics === 'object' ? d.subtopics : {},
    flashcards: d.flashcards && typeof d.flashcards === 'object' ? d.flashcards : {},
    attempts: Array.isArray(d.attempts) ? [...d.attempts].sort(byStart) : [],
  };
}

const byStart = (x, y) => (x.startedAt || '').localeCompare(y.startedAt || '');

const later = (a, b) => ((a || '') >= (b || '') ? a : b);

/** For each id keep the entry whose `field` (a date) is newest. */
function mergeById(a, b, field) {
  const out = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!a[id]) out[id] = b[id];
    else if (!b[id]) out[id] = a[id];
    else out[id] = (a[id][field] || '') >= (b[id][field] || '') ? a[id] : b[id];
  }
  return out;
}

export function mergeProgress(local, remote) {
  const a = normalize(local);
  const b = normalize(remote);
  const newer = (a.updatedAt || '') >= (b.updatedAt || '') ? a : b;
  const older = newer === a ? b : a;

  const attempts = new Map();
  for (const attempt of [...a.attempts, ...b.attempts]) {
    attempts.set(`${attempt.paperId}|${attempt.startedAt}`, attempt);
  }

  return sortKeys({
    version: PROGRESS_VERSION,
    updatedAt: later(a.updatedAt, b.updatedAt),
    stream: newer.stream || older.stream,
    subtopics: mergeById(a.subtopics, b.subtopics, 'updatedAt'),
    flashcards: mergeById(a.flashcards, b.flashcards, 'lastReviewed'),
    attempts: [...attempts.values()].sort(byStart),
  });
}

/** Same data → same text, whatever order the keys were added in. */
export function sameProgress(a, b) {
  return JSON.stringify(sortKeys(normalize(a))) === JSON.stringify(sortKeys(normalize(b)));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]));
  }
  return value;
}
