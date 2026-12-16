import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const { validWord, validPhrase, validEx, validDialogue, generate, stamp, unseen } = await import('../app/js/core/gen.js');
const { build } = await import('../app/js/core/content.js');
const { newWords } = await import('../app/js/core/progress.js');
const cfg = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
const rd = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const files = {};
for (const f of rd('index.json').files) files[f.f] = rd(f.f);
const blankS = () => ({ srs: {}, lessons: {}, seen: {}, errors: [], units: {}, newDay: { d: '', n: 0 }, days: [] });

test('Validation : éléments générés mal formés ou en double refusés', () => {
  const known = new Set(['house']);
  assert.ok(validWord({ en: 'come in handy', fr: 'être bien utile', ex: 'It might come in handy.', exFr: 'Ça pourrait servir.' }, known));
  assert.ok(!validWord({ en: 'house', fr: 'maison', ex: 'A house.', exFr: 'Une maison.' }, known));
  assert.ok(!validWord({ en: 'cat', fr: 'chat', ex: 'I like dogs.', exFr: "J'aime les chiens." }, known));
  assert.ok(validPhrase({ fr: ['Il pleut.'], en: ["It's raining."] }, new Set()));
  assert.ok(validEx({ t: 'mcq', q: 'She ___ here.', o: ['live', 'lives', 'living'], a: 1 }));
  assert.ok(!validEx({ t: 'mcq', q: 'She ___ here.', o: ['lives', 'lives', 'live'], a: 0 }));
  assert.ok(!validEx({ t: 'mcq', q: 'She ___ here.', o: ['a', 'b', 'c'], a: 5 }));
  assert.ok(validEx({ t: 'gap', q: 'He ___ (go) yesterday.', a: ['went'] }));
  assert.ok(!validEx({ t: 'tr', q: 'He went.', i: 'Négatif', a: ['He went.'] }));
  assert.ok(validEx({ t: 'order', fr: 'Où vis-tu ?', a: ['Where do you live?'] }));
  const d = rd('dialogues.json').items[0];
  assert.ok(validDialogue(d));
  assert.ok(!validDialogue({ ...d, lines: d.lines.map(l => ['Z', l[1], l[2]]) }));
});

test('Génération : relecture croisée par une autre famille d\'IA, refus écartés', async () => {
  const C = build(files);
  const calls = [];
  const fake = async (url, o) => {
    const b = JSON.parse(o.body); calls.push(b.model);
    const content = b.messages[0].content.startsWith('You are a strict reviewer')
      ? { verdicts: [{ i: 0, ok: true }, { i: 1, ok: false, why: 'unnatural' }] }
      : { items: [{ en: 'come in handy', fr: 'être bien utile', ex: 'This knife will come in handy on the trip.', exFr: "J'ai hâte de faire le voyage." },
        { en: 'hit the sack', fr: 'se décider', ex: 'Time to hit the sack!', exFr: 'Décide-toi !' },
        { en: 'come in handy', fr: 'doublon', ex: 'It will come in handy.', exFr: 'x' }, { en: '', fr: 'vide' }] };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }) };
  };
  const ctx = { C, S: blankS(), level: 'B1', unit: C.units[9], lesson: C.lessons.get('past-perfect'), titles: [] };
  const r = await generate('words', ctx, cfg.ai, { fetchImpl: fake, keys: { geminiKey: 'g', groqKey: 'q' } });
  assert.equal(r.items.length, 1); assert.equal(r.rejected, 1);
  const gemini = cfg.ai.chat[0].model;
  assert.equal(calls[0], gemini); assert.notEqual(calls[1], gemini);
  const words = stamp('words', r.items, ctx, '2026-12-16');
  const C2 = build(files, [], { words });
  assert.ok(C2.words.has('come-in-handy'));
  const S = blankS(); for (const w of C2.words.values()) if (w.theme !== 'gen-B1') S.srs['w:' + w.id] = { due: '2099-01-01', n: 1 };
  assert.deepEqual(newWords(C2.units, C2.themes, S, { limit: 5, day: '2026-12-16' }).map(w => w.id), ['come-in-handy']);
});

test('Exercices générés ajoutés à la leçon sans modifier la leçon', () => {
  const ex = { t: 'gap', q: 'They ___ (leave) when we arrived.', a: ['had left'], id: 'g-x-0', lesson: 'past-perfect' };
  const C = build(files, [], { ex: [ex] });
  const L0 = build(files).lessons.get('past-perfect');
  assert.equal(C.lessons.get('past-perfect').ex.length, L0.ex.length + 1);
  assert.deepEqual(C.lessons.get('past-perfect').sections, L0.sections);
  const u = unseen(C, blankS());
  assert.ok(u.words >= 612 && u.grammar > 100 && u.phrases === 150);
});
