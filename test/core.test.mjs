// Tests de la logique : révision espacée, correction tolérante, progression, sauvegarde.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule, isDue, isLearned, GRADE, respace } from '../app/js/core/srs.js';
import { check, variants, clean } from '../app/js/core/match.js';
import { unitScore, currentUnit, currentLevel, streak, newWords, countNew } from '../app/js/core/progress.js';
import { blank, migrate, logError } from '../app/js/core/store.js';

const D = '2026-12-16';

test('SM-2 : intervalles 3, 8, puis × facilité ; une erreur fait repartir à 1 jour', () => {
  let r = schedule(null, GRADE.good, D);
  assert.equal(r.i, 3); assert.equal(r.due, '2026-12-19');
  r = schedule(r, GRADE.good, '2026-12-19'); assert.equal(r.i, 8);
  r = schedule(r, GRADE.good, '2026-12-27'); assert.equal(r.i, 20);
  assert.ok(isLearned(r));
  assert.equal(schedule(null, GRADE.hard, D).i, 2); assert.equal(schedule(null, GRADE.easy, D).i, 5);
  const miss = schedule(r, GRADE.miss, '2027-01-16');
  assert.equal(miss.i, 1); assert.equal(miss.n, 0); assert.equal(miss.lapses, 1);
  assert.ok(miss.e < r.e && miss.e >= 1.3);
  assert.ok(isDue(miss, '2027-01-17')); assert.ok(!isDue(miss, '2027-01-16'));
});
test('SM-2 : les cartes déjà programmées sont réespacées une seule fois', () => {
  const srs = { a: { n: 1, i: 1, e: 2.5, last: D, due: '2026-12-17' }, b: { n: 2, i: 4, e: 2.5, last: D, due: '2026-12-20' }, c: { n: 0, i: 1, last: D, due: '2026-12-17' } };
  respace(srs);
  assert.equal(srs.a.due, '2026-12-19'); assert.equal(srs.b.due, '2026-12-24'); assert.equal(srs.c.due, '2026-12-17', 'carte ratée : demain');
  const s = migrate({ v: 1, srs: { a: { n: 1, i: 1, last: D, due: '2026-12-17' } }, units: {}, days: [], fav: {}, errors: [] });
  assert.equal(s.srs.a.due, '2026-12-19'); assert.equal(s.srsV, 2);
  assert.equal(migrate(s).srs.a.due, '2026-12-19');
});
test('SM-2 : facile espace plus, difficile espace moins', () => {
  const base = schedule(schedule(null, 4, D), 4, D);
  assert.ok(schedule(base, GRADE.easy, D).i > schedule(base, GRADE.hard, D).i);
});

test('correction : casse, ponctuation, apostrophes typographiques', () => {
  assert.ok(check('she works in a bank', ['She works in a bank.']).ok);
  assert.ok(check('  SHE  WORKS in a bank!!', ['She works in a bank.']).ok);
  assert.ok(check('I don’t know', ["I don't know."]).ok);
  assert.ok(!check('she work in a bank', ['She works in a bank.']).ok);
  assert.ok(!check('', ['yes']).ok);
});
test('correction : contractions dans les deux sens', () => {
  assert.ok(check('I do not like it', ["I don't like it."]).ok);
  assert.ok(check("I'm tired", ['I am tired']).ok);
  assert.ok(check("It's been a long day", ['It has been a long day']).ok);
  assert.ok(check("She'd left", ['She had left']).ok);
  assert.ok(check('I cannot swim', ["I can't swim"]).ok);
  assert.ok(check("won't", ['will not']).ok);
  assert.ok(!check("I'm agree", ['I agree']).ok);
});
test('correction : plusieurs réponses acceptées', () => {
  const a = ["I've lived here for five years.", 'I have been living here for five years.'];
  assert.ok(check("I've been living here for five years", a).ok);
  assert.equal(check('I live here for five years', a).ok, false);
});
test('correction : une faute d\'orthographe est une demi-faute, jamais une faute de grammaire', () => {
  assert.deepEqual(check('neihgbour', ['neighbour'], { typos: true }), { ok: false, near: true, why: 'spelling', expected: 'neighbour' });
  assert.equal(check('neighbour', ['neighbour'], { typos: true }).ok, true);
  assert.equal(check('I would like a coffe', ['I would like a coffee'], { typos: true }).near, true, 'mot court, une lettre');
  assert.equal(check('acomodation', ['accommodation'], { typos: true }).near, true, 'mot long : deux lettres');
  assert.equal(check('he walk', ['he walks'], { typos: true }).near, false);
  assert.equal(check('I visit Rome', ['I visited Rome'], { typos: true }).near, false);
  assert.equal(check('cat', ['car'], { typos: true }).near, false, 'mot de 3 lettres : autre mot');
  assert.equal(check('neihgbour', ['neighbour']).near, false, 'sans option typos : faux');
});
test('correction en français : orthographe = demi-faute, même sur une terminaison', () => {
  assert.equal(check('je voudrai un cafe', ['Je voudrais un café.'], { lang: 'fr', typos: true }).near, true);
  assert.equal(check("j'aimerais un café", ['Je voudrais un café.'], { lang: 'fr', typos: true }).near, false, 'autre tournure : c\'est l\'IA qui juge');
});
test('correction en français : accents et ponctuation ignorés', () => {
  assert.ok(check('elle a refuse l offre', ["Elle a refusé l'offre."], { lang: 'fr' }).ok);
  assert.ok(check('Où est la poste ?', ['ou est la poste'], { lang: 'fr' }).ok);
});
test('variants et clean restent bornés', () => {
  assert.ok(variants("it's he's she's what's that's there's who's let's it's").length <= 32);
  assert.equal(clean('Hello, World!'), 'hello world');
});

