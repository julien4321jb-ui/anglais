// Défi oral du jour et « Mes erreurs » (erreurs fréquentes transformées en exercices de révision).
import { app } from '../state.js';
import { whisper, transcribe, SpeechError } from '../core/speech.js';
import { ask, NoAIError, verifyCorrections } from '../core/ai.js';
import { hasGroq, hasAzure, hasAI } from '../core/keys.js';
import { currentLevel, markDay } from '../core/progress.js';
import { today } from '../core/dates.js';
import { clean, shuffle } from '../core/match.js';
import { logError } from '../core/store.js';
import { playRecording } from '../core/tts.js';
import { runSession } from './session.js';
import { topicOfDay, fluencyStats, groupErrors } from '../core/coach.js';
import { grammarItems, wordText, phraseItem, oralSentence, verbItem } from './items.js';
import { micHTML, bindMic } from './mic.js';
import { esc, vars, plural, speakBtn, svg } from '../ui.js';

const head = (mod, title, sub = '', crumb = '#/speak') => `<div class="hero" style="${vars(app.color(mod))}"><div class="wrap">
  <p class="crumb"><a href="${crumb}">← Retour</a></p><p class="k">${esc(mod === 'chat' ? 'Parler' : app.mod(mod).name)}</p><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div></div>`;

export function challenge(el) {
  const { C, S } = app;
  const level = currentLevel(C.units, S, app.opts());
  let shift = 0;
  const done = S.stats.challenges.filter(c => c.d === today());
  const canRecord = hasGroq() || hasAzure();
  const maxSec = hasGroq() ? 120 : 60;
  el.dataset.busy = '1';
  const draw = () => {
    const t = topicOfDay(C.challenges, level, today(), shift);
    el.innerHTML = head('chat', 'Défi du jour', 'Parle 1 à 2 minutes sur le sujet, sans t\'arrêter. Ensuite : un retour sur ta fluidité, ta grammaire, ton vocabulaire et tes erreurs habituelles.') + `<div class="wrap">
      ${done.length ? `<p class="win">Défi déjà relevé aujourd'hui ✓ Tu peux recommencer ou changer de sujet.</p>` : ''}
      ${canRecord && hasAI() ? '' : '<p class="warn">Il faut une clé Groq (ou Azure) et une IA (Gemini ou Groq) : <a href="#/keys">Moi → Clés</a>.</p>'}
      <section class="blk topic"><p class="k">${esc(t.fr)} · ${esc(t.level)}</p><p class="big-text" lang="en">${esc(t.en)} ${speakBtn(t.en)}</p>
        <p class="meta">Idées : ${t.ideas.map(esc).join(' · ')}</p><button class="linkbtn" data-a="other">Un autre sujet</button></section>
      ${micHTML('Touche pour commencer')}<p class="meta center timer">0:00 / ${Math.floor(maxSec / 60)}:00${maxSec < 120 ? ' (1 minute sans clé Groq)' : ''}</p>
      <div class="cres"></div></div>`;
    const timer = el.querySelector('.timer'); let tick = null, t0 = 0;
    const mic = bindMic(el.querySelector('.micbox'), { label: 'Touche pour commencer', maxSec,
      onStart: () => { t0 = Date.now(); tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} / ${Math.floor(maxSec / 60)}:00${s < 60 ? ' · continue encore un peu' : ''}`; }, 500); },
      onDone: async rec => { clearInterval(tick); await feedback(el.querySelector('.cres'), t, rec, level, mic); } });
    el.querySelector('[data-a=other]').onclick = () => { shift++; draw(); };
    window.addEventListener('hashchange', () => clearInterval(tick), { once: true });
  };
  draw();
}

