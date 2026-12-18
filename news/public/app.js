import { inlineParts, listDays, parseDigest } from './digest.js';

const LANGUAGES = ['fr', 'en'];
const STORAGE_KEY = 'news-language';
const TEXTS = {
  fr: {
    title: 'News',
    older: 'Jour précédent',
    newer: 'Jour suivant',
    day: 'Choisir un jour',
    language: 'Langue',
    intro: (selected, analyzed) => `${selected} articles retenus sur ${analyzed} analysés`,
    more: 'En savoir plus',
    references: 'Références',
    discussion: 'Discussion',
    score: 'Note',
    quiet: "Rien d'important ce jour-là.",
    none: 'Aucune édition pour le moment.',
    failed: 'Impossible de charger les news. Réessayez dans quelques minutes.',
    fallback: "Cette édition n'est pas encore traduite en français : la voici en anglais.",
  },
  en: {
    title: 'News',
    older: 'Previous day',
    newer: 'Next day',
    day: 'Pick a day',
    language: 'Language',
    intro: (selected, analyzed) => `${selected} stories selected out of ${analyzed}`,
    more: 'Read more',
    references: 'References',
    discussion: 'Discussion',
    score: 'Score',
    quiet: 'Nothing important that day.',
    none: 'No edition yet.',
    failed: 'The news could not be loaded. Try again in a few minutes.',
    fallback: 'This edition has not been translated into English yet: here it is in French.',
  },
};

const element = (id) => document.getElementById(id);
const content = element('content');
const select = element('day');
const digests = new Map();
let days = [];
let state = { date: null, language: 'fr' };
let request = 0;

/** DOM node from attributes and children; strings become text nodes. */
function node(tag, attributes = {}, ...children) {
  const result = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value != null) result.setAttribute(name, value);
  }
  result.append(...children.flat().filter((child) => child != null && child !== false && child !== ''));
  return result;
}

