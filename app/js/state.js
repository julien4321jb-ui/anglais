// État partagé de l'app : progression (S), contenu (C), réglages (CFG).
import { load, save } from './core/store.js';
import { today } from './core/dates.js';
import { markDay } from './core/progress.js';

export const PHASE = 2; // étapes et modules disponibles dans cette version
export const app = {
  S: load(localStorage),
  C: null,
  CFG: null,
  save() { if (!save(localStorage, app.S)) console.warn('Sauvegarde impossible (stockage plein ?)'); },
  /** À appeler après chaque réponse : compte la journée dans la série et les statistiques. */
  answered(ok) {
    markDay(app.S, today());
    app.S.stats.answers++; if (ok) app.S.stats.correct++;
  },
  mod: id => app.CFG.modules.find(m => m.id === id),
  color: id => app.mod(id)?.color || '#45474d',
  opts: () => ({ phase: PHASE, pass: app.CFG.unitPass })
};
