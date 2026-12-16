// Écrans « Modules » (avec recherche), « Parler », « Moi » (stats, réglages, sauvegarde), « Favoris », « Bientôt ».
import { app, PHASE } from '../state.js';
import { migrate, DATA_VERSION } from '../core/store.js';
import { streak } from '../core/progress.js';
import { today } from '../core/dates.js';
import { englishVoices, available, speak } from '../core/tts.js';
import { esc, vars, svg, pct, plural, speakBtn, favBtn, toast } from '../ui.js';
import { learnedCount } from './home.js';

const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const HREF = { grammar: '#/grammar', vocab: '#/vocab', verbs: '#/verbs', translate: '#/translate' };
const tile = m => m.phase <= PHASE
  ? `<a class="mod" style="${vars(m.color)}" href="${HREF[m.id]}"><span class="glyph">${svg(m.icon)}</span><b>${esc(m.name)}</b></a>`
  : `<a class="mod soon" style="${vars(m.color)}" href="#/soon/${m.id}"><span class="glyph">${svg(m.icon)}</span><b>${esc(m.name)}</b><span class="meta">phase ${m.phase}</span></a>`;

export function modules(el) {
  el.innerHTML = `<div class="wrap"><header class="top"><h1>Modules</h1></header>
    <input id="q" class="search" type="search" placeholder="Chercher un mot, une leçon, une phrase…" aria-label="Rechercher" autocomplete="off">
    <div id="res" aria-live="polite"></div>
    <div class="mods" id="mods">${app.CFG.modules.map(tile).join('')}<a class="mod" style="${vars('#45474d')}" href="#/favs"><span class="glyph">★</span><b>Favoris</b></a></div></div>`;
  const res = el.querySelector('#res'), mods = el.querySelector('#mods');
  el.querySelector('#q').addEventListener('input', e => {
    const t = norm(e.target.value.trim());
    mods.hidden = !!t;
    res.innerHTML = t.length < 2 ? '' : results(t);
  });
}

function results(t) {
  const { C, S } = app;
  const words = t.split(/\s+/), hit = s => { const h = norm(s); return words.every(w => h.includes(w)); };
  const L = [...C.lessons.values()].filter(l => hit([l.title, l.summary, ...l.sections.flatMap(s => [s.h, ...s.p])].join(' '))).slice(0, 8);
  const W = [...C.words.values()].filter(w => hit(w.en + ' ' + w.fr)).slice(0, 30);
  const V = C.verbs.filter(v => hit([v.base, v.past, v.pp, v.fr].join(' '))).slice(0, 10);
  const P = C.phrases.filter(p => hit([...p.fr, ...p.en].join(' '))).slice(0, 15);
  if (!L.length && !W.length && !V.length && !P.length) return '<p class="empty">Aucun résultat.</p>';
  return `${L.length ? `<h2 class="sec">Leçons</h2><div class="list">${L.map(l => `<a class="row" href="#/grammar/${l.id}"><span><b>${esc(l.title)}</b><span class="meta">${esc(l.level)} · ${esc(l.summary)}</span></span></a>`).join('')}</div>` : ''}
    ${W.length ? `<h2 class="sec">Mots</h2><ul class="words">${W.map(w => `<li>${speakBtn(w.en.split('/')[0].trim())}<span><b lang="en">${esc(w.en)}</b> <span class="fr">${esc(w.fr)}</span><small><a href="#/vocab/${w.theme}">${esc(C.themes.get(w.theme).name)}</a></small></span><span class="side">${favBtn('w:' + w.id, S.fav['w:' + w.id])}</span></li>`).join('')}</ul>` : ''}
    ${V.length ? `<h2 class="sec">Verbes irréguliers</h2><ul class="words">${V.map(v => `<li>${speakBtn(`${v.base}, ${v.past.split('/')[0]}, ${v.pp.split('/')[0]}`)}<span><b lang="en">${esc(v.base)} · ${esc(v.past)} · ${esc(v.pp)}</b> <span class="fr">${esc(v.fr)}</span></span></li>`).join('')}</ul>` : ''}
    ${P.length ? `<h2 class="sec">Phrases</h2><ul class="words">${P.map(p => `<li>${speakBtn(p.en[0])}<span><b lang="en">${esc(p.en[0])}</b><small>${esc(p.fr[0])}</small></span><span class="side">${favBtn('p:' + p.id, S.fav['p:' + p.id])}</span></li>`).join('')}</ul>` : ''}`;
}

