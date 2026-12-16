// Expression orale : hub « Parler », prononciation notée, shadowing, conversation avec une IA.
import { app } from '../state.js';
import { assess, transcribe, whisper, SpeechError } from '../core/speech.js';
import { ask, NoAIError, verifyCorrections } from '../core/ai.js';
import { hasAzure, hasGroq, hasAI } from '../core/keys.js';
import { speak, playRecording, lastDuration } from '../core/tts.js';
import * as tts from '../core/tts.js';
import { check, shuffle, clean } from '../core/match.js';
import { logError } from '../core/store.js';
import { currentLevel, markDay } from '../core/progress.js';
import { today } from '../core/dates.js';
import { micHTML, bindMic, wordsHTML } from './mic.js';
import { esc, rich, vars, svg, pct, plural, speakBtn, toast } from '../ui.js';

const head = (mod, title, sub = '', crumb = '#/speak') => `<div class="hero" style="${vars(app.color(mod))}"><div class="wrap">
  <p class="crumb"><a href="${crumb}">← Retour</a></p><p class="k">${esc(app.mod(mod).name)}</p><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div></div>`;
const needKeys = (what, ok) => ok ? '' : `<div class="warn"><p><b>Il manque une clé ${what}.</b> Ajoute-la dans <a href="#/me">Moi → Clés</a> (un guide explique comment la créer gratuitement).</p></div>`;
const norm = p => String(p || '').replace(/[ːˈˌ]/g, '');

// ---------- Hub ----------
export function speakHub(el) {
  const S = app.S, lvl = currentLevel(app.C.units, S, app.opts());
  const tile = id => { const m = app.mod(id); return `<a class="mod" style="${vars(m.color)}" href="#/${id}"><span class="glyph">${svg(m.icon)}</span><b>${esc(m.name)}</b></a>`; };
  const lastPron = S.stats.pron.slice(-10);
  const avg = lastPron.length ? lastPron.reduce((t, x) => t + x.s, 0) / lastPron.length : null;
  el.innerHTML = `<div class="wrap"><header class="top"><h1>Parler</h1><span class="lvl">${esc(lvl)}</span></header>
    <div class="stats"><div class="stat"><b>${Math.round(S.stats.spokenSec / 60)}</b><span>minutes parlées</span></div>
      <div class="stat"><b>${avg === null ? '–' : Math.round(avg)}</b><span>prononciation (10 derniers)</span></div>
      <div class="stat"><b>${S.chats.length}</b><span>conversations</span></div></div>
    ${needKeys('Azure (prononciation) ou Groq (conversation)', hasAzure() || hasGroq())}
    <a class="tile wide" style="${vars(app.color('chat'))}" href="#/challenge"><span class="k">Défi du jour</span><h3>Parle 1 à 2 minutes</h3><span class="meta">Un sujet par jour, un retour sur ta fluidité, ta grammaire et ton vocabulaire.</span><span class="go">Relever le défi →</span></a>
    <div class="mods">${['pron', 'shadow', 'chat', 'errors'].map(tile).join('')}</div></div>`;
}

// ---------- Prononciation ----------
function soundScore(phs) {
  const xs = phs.map(p => app.S.sounds[p]).filter(Boolean);
  const n = xs.reduce((t, x) => t + x.n, 0);
  return n ? xs.reduce((t, x) => t + x.sum, 0) / n : null;
}
function recordSounds(words) {
  for (const w of words) for (const p of w.phonemes) {
    const k = norm(p.p); if (!k) continue;
    const s = app.S.sounds[k] || (app.S.sounds[k] = { n: 0, sum: 0 });
    s.n++; s.sum += p.accuracy;
  }
}
function recordPron(score) {
  if (score == null) return;
  app.S.stats.pron.push({ d: today(), s: Math.round(score) });
  if (app.S.stats.pron.length > 2000) app.S.stats.pron.splice(0, 500);
  markDay(app.S);
}

