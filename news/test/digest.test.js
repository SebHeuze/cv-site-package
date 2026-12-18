import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { inlineParts, listDays, parseDigest, plainText, safeUrl } from '../public/digest.js';

// Rendered by Horizon's DailySummarizer, not written by hand.
const digest = parseDigest(readFileSync(new URL('digest.md', import.meta.url), 'utf8'));

test('reads sections, stories and counts', () => {
  assert.equal(digest.analyzed, 99);
  assert.deepEqual(
    digest.groups.map(({ name, items }) => [name, items.length]),
    [
      ['Actualité tech', 1],
      ['Homelab & auto-hébergement', 1],
    ],
  );
});

test('reads every part of a story', () => {
  assert.deepEqual(digest.groups[0].items[0], {
    title: 'Sortie de `foo_bar` [v2] <beta>',
    url: 'https://example.com/story_%281%29?a=1&b=2',
    score: 8,
    source: ['rss', 'Example', 'Sep 1, 08:00'],
    discussionUrl: 'https://talk.example/1',
    summary: ["Une ligne & l'autre.", '1. Premier point\n- tiret, a*b'],
    blocks: [{ title: 'Contexte', paragraphs: ["Un [lien] & l'autre."] }],
    references: [{ title: 'Réf', url: 'https://ref.example/x' }],
    tags: ['c#', 'IA'],
  });
});

test('keeps line breaks and backslashes', () => {
  const [item] = digest.groups[1].items;
  assert.equal(item.title, 'Un NAS \\ deux disques');
  assert.deepEqual(item.summary, ['Une phrase.\nSuite.']);
});

test('reads a source whose name Horizon escapes', () => {
  const { groups } = parseDigest(
    '## Tech\n\n### [A](https://a.example/) ⭐️ 8/10\n\nText.\n\ngoogle\\_news · GeekWire · Sep 23, 14:10\n\n',
  );
  assert.deepEqual(groups[0].items[0].source, ['google_news', 'GeekWire', 'Sep 23, 14:10']);
  assert.deepEqual(groups[0].items[0].summary, ['Text.']);
});

test('reads decimal scores and second-level headings of older digests', () => {
  const old = parseDigest(
    '# Horizon Daily - 2026-08-12\n\n> From 10 items, 1 important content pieces were selected\n\n---\n\n' +
      '1. [A](#item-1) ⭐️ 7.5/10\n\n---\n\n<a id="item-1"></a>\n## [A](https://a.example/) ⭐️ 7.5/10\n\nText.\n\nrss · B · Aug 12, 06:00\n\n---\n\n',
  );
  assert.equal(old.groups.length, 1);
  assert.equal(old.groups[0].items[0].score, 8);
  assert.deepEqual(old.groups[0].items[0].summary, ['Text.']);
});

test('reads an empty digest', () => {
  const empty = parseDigest('# Horizon Daily - 2026-08-12\n\n> Analyzed 12 items, but none met the importance threshold.\n\nNo significant developments today.');
  assert.deepEqual(empty, { analyzed: 12, groups: [] });
});

test('only http links survive', () => {
  assert.equal(safeUrl('https://a.example/?x=1&amp;y=2'), 'https://a.example/?x=1&y=2');
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('/relative'), null);
});

test('entities are decoded once', () => {
  assert.equal(plainText('&amp;lt; &\\#x27;'), "&lt; '");
});

test('reads bold, italic and code inside a sentence', () => {
  assert.deepEqual(inlineParts('Un **contournement** de `authNotes`, *encore*.'), [
    'Un ',
    ['strong', ['contournement']],
    ' de ',
    ['code', ['authNotes']],
    ', ',
    ['em', ['encore']],
    '.',
  ]);
  assert.deepEqual(inlineParts('**le `sync` de *Neuron***'), [
    ['strong', ['le ', ['code', ['sync']], ' de ', ['em', ['Neuron']]]],
  ]);
  assert.deepEqual(inlineParts('`**kwargs`'), [['code', ['**kwargs']]]);
});

test('leaves operators, bullets and unmatched marks alone', () => {
  for (const text of ['2**3 et 2**4', 'a*b et c*d', 'a ** b ** c', '* un\n* deux', 'un **gras non fermé', 'un ` seul']) {
    assert.deepEqual(inlineParts(text), [text]);
  }
});

test('lists days newest first with their languages', () => {
  const files = ['horizon-2026-08-12-en.md', 'horizon-2026-08-14-en.md', 'horizon-2026-08-14-fr.md', 'horizon-2026-08-15-zh.md', 'notes.md'];
  assert.deepEqual(listDays(files.map((name) => ({ name }))), [
    { date: '2026-08-14', languages: ['en', 'fr'] },
    { date: '2026-08-12', languages: ['en'] },
  ]);
});
