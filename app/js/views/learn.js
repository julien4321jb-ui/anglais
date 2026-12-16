// Écrans d'apprentissage : grammaire, vocabulaire, révisions, traduction, verbes irréguliers.
import { app } from '../state.js';
import { best } from '../core/store.js';
import { currentUnit, dueKeys, newWords, activeSteps } from '../core/progress.js';
import { isDue } from '../core/srs.js';
import { shuffle } from '../core/match.js';
import { runSession } from './session.js';
import { grammarItems, wordChoice, wordChoiceFr, wordText, wordFlash, wordReview, phraseItem, verbItem, lessonOralItems, phraseOral, oralWord } from './items.js';
import { hasAzure, hasGroq } from '../core/keys.js';
import { PHASE } from '../state.js';
import { esc, rich, vars, pct, plural, speakBtn, favBtn, svg } from '../ui.js';

const unitParam = q => app.C.units.find(u => u.id === q.get('unit')) || null;
const back = (u, fallback) => u ? `#/unit/${u.id}` : fallback;
const head = (mod, title, sub = '', crumb = '') => `<div class="hero" style="${vars(app.color(mod))}"><div class="wrap">
  ${crumb ? `<p class="crumb"><a href="${crumb}">← Retour</a></p>` : ''}<p class="k">${esc(app.mod(mod).name)}</p><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div></div>`;
/** Enregistre le score d'une étape d'unité et renvoie un message si l'unité vient d'être validée. */
export function unitDone(u, k, score) {
  if (!u) return '';
  const before = app.S.units[u.id] ? { ...app.S.units[u.id] } : {};
  app.S.units[u.id] = app.S.units[u.id] || {};
  best(app.S.units[u.id], k, score);
  const pass = app.CFG.unitPass;
  const keys = activeSteps(PHASE).map(s => s.k);
  const avg = r => keys.reduce((t, s) => t + (r[s] || 0), 0) / keys.length;
  const all = r => keys.every(s => s in r);
  if (all(app.S.units[u.id]) && avg(app.S.units[u.id]) >= pass && !(all(before) && avg(before) >= pass)) {
    const nxt = currentUnit(app.C.units, app.S, app.opts());
    return `<p class="win">Unité validée ! ${nxt ? `Prochaine unité : <a href="#/unit/${nxt.id}">${esc(nxt.title)}</a>${nxt.level !== u.level ? ` — tu passes au niveau ${esc(nxt.level)} 🎉` : ''}` : ''}</p>`;
  }
  return score < pass ? `<p class="meta">Objectif : ${Math.round(pass * 100)} % pour valider l'étape. Tu peux recommencer quand tu veux.</p>` : '';
}