/** Carte « écoute, dis-le, regarde ta note ». opts : { onScored(a) } */
function practiceCard(text, idx, target = []) {
  return `<div class="pcard" data-i="${idx}"><p class="ptext" lang="en">${speakBtn(text)} <span>${esc(text)}</span></p>${micHTML('Maintiens et dis la phrase')}<div class="pres"></div></div>`;
}
function resultHTML(a, target) {
  const sc = (l, v) => v == null ? '' : `<span class="sc-pill ${v >= 80 ? 'g' : v >= 60 ? 'm' : 'b'}">${l} ${Math.round(v)}</span>`;
  const targ = target.length ? a.words.flatMap(w => w.phonemes.filter(p => target.includes(norm(p.p))).map(p => ({ w: w.word, ...p }))) : [];
  const low = a.words.filter(w => w.error === 'Mispronunciation' || (w.error === 'None' && w.accuracy < 60));
  return `${wordsHTML(a.words, esc)}<p class="pills">${sc('Global', a.pron)}${sc('Précision', a.accuracy)}${sc('Fluidité', a.fluency)}${sc('Complétude', a.completeness)}</p>
    ${targ.length ? `<p class="meta">Sons travaillés : ${targ.map(t => `<span class="${t.accuracy >= 80 ? 'ok' : t.accuracy >= 60 ? '' : 'bad'}">/${esc(t.p)}/ dans « ${esc(t.w)} » ${Math.round(t.accuracy)}</span>`).join(' · ')}</p>` : ''}
    ${low.length ? `<p class="meta">À retravailler : ${low.map(w => `<b>${esc(w.word)}</b> ${speakBtn(w.word)}`).join(' ')}</p>` : ''}
    ${a.words.some(w => w.error === 'Omission') ? '<p class="meta">Mots barrés : non entendus.</p>' : ''}`;
}

export function pron(el, [id]) {
  const groups = app.C.pron;
  if (!id) {
    el.innerHTML = head('pron', 'Prononciation', 'Les sons difficiles pour un francophone, notés par Azure : un score par mot et par son.') + `<div class="wrap">
      ${needKeys('Azure', hasAzure())}
      <div class="list">${groups.map(g => { const s = soundScore(g.phonemes.map(norm));
        return `<a class="row" href="#/pron/${g.id}"><span><b>${esc(g.title)}</b><span class="meta">${esc(g.sub)}</span></span><span class="sc">${s == null ? '' : Math.round(s) + ' / 100'}</span></a>`; }).join('')}</div>
      <h2 class="sec">Mes sons</h2>${soundsTable()}</div>`;
    return;
  }
  const g = groups.find(x => x.id === id);
  if (!g) { el.innerHTML = '<div class="wrap"><p class="empty">Introuvable.</p></div>'; return; }
  const target = g.phonemes.map(norm);
  el.innerHTML = head('pron', esc(g.title), esc(g.sub), '#/pron') + `<div class="wrap lesson">
    ${needKeys('Azure', hasAzure())}
    <section class="blk">${g.tip.map(p => `<p>${rich(p)}</p>`).join('')}</section>
    <section class="blk"><h3>Paires à comparer</h3><ul class="pairs">${g.pairs.map(([a, b]) => `<li>${speakBtn(a.replace(/\s*\(.*\)/, ''))}<span lang="en">${esc(a)}</span><span class="vs">/</span>${speakBtn(b.replace(/\s*\(.*\)/, ''))}<span lang="en">${esc(b)}</span></li>`).join('')}</ul></section>
    <section class="blk"><h3>À toi</h3><p class="meta">Écoute, puis maintiens le micro et dis la phrase. Les mots en rouge sont à retravailler.</p>
      ${g.sentences.map((s, k) => practiceCard(s, k, target)).join('')}</section></div>`;
  el.querySelectorAll('.pcard').forEach(card => {
    const text = g.sentences[+card.dataset.i];
    const mic = bindMic(card.querySelector('.micbox'), { label: 'Maintiens et dis la phrase', maxSec: 25, onDone: async rec => {
      try {
        const a = await assess(rec.wav, text);
        card.querySelector('.pres').innerHTML = resultHTML(a, target);
        recordSounds(a.words); recordPron(a.pron); app.save();
        mic.set('Recommence quand tu veux.');
      } catch (e) { mic.set(e instanceof SpeechError ? e.message : 'Analyse impossible.'); }
    } });
  });
}

