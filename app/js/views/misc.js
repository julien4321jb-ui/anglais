// Écrans « Modules » (avec recherche), « Parler », « Moi » (stats, réglages, sauvegarde), « Favoris », « Bientôt ».
import { app, PHASE } from '../state.js';
import { migrate, DATA_VERSION } from '../core/store.js';
import { streak } from '../core/progress.js';
import { today } from '../core/dates.js';
import { englishVoices, available, speak } from '../core/tts.js';
import { getKeys, setKeys, hasAzure, hasGroq, hasGemini } from '../core/keys.js';
import { testAzure, testGroq, testGemini, ttsCacheSize, clearTtsCache } from '../core/speech.js';
import { esc, vars, svg, pct, plural, speakBtn, favBtn, toast } from '../ui.js';
import { learnedCount } from './home.js';
import { pronChart } from './practice.js';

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

export function soon(el, [id]) {
  const m = app.mod(id) || (id === 'challenge' ? { name: 'Défi du jour', phase: 5, color: app.color('chat') } : { name: 'Ce module', phase: 2, color: '#45474d', icon: '' });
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
    <div class="stats"><div class="stat"><b>${Math.round(st.spokenSec / 60)}</b><span>minutes parlées</span></div><div class="stat"><b>${Math.round(st.listenedSec / 60)}</b><span>minutes d'écoute</span></div><div class="stat"><b>${st.pron.length ? Math.round(st.pron.slice(-10).reduce((t, x) => t + x.s, 0) / Math.min(10, st.pron.length)) : '–'}</b><span>prononciation</span></div></div>
    ${pronChart(st.pron)}
    ${st.challenges.length ? `<p class="meta">${plural(st.challenges.length, 'défi oral relevé', 'défis oraux relevés')} · dernier : fluidité ${st.challenges.at(-1).f}/10, grammaire ${st.challenges.at(-1).g}/10, vocabulaire ${st.challenges.at(-1).v}/10, ${st.challenges.at(-1).wpm} mots/min</p>` : ''}
    <div class="list"><a class="row" href="#/keys"><span><b>Clés des services vocaux et IA</b><span class="meta">${[hasAzure() && 'Azure', hasGroq() && 'Groq', hasGemini() && 'Gemini'].filter(Boolean).join(', ') || 'Aucune clé : à configurer pour parler avec l\'app'}</span></span></a><a class="row" href="#/news"><span><b>Nouveautés</b><span class="meta">${(S.gen.log || []).length ? plural(S.gen.log.reduce((t, e) => t + e.n, 0), 'élément ajouté', 'éléments ajoutés') + ' pour toi' : 'Contenu créé automatiquement pour toi'}</span></span></a><a class="row" href="#/favs"><span><b>Favoris</b><span class="meta">${plural(Object.keys(S.fav).length, 'élément')}</span></span></a>
      <a class="row" href="#/errors"><span><b>Mes erreurs fréquentes</b><span class="meta">${plural(S.errors.length, 'erreur')} gardée${S.errors.length > 1 ? 's' : ''} pour les révisions ciblées</span></span></a></div>

    <section class="blk"><h2>Réglages</h2>
      <label class="field">Accent<select id="accent"><option value="en-GB">Britannique</option><option value="en-US">Américain</option></select></label>
      <label class="field">Voix<select id="voice"><option value="">Automatique</option>${voices.map(v => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></label>
      ${available() ? '' : '<p class="meta">Ce navigateur ne sait pas lire à voix haute.</p>'}
      <label class="field">Vitesse de lecture <output id="rateOut">${set.rate}</output><input id="rate" type="range" min="0.6" max="1.2" step="0.05" value="${set.rate}"></label>
      <label class="field check"><input id="neural" type="checkbox" ${set.neural !== false ? 'checked' : ''}> Voix naturelle Azure quand une clé est enregistrée (sinon voix du téléphone)</label>
      <label class="field check"><input id="autoplay" type="checkbox" ${set.autoplay !== false ? 'checked' : ''}> Lire la réponse automatiquement après chaque question</label>
      <label class="field">Nouveaux mots par jour<select id="dailyNew">${[5, 10, 15, 20, 30].map(n => `<option ${n === set.dailyNew ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button id="test">Tester la voix</button>
      <p class="meta" id="ttsCache"></p></section>

    <section class="blk bk"><h2>Sauvegarde</h2>
      <p class="meta">Ta progression est enregistrée uniquement sur ce téléphone. Exporte-la de temps en temps (dans Fichiers, Drive, ou par mail à toi-même) : tu pourras tout restaurer sur un autre appareil.</p>
      <div class="row-btns"><button class="primary" id="bkExport">Exporter ma progression</button><label class="btn" for="bkFile">Importer un fichier</label><input type="file" id="bkFile" accept="application/json,.json" hidden></div>
      <p id="bkMsg" aria-live="polite"></p></section>
    <p class="ver">Anglais · phase ${PHASE} · données v${DATA_VERSION} · ${C.words.size} mots, ${C.lessons.size} leçons, ${C.phrases.length} phrases, ${C.verbs.length} verbes</p></div>`;

  const $ = s => el.querySelector(s);
  $('#accent').value = set.accent; $('#voice').value = set.voice;
  const upd = (k, v) => { set[k] = v; app.save(); };
  $('#accent').addEventListener('change', e => { upd('accent', e.target.value); upd('voice', ''); $('#voice').value = ''; });
  $('#voice').addEventListener('change', e => upd('voice', e.target.value));
  $('#rate').addEventListener('input', e => { upd('rate', +e.target.value); $('#rateOut').textContent = e.target.value; });
  $('#neural').addEventListener('change', e => upd('neural', e.target.checked));
  ttsCacheSize().then(c => { if (c.n) $('#ttsCache').innerHTML = `Voix naturelles gardées pour le hors ligne : ${plural(c.n, 'phrase')} (${(c.bytes / 1048576).toFixed(1)} Mo). <button class="linkbtn" id="ttsClear">Vider</button>`; $('#ttsClear')?.addEventListener('click', async () => { await clearTtsCache(); $('#ttsCache').textContent = 'Cache des voix vidé.'; }); }).catch(() => {});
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

// ---------- Clés API, avec un guide pour créer chaque clé gratuite ----------
const GUIDES = [
  { id: 'azure', name: 'Azure Speech', use: 'Prononciation notée mot par mot et son par son, reconnaissance de ta voix, voix naturelles.',
    free: 'Offre gratuite F0 : 5 heures de reconnaissance vocale par mois (la notation de prononciation est comptée dedans) et 500 000 caractères de voix naturelle par mois. Pas de facturation possible avec l\'offre F0 : au-delà, le service refuse simplement jusqu\'au mois suivant.',
    steps: ['Va sur <b>portal.azure.com</b> et connecte-toi avec un compte Microsoft (ou crée un compte Azure gratuit ; Microsoft peut demander une carte pour vérifier ton identité).',
      'En haut, cherche <b>« Speech »</b> (ou « Services Speech ») puis touche <b>Créer</b>.',
      'Groupe de ressources : <b>Créer</b>, nomme-le « anglais ». Région : <b>West Europe</b> (ou France Central). Nom : par exemple « anglais-voix ». Niveau tarifaire : <b>Free F0</b>.',
      'Touche <b>Vérifier + créer</b>, puis <b>Créer</b>. Attends la fin du déploiement et ouvre la ressource.',
      'Dans le menu, ouvre <b>Clés et point de terminaison</b>. Copie <b>Clé 1</b> et l\'<b>Emplacement/Région</b> (ex. « francecentral ») ci-dessous.'],
    fields: [['azureKey', 'Clé 1', 'password'], ['azureRegion', 'Région (ex. francecentral)', 'text']], test: testAzure },
  { id: 'groq', name: 'Groq', use: 'Transcription de ta voix (Whisper) pour la conversation et le défi du jour, et IA de conversation de secours.',
    free: 'Gratuit sans carte bancaire, avec des limites par minute et par jour (le détail est sur console.groq.com/settings/limits).',
    steps: ['Va sur <b>console.groq.com</b> et crée un compte (Google ou e-mail).', 'Dans le menu, ouvre <b>API Keys</b> puis <b>Create API Key</b>. Nomme-la « anglais ».', 'Copie la clé (elle commence par <b>gsk_</b>) : elle ne sera plus affichée ensuite.'],
    fields: [['groqKey', 'Clé Groq', 'password']], test: testGroq },
  { id: 'gemini', name: 'Gemini (Google)', use: 'IA de conversation et des bilans, et relecture des contenus générés.',
    free: 'Gratuit sans carte bancaire, avec des limites par minute et par jour. Avec l\'offre gratuite, Google peut utiliser ce que tu envoies pour améliorer ses produits : n\'y mets rien de personnel.',
    steps: ['Va sur <b>aistudio.google.com</b> et connecte-toi avec ton compte Google.', 'Touche <b>Get API key</b> puis <b>Create API key</b> (accepte de créer un projet si c\'est demandé).', 'Copie la clé (elle commence par <b>AIza</b> ou <b>AQ.</b>). Tu peux la retrouver plus tard avec le bouton « Copier la clé ».'],
    fields: [['geminiKey', 'Clé Gemini', 'password']], test: testGemini }
];

export function keys(el) {
  const k = getKeys();
  el.innerHTML = `<div class="wrap"><p class="crumb"><a href="#/me">← Moi</a></p><header class="top"><h1>Clés</h1></header>
    <p class="note">Les clés restent <b>uniquement sur ce téléphone</b> : elles ne sont ni dans la sauvegarde exportée, ni envoyées ailleurs qu'au service concerné. Pour tout faire, il faut <b>Azure</b> et au moins une IA (<b>Gemini</b> ou <b>Groq</b>) ; les deux IA ensemble permettent la relecture croisée des contenus générés.</p>
    ${GUIDES.map(g => `<section class="blk key" data-g="${g.id}"><h2>${esc(g.name)} <span class="kstate">${g.fields.every(([f]) => k[f]) ? '✓ enregistrée' : ''}</span></h2>
      <p>${esc(g.use)}</p><p class="meta">${esc(g.free)}</p>
      <details><summary>Créer ma clé gratuite (pas à pas)</summary><ol>${g.steps.map(s => `<li>${s}</li>`).join('')}</ol></details>
      ${g.fields.map(([f, l, t]) => `<label class="field">${esc(l)}<input data-f="${f}" type="${t}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(k[f] || '')}"></label>`).join('')}
      <div class="row-btns"><button class="primary" data-a="save">Enregistrer et tester</button>${g.fields.some(([f]) => k[f]) ? '<button data-a="del">Effacer</button>' : ''}</div><p class="kmsg" aria-live="polite"></p></section>`).join('')}</div>`;
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const sec = b.closest('[data-g]'), g = GUIDES.find(x => x.id === sec.dataset.g), msg = sec.querySelector('.kmsg');
    const cur = getKeys();
    if (b.dataset.a === 'del') { g.fields.forEach(([f]) => delete cur[f]); setKeys(cur); toast('Clé effacée.'); keys(el); return; }
    const vals = Object.fromEntries(g.fields.map(([f]) => [f, sec.querySelector(`[data-f=${f}]`).value.trim()]));
    if (vals.azureRegion) vals.azureRegion = vals.azureRegion.toLowerCase().replace(/\s+/g, '');
    if (Object.values(vals).some(v => !v)) { msg.textContent = 'Remplis tous les champs.'; return; }
    b.disabled = true; msg.textContent = 'Test en cours…';
    let ok = false;
    try { ok = await g.test(vals); } catch { msg.textContent = 'Pas de connexion : clé enregistrée sans test.'; }
    setKeys({ ...cur, ...vals });
    if (ok) { msg.textContent = '✓ La clé fonctionne.'; sec.querySelector('.kstate').textContent = '✓ enregistrée'; }
    else if (msg.textContent === 'Test en cours…') msg.textContent = 'La clé a été refusée. Vérifie-la (et la région pour Azure).';
    b.disabled = false;
  });
}
