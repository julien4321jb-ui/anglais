// Défi du jour et erreurs fréquentes : fonctions pures (testées sous Node).
import { today, daysBetween } from './dates.js';
import { clean } from './match.js';

const FILLERS = /\b(um+|uh+|er+|erm|hmm+|euh)\b/gi;

/** Sujet du jour : le même toute la journée, choisi parmi les sujets de ton niveau. */
export function topicOfDay(topics, level, day = today(), shift = 0) {
  const pool = topics.filter(t => t.level <= level);
  const n = daysBetween('2026-01-01', day) + shift;
  return pool[((n % pool.length) + pool.length) % pool.length];
}

export function fluencyStats(text, seconds) {
  const words = (text.match(/[A-Za-z']+/g) || []).length;
  const fillers = (text.match(FILLERS) || []).length;
  return { words, fillers, wpm: seconds > 0 ? Math.round(words / (seconds / 60)) : 0 };
}

/** Erreurs regroupées par élément, les plus fréquentes et les plus récentes d'abord. */
export function groupErrors(errors) {
  const m = new Map();
  for (const e of errors) {
    const k = e.kind === 'oral' ? 'oral:' + clean(e.given || '') : e.kind + ':' + e.item;
    const g = m.get(k) || { key: k, kind: e.kind, item: e.item, n: 0, last: '', e };
    g.n++; if (e.d >= g.last) { g.last = e.d; g.e = e; }
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
}
