// Démarrage, navigation (adresses en #/…), boutons communs (écouter, favoris) et mises à jour du contenu.
import { app } from './state.js';
import { build } from './core/content.js';
import { setToday, today } from './core/dates.js';
import { speak, setNeuralVoices } from './core/tts.js';
import { $, toast } from './ui.js';
import { DATA_VERSION } from './core/store.js';
import { routes } from './views/routes.js';
import { maybeEvolve } from './views/news.js';

setToday(new URLSearchParams(location.search).get('date'));
const view = $('#view');

async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url + ' : ' + r.status);
  return r.json();
}
let REV = '';
async function loadContent() {
  const [cfg, idx] = await Promise.all([getJSON('config.json'), getJSON('data/index.json')]);
  app.CFG = cfg;
  setNeuralVoices(cfg.voices);
  if (idx.rev === REV) return false;
  // L'empreinte fait partie de l'adresse : un fichier modifié est retéléchargé, les autres viennent du cache.
  const entries = await Promise.all(idx.files.map(async f => [f.f, await getJSON(`data/${f.f}?h=${f.h}`)]));
  app.files = Object.fromEntries(entries);
  app.C = build(app.files, app.S.custom, app.S.gen);
  REV = idx.rev;
  return true;
}

// ---------- Navigation ----------
export function parseHash() {
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || '') };
}
const TABS = { '': 'today', parcours: 'parcours', unit: 'parcours', mission: 'parcours', speak: 'speak', pron: 'speak', shadow: 'speak', chat: 'speak', challenge: 'speak', errors: 'speak', me: 'me', favs: 'me', keys: 'me' };
function render() {
  if (!app.C) return;
  const { parts, q } = parseHash();
  const route = routes[parts[0] || ''] || routes[''];
  const tab = TABS[parts[0] || ''] || 'modules';
  document.querySelectorAll('#nav a').forEach(a => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  const el = document.createElement('div');
  el.className = 'page';
  view.replaceChildren(el);
  try { route(el, parts.slice(1), q); }
  catch (e) { console.error(e); el.innerHTML = `<div class="wrap"><p class="empty">Cet écran n'a pas pu s'afficher (${String(e.message)}).</p><p><a href="#/">Retour à l'accueil</a></p></div>`; }
  if (!el.dataset.keepScroll) window.scrollTo(0, 0);
  const h = el.querySelector('h1, h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
window.addEventListener('hashchange', render);

// ---------- Boutons communs ----------
document.addEventListener('click', e => {
  const say = e.target.closest('[data-say]');
  if (say) { e.preventDefault(); speak(say.dataset.say, app.S.settings, say.dataset.lang || 'en'); return; }
  const fav = e.target.closest('[data-fav]');
  if (fav) {
    const k = fav.dataset.fav, on = !app.S.fav[k];
    if (on) app.S.fav[k] = today(); else delete app.S.fav[k];
    app.save();
    fav.textContent = on ? '★' : '☆'; fav.setAttribute('aria-pressed', on);
    fav.setAttribute('aria-label', on ? 'Retirer des favoris' : 'Ajouter aux favoris');
  }
});

// ---------- Démarrage ----------
async function update(first) {
  try {
    const changed = await loadContent();
    if (changed && !first) toast('Contenu mis à jour.');
    if (changed && (first || !view.querySelector('[data-busy]'))) render();
    if (app.C) setTimeout(() => maybeEvolve().catch(() => {}), 4000);
  } catch (e) {
    if (!app.C) view.innerHTML = '<div class="wrap"><p class="empty">Impossible de charger le contenu. Vérifie ta connexion, puis rouvre l\'app.</p></div>';
  }
}
update(true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') update(false); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Accès pour les tests automatisés.
window.__anglais = { app, render, DATA_VERSION };
