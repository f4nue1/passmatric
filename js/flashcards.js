/**
 * Flashcards with spaced repetition (Leitner boxes): cards you miss go back to
 * box 1 and come up first; cards you know move up and come up less often.
 */
import {
  initPage, param, pageUrl, esc, icon, plural, progressBar, percent, emptyState, errorState,
  crumbs, setTitle, renderSubjectPicker,
} from './app.js';
import { getSubject, getTopics, getTopic, getSubtopic, getFlashcards, assetUrl } from './data-loader.js';
import { getCard, reviewCard, summarizeCards, countMastered } from './progress.js';

const SESSION_SIZE = 20;

/*
 * Pages:
 *   flashcards.html                      pick a subject
 *   flashcards.html?subject=physics      pick a topic
 *   flashcards.html?topic=physics-heat   study a topic (can narrow to one subtopic)
 *   flashcards.html?subtopic=…           study one subtopic
 */
async function main() {
  if (!(await initPage({ active: 'flashcards' }))) return;
  const root = document.getElementById('main');

  try {
    if (param('topic') || param('subtopic')) {
      await renderStudy(root);
    } else if (param('subject')) {
      await renderTopicPicker(root, param('subject'));
    } else {
      setTitle('Flashcards');
      await renderSubjectPicker(root, {
        title: 'Flashcards',
        intro: 'Pick a subject. Cards you find hard come back more often until you know them.',
        hrefFor: (s) => pageUrl('pages/flashcards.html', { subject: s.id }),
        metaFor: async (s) => {
          const topics = await getTopics(s.id);
          if (!topics.length) return 'Coming soon';
          const mastered = countMastered(`${s.id}-`);
          return `${plural(topics.length, 'topic')}${mastered ? ` · ${mastered} cards mastered` : ''}`;
        },
      });
    }
  } catch (err) {
    root.innerHTML = errorState(err);
  }
}

async function renderTopicPicker(root, subjectId) {
  const subject = await getSubject(subjectId);
  if (!subject) {
    root.innerHTML = emptyState({ title: 'Subject not found', action: `<a class="btn btn--primary" href="${pageUrl('pages/flashcards.html')}">Choose a subject</a>` });
    return;
  }
  setTitle(`${subject.name} flashcards`);
  const topics = await getTopics(subject.id);
  const decks = await Promise.all(topics.map((t) => getFlashcards(t.subtopics)));
  root.innerHTML = `
    ${crumbs([['Flashcards', pageUrl('pages/flashcards.html')], [subject.name]])}
    <div class="page-head">
      <h1>${esc(subject.name)} flashcards</h1>
      <p>Pick a topic to review.</p>
    </div>
    ${topics.length ? `
      <ul class="row-list">
        ${topics.map((t, i) => {
          const cards = decks[i];
          const body = `
              <span class="row__num">${t.number}</span>
              <div class="row__body"><h3>${esc(t.title)}</h3><p>${cards.length ? `${plural(cards.length, 'card')} · ${summarizeCards(cards).mastered} mastered` : 'Coming soon'}</p></div>`;
          return cards.length
            ? `<li><a class="row" href="${pageUrl('pages/flashcards.html', { topic: t.id })}">${body}
                <div class="row__end"><span class="btn btn--sm btn--secondary">${icon('cards')} Review</span></div></a></li>`
            : `<li><div class="row row--muted">${body}</div></li>`;
        }).join('')}
      </ul>` : emptyState({ title: 'No flashcards yet', text: `Flashcards for ${subject.name} are coming soon.` })}`;
}

async function renderStudy(root) {
  // Work out what is being studied: a whole topic, or one subtopic.
  const only = param('subtopic') ? await getSubtopic(param('subtopic')) : null;
  const topic = await getTopic(only ? only.topicId : param('topic'));
  if (!topic) {
    root.innerHTML = emptyState({ title: 'Not found', action: `<a class="btn btn--primary" href="${pageUrl('pages/flashcards.html')}">Choose a subject</a>` });
    return;
  }
  const subject = await getSubject(topic.subtopics[0]?.subject);
  const allCards = await getFlashcards(topic.subtopics);
  const withCards = topic.subtopics.filter((st) => allCards.some((c) => c.subtopic === st.id));
  const cards = only ? allCards.filter((c) => c.subtopic === only.id) : allCards;
  setTitle(`${only ? only.title : topic.title} flashcards`);

  root.innerHTML = `
    ${crumbs([['Flashcards', pageUrl('pages/flashcards.html')], [subject.name, pageUrl('pages/flashcards.html', { subject: subject.id })], [`Topic ${topic.number}`]])}
    <div class="fc-wrap">
      <div class="page-head">
        <p class="eyebrow">${esc(subject.name)} · Topic ${topic.number}</p>
        <h1>${esc(topic.title)}</h1>
        <p id="fc-summary"></p>
      </div>
      ${withCards.length > 1 ? `
        <div class="fc-toolbar">
          <label class="sr-only" for="subtopic-filter">Subtopic</label>
          <select class="input" id="subtopic-filter">
            <option value="">All subtopics in this topic</option>
            ${withCards.map((st) => `<option value="${esc(st.id)}"${only?.id === st.id ? ' selected' : ''}>${esc(st.title)}</option>`).join('')}
          </select>
        </div>` : ''}
      <div id="fc-stage"></div>
    </div>`;

  root.querySelector('#subtopic-filter')?.addEventListener('change', (e) => {
    location.href = e.target.value
      ? pageUrl('pages/flashcards.html', { subtopic: e.target.value })
      : pageUrl('pages/flashcards.html', { topic: topic.id });
  });

  const stage = root.querySelector('#fc-stage');
  const updateSummary = () => {
    const s = summarizeCards(cards);
    root.querySelector('#fc-summary').textContent = cards.length
      ? `${plural(s.total, 'card')}: ${s.mastered} mastered, ${s.learning} learning, ${s.fresh} new.`
      : '';
  };
  updateSummary();

  if (!cards.length) {
    stage.innerHTML = emptyState({
      title: 'No flashcards yet',
      text: 'Flashcards for this topic are coming soon.',
      action: `<a class="btn btn--secondary" href="${pageUrl('pages/flashcards.html', { subject: subject.id })}">Choose another topic</a>`,
    });
    return;
  }
  startSession(stage, cards, subject, updateSummary);
}

