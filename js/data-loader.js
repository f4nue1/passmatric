/**
 * Reads the study content in /data. Every page gets its content through here,
 * so the file layout (see docs/data-format.md) is known in this one place.
 *
 *   data/subjects/<subject>/grade-N.json            the textbook: units and sections
 *   data/subjects/<subject>/topics.json             subject → topics → subtopics (learning order)
 *   data/subjects/<subject>/subtopics/<id>.json     notes, flashcards and questions of one subtopic
 *   data/papers/<subject>/index.json + <paper>.json  past and mock exam papers
 */

const DATA_ROOT = new URL('../data/', import.meta.url);
const SITE_ROOT = new URL('../', import.meta.url);
const cache = new Map();

class NotFound extends Error {}

function getJSON(path) {
  if (!cache.has(path)) {
    const request = fetch(new URL(path, DATA_ROOT))
      .then((response) => {
        if (response.status === 404) throw new NotFound(`data/${path} not found`);
        if (!response.ok) throw new Error(`Could not load data/${path} (${response.status})`);
        return response.json().catch((err) => {
          throw new Error(`data/${path} is not valid JSON: ${err.message}`);
        });
      });
    request.catch(() => cache.delete(path));
    cache.set(path, request);
  }
  return cache.get(path);
}

/** For files that may not exist yet: a missing file quietly gives the fallback; other problems are logged. */
async function getOptional(path, fallback) {
  try {
    return await getJSON(path);
  } catch (err) {
    if (!(err instanceof NotFound)) console.error(err);
    return fallback;
  }
}

/** Turns a path from the data files (e.g. "assets/images/x.png") into a working URL. */
export function assetUrl(path) {
  return new URL(path, SITE_ROOT).href;
}

/* ---------- Streams & subjects ---------- */
export async function getStreams() {
  return (await getJSON('streams.json')).streams;
}

export async function getStreamInfo(streamId) {
  return (await getStreams()).find((s) => s.id === streamId) || null;
}

export async function getSubjects() {
  return (await getJSON('subjects.json')).subjects;
}

export async function getSubject(subjectId) {
  return (await getSubjects()).find((s) => s.id === subjectId) || null;
}

/** The subjects of one stream, in the order streams.json lists them. */
export async function getSubjectsForStream(streamId) {
  const [stream, subjects] = await Promise.all([getStreamInfo(streamId), getSubjects()]);
  if (!stream) return [];
  return stream.subjects.map((id) => subjects.find((s) => s.id === id)).filter(Boolean);
}

/** IDs of subjects that every stream takes (English, Aptitude, …). */
export async function getCommonSubjectIds() {
  const streams = await getStreams();
  if (!streams.length) return [];
  return streams.reduce((common, s) => common.filter((id) => s.subjects.includes(id)), streams[0].subjects);
}

/** Which subject an id like "physics-friction" belongs to (longest matching subject id). */
export async function subjectOfId(id) {
  const subjects = await getSubjects();
  return subjects
    .filter((s) => String(id || '').startsWith(`${s.id}-`))
    .sort((a, b) => b.id.length - a.id.length)[0] || null;
}

/* ---------- Textbooks ---------- */
/** Units (with sections) of one grade's textbook. */
export async function getBook(subjectId, grade) {
  const book = await getOptional(`subjects/${subjectId}/grade-${grade}.json`, null);
  return book?.units || [];
}

/* ---------- Topics & subtopics ---------- */
/**
 * The subject's topics in learning order, each with its subtopics. Every subtopic gets
 * extra fields to make pages simpler: subject, topicId, topicTitle, topicNumber, index.
 */
export async function getTopics(subjectId) {
  const outline = await getOptional(`subjects/${subjectId}/topics.json`, { topics: [] });
  let index = 0;
  return (outline.topics || []).map((topic, t) => ({
    ...topic,
    number: t + 1,
    subtopics: (topic.subtopics || []).map((st) => ({
      ...st,
      subject: subjectId,
      topicId: topic.id,
      topicTitle: topic.title,
      topicNumber: t + 1,
      index: index++,
    })),
  }));
}

/** All subtopics of a subject, in learning order. */
export async function getSubtopics(subjectId) {
  return (await getTopics(subjectId)).flatMap((t) => t.subtopics);
}