// ---------- Grammaire ----------
export function grammar(el, [id, sub], q) {
  const { C, S } = app;
  if (!id) {
    const byLevel = ['A2', 'B1', 'B2'].map(l => [l, [...C.lessons.values()].filter(x => x.level === l)]).filter(([, a]) => a.length);
    const order = new Map(C.units.map((u, i) => [u.grammar, i]));
    el.innerHTML = head('grammar', 'Grammaire', 'Leçons courtes, exemples à écouter, pièges des francophones.') + `<div class="wrap">
      ${byLevel.map(([l, ls]) => `<h2 class="sec">${l}</h2><div class="list">${ls.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99)).map(x =>
        `<a class="row" href="#/grammar/${x.id}"><span><b>${esc(x.title)}</b><span class="meta">${esc(x.summary)}</span></span><span class="sc">${x.id in S.lessons ? pct(S.lessons[x.id]) : ''}</span></a>`).join('')}</div>`).join('')}
      <a class="row" href="#/verbs"><span><b>Verbes irréguliers</b><span class="meta">Le tableau complet, avec audio et entraînement.</span></span></a></div>`;
    return;
  }
  const L = C.lessons.get(id);
  if (!L) { el.innerHTML = '<div class="wrap"><p class="empty">Leçon introuvable.</p></div>'; return; }
  const u = unitParam(q);
  if (sub === 'oral') {
    runSession(el, { color: app.color('grammar'), back: `#/grammar/${id}${u ? '?unit=' + u.id : ''}`, items: shuffle(lessonOralItems(L)) });
    return;
  }
  if (sub === 'ex') {
    runSession(el, { color: app.color('grammar'), back: `#/grammar/${id}${u ? '?unit=' + u.id : ''}`, items: pickEx(L),
      onDone: score => { best(S.lessons, id, score); return unitDone(u, 'g', score); } });
    return;
  }
  el.innerHTML = head('grammar', esc(L.title), esc(L.summary), back(u, '#/grammar')) + `<div class="wrap lesson">
    <p class="favline">${favBtn('g:' + id, S.fav['g:' + id])}</p>
    ${L.sections.map(s => `<section class="blk"><h3>${esc(s.h)}</h3>${s.p.map(p => `<p>${rich(p)}</p>`).join('')}
      ${s.ex?.length ? `<ul class="exs">${s.ex.map(([en, fr]) => `<li>${speakBtn(en)}<span><span lang="en">${esc(en)}</span><small>${esc(fr)}</small></span></li>`).join('')}</ul>` : ''}</section>`).join('')}
    ${L.traps?.length ? `<section class="blk traps"><h3>Pièges des francophones</h3>${L.traps.map(([bad, good, why]) =>
      `<div class="trap"><p class="bad" lang="en"><s>${esc(bad)}</s></p><p class="good" lang="en">${esc(good)} ${speakBtn(good)}</p><p class="why">${rich(why)}</p></div>`).join('')}</section>` : ''}
    <a class="primary big-btn" href="#/grammar/${id}/ex${u ? '?unit=' + u.id : ''}">Faire les exercices (${L.ex.length > 20 ? 12 : L.ex.length})</a>
    ${L.id in S.lessons ? `<p class="meta center">Meilleur score : ${pct(S.lessons[L.id])}</p>` : ''}
    ${L.oral?.length ? `<section class="blk"><h3>À l'oral</h3><p class="meta">Tu dis la phrase en anglais, l'app vérifie la forme grammaticale de ce qu'elle a entendu.${hasAzure() || hasGroq() ? '' : ' Il faut une clé Azure ou Groq (Moi → Clés).'}</p>
      <a class="primary big-btn" href="#/grammar/${id}/oral${u ? '?unit=' + u.id : ''}">Exercice oral (${L.oral.length} phrases)</a></section>` : ''}
  </div>`;
}

