// Table des écrans : #/<nom>/<paramètres>
import { today_, parcours, unit } from './home.js';
import { grammar, vocab, review, translate, verbs } from './learn.js';
import { modules, soon, favs, me, keys } from './misc.js';
import { speakHub, pron, shadow, chat } from './speak.js';
import { mission } from './learn.js';
import { dialogues, listening, podcasts } from './listen.js';

export const routes = {
  '': today_, parcours, unit,
  modules, grammar, vocab, review, translate, verbs,
  dialogues, listening, podcasts,
  speak: speakHub, pron, shadow, chat, mission, challenge: el => soon(el, ['challenge']), errors: el => soon(el, ['errors']), soon, favs, me, keys
};
