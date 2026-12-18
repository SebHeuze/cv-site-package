// Reads the Markdown digests written by Horizon (src/ai/summarizer.py).
// Plain data in and out, no DOM: the text of a digest comes from the web and
// only ever reaches the page through textContent (app.js).

const FILENAME = /^horizon-(\d{4}-\d{2}-\d{2})-(fr|en)\.md$/;
const HEADING = /^(?:<a id="[^"]*"><\/a>\n)?#{2,3} (?:\[((?:\\.|[^\\\]])+)\]\((\S+)\)|(.+?)) \u2b50\ufe0f (\S+)\/10$/;
const BLOCK = /^\*\*「(.+?)」\*\* ([\s\S]+)$/;
// Horizon escapes the underscore: `google\_news · GeekWire · Sep 23, 14:10`.
const SOURCE = /^[a-z_\\]+ · /;
const DISCUSSION = /^\[.*\]\((\S+)\)$/;
const REFERENCE = /<li>(?:<a href="([^"]*)">)?(.*?)(?:<\/a>)?<\/li>/g;
// What the model writes inside its sentences: code, bold, italic. A star next to
// a letter or a digit on its outer side is an operator (2**3), not a mark.
const INLINE = new RegExp(
  [
    '`([^`\\n]+)`',
    '(?<![\\p{L}\\p{N}*])\\*\\*(?!\\s)((?:`[^`\\n]+`|\\*(?![\\s*])[^*\\n]*\\*|[^*`\\n])+)(?<!\\s)\\*\\*(?![\\p{L}\\p{N}*])',
    '(?<![\\p{L}\\p{N}*])\\*(?![\\s*])((?:`[^`\\n]+`|[^*`\\n])+)(?<!\\s)\\*(?![\\p{L}\\p{N}*])',
  ].join('|'),
  'gu',
);
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };

function decodeEntities(text) {
  return text.replace(/&(?:amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity]);
}

/** Reverses Horizon's Markdown escaping. */
export function plainText(text) {
  return decodeEntities(
    text.replace(/^( {0,3})\\(?=\d+[.)] )/gm, '$1').replace(/\\([\\`*_{}[\]()<>#!|+-])/g, '$1'),
  );
}

/** Splits a text into strings and [tag, parts] pairs, tag being code, strong or em. */
export function inlineParts(text) {
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, code, strong, em] = match;
    if (match.index > end) parts.push(text.slice(end, match.index));
    if (code) parts.push(['code', [code]]);
    else parts.push(strong ? ['strong', inlineParts(strong)] : ['em', inlineParts(em)]);
    end = match.index + whole.length;
  }
  if (end < text.length) parts.push(text.slice(end));
  return parts;
}

/** An http(s) URL, or null: nothing else becomes a link. */
export function safeUrl(text) {
  try {
    const url = new URL(decodeEntities(text));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Available languages per day, newest day first, from the nginx listing. */
export function listDays(files) {
  const days = new Map();
  for (const { name } of files) {
    const match = FILENAME.exec(name);
    if (match) days.set(match[1], [...(days.get(match[1]) ?? []), match[2]]);
  }
  return [...days]
    .map(([date, languages]) => ({ date, languages }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

function parseReferences(html) {
  return [...html.matchAll(REFERENCE)].map(([, url, title]) => ({
    title: decodeEntities(title),
    url: url ? safeUrl(url) : null,
  }));
}

function addParagraph(item, text) {
  if (SOURCE.test(text)) {
    const parts = text.split(' · ');
    const discussion = DISCUSSION.exec(parts.at(-1));
    if (discussion) {
      parts.pop();
      item.discussionUrl = safeUrl(discussion[1]);
    }
    item.source = parts.map(plainText);
  } else if (text.startsWith('**Tags**: ')) {
    item.tags = text
      .slice('**Tags**: '.length)
      .split(', ')
      .map((tag) => plainText(tag.replace(/^`#|`$/g, '')));
  } else if (text.startsWith('<')) {
    item.references.push(...parseReferences(text));
  } else {
    const block = BLOCK.exec(text);
    if (block) {
      item.blocks.push({ title: plainText(block[1]), paragraphs: [plainText(block[2])] });
    } else {
      // Before any block, the summary; after, the rest of the last block.
      (item.blocks.at(-1)?.paragraphs ?? item.summary).push(plainText(text));
    }
  }
}

/** Digest as { analyzed, groups: [{ name, items }] }. */
export function parseDigest(markdown) {
  const analyzed = /^> \D*(\d+)/m.exec(markdown);
  const groups = [];
  let item = null;

  for (const part of markdown.replaceAll('\r\n', '\n').split(/\n{2,}/)) {
    const text = part.trim();
    if (!text || text === '---') continue;
    const heading = HEADING.exec(text);
    if (heading) {
      const [, linked, url, plain, score] = heading;
      item = {
        title: plainText(linked ?? plain),
        url: url ? safeUrl(url) : null,
        score: Number.isFinite(Number(score)) ? Math.round(Number(score)) : null,
        source: [],
        discussionUrl: null,
        summary: [],
        blocks: [],
        references: [],
        tags: [],
      };
      if (!groups.length) groups.push({ name: '', items: [] });
      groups.at(-1).items.push(item);
    } else if (text.startsWith('## ')) {
      // Horizon escapes `#` in stories: only a section starts like this.
      groups.push({ name: plainText(text.slice(3)), items: [] });
    } else if (item) {
      addParagraph(item, text);
    }
  }
  return { analyzed: analyzed ? Number(analyzed[1]) : null, groups };
}