export async function getTopic(topicId) {
  const subject = await subjectOfId(topicId);
  if (!subject) return null;
  return (await getTopics(subject.id)).find((t) => t.id === topicId) || null;
}

/** One subtopic from the outline (without its notes), or null. */
export async function getSubtopic(subtopicId) {
  const subject = await subjectOfId(subtopicId);
  if (!subject) return null;
  return (await getSubtopics(subject.id)).find((s) => s.id === subtopicId) || null;
}

/**
 * Which subtopics of a subject have content (made by tools/check-content.py), or null
 * if there is no index yet. Lets pages skip downloading files that don't exist.
 */
async function getContentIndex(subjectId) {
  const index = await getOptional(`subjects/${subjectId}/subtopics/index.json`, null);
  return index?.subtopics || null;
}

/** Notes, flashcards and questions of a subtopic. No content yet → empty lists. */
export async function getSubtopicContent(subtopic) {
  const index = await getContentIndex(subtopic.subject);
  const content = index && !index[subtopic.id]
    ? {}
    : await getOptional(`subjects/${subtopic.subject}/subtopics/${subtopic.id}.json`, {});
  return {
    summary: content.summary || '',
    keyPoints: content.keyPoints || [],
    notes: content.notes || [],
    formulas: content.formulas || [],
    examples: content.examples || [],
    flashcards: (content.flashcards || []).map((c) => ({ ...c, subtopic: subtopic.id })),
    questions: (content.questions || []).map((q) => ({ ...q, subtopic: subtopic.id })),
  };
}

/** Flashcards of several subtopics, each card tagged with its subtopic. */
export async function getFlashcards(subtopics) {
  const contents = await Promise.all(subtopics.map(getSubtopicContent));
  return contents.flatMap((c) => c.flashcards);
}

/**
 * Practice questions for some subtopics: their own questions plus any past-paper
 * questions tagged with one of them.
 */
export async function getQuestions(subtopics) {
  if (!subtopics.length) return [];
  const ids = new Set(subtopics.map((s) => s.id));
  const subjectId = subtopics[0].subject;
  const [contents, papers] = await Promise.all([
    Promise.all(subtopics.map(getSubtopicContent)),
    getPaperList(subjectId).then((list) => Promise.all(list.map((e) => getOptional(`papers/${subjectId}/${e.file}`, null)))),
  ]);
  const fromPapers = papers.filter(Boolean).flatMap((paper) => (paper.questions || [])
    .filter((q) => ids.has(q.subtopic))
    .map((q) => ({ ...q, id: `${paper.id}-${q.id}`, source: paper.title })));
  return [...contents.flatMap((c) => c.questions), ...fromPapers];
}

/* ---------- Practice papers ---------- */
export async function getPaperList(subjectId) {
  return (await getOptional(`papers/${subjectId}/index.json`, { papers: [] })).papers || [];
}

export async function getPaper(subjectId, paperId) {
  const entry = (await getPaperList(subjectId)).find((p) => p.id === paperId);
  if (!entry) return null;
  return getJSON(`papers/${subjectId}/${entry.file}`);
}

/* ---------- Labels ---------- */
/** "Grade 9 · Unit 3 (3.1–3.3)" for each textbook source of a subtopic. */
export function sourceLabels(subtopic) {
  return (subtopic.sources || []).map((src) => {
    const secs = src.sections || [];
    const parts = secs.map((n) => String(n).split('.'));
    const prefix = (p) => p.slice(0, -1).join('.');
    const consecutive = parts.every((p, i) => i === 0
      || (prefix(p) === prefix(parts[i - 1]) && Number(p.at(-1)) === Number(parts[i - 1].at(-1)) + 1));
    const range = secs.length > 2 && consecutive ? `${secs[0]}–${secs[secs.length - 1]}` : secs.join(', ');
    return `Grade ${src.grade} · ${unitLabel(src.unit)}${range ? ` (${range})` : ''}`;
  });
}

/** "Unit 3"; a book's unnumbered opening unit is stored as unit 0. */
export const unitLabel = (number) => (Number(number) === 0 ? 'Opening unit' : `Unit ${number}`);

/** Grades a subtopic draws on, e.g. [9, 10]. */
export const subtopicGrades = (subtopic) => [...new Set((subtopic.sources || []).map((s) => s.grade))].sort((a, b) => a - b);
