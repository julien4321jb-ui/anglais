import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { topicOfDay, fluencyStats, groupErrors } from '../app/js/core/coach.js';
const topics = JSON.parse(readFileSync(new URL('../data/challenges.json', import.meta.url))).topics.map(([level, fr, en, ideas]) => ({ level, fr, en, ideas }));

test('Défi du jour : même sujet toute la journée, à ton niveau, et qui change le lendemain', () => {
  assert.ok(topics.length >= 40);
  for (const t of topics) { assert.ok(['A2', 'B1', 'B2'].includes(t.level) && t.fr && t.en && t.ideas.length === 3, t.en); }
  const a = topicOfDay(topics, 'A2', '2026-12-16'), b = topicOfDay(topics, 'A2', '2026-12-16'), c = topicOfDay(topics, 'A2', '2026-12-17');
  assert.equal(a, b); assert.notEqual(a, c); assert.equal(a.level, 'A2');
  assert.ok(topicOfDay(topics, 'B1', '2026-12-16', 3).level <= 'B1');
});

test('Fluidité : mots par minute et hésitations', () => {
  const f = fluencyStats("Um, I think I'm going to, uh, travel to Spain next summer", 10);
  assert.equal(f.fillers, 2); assert.equal(f.words, 12); assert.equal(f.wpm, 72);
});

test('Erreurs regroupées : les plus fréquentes d\'abord', () => {
  const g = groupErrors([
    { d: '2026-12-01', kind: 'vocab', item: 'house' },
    { d: '2026-12-02', kind: 'grammar', item: 'past-simple#3' },
    { d: '2026-12-03', kind: 'grammar', item: 'past-simple#3' },
    { d: '2026-12-04', kind: 'oral', item: 'chat:x', given: 'I go yesterday', expected: 'I went yesterday' },
    { d: '2026-12-05', kind: 'oral', item: 'challenge', given: 'I go yesterday!', expected: 'I went yesterday' }
  ]);
  assert.equal(g.length, 3);
  assert.equal(g[0].n, 2); assert.equal(g[0].kind, 'oral'); assert.equal(g[0].last, '2026-12-05');
});
