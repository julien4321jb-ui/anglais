// Écrans « Aujourd'hui », « Parcours » et « Unité ».
import { app, PHASE } from '../state.js';
import { unitScore, currentUnit, currentLevel, streak, dueKeys, newWords, STEPS } from '../core/progress.js';
import { isLearned } from '../core/srs.js';
import { today, parse } from '../core/dates.js';
import { esc, pct, plural, vars, svg } from '../ui.js';
import { topicOfDay, groupErrors } from '../core/coach.js';

export const learnedCount = () => Object.entries(app.S.srs).filter(([k, r]) => k.startsWith('w:') && isLearned(r)).length;
const dateFr = d => parse(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** Prochaine étape à faire dans une unité, et son adresse. */
export function nextStep(u) {
  const r = app.S.units[u.id] || {};
  const ks = STEPS.filter(s => s.phase <= PHASE).map(s => s.k);
  const k = ks.find(k => !(k in r)) || [...ks].sort((a, b) => (r[a] || 0) - (r[b] || 0))[0];
  return { k, name: STEPS.find(s => s.k === k).name, href: stepHref(u, k) };
}
export function stepHref(u, k) {
  if (k === 'g') return `#/grammar/${u.grammar}?unit=${u.id}`;
  if (k === 'v') return `#/vocab/${u.vocab}?unit=${u.id}`;
  if (k === 't') return `#/translate/run?unit=${u.id}`;
  if (k === 'o') return `#/mission/${u.id}`;
  if (k === 'd') return `#/dialogues/${u.dialogue}?unit=${u.id}`;
  if (k === 'l') return `#/listening/${u.listening}?unit=${u.id}`;
  return '';
}

export function today_(el) {
  const { S, C } = app;
  const opts = app.opts();
  const u = currentUnit(C.units, S, opts);
  const due = dueKeys(S).length;
  const fresh = newWords(C.units, C.themes, S, { limit: S.settings.dailyNew, opts }).length;
  const acc = S.stats.answers ? S.stats.correct / S.stats.answers : 0;
  const lvl = currentLevel(C.units, S, opts);
  let unitCard = '';
  if (u) {
    const sc = unitScore(u.id, S, opts), nx = nextStep(u);
    unitCard = `<a class="tile wide" style="${vars(app.color('grammar'))}" href="${nx.href}">
      <span class="k">Ton parcours · ${esc(u.level)} · unité ${C.units.indexOf(u) + 1}/${C.units.length}</span>
      <h3>${esc(u.title)}</h3><span class="meta">${esc(u.sub)}</span>
      <span class="bar"><i style="width:${Math.round(sc.score * 100)}%"></i></span>
      <span class="go">${sc.started ? 'Continuer' : 'Commencer'} : ${esc(nx.name)} →</span></a>`;
  } else unitCard = `<div class="tile wide"><h3>Parcours terminé !</h3><p class="meta">Toutes les unités disponibles sont validées. Le niveau B2 arrive avec les prochaines phases.</p></div>`;
  el.innerHTML = `<div class="wrap">
    <header class="top"><div><p class="note">${esc(dateFr(today()))}</p><h1>Hello<i>!</i></h1></div><span class="lvl" title="Ton niveau actuel">${esc(lvl)}</span></header>
    <div class="stats">
      <div class="stat"><b>${streak(S.days)}</b><span>jours d'affilée</span></div>
      <div class="stat"><b>${learnedCount()}</b><span>mots appris</span></div>
      <div class="stat"><b>${S.stats.answers ? pct(acc) : '–'}</b><span>de bonnes réponses</span></div>
    </div>
    ${unitCard}
    <a class="tile wide" style="${vars(app.color('vocab'))}" href="#/review">
      <span class="k">Révisions du jour</span>
      <h3>${due || fresh ? `${due ? plural(due, 'révision') : ''}${due && fresh ? ' + ' : ''}${fresh ? plural(fresh, 'nouveau mot', 'nouveaux mots') : ''}` : 'Tout est à jour'}</h3>
      <span class="meta">${due || fresh ? 'Mots, phrases et verbes revus juste avant de les oublier.' : 'Reviens demain : tes révisions sont programmées.'}</span>
      ${due || fresh ? '<span class="go">Commencer →</span>' : ''}</a>
    <a class="tile wide" style="${vars(app.color('translate'))}" href="#/translate/run?n=5">
      <span class="k">Traduction express</span><h3>5 phrases de ton niveau</h3><span class="go">C'est parti →</span></a>
    <a class="tile wide" style="${vars(app.color('chat'))}" href="#/challenge">
      <span class="k">Défi oral du jour${S.stats.challenges.some(c => c.d === today()) ? ' ✓' : ''}</span><h3 lang="en">${esc(topicOfDay(C.challenges, currentLevel(C.units, S, opts)).en)}</h3><span class="meta">Parle 1 à 2 minutes, puis lis ton retour.</span><span class="go">Relever le défi →</span></a>
    ${S.errors.length ? `<a class="tile wide" style="${vars(app.color('errors'))}" href="#/errors"><span class="k">Mes erreurs</span><h3>${plural(groupErrors(S.errors).length, 'erreur')} à retravailler</h3><span class="go">Réviser →</span></a>` : ''}
    ${(S.gen.log || []).length > (S.gen.seenNews || 0) ? `<a class="tile wide" style="${vars(app.color('vocab'))}" href="#/news"><span class="k">Nouveautés</span><h3>Du nouveau contenu pour toi</h3><span class="go">Voir →</span></a>` : ''}
  </div>`;
}

export function parcours(el) {
  const { S, C, CFG } = app;
  const opts = app.opts();
  const cur = currentUnit(C.units, S, opts);
  el.innerHTML = `<div class="wrap"><header class="top"><h1>Parcours</h1></header>
    <p class="note">Une unité est validée à ${Math.round(CFG.unitPass * 100)} % de moyenne. Tout reste accessible librement.</p>
    ${CFG.levels.map(l => {
      const units = C.units.filter(u => u.level === l.id);
      return `<section class="level"><h2>${esc(l.name)}</h2><p class="meta">${esc(l.desc)}</p>
        ${units.length ? `<ol class="units">${units.map(u => {
          const sc = unitScore(u.id, S, opts);
          const st = sc.done ? 'done' : u === cur ? 'cur' : '';
          return `<li><a class="unit ${st}" href="#/unit/${u.id}"><span class="num">${C.units.indexOf(u) + 1}</span><span><b>${esc(u.title)}</b><span class="meta">${esc(u.sub)}</span></span><span class="sc">${sc.done ? '✓' : sc.started ? pct(sc.score) : ''}</span></a></li>`;
        }).join('')}</ol>` : '<p class="empty">Ce niveau arrive avec les prochaines phases.</p>'}</section>`;
    }).join('')}</div>`;
}

export function unit(el, [id]) {
  const { S, C } = app;
  const u = C.units.find(x => x.id === id);
  if (!u) { el.innerHTML = '<div class="wrap"><p class="empty">Unité introuvable.</p></div>'; return; }
  const r = S.units[u.id] || {}, sc = unitScore(u.id, S, app.opts());
  const lesson = C.lessons.get(u.grammar), theme = C.themes.get(u.vocab);
  const nPhr = C.phrases.filter(p => p.u === u.id).length;
  const detail = { g: lesson?.title, v: theme ? `${theme.name} · ${theme.words.length} mots` : '', t: plural(nPhr, 'phrase'), d: 'Un dialogue de la vie courante', l: 'Une écoute sans texte', o: 'Une mission à l\'oral' };
  const col = { g: 'grammar', v: 'vocab', t: 'translate', d: 'dialogues', l: 'listening', o: 'chat' };
  el.innerHTML = `<div class="wrap"><p class="crumb"><a href="#/parcours">← Parcours</a></p>
    <header><p class="k">${esc(u.level)} · unité ${C.units.indexOf(u) + 1}</p><h1>${esc(u.title)}</h1><p class="meta">${esc(u.sub)}</p></header>
    <p class="score">${sc.done ? 'Unité validée ✓' : `Score de l'unité : ${pct(sc.score)}`}</p>
    <ol class="steps">${STEPS.map(s => {
      const on = s.phase <= PHASE, m = app.mod(col[s.k]);
      const inner = `<span class="glyph">${svg(m.icon)}</span><span><b>${esc(s.name)}</b><span class="meta">${esc(detail[s.k] || '')}</span></span><span class="sc">${on ? (s.k in r ? pct(r[s.k]) : '') : `phase ${s.phase}`}</span>`;
      return `<li>${on ? `<a class="step" style="${vars(m.color)}" href="${stepHref(u, s.k)}">${inner}</a>` : `<div class="step off" style="${vars(m.color)}">${inner}</div>`}</li>`;
    }).join('')}</ol></div>`;
}
