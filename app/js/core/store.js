// Progression : enregistrée uniquement sur le téléphone (localStorage), avec numéro de version pour les migrations.
import { respace } from './srs.js';

export const DATA_VERSION = 1;
export const KEY = 'anglais';

export const blank = () => ({
  v: DATA_VERSION,
  srsV: 2,        // version des intervalles de révision
  srs: {},        // révisions espacées : "w:<mot>", "p:<phrase>", "iv:<verbe>"
  units: {},      // meilleur score par étape d'unité : { g, v, t } entre 0 et 1
  lessons: {},    // meilleur score par leçon de grammaire (accès libre)
  days: [],       // jours d'activité (série)
  fav: {},        // favoris : "g:<leçon>", "w:<mot>", "p:<phrase>"
  errors: [],     // erreurs récentes (serviront aux révisions ciblées)
  sounds: {},     // score moyen par son (phonème) : { n, sum }
  chats: [],      // bilans des conversations avec l'IA
  seen: {},       // exercices déjà faits (pour proposer d'abord les nouveaux)
  custom: [],     // mots ajoutés depuis les podcasts
  gen: { words: [], phrases: [], ex: [], dialogues: [], listening: [], log: [] }, // contenu généré pour toi
  stats: { answers: 0, correct: 0, spokenSec: 0, listenedSec: 0, pron: [], challenges: [] },
  newDay: { d: '', n: 0 },
  settings: { accent: 'en-GB', voice: '', rate: 0.95, dailyNew: 10 }
});

export function migrate(d) {
  if (!d || typeof d !== 'object' || typeof d.srs !== 'object') throw new Error('format');
  // Les futures versions s'ajouteront ici : if (d.v === 1) { …; d.v = 2; }
  if (d.v > DATA_VERSION) throw new Error('version');
  const b = blank();
  const s = { ...b, ...d, stats: { ...b.stats, ...(d.stats || {}) }, settings: { ...b.settings, ...(d.settings || {}) } };
  if (!Array.isArray(s.days) || !Array.isArray(s.errors) || typeof s.units !== 'object' || typeof s.fav !== 'object') throw new Error('format');
  delete s.app; delete s.exported;
  if ((d.srsV || 1) < 2) { respace(s.srs); s.srsV = 2; } // nouveaux intervalles, plus espacés
  return s;
}

export function load(storage) {
  try { return migrate(JSON.parse(storage.getItem(KEY) || 'null') || blank()); } catch { return blank(); }
}
export function save(storage, S) {
  try { storage.setItem(KEY, JSON.stringify(S)); return true; } catch { return false; }
}

// Garde la meilleure note (une révision ratée n'efface pas un bon score passé).
export function best(obj, key, score) {
  if (!(key in obj) || score > obj[key]) obj[key] = Math.round(score * 100) / 100;
}

const MAX_ERRORS = 500;
export function logError(S, e) {
  S.errors.push({ ...e, given: String(e.given || '').slice(0, 200) });
  if (S.errors.length > MAX_ERRORS) S.errors.splice(0, S.errors.length - MAX_ERRORS);
}
