// Petits outils d'affichage partagés par les écrans.
export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const plural = (n, one, many = one + 's') => `${n} ${n > 1 ? many : one}`;
export const pct = x => Math.round((x || 0) * 100) + ' %';

// Une seule couleur par module : accent (--a) et teinte de fond (--t) en sont dérivés, en clair comme en sombre.
export const vars = col => `--c:${col};--a:light-dark(${col},color-mix(in srgb,${col} 45%,#fff));--t:light-dark(color-mix(in srgb,${col} 7%,#fff),color-mix(in srgb,${col} 14%,#0f1217))`;
export const svg = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${esc(path)}"/></svg>`;

// Texte des leçons : **mot** en gras anglais, le reste échappé.
export const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b lang="en">$1</b>');

export const speakBtn = (text, label = 'Écouter') => `<button class="say" data-say="${esc(text)}" aria-label="${esc(label)} : ${esc(text)}">${svg('M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13')}</button>`;
export const favBtn = (key, on) => `<button class="fav" data-fav="${esc(key)}" aria-pressed="${!!on}" aria-label="${on ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${on ? '★' : '☆'}</button>`;

let toastTimer;
export function toast(t) {
  const el = document.getElementById('toast');
  el.textContent = t; el.hidden = !t;
  clearTimeout(toastTimer);
  if (t) toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}
