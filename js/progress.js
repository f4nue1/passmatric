/**
 * Saved progress for the signed-in student.
 *
 * Every change is saved on this device straight away (so the site is fast and works
 * offline), marked as "not yet uploaded", and sent to the Supabase `progress` table a
 * moment later. If the upload doesn't happen (no internet, the student left the page),
 * it is retried on the next page load. The saved format is in docs/data-format.md.
 */
import { getSession } from './auth.js';
import { getClient } from './supabase.js';
import { emptyProgress, normalize, mergeProgress, sameProgress } from './progress-merge.js';

export const STATUSES = ['not-started', 'studying', 'done'];
/** A flashcard in this box or higher counts as "mastered". Boxes go from 1 to 5. */
export const MASTERED_BOX = 4;

const TABLE = 'progress';
const UPLOAD_DELAY_MS = 1500;

/* ---------- This device's copy ---------- */
function storageKey() {
  const session = getSession();
  return `passmatric.progress.${session ? session.id : 'guest'}`;
}
const unsyncedKey = () => `${storageKey()}.unsynced`;

export function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(storageKey())));
  } catch {
    return emptyProgress();
  }
}

function save(data) {
  localStorage.setItem(storageKey(), JSON.stringify(data));
}

function update(change) {
  const data = load();
  change(data);
  data.updatedAt = new Date().toISOString();
  save(data);
  localStorage.setItem(unsyncedKey(), '1');
  scheduleUpload();
  return data;
}

/* ---------- Syncing with Supabase ---------- */
let uploadTimer = null;

function scheduleUpload() {
  clearTimeout(uploadTimer);
  uploadTimer = setTimeout(() => uploadProgress().catch((err) => console.warn('Progress upload failed; will retry.', err)), UPLOAD_DELAY_MS);
}

/** Sends this device's progress to the database if it has changes not yet uploaded. */
export async function uploadProgress() {
  clearTimeout(uploadTimer);
  const session = getSession();
  if (!session || !localStorage.getItem(unsyncedKey())) return;
  const supabase = await getClient();
  const data = load();
  const { error } = await supabase
    .from(TABLE)
    .upsert({ user_id: session.id, data, updated_at: new Date().toISOString() });
  if (error) throw error;
  // Only clear the flag if nothing changed while uploading.
  if (load().updatedAt === data.updatedAt) localStorage.removeItem(unsyncedKey());
}

/**
 * Downloads the student's progress, merges it with this device's copy and uploads
 * the result if it differs. Never throws: without internet the device copy is used.
 */
export async function syncProgress() {
  const session = getSession();
  if (!session) return;
  try {
    const supabase = await getClient();
    const { data: row, error } = await supabase.from(TABLE).select('data').eq('user_id', session.id).maybeSingle();
    if (error) throw error;
    const local = load();
    const merged = row ? mergeProgress(local, row.data) : local;
    save(merged);
    if (!row || !sameProgress(merged, row.data)) localStorage.setItem(unsyncedKey(), '1');
    await uploadProgress();
  } catch (err) {
    console.warn('Could not sync progress; using the copy saved on this device.', err);
  }
}

/** Removes this device's copy (used on sign-out once everything is uploaded). */
export function clearDeviceProgress() {
  localStorage.removeItem(storageKey());
  localStorage.removeItem(unsyncedKey());
}

export const hasUnsyncedProgress = () => Boolean(localStorage.getItem(unsyncedKey()));

/* ---------- Stream ---------- */
export const getStream = () => load().stream;
export const setStream = (streamId) => update((d) => { d.stream = streamId; });

/* ---------- Subtopics ---------- */
export const getSubtopicStatus = (subtopicId) => load().subtopics[subtopicId]?.status || 'not-started';

export function setSubtopicStatus(subtopicId, status) {
  if (!STATUSES.includes(status)) throw new Error(`Unknown status: ${status}`);
  // "not-started" is saved too (not deleted), so other devices learn about the change.
  update((d) => { d.subtopics[subtopicId] = { status, updatedAt: new Date().toISOString() }; });
}

/** Counts done / studying subtopics in a list of subtopics. */
export function summarizeSubtopics(subtopics) {
  const saved = load().subtopics;
  let done = 0;
  let studying = 0;
  for (const st of subtopics) {
    const status = saved[st.id]?.status;
    if (status === 'done') done += 1;
    else if (status === 'studying') studying += 1;
  }
  return { total: subtopics.length, done, studying };
}

/* ---------- Flashcards (Leitner boxes) ---------- */
export const getCard = (cardId) => load().flashcards[cardId] || { box: 1, lastReviewed: null };

export function reviewCard(cardId, knewIt) {
  update((d) => {
    const box = d.flashcards[cardId]?.box || 1;
    d.flashcards[cardId] = { box: knewIt ? Math.min(5, box + 1) : 1, lastReviewed: new Date().toISOString() };
  });
}

/** How many flashcards the student has mastered, across all subjects or one (by id prefix). */
export function countMastered(subjectId = '') {
  return Object.entries(load().flashcards)
    .filter(([id, c]) => id.startsWith(subjectId) && c.box >= MASTERED_BOX).length;
}

/** How many of these cards are new, being learned, or mastered. */
export function summarizeCards(cards) {
  const saved = load().flashcards;
  let fresh = 0;
  let learning = 0;
  let mastered = 0;
  for (const card of cards) {
    const state = saved[card.id];
    if (!state) fresh += 1;
    else if (state.box >= MASTERED_BOX) mastered += 1;
    else learning += 1;
  }
  return { total: cards.length, fresh, learning, mastered };
}

/* ---------- Exam attempts ---------- */
export function addAttempt(attempt) {
  update((d) => { d.attempts.push(attempt); });
}

/** Attempts, newest first. Filter by { paperId } or { subject }. */
export function getAttempts(filter = {}) {
  return load().attempts
    .filter((a) => (!filter.paperId || a.paperId === filter.paperId) && (!filter.subject || a.subject === filter.subject))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** Correct / total answers per subtopic across every attempt. */
export function subtopicAccuracy() {
  const result = {};
  for (const attempt of load().attempts) {
    for (const [subtopicId, r] of Object.entries(attempt.bySubtopic || {})) {
      const entry = result[subtopicId] || (result[subtopicId] = { correct: 0, total: 0 });
      entry.correct += r.correct;
      entry.total += r.total;
    }
  }
  return result;
}
