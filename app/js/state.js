// État partagé de l'app : progression (S), contenu (C), réglages (CFG).
import { load, save } from './core/store.js';
import { today } from './core/dates.js';
import { markDay } from './core/progress.js';
import { build } from './core/content.js';

export const PHASE = 5; // étapes et modules disponibles dans cette version
export const app = {
  S: load(localStorage),
  C: null,
  CFG: null,
  save() { if (!save(localStorage, app.S)) console.warn('Sauvegarde impossible (stockage plein ?)'); },
  /** À appeler après chaque réponse : compte la journée dans la série et les statistiques. */
  answered(pts) {
    markDay(app.S, today());
    app.S.stats.answers++; app.S.stats.correct += +pts || 0; // 1 juste, 0,5 demi-faute
  },
  rebuild() { app.C = build(app.files, app.S.custom, app.S.gen); },
  /** Ajoute un mot à « Mes mots » (cartes) et reconstruit le contenu. */
  addWord(w) {
    if (app.C.words.has(w.id)) return false;
    app.S.custom.push(w); app.save();
    app.C = build(app.files, app.S.custom, app.S.gen);
    return true;
  },
  mod: id => app.CFG.modules.find(m => m.id === id),
  color: id => app.mod(id)?.color || '#45474d',
  opts: () => ({ phase: PHASE, pass: app.CFG.unitPass })
};