/** Série d'exercices : d'abord ceux jamais faits (dont les nouveaux générés), 12 au maximum. */
function pickEx(L) {
  const items = grammarItems(L);
  const fresh = L.ex.map((x, k) => !S_seen(L.id + '#' + (x.id || k)));
  const order = items.map((it, k) => [it, fresh[k] ? 0 : 1, k]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
  return order.slice(0, Math.max(12, L.ex.length > 20 ? 12 : L.ex.length));
}
const S_seen = k => !!app.S.seen['g:' + k];

// ---------- Vocabulaire ----------
export function vocab(el, [id, sub], q) {
  const { C, S } = app;
  if (!id) {
    const due = dueKeys(S, 'w:').length;
    const lvl = ['A2', 'B1', 'B2'];
    el.innerHTML = head('vocab', 'Vocabulaire', 'Des cartes par thème, révisées juste avant de les oublier.') + `<div class="wrap">
      <a class="tile wide" style="${vars(app.color('vocab'))}" href="#/review"><span class="k">Révisions</span><h3>${due ? plural(due, 'mot') + ' à revoir' : 'Session du jour'}</h3><span class="go">Commencer →</span></a>
      ${lvl.map(l => { const ts = [...C.themes.values()].filter(t => t.level === l); return ts.length ? `<h2 class="sec">${l}</h2><div class="list">${ts.map(t => {
        const seen = t.words.filter(w => S.srs['w:' + w.id]).length;
        return `<a class="row" href="#/vocab/${t.id}"><span><b>${esc(t.name)}</b><span class="meta">${plural(t.words.length, 'mot')} · ${seen} vu${seen > 1 ? 's' : ''}</span></span><span class="bar sm"><i style="width:${Math.round(seen / t.words.length * 100)}%"></i></span></a>`;
      }).join('')}</div>` : ''; }).join('')}</div>`;
    return;
  }
  const T = C.themes.get(id);
  if (!T) { el.innerHTML = '<div class="wrap"><p class="empty">Thème introuvable.</p></div>'; return; }
  const u = unitParam(q);
  if (sub === 'quiz') {
    const pick = shuffle(T.words).slice(0, 12);
    const items = pick.map(w => { const r = S.srs['w:' + w.id]; return !r ? wordChoiceFr(w, T.words) : r.n >= 2 ? wordText(w) : wordChoice(w, T.words); });
    runSession(el, { color: app.color('vocab'), back: `#/vocab/${id}${u ? '?unit=' + u.id : ''}`, items, onDone: score => unitDone(u, 'v', score) });
    return;
  }
  el.innerHTML = head('vocab', esc(T.name), `${T.level} · ${plural(T.words.length, 'mot')}`, back(u, '#/vocab')) + `<div class="wrap">
    <a class="primary big-btn" href="#/vocab/${id}/quiz${u ? '?unit=' + u.id : ''}">Quiz du thème (12 mots)</a>
    <ul class="words">${T.words.map(w => { const r = S.srs['w:' + w.id];
      return `<li>${speakBtn(w.en.split('/')[0].trim())}<span><b lang="en">${esc(w.en)}</b> <span class="fr">${esc(w.fr)}</span>${w.ex ? `<small lang="en">${esc(w.ex)}</small>` : ''}</span><span class="side">${r ? (r.n >= 2 ? '<span class="ok">✓</span>' : '<span class="dot"></span>') : ''}${favBtn('w:' + w.id, S.fav['w:' + w.id])}</span></li>`; }).join('')}</ul></div>`;
}

// ---------- Révisions du jour ----------
export function review(el) {
  const { C, S } = app;
  const pool = w => C.themes.get(w.theme)?.words || [];
  const keys = dueKeys(S).sort((a, b) => S.srs[a].due.localeCompare(S.srs[b].due));
  const phr = new Map(C.phrases.map(p => [p.id, p])), vb = new Map(C.verbs.map(v => [v.id, v]));
  const items = [];
  for (const k of keys) {
    const [t, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
    if (t === 'w' && C.words.has(id)) items.push(wordReview(C.words.get(id), pool(C.words.get(id))));
    if (t === 'p' && phr.has(id)) items.push(phraseItem(phr.get(id), items.length % 2 ? 'fr' : 'en'));
    if (t === 'iv' && vb.has(id)) items.push(verbItem(vb.get(id)));
  }
  const MAX = 40;
  const due = items.slice(0, MAX);
  const fresh = newWords(C.units, C.themes, S, { limit: S.settings.dailyNew, opts: app.opts() });
  const room = Math.max(0, MAX - due.length);
  const add = fresh.slice(0, room);
  // Les nouveaux mots : découverte, puis une question de contrôle à la fin de la série.
  const list = [...due, ...add.map(wordFlash), ...shuffle(add).map(w => wordChoice(w, pool(w)))];
  runSession(el, { color: app.color('vocab'), back: '#/', items: list,
    onDone: () => items.length > MAX ? `<p class="meta">Encore ${plural(items.length - MAX, 'révision')} en attente : relance une session quand tu veux.</p>` : '' });
}

// ---------- Traduction ----------
export function translate(el, [sub], q) {
  const { C, S } = app;
  const u = unitParam(q);
  if (sub === 'run') {
    const dir = q.get('dir') || 'mix';
    let pool;
    if (u) pool = C.phrases.filter(p => p.u === u.id);
    else {
      const cur = currentUnit(C.units, S, app.opts());
      const upto = new Set(C.units.slice(0, (cur ? C.units.indexOf(cur) : C.units.length - 1) + 1).map(x => x.id));
      const level = q.get('level');
      pool = C.phrases.filter(p => level ? C.units.find(x => x.id === p.u)?.level === level : upto.has(p.u));
      // D'abord ce qui est dû, puis ce qui n'a jamais été vu, puis le reste.
      const rank = p => { const r = S.srs['p:' + p.id]; return !r ? 1 : isDue(r) ? 0 : 2; };
      pool = shuffle(pool).sort((a, b) => rank(a) - rank(b)).slice(0, +q.get('n') || 10);
    }
    const oral = q.get('mode') === 'oral';
    const items = shuffle(pool).map((p, k) => oral ? phraseOral(p) : phraseItem(p, dir === 'mix' ? (k % 2 ? 'fr' : 'en') : dir));
    runSession(el, { color: app.color('translate'), back: u ? `#/unit/${u.id}` : '#/translate', items, onDone: score => unitDone(u, 't', score) });
    return;
  }
  const levels = [...new Set(C.units.map(x => x.level))];
  el.innerHTML = head('translate', 'Traduction', 'Des phrases dans les deux sens. Correction tolérante : majuscules, ponctuation et contractions n\'ont pas d\'importance.') + `<div class="wrap">
    <h2 class="sec">Sens</h2><div class="seg" role="radiogroup" aria-label="Sens de traduction">
      ${[['mix', 'Les deux'], ['en', 'Français → anglais'], ['fr', 'Anglais → français']].map(([v, n], k) => `<label><input type="radio" name="dir" value="${v}" ${k ? '' : 'checked'}> ${n}</label>`).join('')}</div>
    <h2 class="sec">Phrases</h2><div class="list">
      <button class="row" data-go="n=10"><span><b>Mon niveau</b><span class="meta">10 phrases des unités déjà ouvertes, révisions d'abord</span></span></button>
      ${levels.map(l => `<button class="row" data-go="level=${l}&n=10"><span><b>Niveau ${l}</b><span class="meta">10 phrases au hasard</span></span></button>`).join('')}
    </div>
    <h2 class="sec">Mode</h2><div class="seg" role="radiogroup" aria-label="Mode de réponse"><label><input type="radio" name="mode" value="write" checked> À l'écrit</label><label><input type="radio" name="mode" value="oral"> À l'oral</label></div>
    <p class="meta">À l'oral, tu dis la traduction anglaise de la phrase française (micro et clé Azure ou Groq nécessaires).</p></div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    const mode = el.querySelector('input[name=mode]:checked').value;
    location.hash = `#/translate/run?${b.dataset.go}&dir=${mode === 'oral' ? 'en' : el.querySelector('input[name=dir]:checked').value}${mode === 'oral' ? '&mode=oral' : ''}`;
  });
}

