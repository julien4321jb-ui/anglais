// Contrôle qualité du contenu : structure, volumes, cohérence des exercices, pas de doublons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, forms } from '../app/js/core/content.js';
import { check } from '../app/js/core/match.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = f => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
const files = { 'course.json': read('course.json'), 'phrases.json': read('phrases.json'), 'verbs.json': read('verbs.json') };
for (const d of ['grammar', 'vocab']) for (const f of readdirSync(join(DATA, d))) files[`${d}/${f}`] = read(`${d}/${f}`);
const C = build(files);
const cfg = JSON.parse(readFileSync(join(DATA, '..', 'config.json'), 'utf8'));

test('volumes du contenu de départ', () => {
  assert.ok(C.words.size >= 600, `${C.words.size} mots`);
  assert.ok(C.phrases.length >= 150, `${C.phrases.length} phrases`);
  assert.ok(C.verbs.length >= 100, `${C.verbs.length} verbes`);
  assert.equal(C.lessons.size, C.units.length);
});
test('chaque unité pointe vers une leçon et un thème existants, et a des phrases', () => {
  const levels = new Set(cfg.levels.map(l => l.id));
  const ids = new Set();
  for (const u of C.units) {
    assert.ok(!ids.has(u.id), 'unité en double ' + u.id); ids.add(u.id);
    assert.ok(levels.has(u.level), u.id);
    assert.ok(C.lessons.has(u.grammar), `${u.id} : leçon ${u.grammar}`);
    assert.ok(C.themes.has(u.vocab), `${u.id} : thème ${u.vocab}`);
    assert.ok(C.phrases.filter(p => p.u === u.id).length >= 8, `${u.id} : phrases`);
  }
  for (const p of C.phrases) assert.ok(ids.has(p.u), `phrase ${p.id} : unité inconnue`);
});
test('pas de doublons (mots, phrases, verbes)', () => {
  const words = Object.entries(files).filter(([n]) => n.startsWith('vocab/')).flatMap(([, d]) => d.words);
  assert.equal(C.words.size, words.length, 'deux mots ont le même identifiant');
  assert.equal(new Set(C.phrases.map(p => p.id)).size, C.phrases.length);
  assert.equal(new Set(C.phrases.map(p => p.en[0].toLowerCase())).size, C.phrases.length, 'phrase anglaise en double');
  assert.equal(new Set(C.verbs.map(v => v.id)).size, C.verbs.length);
});
test('mots : tous les champs remplis', () => {
  for (const w of C.words.values()) for (const k of ['en', 'fr', 'ex', 'exFr']) assert.ok(String(w[k] || '').trim(), `${w.id}.${k}`);
});
test('leçons : structure complète', () => {
  for (const L of C.lessons.values()) {
    assert.ok(L.title && L.summary && L.level, L.id);
    assert.ok(L.sections.length >= 2, `${L.id} : sections`);
    for (const s of L.sections) { assert.ok(s.h && s.p.length, `${L.id} : section vide`); for (const [en, fr] of s.ex || []) assert.ok(en && fr, `${L.id} : exemple incomplet`); }
    assert.ok(L.traps.length >= 3, `${L.id} : pièges`);
    assert.ok(L.ex.length >= 10, `${L.id} : ${L.ex.length} exercices`);
    for (const t of ['gap', 'mcq', 'tr', 'order']) assert.ok(L.ex.some(x => x.t === t) || t === 'gap' && L.ex.some(x => x.t === 'tr'), `${L.id} : pas d'exercice ${t}`);
    assert.ok(L.oral.length >= 3, `${L.id} : exercice oral`);
  }
});
test('exercices : réponses cohérentes', () => {
  for (const L of C.lessons.values()) L.ex.forEach((x, k) => {
    const at = `${L.id}#${k}`;
    if (x.t === 'mcq') {
      assert.ok(Array.isArray(x.o) && x.o.length >= 2 && Number.isInteger(x.a) && x.a >= 0 && x.a < x.o.length, at);
      assert.equal(new Set(x.o).size, x.o.length, at + ' : options en double');
    } else {
      assert.ok(Array.isArray(x.a) && x.a.length && x.a.every(s => typeof s === 'string' && s.trim()), at + ' : réponses');
    }
    if (x.t === 'gap') assert.ok(/_{3}/.test(x.q), at + ' : pas de trou ___');
    if (x.t === 'tr') { assert.ok(x.i, at + ' : consigne manquante'); assert.ok(!check(x.q, x.a).ok, at + ' : la phrase de départ est déjà la réponse'); }
    if (x.t === 'order') assert.ok(x.a[0].split(' ').length >= 3, at + ' : phrase trop courte');
  });
});
test('verbes : formes renseignées', () => {
  for (const v of C.verbs) { assert.ok(v.base && v.past && v.pp && v.fr, v.id); assert.ok(forms(v.past).every(Boolean) && forms(v.pp).every(Boolean), v.id); }
});
test('les modules de la phase 1 existent dans la config', () => {
  for (const id of ['grammar', 'vocab', 'verbs', 'translate']) assert.equal(cfg.modules.find(m => m.id === id)?.phase, 1, id);
});
test('chaque réponse de référence est acceptée par la correction', () => {
  for (const L of C.lessons.values()) L.ex.forEach((x, k) => { if (x.t !== 'mcq') for (const a of x.a) assert.ok(check(a, x.a).ok, `${L.id}#${k}`); });
  for (const p of C.phrases) { assert.ok(check(p.en[0], p.en).ok, p.id); assert.ok(check(p.fr[0], p.fr, { lang: 'fr' }).ok, p.id); }
});
test('le service worker met en cache tous les fichiers de l\'app', () => {
  const sw = readFileSync(join(DATA, '..', 'app', 'sw.js'), 'utf8');
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  const app = join(DATA, '..', 'app');
  for (const f of walk(join(app, 'js'))) {
    const rel = f.slice(app.length + 1).replace(/\\/g, '/');
    assert.ok(sw.includes(`'${rel}'`), `${rel} absent de la liste du service worker`);
  }
});
