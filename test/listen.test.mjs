import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFeed, seconds } from '../scripts/podcasts.mjs';
import { clean } from '../app/js/core/match.js';
const data = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));

test('30 dialogues et 18 écoutes bien formés, reliés aux unités', () => {
  const D = data('dialogues.json').items, L = data('listening.json').items, units = data('course.json').units;
  assert.equal(D.length, 30); assert.equal(L.length, 18);
  const ids = new Set([...D, ...L].map(x => x.id)); assert.equal(ids.size, 48);
  for (const u of units) { assert.ok(D.some(d => d.id === u.dialogue), u.id); assert.ok(L.some(l => l.id === u.listening), u.id); }
  for (const d of [...D, ...L]) {
    assert.ok(d.lines.length >= 5, d.id);
    for (const [s, en, fr] of d.lines) { assert.ok(d.who[s], `${d.id} : personnage ${s}`); assert.ok(en && fr, d.id); }
    assert.ok(d.q.length >= 3, d.id);
    for (const q of d.q) { assert.ok(q.o.length >= 3, d.id); assert.equal(new Set(q.o.map(clean)).size, q.o.length, `${d.id} : options en double`); }
  }
});

test('Flux RSS : épisodes, durée, épisodes masqués ignorés', () => {
  const xml = `<rss><channel><title>X</title>
    <item><title><![CDATA[Ep &amp; 2]]></title><guid>g2</guid><pubDate>Tue, 15 Dec 2026 06:00:00 -0800</pubDate><itunes:duration>17:43</itunes:duration><enclosure url="https://a.b/2.mp3?x=1&amp;y=2" type="audio/mpeg"/><description>&lt;p&gt;Hello&lt;/p&gt;</description></item>
    <item><title>Ep 1</title><guid>g1</guid><pubDate>Mon, 14 Dec 2026 06:00:00 -0800</pubDate><itunes:duration>600</itunes:duration><enclosure url="https://a.b/1.mp3" /></item>
    <item><title>Old</title><itunes:block>Yes</itunes:block><enclosure url="https://a.b/0.mp3" /></item>
    <item><title>No audio</title></item></channel></rss>`;
  const eps = parseFeed(xml);
  assert.equal(eps.length, 2);
  assert.equal(eps[0].title, 'Ep & 2'); assert.equal(eps[0].audio, 'https://a.b/2.mp3?x=1&y=2'); assert.equal(eps[0].dur, 1063); assert.equal(eps[0].desc, 'Hello');
  assert.equal(eps[0].date, '2026-12-15');
  assert.equal(seconds('1:02:03'), 3723);
});

test('Liste des podcasts publiée : seulement des métadonnées (pas de transcription)', () => {
  const P = data('podcasts.json').feeds;
  assert.ok(P.length >= 3);
  for (const f of P) for (const e of f.episodes) {
    assert.match(e.audio, /^https:\/\//);
    assert.deepEqual(Object.keys(e).sort(), ['audio', 'date', 'desc', 'dur', 'id', 'title']);
  }
});