function soundsTable() {
  const rows = Object.entries(app.S.sounds).filter(([, v]) => v.n >= 3).map(([p, v]) => [p, v.sum / v.n, v.n]).sort((a, b) => a[1] - b[1]);
  if (!rows.length) return '<p class="empty">Fais quelques exercices : tes sons les plus difficiles apparaîtront ici.</p>';
  return `<ul class="sounds">${rows.slice(0, 12).map(([p, s, n]) => `<li><b>/${esc(p)}/</b><span class="bar sm"><i style="width:${Math.round(s)}%;background:${s >= 80 ? 'var(--ok)' : s >= 60 ? '#b7791f' : 'var(--red)'}"></i></span><span class="meta">${Math.round(s)} · ${n}×</span></li>`).join('')}</ul>`;
}

// ---------- Shadowing ----------
function shadowPool() {
  const { C, S } = app;
  const lvl = currentLevel(C.units, S, app.opts());
  const units = new Set(C.units.filter(u => u.level === lvl || u.level < lvl).map(u => u.id));
  const fromLessons = [...C.lessons.values()].filter(l => l.level <= lvl).flatMap(l => l.sections.flatMap(s => (s.ex || []).map(e => e[0])));
  const fromPhrases = C.phrases.filter(p => units.has(p.u)).map(p => p.en[0]);
  const fromDialogues = (C.dialogues || []).filter(d => d.level <= lvl).flatMap(d => d.lines.map(l => l[1]));
  return [...new Set([...fromLessons, ...fromPhrases, ...fromDialogues])].filter(t => { const n = t.split(' ').length; return n >= 4 && n <= 14; });
}