const units = [
  { id: 'u1', level: 'A2', vocab: 't1' }, { id: 'u2', level: 'A2', vocab: 't2' }, { id: 'u3', level: 'B1', vocab: 't3' }
];
test('progression : unité validée à 80 % de moyenne avec les 3 étapes', () => {
  const S = blank();
  S.units.u1 = { g: 1, v: 1 };
  assert.equal(unitScore('u1', S).done, false, 'étape traduction manquante');
  S.units.u1.t = 0.4;
  assert.equal(unitScore('u1', S).done, true, 'moyenne 0,8');
  S.units.u1.t = 0.3;
  assert.equal(unitScore('u1', S).done, false);
});
test('progression : unité en cours et niveau qui monte', () => {
  const S = blank();
  assert.equal(currentUnit(units, S).id, 'u1');
  assert.equal(currentLevel(units, S), 'A2');
  S.units.u1 = { g: 1, v: 1, t: 1 }; S.units.u2 = { g: 0.9, v: 0.8, t: 0.8 };
  assert.equal(currentUnit(units, S).id, 'u3');
  assert.equal(currentLevel(units, S), 'B1');
});
test('série de jours', () => {
  assert.equal(streak(['2026-12-14', '2026-12-15', '2026-12-16'], D), 3);
  assert.equal(streak(['2026-12-14', '2026-12-15'], D), 2, 'pas encore joué aujourd\'hui : la série tient');
  assert.equal(streak(['2026-12-13'], D), 0);
});
test('nouveaux mots du jour : quota, ordre du parcours, jamais un mot déjà vu', () => {
  const S = blank();
  const themes = new Map([['t1', { words: [{ id: 'a' }, { id: 'b' }] }], ['t2', { words: [{ id: 'c' }] }], ['t3', { words: [{ id: 'd' }] }]]);
  assert.deepEqual(newWords(units, themes, S, { limit: 5, day: D }).map(w => w.id), ['a', 'b'], 'seulement l\'unité en cours');
  S.srs['w:a'] = schedule(null, 4, D); countNew(S, 1, D);
  assert.deepEqual(newWords(units, themes, S, { limit: 2, day: D }).map(w => w.id), ['b'], 'quota du jour entamé');
  assert.deepEqual(newWords(units, themes, S, { limit: 1, day: D }), []);
});
test('sauvegarde : migration, refus des fichiers invalides, journal d\'erreurs borné', () => {
  const s = migrate({ v: 1, srs: { 'w:a': { due: D } }, units: {}, days: [], fav: {}, errors: [], settings: { accent: 'en-US' } });
  assert.equal(s.settings.accent, 'en-US'); assert.equal(s.settings.dailyNew, 10, 'réglage manquant complété');
  assert.throws(() => migrate({ hello: 1 }));
  assert.throws(() => migrate({ ...blank(), v: 99 }));
  const S = blank();
  for (let i = 0; i < 520; i++) logError(S, { item: 'x' + i, given: 'g' });
  assert.equal(S.errors.length, 500); assert.equal(S.errors[0].item, 'x20');
});
