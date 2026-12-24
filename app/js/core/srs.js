// Révision espacée de type SM-2 (SuperMemo 2), espacée pour ne pas crouler sous les révisions :
// 1re réussite → 3 jours (2 si difficile, 5 si facile), 2e → 8 jours (5 / 12), puis intervalle × facilité.
// Une erreur fait repartir à 1 jour.
import { today, shift } from './dates.js';

// Notes : 1 = raté, 3 = difficile, 4 = correct, 5 = facile.
export const GRADE = { miss: 1, hard: 3, good: 4, easy: 5 };

export function schedule(prev, q, day = today()) {
  const r = prev ? { ...prev } : { e: 2.5, i: 0, n: 0, lapses: 0, seen: day };
  if (q < 3) {
    r.n = 0; r.i = 1; r.lapses = (r.lapses || 0) + 1;
  } else {
    r.n += 1;
    if (r.n === 1) r.i = q === 3 ? 2 : q === 5 ? 5 : 3;
    else if (r.n === 2) r.i = q === 3 ? 5 : q === 5 ? 12 : 8;
    else r.i = Math.max(r.i + 1, Math.round(r.i * r.e * (q === 3 ? 0.8 : q === 5 ? 1.3 : 1)));
  }
  r.e = Math.max(1.3, +(r.e + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(3));
  r.due = shift(day, r.i);
  r.last = day;
  return r;
}

/**
 * Passage aux nouveaux intervalles (une seule fois) : une carte réussie qui revenait le lendemain
 * revient à 3 jours de sa dernière révision, une carte à 4 jours revient à 8 jours.
 */
export function respace(srs) {
  for (const r of Object.values(srs || {})) {
    if (!r || !r.last || !(r.n >= 1)) continue;
    const i = r.n === 1 && r.i < 3 ? 3 : r.n === 2 && r.i < 8 ? 8 : 0;
    if (!i) continue;
    r.i = i; const d = shift(r.last, i); if (!r.due || d > r.due) r.due = d;
  }
  return srs;
}

export const isDue = (r, day = today()) => !!r && r.due <= day;
// Un mot est « appris » quand il a été réussi au moins 2 fois d'affilée (intervalle ≥ 5 jours).
export const isLearned = r => !!r && r.n >= 2;