export function shadow(el) {
  const list = shuffle(shadowPool()).slice(0, 8);
  let i = 0; const scores = [];
  el.dataset.busy = '1';
  el.innerHTML = head('shadow', 'Shadowing', 'Écoute une phrase, puis répète-la tout de suite en imitant la voix : sons, rythme, mélodie.') + `<div class="wrap">${needKeys('Azure', hasAzure())}<div id="sh"></div></div>`;
  const box = el.querySelector('#sh');
  function show() {
    if (i >= list.length) {
      const avg = scores.length ? scores.reduce((t, x) => t + x, 0) / scores.length : 0;
      box.innerHTML = `<div class="end"><p class="big">${Math.round(avg)}</p><p>Score moyen sur ${plural(scores.length, 'phrase')} (prononciation et rythme).</p><div class="acts"><a class="primary" href="#/shadow" onclick="location.reload()">Nouvelle série</a><a class="ghost btnlink" href="#/speak">Terminer</a></div></div>`;
      delete el.dataset.busy; return;
    }
    const text = list[i];
    box.innerHTML = `<p class="hint">Phrase ${i + 1} / ${list.length}</p><p class="ptext big-text" lang="en">${esc(text)}</p>
      <div class="acts"><button class="primary" data-a="go">Écouter puis répéter</button></div>
      <div class="micwrap" hidden>${micHTML('Répète maintenant')}</div><div class="pres"></div><div class="acts next" hidden><button class="ghost" data-a="again">Recommencer</button><button class="primary" data-a="next">Phrase suivante</button></div>`;
    const mic = bindMic(box.querySelector('.micbox'), { label: 'Répète maintenant', maxSec: 15, silenceStop: 1.3, onDone: async rec => {
      try {
        const a = await assess(rec.wav, text);
        const spoken = a.words.filter(w => w.error !== 'Omission' && w.duration);
        const dur = spoken.length ? (spoken.at(-1).offset + spoken.at(-1).duration - spoken[0].offset) / 1e7 : rec.seconds;
        const ref = refDur || text.split(' ').length * 0.38;
        const ratio = dur / ref;
        const rhythm = Math.max(0, 100 - Math.abs(Math.log2(ratio)) * 70);
        const score = ((a.pron ?? a.accuracy ?? 0) * 0.7 + rhythm * 0.3);
        scores.push(score);
        recordSounds(a.words); recordPron(a.pron); app.save();
        const tempo = ratio > 1.25 ? 'un peu lent : essaie de lier les mots' : ratio < 0.8 ? 'un peu rapide : prends le temps d\'articuler' : 'proche du modèle 👍';
        box.querySelector('.pres').innerHTML = resultHTML(a, []) + `<p class="pills"><span class="sc-pill ${rhythm >= 80 ? 'g' : rhythm >= 60 ? 'm' : 'b'}">Rythme ${Math.round(rhythm)}</span></p><p class="meta">Ton débit : ${dur.toFixed(1)} s pour ${ref.toFixed(1)} s dans le modèle, ${tempo}.</p>
          <p>${speakBtn(text, 'Réécouter le modèle')} <button class="say" data-mine aria-label="Réécouter ma voix">${svg('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0')}</button> <span class="meta">modèle · ma voix</span></p>`;
        box.querySelector('[data-mine]').onclick = () => playRecording(rec.wav);
        box.querySelector('.next').hidden = false;
        mic.set('Tu peux recommencer, ou passer à la suite.');
      } catch (e) { mic.set(e instanceof SpeechError ? e.message : 'Analyse impossible.'); box.querySelector('.next').hidden = false; }
    } });
    let refDur = 0;
    box.querySelector('[data-a=go]').onclick = async () => {
      box.querySelector('.micwrap').hidden = true;
      await speak(text, app.S.settings);
      refDur = tts.lastDuration;
      box.querySelector('.micwrap').hidden = false;
      mic.start();
    };
    box.querySelector('[data-a=again]').onclick = () => { box.querySelector('.pres').innerHTML = ''; box.querySelector('[data-a=go]').click(); };
    box.querySelector('[data-a=next]').onclick = () => { i++; show(); };
  }
  show();
}

// ---------- Conversation avec une IA ----------
const LEVEL_STYLE = {
  A2: 'Use simple, everyday English (CEFR A2): short sentences, common words, mostly present and past simple. Speak slowly and clearly.',
  B1: 'Use clear, natural English (CEFR B1): everyday expressions, some phrasal verbs, a mix of tenses.',
  B2: 'Use natural English (CEFR B2) as you would with a fluent non-native speaker, including idioms occasionally.'
};

