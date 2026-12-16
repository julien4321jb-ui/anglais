// Table des écrans : #/<nom>/<paramètres>
import { today_, parcours, unit } from './home.js';
import { grammar, vocab, review, translate, verbs } from './learn.js';
import { modules, speakHub, soon, favs, me } from './misc.js';

export const routes = {
  '': today_, parcours, unit,
  modules, grammar, vocab, review, translate, verbs,
  speak: speakHub, soon, favs, me
};
