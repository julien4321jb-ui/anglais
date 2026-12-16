// Évolution automatique : lancement en arrière-plan (sur Wi-Fi) et écran « Nouveautés ».
import { app } from '../state.js';
import { unseen, generate, stamp, THRESHOLD } from '../core/gen.js';
import { hasAI, hasAzure } from '../core/keys.js';
import { currentUnit, currentLevel } from '../core/progress.js';
import { preload } from '../core/tts.js';
import { today } from '../core/dates.js';
import { esc, plural, vars, toast } from '../ui.js';

const NAMES = { words: 'Vocabulaire', phrases: 'Traduction', grammar: 'Exercices de grammaire', dialogues: 'Dialogues', listening: 'Écoutes' };
const LINKS = { words: '#/review', phrases: '#/translate', grammar: '#/grammar', dialogues: '#/dialogues', listening: '#/listening' };
let running = false;

export function onWifi() {
  const c = navigator.connection;
  if (!c) return true; // iPhone : type de connexion inconnu
  if (c.saveData) return false;
  return !c.type || !['cellular'].includes(c.type);
}

function context(kind) {
  const { C, S } = app;
  const unit = currentUnit(C.units, S, app.opts()) || C.units.at(-1);
  const level = currentLevel(C.units, S, app.opts());
  return { C, S, level, unit, lesson: C.lessons.get(unit.grammar), titles: [...C.dialogues, ...C.listening].map(d => d.title) };
}

/** Génère un lot pour un module. Renvoie l'entrée ajoutée au journal. */
export async function runOne(kind) {
  const { S } = app;
  const ctx = context(kind);
  const r = await generate(kind, ctx, app.CFG.ai);
  const items = stamp(kind, r.items, ctx, today());
  const key = kind === 'grammar' ? 'ex' : kind;
  S.gen[key] = [...(S.gen[key] || []), ...items];
  const entry = { d: today(), kind, n: items.length, rejected: r.rejected, model: r.model, reviewer: r.reviewer || '', level: ctx.level, lesson: kind === 'grammar' ? ctx.lesson.id : undefined };
  S.gen.log = [...(S.gen.log || []), entry].slice(-200);
  app.save(); app.rebuild();
  if (hasAzure() && onWifi() && items.length) {
    const texts = kind === 'words' ? items.flatMap(w => [w.en, w.ex]) : kind === 'phrases' ? items.map(p => p.en[0])
      : kind === 'dialogues' || kind === 'listening' ? items.flatMap(d => d.lines.map(l => [l[1], Object.keys(d.who).indexOf(l[0])])) : [];
    preload(texts, S.settings).catch(() => {});
  }
  return entry;
}

/** À l'ouverture : au plus une fois par jour, deux modules au maximum, sur Wi-Fi sauf réglage contraire. */
export async function maybeEvolve() {
  const { S } = app;
  if (running || !navigator.onLine || !hasAI() || S.settings.autoGen === false) return;
  if (S.gen.last === today()) return;
  if (!onWifi() && !S.settings.genCellular) return;
  const u = unseen(app.C, S);
  const low = Object.keys(NAMES).filter(k => u[k] < THRESHOLD);
  S.gen.last = today(); app.save();
  if (!low.length) return;
  running = true;
  let added = 0;
  try {
    for (const k of low.slice(0, 2)) { try { added += (await runOne(k)).n; } catch (e) { console.warn('Génération', k, e.message); } }
  } finally { running = false; }
  if (added) toast(`${plural(added, 'nouvel élément', 'nouveaux éléments')} préparé${added > 1 ? 's' : ''} pour toi : voir « Nouveautés ».`);
}

export function news(el) {
  const { S, C } = app;
  const u = unseen(C, S);
  const log = (S.gen.log || []).slice().reverse();
  S.gen.seenNews = log.length; app.save();
  el.innerHTML = `<div class="wrap"><p class="crumb"><a href="#/me">← Moi</a></p><header class="top"><h1>Nouveautés</h1></header>
    <p class="note">Quand il te reste moins de ${THRESHOLD} éléments jamais vus dans un module, une IA en écrit de nouveaux, à ton niveau et à partir de tes erreurs récentes. Une deuxième IA relit chaque élément : ce qui n'est pas naturel, mal traduit ou pas au bon niveau est écarté. Les leçons de grammaire ne changent pas, seuls leurs exercices se renouvellent.</p>
    ${hasAI() ? '' : '<p class="warn">Il faut une clé Gemini ou Groq : <a href="#/keys">Moi → Clés</a>.</p>'}
    <h2 class="sec">Encore jamais vus</h2>
    <div class="list">${Object.keys(NAMES).map(k => `<div class="row"><span><b>${NAMES[k]}</b><span class="meta">${k === 'dialogues' || k === 'listening' ? plural(u[k] / 10, 'à découvrir', 'à découvrir') : plural(u[k], 'élément')}${u[k] < THRESHOLD ? ' · bientôt renouvelé' : ''}</span></span>${hasAI() ? `<button class="linkbtn" data-gen="${k}">Générer</button>` : ''}</div>`).join('')}</div>
    <label class="field check"><input type="checkbox" id="autoGen" ${S.settings.autoGen !== false ? 'checked' : ''}> Générer automatiquement (une fois par jour au plus)</label>
    <label class="field check"><input type="checkbox" id="genCell" ${S.settings.genCellular ? 'checked' : ''}> Aussi en données mobiles (sinon seulement en Wi-Fi)</label>
    <p class="meta gen-msg" aria-live="polite"></p>
    <h2 class="sec">Historique</h2>
    ${log.length ? `<div class="list">${log.map(e => `<a class="row" href="${LINKS[e.kind]}${e.kind === 'grammar' && e.lesson ? '/' + e.lesson : ''}"><span><b>${esc(NAMES[e.kind])} : ${plural(e.n, 'ajout')}</b><span class="meta">${esc(e.d)} · niveau ${esc(e.level)}${e.rejected ? ` · ${plural(e.rejected, 'refusé')} à la relecture` : ''} · ${esc(e.model)}${e.reviewer ? ' relu par ' + esc(e.reviewer) : ''}</span></span></a>`).join('')}</div>` : '<p class="empty">Rien de nouveau pour l\'instant : tu as encore beaucoup de contenu à découvrir.</p>'}</div>`;
  el.querySelector('#autoGen').addEventListener('change', e => { S.settings.autoGen = e.target.checked; app.save(); });
  el.querySelector('#genCell').addEventListener('change', e => { S.settings.genCellular = e.target.checked; app.save(); });
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-gen]'); if (!b || running) return;
    const msg = el.querySelector('.gen-msg');
    running = true; b.disabled = true; msg.textContent = `Génération : ${NAMES[b.dataset.gen]}… (jusqu'à une minute)`;
    try { const r = await runOne(b.dataset.gen); msg.textContent = `${plural(r.n, 'ajout')}${r.rejected ? `, ${plural(r.rejected, 'refusé')} à la relecture` : ''}.`; setTimeout(() => news(el), 1500); }
    catch (err) { msg.textContent = err.message; b.disabled = false; }
    finally { running = false; }
  });
}