export function chat(el, [id]) {
  const { C } = app;
  if (!id) {
    el.innerHTML = head('chat', 'Conversation IA', 'Tu parles, l\'IA te répond à voix haute. Elle ne t\'interrompt pas : les corrections arrivent à la fin.') + `<div class="wrap">
      ${needKeys('Groq (transcription de ta voix)', hasGroq() || hasAzure())}${needKeys('Gemini ou Groq (l\'IA qui te répond)', hasAI())}
      <div class="list">${C.roleplays.map(r => `<a class="row" href="#/chat/${r.id}"><span><b>${esc(r.title)}</b><span class="meta">${esc(r.fr)}</span></span></a>`).join('')}</div>
      ${app.S.chats.length ? `<h2 class="sec">Mes derniers bilans</h2><div class="list">${app.S.chats.slice(-5).reverse().map(c => `<div class="row"><span><b>${esc(c.title)}</b><span class="meta">${esc(c.d)} · ${plural(c.turns, 'réplique')} · ${plural(c.corrections, 'correction')}</span></span></div>`).join('')}</div>` : ''}</div>`;
    return;
  }
  const rp = C.roleplays.find(r => r.id === id);
  if (!rp) { el.innerHTML = '<div class="wrap"><p class="empty">Introuvable.</p></div>'; return; }
  const level = currentLevel(C.units, app.S, app.opts());
  const system = `You are ${rp.ai}. You are role-playing with a French-speaking adult learning English, current level ${level}. Situation: ${rp.goal}
Rules:
- Stay in character the whole time and keep the conversation going: reply in 1 to 3 short sentences, then usually ask one question.
- ${LEVEL_STYLE[level] || LEVEL_STYLE.B1}
- NEVER correct the learner's mistakes and never talk about grammar or vocabulary during the conversation. Corrections come later.
- If you really cannot understand, ask them kindly to say it again in other words.
- Never speak French. No emojis, no lists, no markdown: your reply is read aloud.
- Do not invent personal facts about the learner.`;
  const msgs = [{ role: 'system', content: system }, { role: 'assistant', content: rp.opener }];
  const mine = []; // { text, wav }
  el.dataset.busy = '1';
  el.innerHTML = `<div class="chat" style="${vars(app.color('chat'))}">
    <div class="sbar"><div class="wrap"><a class="x" href="#/chat" aria-label="Quitter">✕</a><b class="ctitle">${esc(rp.title)}</b><button class="endbtn" data-a="end">Bilan</button></div></div>
    <div class="wrap"><p class="meta">${esc(rp.fr)}</p><div class="msgs" aria-live="polite"></div><div class="composer">${micHTML('Maintiens pour parler')}<button class="ghost small" data-a="hint">Je ne sais pas quoi dire</button></div><div class="bilan"></div></div></div>`;
  const box = el.querySelector('.msgs');
  const add = (who, text, k) => {
    const d = document.createElement('div'); d.className = 'msg ' + who;
    d.innerHTML = `<p lang="en">${esc(text)}</p>${who === 'ai' ? speakBtn(text, 'Réécouter') : `<button class="say" data-k="${k}" aria-label="Réécouter ma voix">${svg('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0')}</button>`}`;
    box.append(d); d.scrollIntoView({ block: 'end', behavior: 'smooth' });
  };
  box.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) playRecording(mine[+b.dataset.k].wav); });
  add('ai', rp.opener); speak(rp.opener, app.S.settings, 'en', 1);
  const mic = bindMic(el.querySelector('.composer .micbox'), { maxSec: 60, onDone: async rec => {
    try {
      const text = hasGroq() ? await whisper(rec.wav) : (await transcribe(rec.wav)).text;
      if (!text) { mic.set('Je n\'ai rien entendu. Réessaie.'); return; }
      mine.push({ text, wav: rec.wav }); add('me', text, mine.length - 1);
      msgs.push({ role: 'user', content: text });
      mic.set('L\'IA réfléchit…');
      const r = await ask(app.CFG.ai, 'chat', msgs, { maxTokens: 300, temperature: 0.8 });
      const reply = r.text.replace(/[*_#`]/g, '').trim();
      msgs.push({ role: 'assistant', content: reply }); add('ai', reply);
      mic.set('Maintiens pour répondre');
      await speak(reply, app.S.settings, 'en', 1);
    } catch (e) { mic.set(e instanceof SpeechError || e instanceof NoAIError ? e.message : 'Problème de connexion. Réessaie.'); }
  } });
  el.querySelector('[data-a=hint]').onclick = async e => {
    e.target.disabled = true;
    try {
      const r = await ask(app.CFG.ai, 'chat', [...msgs, { role: 'user', content: `(The learner is stuck. Do NOT reply in character. Suggest, in simple ${level} English, two short possible answers they could say next, separated by " / ". Nothing else.)` }], { maxTokens: 120 });
      toast('Idées : ' + r.text.trim());
    } catch (err) { toast(err.message); } finally { e.target.disabled = false; }
  };
  el.querySelector('[data-a=end]').onclick = () => debrief(el, rp, level, msgs, mine);
}

async function debrief(el, rp, level, msgs, mine) {
  const out = el.querySelector('.bilan');
  el.querySelector('.composer').hidden = true; el.querySelector('[data-a=end]').hidden = true;
  if (!mine.length) { out.innerHTML = '<p class="empty">Tu n\'as encore rien dit : pas de bilan cette fois.</p><a class="primary" href="#/chat">Retour</a>'; delete el.dataset.busy; return; }
  out.innerHTML = '<p class="meta">Préparation du bilan…</p>';
  const transcript = msgs.filter(m => m.role !== 'system').map(m => (m.role === 'user' ? 'LEARNER: ' : 'PARTNER: ') + m.content).join('\n');
  const prompt = `Here is a role-play between an English learner (French speaker, level ${level}) and a partner.\n\n${transcript}\n\nReturn JSON only:
{"corrections":[{"said":"exact words copied from a LEARNER line","better":"corrected or more natural version","type":"grammar|vocabulary|natural","why":"short explanation in French"}],
 "strengths":["1 to 3 things done well, in French"],
 "summary":"2 or 3 sentences in French: overall feedback and one priority to work on"}
Rules: only real mistakes or clearly unnatural phrasing from LEARNER lines; "said" must be copied exactly from a LEARNER line (a short extract is fine); do not correct the PARTNER; ignore transcription punctuation and capital letters; at most 8 corrections; if a sentence is correct, do not include it. Never invent anything the learner did not say.`;
  try {
    const r = await ask(app.CFG.ai, 'chat', [{ role: 'user', content: prompt }], { json: true, maxTokens: 1500, temperature: 0.2 });
    const corr = verifyCorrections(r.data.corrections, mine.map(m => m.text));
    for (const c of corr) logError(app.S, { d: today(), kind: 'oral', item: 'chat:' + rp.id, given: c.said, expected: c.better, why: c.why, type: c.type });
    app.S.chats.push({ d: today(), id: rp.id, title: rp.title, turns: mine.length, corrections: corr.length });
    if (app.S.chats.length > 200) app.S.chats.shift();
    markDay(app.S); app.save();
    const T = { grammar: 'Grammaire', vocabulary: 'Vocabulaire', natural: 'Plus naturel' };
    out.innerHTML = `<h2>Bilan</h2><p>${esc(r.data.summary || '')}</p>
      ${(r.data.strengths || []).length ? `<h3>Points forts</h3><ul>${r.data.strengths.slice(0, 3).map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      <h3>${corr.length ? plural(corr.length, 'correction') : 'Aucune erreur relevée'}</h3>
      ${corr.map((c, k) => { const src = mine.findIndex(m => clean(m.text).includes(clean(c.said)));
        return `<div class="corr"><span class="tag">${esc(T[c.type] || 'Correction')}</span><p class="bad" lang="en">${esc(c.said)} ${src >= 0 ? `<button class="say" data-k="${src}" aria-label="Réécouter ma voix">${svg('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0')}</button>` : ''}</p><p class="good" lang="en">${esc(c.better)} ${speakBtn(c.better, 'Écouter la version corrigée')}</p><p class="why">${esc(c.why || '')}</p></div>`; }).join('')}
      <p class="meta">Les corrections sont gardées dans « Mes erreurs » pour tes révisions.</p>
      <div class="acts"><a class="primary" href="#/chat">Terminer</a></div>`;
    out.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) playRecording(mine[+b.dataset.k].wav); });
  } catch (e) {
    out.innerHTML = `<p class="empty">${esc(e.message)}</p><button class="primary" data-a="retry">Réessayer le bilan</button>`;
    out.querySelector('[data-a=retry]').onclick = () => debrief(el, rp, level, msgs, mine);
    el.querySelector('.composer').hidden = false;
    return;
  }
  delete el.dataset.busy;
}