// ---------- Verbes irréguliers ----------
export function verbs(el, [sub]) {
  const { C, S } = app;
  if (sub === 'drill') {
    const rank = v => { const r = S.srs['iv:' + v.id]; return !r ? 1 : isDue(r) ? 0 : 2; };
    const pick = C.verbs.map((v, i) => [v, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).slice(0, 10).map(x => x[0]);
    runSession(el, { color: app.color('verbs'), back: '#/verbs', items: shuffle(pick).map(verbItem) });
    return;
  }
  el.innerHTML = head('verbs', 'Verbes irréguliers', `${C.verbs.length} verbes, des plus courants aux plus rares. Touche une ligne pour l'écouter.`, '#/grammar') + `<div class="wrap">
    <a class="primary big-btn" href="#/verbs/drill">S'entraîner (10 verbes)</a>
    <input id="vq" class="search" type="search" placeholder="Chercher un verbe (anglais ou français)" aria-label="Chercher un verbe" autocomplete="off">
    <table class="verbs"><thead><tr><th>Base</th><th>Prétérit</th><th>Participe</th></tr></thead><tbody>
    ${C.verbs.map(v => { const r = S.srs['iv:' + v.id];
      return `<tr data-say="${esc(`${v.base}, ${v.past.split('/')[0]}, ${v.pp.split('/')[0]}`)}" data-k="${esc((v.base + ' ' + v.past + ' ' + v.pp + ' ' + v.fr).toLowerCase())}" tabindex="0">
      <td lang="en"><b>${esc(v.base)}</b>${r && r.n >= 2 ? ' <span class="ok">✓</span>' : ''}<small>${esc(v.fr)}</small></td><td lang="en">${esc(v.past)}</td><td lang="en">${esc(v.pp)}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  el.querySelector('#vq').addEventListener('input', e => {
    const t = e.target.value.trim().toLowerCase();
    el.querySelectorAll('tbody tr').forEach(tr => { tr.hidden = !!t && !tr.dataset.k.includes(t); });
  });
  el.querySelector('tbody').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.say) e.target.click(); });
}

// ---------- Mission orale d'une unité ----------
export function mission(el, [id]) {
  const { C } = app;
  const u = C.units.find(x => x.id === id);
  if (!u) { el.innerHTML = '<div class="wrap"><p class="empty">Unité introuvable.</p></div>'; return; }
  const L = C.lessons.get(u.grammar), T = C.themes.get(u.vocab);
  const items = [
    ...shuffle(lessonOralItems(L)).slice(0, 4),
    ...shuffle(C.phrases.filter(p => p.u === u.id)).slice(0, 4).map(phraseOral),
    ...shuffle(T ? T.words : []).slice(0, 4).map(oralWord)
  ];
  runSession(el, { color: app.color('chat'), back: `#/unit/${u.id}`, items, onDone: score => unitDone(u, 'o', score) });
}
