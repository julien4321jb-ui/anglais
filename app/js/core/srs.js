// Révision espacée de type SM-2 (SuperMemo 2), légèrement adoucie pour les langues :
// 1er intervalle 1 jour, 2e 4 jours, puis intervalle × facilité. Une erreur fait repartir à 1 jour.
import { today, shift } from './dates.js';

// Notes : 1 = raté, 3 = difficile, 4 = correct, 5 = facile.
export const GRADE = { miss: 1, hard: 3, good: 4, easy: 5 };

export function schedule(prev, q, day = today()) {
  const r = prev ? { ...prev } : { e: 2.5, i: 0, n: 0, lapses: 0, seen: day };
  if (q < 3) {
    r.n = 0; r.i = 1; r.lapses = (r.lapses || 0) + 1;
  } else {
    r.n += 1;
    r.i = r.n === 1 ? 1 : r.n === 2 ? 4 : Math.round(r.i * r.e);
    if (q === 3) r.i = Math.max(1, Math.round(r.i * 0.8));
  }
  r.e = Math.max(1.3, +(r.e + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(3));
  r.due = shift(day, r.i);
  r.last = day;
  return r;
}

export const isDue = (r, day = today()) => !!r && r.due <= day;
// Un mot est « appris » quand il a été réussi au moins 2 fois d'affilée (intervalle ≥ 4 jours).
export const isLearned = r => !!r && r.n >= 2;