function link(url, ...children) {
  return url
    ? node('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...children)
    : node('span', {}, ...children);
}

const inline = (parts) =>
  parts.map((part) => (typeof part === 'string' ? part : node(part[0], {}, inline(part[1]))));
const formatted = (text) => inline(inlineParts(text));
const paragraphs = (texts) => texts.map((text) => node('p', {}, formatted(text)));

function renderItem(item, texts) {
  const source = item.source.join(' · ');
  const hasMore = item.blocks.length || item.references.length;
  return node(
    'article',
    {},
    node(
      'h3',
      {},
      link(item.url, formatted(item.title)),
      item.score != null &&
        node('span', { class: 'score', title: `${texts.score} ${item.score}/10` }, `${item.score}/10`),
    ),
    node(
      'p',
      { class: 'source' },
      source,
      item.discussionUrl && [' · ', link(item.discussionUrl, texts.discussion)],
    ),
    paragraphs(item.summary),
    hasMore
      ? node(
          'details',
          {},
          node('summary', {}, texts.more),
          item.blocks.map((block) => [node('h4', {}, formatted(block.title)), ...paragraphs(block.paragraphs)]).flat(),
          item.references.length
            ? [
                node('h4', {}, texts.references),
                node('ul', {}, item.references.map(({ url, title }) => node('li', {}, link(url, title)))),
              ]
            : null,
        )
      : null,
    item.tags.length
      ? node('ul', { class: 'tags' }, item.tags.map((tag) => node('li', {}, `#${tag}`)))
      : null,
  );
}

function renderDigest(digest, language) {
  const texts = TEXTS[state.language];
  const selected = digest.groups.reduce((total, group) => total + group.items.length, 0);
  const result = [node('h1', {}, longDate(state.date))];
  if (language !== state.language) result.push(node('p', { class: 'notice' }, texts.fallback));
  if (!selected) return [...result, node('p', { class: 'notice' }, texts.quiet)];

  if (digest.analyzed) result.push(node('p', { class: 'intro' }, texts.intro(selected, digest.analyzed)));
  const named = digest.groups.filter((group) => group.items.length);
  if (named.length > 1) {
    result.push(
      node(
        'nav',
        { class: 'groups' },
        named.map((group, index) => node('a', { href: `#group-${index}` }, `${group.name} (${group.items.length})`)),
      ),
    );
  }
  named.forEach((group, index) => {
    result.push(
      node(
        'section',
        { id: `group-${index}`, lang: language },
        group.name ? node('h2', {}, group.name) : null,
        group.items.map((item) => renderItem(item, texts)),
      ),
    );
  });
  return result;
}

// Noon UTC: the same calendar day in every time zone shown.
const formatDate = (date, options) =>
  new Intl.DateTimeFormat(state.language, { timeZone: 'UTC', ...options }).format(new Date(`${date}T12:00:00Z`));
const capitalized = (text) => text.charAt(0).toLocaleUpperCase(state.language) + text.slice(1);
const longDate = (date) =>
  capitalized(formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

function renderToolbar() {
  const texts = TEXTS[state.language];
  document.documentElement.lang = state.language;
  document.title = state.date ? `${texts.title} — ${longDate(state.date)}` : texts.title;

  const months = new Map();
  for (const { date } of days) {
    const month = capitalized(formatDate(date, { month: 'long', year: 'numeric' }));
    const option = node('option', { value: date }, formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' }));
    months.set(month, [...(months.get(month) ?? []), option]);
  }
  select.replaceChildren(...[...months].map(([label, options]) => node('optgroup', { label }, options)));
  select.value = state.date ?? '';
  select.disabled = !days.length;
  select.setAttribute('aria-label', texts.day);

  const index = days.findIndex((day) => day.date === state.date);
  for (const [id, target] of [['older', days[index + 1]], ['newer', days[index - 1]]]) {
    const button = element(id);
    button.disabled = index < 0 || !target;
    button.title = texts[id];
    button.setAttribute('aria-label', texts[id]);
    button.onclick = () => navigate({ date: target.date });
  }
  for (const button of document.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === state.language));
  }
  document.querySelector('.languages').setAttribute('aria-label', texts.language);
}

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

function loadDigest(date, language) {
  const name = `horizon-${date}-${language}.md`;
  if (!digests.has(name)) {
    const digest = fetchOk(`/digests/${name}`)
      .then((response) => response.text())
      .then(parseDigest);
    // A failure is not kept, so that the next visit tries again.
    digest.catch(() => digests.delete(name));
    digests.set(name, digest);
  }
  return digests.get(name);
}

async function render() {
  renderToolbar();
  const current = ++request;
  const day = days.find(({ date }) => date === state.date);
  if (!day) {
    content.replaceChildren(node('p', { class: 'notice' }, TEXTS[state.language].none));
    return;
  }
  const language = day.languages.includes(state.language) ? state.language : day.languages[0];
  let children;
  try {
    children = renderDigest(await loadDigest(day.date, language), language);
  } catch (error) {
    console.error(error);
    children = [node('p', { class: 'notice' }, TEXTS[state.language].failed)];
  }
  // A slower, older request must not overwrite the day now displayed.
  if (current === request) content.replaceChildren(...children);
}

function storedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage is blocked in some embedded contexts.
    return null;
  }
}

function readLocation() {
  const parameters = new URLSearchParams(location.search);
  const browser = navigator.language.startsWith('fr') ? 'fr' : 'en';
  const language = [parameters.get('lang'), storedLanguage(), browser].find((lang) => LANGUAGES.includes(lang));
  const requested = parameters.get('date');
  const date = days.some((day) => day.date === requested) ? requested : (days[0]?.date ?? null);
  state = { date, language };
}

function navigate(change) {
  const dayChanged = change.date && change.date !== state.date;
  state = { ...state, ...change };
  if (change.language) {
    try {
      localStorage.setItem(STORAGE_KEY, change.language);
    } catch {
      // Kept for this page only.
    }
  }
  const parameters = new URLSearchParams({ lang: state.language });
  if (state.date) parameters.set('date', state.date);
  history.pushState(null, '', `?${parameters}`);
  if (dayChanged) scrollTo(0, 0);
  render();
}

async function start() {
  // Inside the cv.sebastien.sh window, the title bar already says it all.
  document.documentElement.classList.toggle('embedded', self !== top);
  readLocation();
  select.addEventListener('change', () => navigate({ date: select.value }));
  for (const button of document.querySelectorAll('[data-lang]')) {
    button.addEventListener('click', () => navigate({ language: button.dataset.lang }));
  }
  addEventListener('popstate', () => {
    readLocation();
    render();
  });
  try {
    days = listDays(await (await fetchOk('/digests/')).json());
  } catch (error) {
    console.error(error);
    renderToolbar();
    content.replaceChildren(node('p', { class: 'notice' }, TEXTS[state.language].failed));
    return;
  }
  readLocation();
  await render();
}

start();
