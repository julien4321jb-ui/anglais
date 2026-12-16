// Avancement dans le parcours : scores d'unité, unité en cours, niveau, série de jours, mots du jour.
import { today, shift } from './dates.js';
import { isDue } from './srs.js';

export const STEPS = [
  { k: 'g', name: 'Grammaire', phase: 1 },
  { k: 'v', name: 'Vocabulaire', phase: 1 },
  { k: 't', name: 'Traduction', phase: 1 },
  { k: 'd', name: 'Dialogue', phase: 3 },
  { k: 'l', name: 'Écoute', phase: 3 },
  { k: 'o', name: 'Mission orale', phase: 2 }
];

/** Étapes disponibles dans cette version de l'app (les autres arrivent avec les phases suivantes). */
export const activeSteps = (phase = 1) => STEPS.filter(s => s.phase <= phase);

/** Score d'une unité = moyenne des étapes disponibles ; une étape jamais faite compte 0. */
export function unitScore(unitId, S, { phase = 1, pass = 0.8 } = {}) {
  const r = S.units[unitId] || {};
  const steps = activeSteps(phase);
  const score = steps.reduce((t, s) => t + (r[s.k] || 0), 0) / steps.length;
  const started = steps.some(s => s.k in r);
  return { score, started, done: steps.every(s => s.k in r) && score >= pass - 1e-9 };
}

/** Unité en cours : la première du parcours qui n'est pas validée (≥ 80 %). */
export function currentUnit(units, S, opts) {
  return units.find(u => !unitScore(u.id, S, opts).done) || null;
}

/** Niveau actuel : celui de l'unité en cours (le niveau monte quand toutes les unités du précédent sont validées). */
export function currentLevel(units, S, opts) {
  const u = currentUnit(units, S, opts);
  return u ? u.level : (units.at(-1)?.level || 'A2');
}

export function streak(days, day = today()) {
  const set = new Set(days); let n = 0; let d = day;
  if (!set.has(d)) d = shift(d, -1);
  while (set.has(d)) { n++; d = shift(d, -1); }
  return n;
}

export function markDay(S, day = today()) { if (!S.days.includes(day)) S.days.push(day); }

export const dueKeys = (S, prefix = '', day = today()) => Object.keys(S.srs).filter(k => k.startsWith(prefix) && isDue(S.srs[k], day));

/**
 * Nouveaux mots du jour : ceux des unités déjà commencées ou en cours, dans l'ordre du parcours,
 * jamais encore vus. Le quota se remet à zéro chaque jour.
 */
export function newWords(units, vocabByTheme, S, { limit = 10, day = today(), opts } = {}) {
  const left = S.newDay.d === day ? Math.max(0, limit - S.newDay.n) : limit;
  if (!left) return [];
  const cur = currentUnit(units, S, opts);
  const upto = cur ? units.indexOf(cur) : units.length - 1;
  const out = [];
  for (const w of vocabByTheme.get('mine')?.words || []) if (!S.srs['w:' + w.id] && out.length < left) out.push(w);
  for (const u of units.slice(0, upto + 1)) for (const w of vocabByTheme.get(u.vocab)?.words || []) {
    if (!S.srs['w:' + w.id] && out.length < left) out.push(w);
  }
  for (const [id, t] of vocabByTheme) if (t.gen) for (const w of t.words) if (!S.srs['w:' + w.id] && out.length < left) out.push(w);
  return out;
}

export function countNew(S, n, day = today()) {
  if (S.newDay.d !== day) S.newDay = { d: day, n: 0 };
  S.newDay.n += n;
}
