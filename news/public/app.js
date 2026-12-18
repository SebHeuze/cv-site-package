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
    read: "Lire l'article",
    unfold: 'Tout déplier',
    fold: 'Tout replier',
    // Horizon leaves this section name in English.
    groups: { 'Technology Blog': 'Blogs techniques' },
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
    read: 'Read the article',
    unfold: 'Unfold all',
    fold: 'Fold all',
    groups: {},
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
const heading = element('date');
const intro = element('intro');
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

// Names of the sources whose second part is an author, not a publication.
const PLATFORMS = { hackernews: 'Hacker News', github: 'GitHub' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "rss · Lobsters · Aug 16, 20:52" as "Lobsters · 16 août, 20:52". */
function sourceLabel(source) {
  if (source.length < 3) return source.join(' · ');
  const name = PLATFORMS[source[0]] ?? source[1];
  const [, month, day, time] = /^([A-Z][a-z]{2}) (\d{1,2}), (\d\d:\d\d)$/.exec(source.at(-1)) ?? [];
  const index = MONTHS.indexOf(month);
  if (index < 0) return `${name} · ${source.at(-1)}`;
  // The digest gives no year; it does not show, only 29 February needs the right one.
  const date = [state.date.slice(0, 4), String(index + 1).padStart(2, '0'), day.padStart(2, '0')].join('-');
  return `${name} · ${formatDate(date, { day: 'numeric', month: 'short' })}, ${time}`;
}

const tier = (score) => (score >= 9 ? 'high' : score === 8 ? 'good' : score === 7 ? 'mid' : 'low');

/** One title of the list; its story unfolds right below. */
function renderItem(item, texts) {
  return node(
    'li',
    {},
    node(
      'details',
      {},
      node(
        'summary',
        {},
        node(
          'span',
          { class: 'title' },
          formatted(item.title),
          item.score != null && [
            // No-break space: the score never starts a line on its own.
            '\u00a0',
            node('span', { class: 'score', 'data-tier': tier(item.score), title: `${texts.score} ${item.score}/10` }, item.score),
          ],
        ),
      ),
      node(
        'div',
        { class: 'story' },
        node(
          'p',
          { class: 'source' },
          sourceLabel(item.source),
          item.discussionUrl && [item.source.length ? ' · ' : '', link(item.discussionUrl, texts.discussion)],
        ),
        paragraphs(item.summary),
        item.blocks.map((block) => [node('h3', {}, formatted(block.title)), ...paragraphs(block.paragraphs)]).flat(),
        item.references.length
          ? [
              node('h3', {}, texts.references),
              node('ul', {}, item.references.map(({ url, title }) => node('li', {}, link(url, title)))),
            ]
          : null,
        item.tags.length
          ? node('ul', { class: 'tags' }, item.tags.map((tag) => node('li', {}, `#${tag}`)))
          : null,
        item.url ? node('p', {}, node('a', { class: 'read', href: item.url, target: '_blank', rel: 'noopener noreferrer' }, texts.read)) : null,
      ),
    ),
  );
}

const stories = () => [...content.querySelectorAll('details')];
const allOpen = () => stories().every((story) => story.open);

/** Unfolds every story, or folds them all once they are all open. */
function toggleAll(texts) {
  const button = node('button', { type: 'button', class: 'toggle-all' }, texts.unfold);
  button.addEventListener('click', () => {
    const open = !allOpen();
    for (const story of stories()) story.open = open;
  });
  return button;
}

function renderDigest(digest, language) {
  const texts = TEXTS[state.language];
  const groups = digest.groups.filter((group) => group.items.length);
  const selected = groups.reduce((total, group) => total + group.items.length, 0);
  const result = [];
  if (language !== state.language) result.push(node('p', { class: 'notice' }, texts.fallback));
  if (!selected) return [...result, node('p', { class: 'notice' }, texts.quiet)];

  if (digest.analyzed) intro.textContent = texts.intro(selected, digest.analyzed);
  result.push(toggleAll(texts));
  for (const group of groups) {
    result.push(
      node(
        'section',
        { lang: language },
        group.name ? node('h2', {}, texts.groups[group.name] ?? group.name) : null,
        node('ol', {}, group.items.map((item) => renderItem(item, texts))),
      ),
    );
  }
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

  heading.textContent = state.date ? longDate(state.date) : texts.title;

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
    intro.textContent = '';
    content.replaceChildren(node('p', { class: 'notice' }, TEXTS[state.language].none));
    return;
  }
  const language = day.languages.includes(state.language) ? state.language : day.languages[0];
  let children;
  try {
    const digest = await loadDigest(day.date, language);
    if (current !== request) return;
    intro.textContent = '';
    children = renderDigest(digest, language);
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
  // `toggle` does not bubble: caught on its way down to the story.
  content.addEventListener(
    'toggle',
    () => {
      const texts = TEXTS[state.language];
      const button = content.querySelector('.toggle-all');
      if (button) button.textContent = allOpen() ? texts.fold : texts.unfold;
    },
    true,
  );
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