async function feedback(box, t, rec, level, mic) {
  const { S } = app;
  if (rec.seconds < 20) { mic.set('Un peu court ! Essaie de parler au moins 30 secondes.'); }
  box.innerHTML = '<p class="meta">Transcription et analyse…</p>';
  try {
    const text = hasGroq() ? await whisper(rec.wav) : (await transcribe(rec.wav)).text;
    if (!text) throw new SpeechError('Je n\'ai rien entendu.');
    const f = fluencyStats(text, rec.seconds);
    const past = S.errors.slice(-30).filter(e => e.expected).map(e => `"${e.given || '?'}" → "${e.expected}"`).join('\n');
    const prompt = `A French-speaking learner of English (level ${level}) spoke for ${Math.round(rec.seconds)} seconds about: "${t.en}".
Transcript (speech recognition, punctuation may be wrong): """${text}"""
Speed: ${f.wpm} words per minute, ${f.fillers} hesitation words.
Recent mistakes of this learner:\n${past || '(none recorded)'}
Return JSON only:
{"fluency":{"score":0-10,"comment":"French"},"grammar":{"score":0-10,"comment":"French"},"vocabulary":{"score":0-10,"comment":"French","suggestions":[{"en":"more precise or natural word/expression for this topic","fr":"French"}]},
 "corrections":[{"said":"exact extract copied from the transcript","better":"corrected/more natural version","type":"grammar|vocabulary|natural","why":"French"}],
 "recurring":"French: which mistakes come back compared with the recent mistakes list, or an empty string",
 "summary":"French: 2 encouraging sentences and the one priority to work on"}
Rules: judge for level ${level}; only real mistakes; "said" must be copied exactly from the transcript; at most 8 corrections; never invent anything the learner did not say.`;
    const r = await ask(app.CFG.ai, 'chat', [{ role: 'user', content: prompt }], { json: true, maxTokens: 2000, temperature: 0.2 });
    const d = r.data || {};
    const corr = verifyCorrections(d.corrections, [text]);
    for (const c of corr) logError(S, { d: today(), kind: 'oral', item: 'challenge', given: c.said, expected: c.better, why: c.why, type: c.type });
    const sc = x => Math.max(0, Math.min(10, Math.round(+x?.score || 0)));
    S.stats.challenges.push({ d: today(), topic: t.en, sec: Math.round(rec.seconds), wpm: f.wpm, f: sc(d.fluency), g: sc(d.grammar), v: sc(d.vocabulary) });
    markDay(S); app.save();
    const T = { grammar: 'Grammaire', vocabulary: 'Vocabulaire', natural: 'Plus naturel' };
    const pill = (n, v) => `<span class="sc-pill ${v >= 7 ? 'g' : v >= 5 ? 'm' : 'b'}">${n} ${v}/10</span>`;
    box.innerHTML = `<h2>Ton retour</h2>
      <p class="pills">${pill('Fluidité', sc(d.fluency))}${pill('Grammaire', sc(d.grammar))}${pill('Vocabulaire', sc(d.vocabulary))}</p>
      <p class="meta">${Math.round(rec.seconds)} s · ${f.words} mots · ${f.wpm} mots par minute${f.fillers ? ` · ${plural(f.fillers, 'hésitation')} (euh, um…)` : ''} · <button class="linkbtn" data-a="mine">réécouter</button></p>
      <p>${esc(d.summary || '')}</p>
      <h3>Fluidité</h3><p>${esc(d.fluency?.comment || '')}</p>
      <h3>Grammaire</h3><p>${esc(d.grammar?.comment || '')}</p>
      <h3>Vocabulaire</h3><p>${esc(d.vocabulary?.comment || '')}</p>
      ${(d.vocabulary?.suggestions || []).length ? `<ul class="words">${d.vocabulary.suggestions.slice(0, 6).filter(s => s?.en).map(s => `<li>${speakBtn(s.en)}<span><b lang="en">${esc(s.en)}</b><small>${esc(s.fr || '')}</small></span></li>`).join('')}</ul>` : ''}
      ${d.recurring ? `<h3>Erreurs qui reviennent</h3><p>${esc(d.recurring)}</p>` : ''}
      <h3>${corr.length ? plural(corr.length, 'correction') : 'Aucune erreur relevée'}</h3>
      ${corr.map(c => `<div class="corr"><span class="tag">${esc(T[c.type] || 'Correction')}</span><p class="bad" lang="en">${esc(c.said)}</p><p class="good" lang="en">${esc(c.better)} ${speakBtn(c.better)}</p><p class="why">${esc(c.why || '')}</p></div>`).join('')}
      <details><summary>Ce que j'ai entendu</summary><p lang="en">${esc(text)}</p></details>
      <div class="acts"><a class="primary" href="#/speak">Terminer</a></div>`;
    box.querySelector('[data-a=mine]').onclick = () => playRecording(rec.wav);
    mic.set('Tu peux recommencer si tu veux.');
  } catch (e) {
    box.innerHTML = `<p class="empty">${esc(e instanceof SpeechError || e instanceof NoAIError ? e.message : 'Analyse impossible : ' + e.message)}</p>`;
  }
}

// ---------- Mes erreurs ----------
const KIND = { grammar: 'Grammaire', 'grammar-oral': 'Grammaire à l\'oral', vocab: 'Vocabulaire', 'vocab-oral': 'Prononciation de mots', translate: 'Traduction', 'translate-oral': 'Traduction à l\'oral', oral: 'Conversation et défis', verbs: 'Verbes irréguliers' };