/** Hardest and least recently seen cards first. */
function buildDeck(cards) {
  return cards
    .map((card) => ({ card, state: getCard(card.id), tie: Math.random() }))
    .sort((a, b) => a.state.box - b.state.box
      || (a.state.lastReviewed || '').localeCompare(b.state.lastReviewed || '')
      || a.tie - b.tie)
    .slice(0, SESSION_SIZE)
    .map((entry) => entry.card);
}

function startSession(stage, cards, subject, onReview) {
  const deck = buildDeck(cards);
  let index = 0;
  let flipped = false;
  let knew = 0;

  function renderCard() {
    const card = deck[index];
    flipped = false;
    stage.innerHTML = `
      <div class="fc-meta"><span>Card ${index + 1} of ${deck.length}</span><span>Box ${getCard(card.id).box} of 5</span></div>
      <div class="fc-progress">${progressBar(percent(index, deck.length), 'Session progress')}</div>
      <button type="button" class="flashcard" aria-label="Flip card">
        <div class="flashcard__inner">
          <div class="flashcard__face flashcard__face--front">
            <span class="flashcard__label">Question</span>
            ${card.image ? `<img src="${esc(assetUrl(card.image))}" alt="">` : ''}
            <p class="flashcard__text">${esc(card.front)}</p>
            <span class="flashcard__hint">Tap the card to see the answer</span>
          </div>
          <div class="flashcard__face flashcard__face--back" aria-hidden="true">
            <span class="flashcard__label">Answer</span>
            <p class="flashcard__text">${esc(card.back)}</p>
          </div>
        </div>
      </button>
      <div class="fc-actions fc-actions--single" data-before>
        <button type="button" class="btn btn--primary btn--lg" data-flip>Show answer</button>
      </div>
      <div class="fc-actions" data-after hidden>
        <button type="button" class="btn btn--danger-soft btn--lg" data-answer="no">${icon('x')} Still learning</button>
        <button type="button" class="btn btn--primary btn--lg" data-answer="yes">${icon('check')} I knew it</button>
      </div>
      <p class="fc-keys"><kbd>Space</kbd> flip · <kbd>←</kbd> still learning · <kbd>→</kbd> knew it</p>`;

    stage.querySelector('.flashcard').addEventListener('click', flip);
    stage.querySelector('[data-flip]').addEventListener('click', flip);
    stage.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => answer(b.dataset.answer === 'yes')));
  }

  function flip() {
    flipped = !flipped;
    const card = stage.querySelector('.flashcard');
    card.classList.toggle('is-flipped', flipped);
    card.querySelector('.flashcard__face--front').setAttribute('aria-hidden', String(flipped));
    card.querySelector('.flashcard__face--back').setAttribute('aria-hidden', String(!flipped));
    if (flipped) {
      stage.querySelector('[data-before]').hidden = true;
      stage.querySelector('[data-after]').hidden = false;
    }
  }

  function answer(knewIt) {
    reviewCard(deck[index].id, knewIt);
    if (knewIt) knew += 1;
    onReview();
    index += 1;
    if (index < deck.length) renderCard();
    else renderDone();
  }

  function renderDone() {
    document.removeEventListener('keydown', onKey);
    const learning = deck.length - knew;
    stage.innerHTML = `
      <div class="card fc-done">
        <div class="fc-done__emoji" aria-hidden="true">${knew === deck.length ? '🎉' : '💪'}</div>
        <h2>Session complete</h2>
        <p class="muted">${knew === deck.length ? 'You knew every card. Excellent work!' : 'The cards you missed will come back first next time.'}</p>
        <div class="stats">
          <div class="card stat"><div class="stat__value">${knew}</div><div class="stat__label">Knew it</div></div>
          <div class="card stat"><div class="stat__value">${learning}</div><div class="stat__label">Still learning</div></div>
        </div>
        <div class="btn-row" style="justify-content:center">
          <button type="button" class="btn btn--primary" data-again>${icon('refresh')} Review again</button>
          <a class="btn btn--secondary" href="${pageUrl('pages/subject.html', { id: subject.id })}">Back to ${esc(subject.name)}</a>
        </div>
      </div>`;
    stage.querySelector('[data-again]').addEventListener('click', () => startSession(stage, cards, subject, onReview));
  }

  function onKey(e) {
    if (e.target.closest?.('select, input, textarea') || !stage.querySelector('.flashcard')) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target.closest?.('button')) return; // the focused button handles it
      e.preventDefault();
      flip();
    } else if (flipped && e.key === 'ArrowLeft') answer(false);
    else if (flipped && e.key === 'ArrowRight') answer(true);
  }

  document.addEventListener('keydown', onKey);
  renderCard();
}

main();