export function speakHub(el) {
  el.innerHTML = `<div class="wrap"><header class="top"><h1>Parler</h1></header>
    <p class="note">L'expression orale est la priorité de l'app. Elle arrive en phase 2 : prononciation notée, shadowing et conversation avec une IA, puis le défi du jour en phase 5.</p>
    <div class="mods">${['pron', 'shadow', 'chat', 'errors'].map(id => tile(app.mod(id))).join('')}</div>
    <p class="note">En attendant : chaque exemple, mot et phrase a un bouton ${svg('M11 5 6 9H3v6h3l5 4z')} pour l'écouter. Répète-les à voix haute.</p></div>`;
}

export function soon(el, [id]) {
  const m = app.mod(id) || { name: 'Ce module', phase: 2, color: '#45474d', icon: '' };
  el.innerHTML = `<div class="hero" style="${vars(m.color)}"><div class="wrap"><p class="crumb"><a href="javascript:history.back()">← Retour</a></p><h1>${esc(m.name)}</h1><p class="sub">Arrive en phase ${m.phase}.</p></div></div>
    <div class="wrap"><p>Ce module fait partie du programme validé. Il sera ajouté et testé dans la phase ${m.phase}.</p></div>`;
}

export function favs(el) {
  const { C, S } = app;
  const keys = Object.keys(S.fav);
  const phr = new Map(C.phrases.map(p => [p.id, p]));
  const rows = keys.map(k => {
    const id = k.slice(k.indexOf(':') + 1);
    if (k.startsWith('g:') && C.lessons.has(id)) return `<li><a href="#/grammar/${id}"><b>${esc(C.lessons.get(id).title)}</b></a><small>Leçon de grammaire</small></li>`;
    if (k.startsWith('w:') && C.words.has(id)) { const w = C.words.get(id); return `<li>${speakBtn(w.en.split('/')[0].trim())}<span><b lang="en">${esc(w.en)}</b> <span class="fr">${esc(w.fr)}</span></span><span class="side">${favBtn(k, true)}</span></li>`; }
    if (k.startsWith('p:') && phr.has(id)) { const p = phr.get(id); return `<li>${speakBtn(p.en[0])}<span><b lang="en">${esc(p.en[0])}</b><small>${esc(p.fr[0])}</small></span><span class="side">${favBtn(k, true)}</span></li>`; }
    return '';
  }).filter(Boolean);
  el.innerHTML = `<div class="wrap"><p class="crumb"><a href="#/me">← Moi</a></p><header class="top"><h1>Favoris</h1></header>
    ${rows.length ? `<ul class="words">${rows.join('')}</ul>` : '<p class="empty">Aucun favori. Touche ☆ à côté d\'un mot, d\'une phrase ou d\'une leçon pour l\'ajouter ici.</p>'}</div>`;
}

