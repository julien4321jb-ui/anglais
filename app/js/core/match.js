// Correction tolérante : ignore la casse, la ponctuation, les accents (en français), les apostrophes typographiques,
// et accepte les formes contractées ou non (don't = do not, it's = it is / it has).
// Option typos : une faute d'orthographe compte comme une demi-faute (near) au lieu d'une erreur entière.

const NOT = { "can't": 'can not', "won't": 'will not', "shan't": 'shall not', "ain't": 'is not' };
const CONTR = { "'m": ['am'], "'re": ['are'], "'ve": ['have'], "'ll": ['will'], "'d": ['would', 'had'] };

export function clean(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[-–—_/]/g, ' ')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/(^|\s)'+|'+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Toutes les lectures possibles d'une phrase anglaise, contractions développées (limité à 32 variantes).
export function variants(s) {
  let out = [[]];
  for (const w of clean(s).split(' ')) {
    let opts;
    if (w === 'cannot') opts = ['can not'];
    else if (NOT[w]) opts = [NOT[w]];
    else if (/^\w+n't$/.test(w)) opts = [w.slice(0, -3) + ' not'];
    else if (/^\w+'s$/.test(w)) { const b = w.slice(0, -2); opts = [b + ' is', b + ' has', w, b === 'let' ? 'let us' : null].filter(Boolean); }
    else {
      const m = w.match(/^(\w+)('m|'re|'ve|'ll|'d)$/);
      opts = m ? CONTR[m[2]].map(x => m[1] + ' ' + x) : [w];
    }
    out = out.flatMap(pre => opts.map(o => [...pre, o])).slice(0, 32);
  }
  return out.map(a => a.join(' '));
}

function lev(a, b, max = 1) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

// Faute d'orthographe : même nombre de mots, au plus 2 mots touchés, chacun d'au moins 4 lettres,
// à 1 lettre près (2 pour un mot de 7 lettres ou plus). En anglais, deux mots qui ne diffèrent que
// par une terminaison (-s, -es, -ed, -d, -ing) sont une faute de grammaire, qui reste une erreur.
const stem = w => w.replace(/(ing|ed|es|s|d)$/, '');
function typoMatch(given, expected, lang = 'en') {
  const g = given.split(' '), e = expected.split(' ');
  if (g.length !== e.length) return false;
  let diffs = 0;
  for (let i = 0; i < g.length; i++) {
    if (g[i] === e[i]) continue;
    const max = e[i].length >= 7 ? 2 : 1;
    if (++diffs > 2 || e[i].length < 4 || (lang === 'en' && stem(g[i]) === stem(e[i])) || lev(g[i], e[i], max) > max) return false;
  }
  return diffs > 0;
}

/**
 * Compare une réponse à la liste des réponses acceptées.
 * @returns {{ ok: boolean, near: boolean, why?: 'spelling', expected: string }} near = demi-faute (orthographe) ;
 *   expected = la réponse de référence la plus proche
 */
export function check(given, answers, { lang = 'en', typos = false } = {}) {
  const list = Array.isArray(answers) ? answers : [answers];
  const fr = s => clean(s).replace(/'/g, ' ').replace(/\s+/g, ' ');
  const vg = lang === 'en' ? variants(given) : [fr(given)];
  if (!clean(given)) return { ok: false, near: false, expected: list[0] };
  for (const a of list) {
    const va = lang === 'en' ? variants(a) : [fr(a)];
    if (va.some(x => vg.includes(x))) return { ok: true, near: false, expected: a };
  }
  if (typos) for (const a of list) {
    const va = lang === 'en' ? variants(a) : [fr(a)];
    if (va.some(x => vg.some(y => typoMatch(y, x, lang)))) return { ok: false, near: true, why: 'spelling', expected: a };
  }
  return { ok: false, near: false, expected: list[0] };
}

/** Points d'une réponse : 1 si juste, 0,5 pour une demi-faute, 0 sinon. */
export const points = r => r.ok ? 1 : r.near ? 0.5 : 0;

// Mélange stable (graine) : utile pour les exercices « remettre dans l'ordre ».
export function shuffle(arr, seed = Math.random() * 1e9 | 0) {
  const a = [...arr]; let s = seed >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