function itemFor(g) {
  const { C } = app;
  const e = g.e;
  const resolve = res => { if (res.ok) app.S.errors = app.S.errors.filter(x => !(x.kind === g.kind && (g.kind === 'oral' ? clean(x.given || '') === g.key.slice(5) : x.item === g.item))); };
  const wrap = it => it && ({ ...it, onResult: res => { it.onResult?.(res); resolve(res); } });
  if (g.kind.startsWith('grammar')) {
    const [lid, k] = String(g.item).split('#');
    const L = C.lessons.get(lid);
    if (!L) return null;
    if (g.kind === 'grammar-oral') { const o = L.oral?.[+k.slice(1)]; return o ? wrap(oralSentence({ prompt: `<p class="sent">${esc(o[0])}</p>`, answers: o[1], recap: esc(o[0]) })) : null; }
    const idx = L.ex.findIndex((x, j) => String(x.id || j) === k);
    return idx >= 0 ? wrap(grammarItems({ ...L, ex: [L.ex[idx]] })[0]) : null;
  }
  if (g.kind.startsWith('vocab')) { const w = C.words.get(g.item); return w ? wrap(wordText(w)) : null; }
  if (g.kind.startsWith('translate')) { const p = C.phrases.find(x => x.id === String(g.item).split(':')[0]); return p ? wrap(phraseItem(p, 'en')) : null; }
  if (g.kind === 'verbs') { const v = C.verbs.find(x => x.id === g.item); return v ? wrap(verbItem(v)) : null; }
  if (g.kind === 'oral' && e.expected) {
    return wrap({ kind: 'text', lang: 'en', hint: 'Tu avais dit cette phrase. Écris-la correctement.', prompt: `<p class="sent bad" lang="en">${esc(e.given)}</p>${e.why ? `<p class="meta">${esc(e.why)}</p>` : ''}`,
      answers: [e.expected], typos: true, say: e.expected, recap: esc(e.given) });
  }
  return null;
}

export function errors(el, [sub]) {
  const { S } = app;
  const groups = groupErrors(S.errors);
  if (sub === 'run') {
    const items = groups.map(itemFor).filter(Boolean).slice(0, 15);
    if (!items.length) { location.hash = '#/errors'; return; }
    runSession(el, { color: app.color('errors'), back: '#/errors', items: shuffle(items), onDone: () => { app.save(); return '<p class="meta">Les erreurs réussies sont retirées de la liste.</p>'; } });
    return;
  }
  const byKind = {};
  for (const g of groups) (byKind[g.kind] = byKind[g.kind] || []).push(g);
  const label = g => {
    const e = g.e;
    if (e.expected && e.given) return `<span lang="en"><s>${esc(e.given)}</s> → <b>${esc(e.expected)}</b></span>`;
    if (e.expected) return `<span lang="en">${esc(e.expected)}</span>`;
    return esc(g.item);
  };
  el.innerHTML = head('errors', 'Mes erreurs', 'Tes erreurs à l\'écrit et à l\'oral sont gardées, puis transformées en exercices. Une erreur réussie en révision disparaît de la liste.') + `<div class="wrap">
    ${groups.length ? `<a class="primary big-btn" href="#/errors/run">Réviser mes erreurs (${Math.min(15, groups.length)})</a>` : '<p class="empty">Aucune erreur gardée pour l\'instant. Bravo… ou au travail ! 😉</p>'}
    ${Object.entries(byKind).map(([k, gs]) => `<h2 class="sec">${esc(KIND[k] || k)} · ${gs.length}</h2><ul class="errs">${gs.slice(0, 12).map(g => `<li>${label(g)}${g.n > 1 ? ` <span class="sc-pill b">${g.n}×</span>` : ''}${g.e.why ? `<small>${esc(g.e.why)}</small>` : ''}</li>`).join('')}</ul>`).join('')}
    <p class="meta">Les nouveaux exercices générés automatiquement (Nouveautés) ciblent aussi tes erreurs récentes.</p></div>`;
}

// ---------- Graphique de prononciation (Moi) ----------
export function pronChart(points) {
  const byDay = new Map();
  for (const p of points) { const x = byDay.get(p.d) || { n: 0, s: 0 }; x.n++; x.s += p.s; byDay.set(p.d, x); }
  const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-30).map(([d, x]) => [d, x.s / x.n]);
  if (days.length < 2) return '<p class="meta">Le graphique de ta prononciation apparaîtra après deux jours d\'exercices.</p>';
  const W = 320, H = 120, pad = 22;
  const X = i => pad + i * (W - pad * 2) / (days.length - 1), Y = v => H - pad - (v - 40) * (H - pad * 2) / 60;
  const pts = days.map(([, v], i) => `${X(i).toFixed(1)},${Y(Math.max(40, v)).toFixed(1)}`).join(' ');
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Score de prononciation moyen par jour, de ${Math.round(days[0][1])} à ${Math.round(days.at(-1)[1])}">
    ${[40, 70, 100].map(v => `<line x1="${pad}" x2="${W - pad}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="2" y="${Y(v) + 4}" class="lbl">${v}</text>`).join('')}
    <polyline points="${pts}" class="line"/>${days.map(([, v], i) => `<circle cx="${X(i)}" cy="${Y(Math.max(40, v))}" r="2.5" class="dot"/>`).join('')}</svg>
    <figcaption class="meta">Prononciation moyenne par jour (${days.length} derniers jours d'exercice) : ${Math.round(days.at(-1)[1])} / 100 au dernier jour.</figcaption></figure>`;
}