export function me(el) {
  const { S, C } = app;
  const st = S.stats, set = S.settings;
  const voices = englishVoices();
  el.innerHTML = `<div class="wrap"><header class="top"><h1>Moi</h1></header>
    <div class="stats four">
      <div class="stat"><b>${learnedCount()}</b><span>mots appris</span></div>
      <div class="stat"><b>${streak(S.days)}</b><span>jours d'affilée</span></div>
      <div class="stat"><b>${S.days.length}</b><span>jours d'activité</span></div>
      <div class="stat"><b>${st.answers ? pct(st.correct / st.answers) : '–'}</b><span>sur ${plural(st.answers, 'réponse')}</span></div>
    </div>
    <p class="note">Minutes parlées, minutes d'écoute et score de prononciation : à partir des phases 2 et 3.</p>
    <div class="list"><a class="row" href="#/favs"><span><b>Favoris</b><span class="meta">${plural(Object.keys(S.fav).length, 'élément')}</span></span></a>
      <a class="row" href="#/soon/errors"><span><b>Mes erreurs fréquentes</b><span class="meta">${plural(S.errors.length, 'erreur')} gardée${S.errors.length > 1 ? 's' : ''} pour les révisions ciblées (phase 5)</span></span></a></div>

    <section class="blk"><h2>Réglages</h2>
      <label class="field">Accent<select id="accent"><option value="en-GB">Britannique</option><option value="en-US">Américain</option></select></label>
      <label class="field">Voix<select id="voice"><option value="">Automatique</option>${voices.map(v => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></label>
      ${available() ? '' : '<p class="meta">Ce navigateur ne sait pas lire à voix haute.</p>'}
      <label class="field">Vitesse de lecture <output id="rateOut">${set.rate}</output><input id="rate" type="range" min="0.6" max="1.2" step="0.05" value="${set.rate}"></label>
      <label class="field check"><input id="autoplay" type="checkbox" ${set.autoplay !== false ? 'checked' : ''}> Lire la réponse automatiquement après chaque question</label>
      <label class="field">Nouveaux mots par jour<select id="dailyNew">${[5, 10, 15, 20, 30].map(n => `<option ${n === set.dailyNew ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button id="test">Tester la voix</button>
      <p class="meta">Clés Azure, Groq et Gemini (avec un guide pour créer chaque clé gratuite) : en phase 2.</p></section>

    <section class="blk bk"><h2>Sauvegarde</h2>
      <p class="meta">Ta progression est enregistrée uniquement sur ce téléphone. Exporte-la de temps en temps (dans Fichiers, Drive, ou par mail à toi-même) : tu pourras tout restaurer sur un autre appareil.</p>
      <div class="row-btns"><button class="primary" id="bkExport">Exporter ma progression</button><label class="btn" for="bkFile">Importer un fichier</label><input type="file" id="bkFile" accept="application/json,.json" hidden></div>
      <p id="bkMsg" aria-live="polite"></p></section>
    <p class="ver">Anglais · phase 1 · données v${DATA_VERSION} · ${C.words.size} mots, ${C.lessons.size} leçons, ${C.phrases.length} phrases, ${C.verbs.length} verbes</p></div>`;

  const $ = s => el.querySelector(s);
  $('#accent').value = set.accent; $('#voice').value = set.voice;
  const upd = (k, v) => { set[k] = v; app.save(); };
  $('#accent').addEventListener('change', e => { upd('accent', e.target.value); upd('voice', ''); $('#voice').value = ''; });
  $('#voice').addEventListener('change', e => upd('voice', e.target.value));
  $('#rate').addEventListener('input', e => { upd('rate', +e.target.value); $('#rateOut').textContent = e.target.value; });
  $('#autoplay').addEventListener('change', e => upd('autoplay', e.target.checked));
  $('#dailyNew').addEventListener('change', e => upd('dailyNew', +e.target.value));
  $('#test').addEventListener('click', () => speak('Hello! This is how I sound. Is the speed comfortable for you?', set));

  const msg = t => { $('#bkMsg').textContent = t; };
  $('#bkExport').addEventListener('click', async () => {
    const name = `anglais-sauvegarde-${today()}.json`;
    const file = new File([JSON.stringify({ app: 'anglais', exported: today(), ...S }, null, 1)], name, { type: 'application/json' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Sauvegarde Anglais' }); msg('Sauvegarde partagée.'); return; }
      catch (e) { if (e.name === 'AbortError') return msg('Export annulé.'); }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    msg('Fichier ' + name + ' enregistré.');
  });
  $('#bkFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app && d.app !== 'anglais') throw new Error('app');
      const s = migrate(d);
      if (!confirm(`Remplacer ta progression actuelle par cette sauvegarde (${Object.keys(s.srs).length} éléments révisés) ?`)) return msg('Restauration annulée.');
      app.S = s; app.save(); toast('Progression restaurée.'); me(el);
    } catch { msg("Ce fichier n'est pas une sauvegarde valide de l'app."); }
  });
}
