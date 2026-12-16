// Compréhension orale : dialogues (texte, traduction, audio), écoutes sans le texte, podcasts en streaming.
import { app } from '../state.js';
import { best } from '../core/store.js';
import { speak, stop as stopAudio } from '../core/tts.js';
import { shuffle, clean } from '../core/match.js';
import { slug } from '../core/content.js';
import { markDay } from '../core/progress.js';
import { hasGroq, hasAI, getKeys } from '../core/keys.js';
import { ask, NoAIError } from '../core/ai.js';
import { transcribe, whisper, SpeechError } from '../core/speech.js';
import { runSession } from './session.js';
import { unitDone } from './learn.js';
import { esc, vars, pct, plural, svg, toast } from '../ui.js';

const unitParam = q => app.C.units.find(u => u.id === q.get('unit')) || null;
const head = (mod, title, sub = '', crumb = '') => `<div class="hero" style="${vars(app.color(mod))}"><div class="wrap">
  ${crumb ? `<p class="crumb"><a href="${crumb}">← Retour</a></p>` : ''}<p class="k">${esc(app.mod(mod).name)}</p><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div></div>`;
const SPEEDS = [[0.75, '0,75×'], [1, '1×'], [1.25, '1,25×']];
const speedSeg = cur => `<div class="seg speed" role="radiogroup" aria-label="Vitesse">${SPEEDS.map(([v, n]) => `<label><input type="radio" name="speed" value="${v}" ${v === cur ? 'checked' : ''}> ${n}</label>`).join('')}</div>`;
const fmt = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const findItem = id => app.C.dialogues.find(d => d.id === id) || app.C.listening.find(d => d.id === id);

/** Questions à choix multiple ; la première option est la bonne dans les fichiers, l'ordre est mélangé ici. */
export function mcqItems(qs, seed = 1) {
  return qs.map((x, k) => {
    const options = shuffle(x.o, seed * 31 + k);
    return { kind: 'choice', hint: 'Compréhension', prompt: `<p class="sent" lang="en">${esc(x.q)}</p>`, options, correct: options.indexOf(x.o[0]) };
  });
}

/** Lit des répliques à la suite, chaque personnage avec sa voix. Renvoie { stop() }. */
function player(lines, who, rate, onLine) {
  let alive = true;
  const order = Object.keys(who);
  (async () => {
    for (const [k, [spk, en]] of lines.entries()) {
      if (!alive) return;
      onLine?.(k);
      const t0 = Date.now();
      await speak(en, { ...app.S.settings, rate: (app.S.settings.rate || 0.95) * rate }, 'en', order.indexOf(spk));
      app.S.stats.listenedSec += (Date.now() - t0) / 1000;
      await new Promise(r => setTimeout(r, 350));
    }
    if (alive) onLine?.(-1);
    app.save();
  })();
  return { stop() { alive = false; stopAudio(); onLine?.(-1); } };
}

const transcriptHTML = d => `<ol class="dlg">${d.lines.map(([s, en, fr], k) => `<li data-k="${k}"><b>${esc(d.who[s] || s)}</b><span><span lang="en" class="en">${esc(en)}</span><small class="tr">${esc(fr)}</small></span></li>`).join('')}</ol>`;

// ---------- Dialogues ----------
export function dialogues(el, [id, sub], q) {
  const { C, S } = app;
  const u = unitParam(q);
  if (!id) {
    el.innerHTML = head('dialogues', 'Dialogues', 'Des conversations de tous les jours : écoute, lis, comprends, puis réponds aux questions.') + `<div class="wrap">
      ${['A2', 'B1'].map(l => `<h2 class="sec">Niveau ${l}</h2><div class="list">${C.dialogues.filter(d => d.level === l).map(d => `<a class="row" href="#/dialogues/${d.id}"><span><b>${esc(d.title)}</b><span class="meta">${esc(d.fr)}</span></span><span class="sc">${'d:' + d.id in S.lessons ? pct(S.lessons['d:' + d.id]) : ''}</span></a>`).join('')}</div>`).join('')}</div>`;
    return;
  }
  const d = C.dialogues.find(x => x.id === id);
  if (!d) { el.innerHTML = '<div class="wrap"><p class="empty">Dialogue introuvable.</p></div>'; return; }
  const back = `#/dialogues/${id}${u ? '?unit=' + u.id : ''}`;
  if (sub === 'q') {
    runSession(el, { color: app.color('dialogues'), back, items: mcqItems(d.q, id.length),
      onDone: score => { best(S.lessons, 'd:' + id, score); markDay(S); return unitDone(u, 'd', score); } });
    return;
  }
  let rate = 1, play = null;
  el.dataset.busy = '1';
  el.innerHTML = head('dialogues', esc(d.title), esc(d.fr), u ? `#/unit/${u.id}` : '#/dialogues') + `<div class="wrap">
    <div class="ctrls"><button class="primary" data-a="play">▶ Écouter le dialogue</button>${speedSeg(1)}</div>
    <label class="field check"><input type="checkbox" id="showTr"> Afficher la traduction</label>
    <p class="meta">Touche une réplique pour l'écouter seule.</p>
    <div class="trwrap hide-tr">${transcriptHTML(d)}</div>
    <a class="primary big-btn" href="#/dialogues/${id}/q${u ? '?unit=' + u.id : ''}">Répondre aux questions (${d.q.length})</a>
    <p class="center"><a href="#/listening/${id}${u ? '?unit=' + u.id : ''}">Ou : l'écouter sans le texte</a></p></div>`;
  const lis = el.querySelectorAll('.dlg li'), btn = el.querySelector('[data-a=play]');
  const mark = k => { lis.forEach((li, j) => li.classList.toggle('now', j === k)); if (k < 0) { btn.textContent = '▶ Écouter le dialogue'; play = null; } };
  btn.onclick = () => { if (play) { play.stop(); return; } btn.textContent = '■ Arrêter'; play = player(d.lines, d.who, rate, mark); };
  el.querySelector('.speed').addEventListener('change', e => { rate = +e.target.value; });
  el.querySelector('#showTr').addEventListener('change', e => el.querySelector('.trwrap').classList.toggle('hide-tr', !e.target.checked));
  el.querySelector('.dlg').addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li) return;
    play?.stop();
    const [spk, en] = d.lines[+li.dataset.k];
    speak(en, { ...app.S.settings, rate: (app.S.settings.rate || 0.95) * rate }, 'en', Object.keys(d.who).indexOf(spk));
  });
  window.addEventListener('hashchange', () => play?.stop(), { once: true });
}

// ---------- Écoute sans le texte ----------
export function listening(el, [id, sub], q) {
  const { C, S } = app;
  const u = unitParam(q);
  if (!id) {
    el.innerHTML = head('listening', 'Écoute', 'Écoute sans lire, autant de fois que tu veux, puis réponds. Le texte et la traduction apparaissent à la fin.') + `<div class="wrap">
      <a class="tile wide" style="${vars(app.color('podcasts'))}" href="#/podcasts"><span class="k">Podcasts</span><h3>De vrais épisodes en anglais</h3><span class="meta">BBC, ESL Pod, VOA… en streaming, avec transcription et questions.</span><span class="go">Ouvrir →</span></a>
      ${['A2', 'B1'].map(l => `<h2 class="sec">Niveau ${l}</h2><div class="list">${C.listening.filter(d => d.level === l).map(d => `<a class="row" href="#/listening/${d.id}"><span><b>${esc(d.title)}</b><span class="meta">${esc(d.fr)}</span></span><span class="sc">${'l:' + d.id in S.lessons ? pct(S.lessons['l:' + d.id]) : ''}</span></a>`).join('')}</div>`).join('')}
      <p class="meta">Tous les <a href="#/dialogues">dialogues</a> peuvent aussi s'écouter sans le texte.</p></div>`;
    return;
  }
  const d = findItem(id);
  if (!d) { el.innerHTML = '<div class="wrap"><p class="empty">Introuvable.</p></div>'; return; }
  const back = `#/listening/${id}${u ? '?unit=' + u.id : ''}`;
  if (sub === 'q') {
    runSession(el, { color: app.color('listening'), back, items: mcqItems(d.q, id.length + 7),
      onDone: score => { best(S.lessons, 'l:' + id, score); markDay(S);
        return unitDone(u, id.startsWith('l-') ? 'l' : 'd', score) + `<details class="blk"><summary>Voir le texte et la traduction</summary>${transcriptHTML(d)}</details>`; } });
    return;
  }
  let rate = 1, play = null, plays = 0;
  el.dataset.busy = '1';
  el.innerHTML = head('listening', esc(d.title), esc(d.fr), u ? `#/unit/${u.id}` : '#/listening') + `<div class="wrap">
    <p class="meta">Lis d'abord les questions, puis écoute. Pas de texte : seulement tes oreilles !</p>
    <ol class="qprev">${d.q.map(x => `<li lang="en">${esc(x.q)}</li>`).join('')}</ol>
    <div class="ctrls"><button class="primary" data-a="play">▶ Écouter</button>${speedSeg(1)}</div><p class="meta plays"></p>
    <a class="primary big-btn" href="#/listening/${id}/q${u ? '?unit=' + u.id : ''}">Je réponds aux questions</a></div>`;
  const btn = el.querySelector('[data-a=play]');
  btn.onclick = () => {
    if (play) { play.stop(); return; }
    btn.textContent = '■ Arrêter';
    play = player(d.lines, d.who, rate, k => { if (k < 0) { btn.textContent = '▶ Réécouter'; play = null; el.querySelector('.plays').textContent = `Écouté ${plural(++plays, 'fois', 'fois')}.`; } });
  };
  el.querySelector('.speed').addEventListener('change', e => { rate = +e.target.value; });
  window.addEventListener('hashchange', () => play?.stop(), { once: true });
}

// ---------- Podcasts ----------
const POD_CACHE = 'anglais-podcasts';
const podKey = id => new Request(`${location.origin}/__pod/${id}.json`);
async function podGet(id) { try { const r = await (await caches.open(POD_CACHE)).match(podKey(id)); return r ? r.json() : null; } catch { return null; } }
async function podPut(id, data) { await (await caches.open(POD_CACHE)).put(podKey(id), new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } })); }

async function groqTranscribeUrl(url) {
  const k = getKeys();
  const fd = new FormData();
  fd.append('url', url); fd.append('model', app.CFG.ai.whisper || 'whisper-large-v3-turbo'); fd.append('language', 'en');
  fd.append('response_format', 'verbose_json'); fd.append('timestamp_granularities[]', 'segment'); fd.append('temperature', '0');
  let res;
  try { res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + k.groqKey.trim() }, body: fd, signal: AbortSignal.timeout(300000) }); }
  catch { throw new SpeechError('Groq ne répond pas. Vérifie ta connexion.'); }
  if (res.status === 401) throw new SpeechError('Groq refuse la clé.');
  if (res.status === 429) throw new SpeechError('Quota Groq atteint (durée d\'audio par heure ou par jour). Réessaie plus tard.');
  if (!res.ok) throw new SpeechError(`Groq n'a pas pu transcrire cet épisode (${res.status}).`);
  const j = await res.json();
  return (j.segments || []).map(s => [Math.round(s.start * 10) / 10, Math.round(s.end * 10) / 10, s.text.trim()]).filter(s => s[2]);
}

/** Questions créées par l'IA à partir de la transcription : elles doivent porter sur ce qui est dit, rien d'autre. */
async function makeQuestions(ep, segs, level) {
  const text = segs.map(s => s[2]).join(' ');
  const excerpt = text.length > 14000 ? text.slice(0, 14000) + ' […]' : text;
  const prompt = `Transcript of the podcast episode "${ep.title}":\n"""${excerpt}"""\n\nCreate listening comprehension questions for a French-speaking learner of English (level ${level}). Return JSON only:
{"summaryFr":"2-3 sentence summary in French",
 "mcq":[{"q":"question in simple English","o":["correct answer","wrong","wrong","wrong"]}],
 "open":[{"q":"open question in simple English","answer":"short model answer based on the transcript"}],
 "words":[{"en":"useful word or expression from the transcript","fr":"French translation"}]}
Rules: 6 mcq (correct answer ALWAYS first in "o"), 3 open questions, 8 words. Every question and answer must be based only on what is said in the transcript: never invent facts. Spread questions across the whole episode.`;
  const r = await ask(app.CFG.ai, 'chat', [{ role: 'user', content: prompt }], { json: true, maxTokens: 2500, temperature: 0.3 });
  const d = r.data || {};
  const okStr = s => typeof s === 'string' && s.trim();
  return {
    summaryFr: okStr(d.summaryFr) ? d.summaryFr : '',
    mcq: (d.mcq || []).filter(x => okStr(x.q) && Array.isArray(x.o) && x.o.length >= 3 && x.o.every(okStr) && new Set(x.o.map(clean)).size === x.o.length).slice(0, 8),
    open: (d.open || []).filter(x => okStr(x.q) && okStr(x.answer)).slice(0, 4),
    words: (d.words || []).filter(x => okStr(x.en) && okStr(x.fr) && clean(text).includes(clean(x.en))).slice(0, 10)
  };
}

function openItem(x, ep, segs) {
  const ctx = segs.map(s => s[2]).join(' ').slice(0, 9000);
  return {
    kind: 'speak', lang: 'en', hint: 'Réponds à l\'oral, en une ou deux phrases.', prompt: `<p class="sent" lang="en">${esc(x.q)}</p>`, answers: [x.answer], say: x.answer, explain: '',
    async listen(rec) {
      const said = hasGroq() ? await whisper(rec.wav) : (await transcribe(rec.wav)).text;
      if (!said) throw new SpeechError('Je n\'ai rien entendu.');
      const r = await ask(app.CFG.ai, 'chat', [{ role: 'user', content: `Podcast transcript: """${ctx}"""\nQuestion: ${x.q}\nModel answer: ${x.answer}\nLearner's spoken answer (transcribed): "${said}"\nIs the learner's answer correct in meaning according to the transcript (ignore small grammar mistakes)? Return JSON only: {"ok":true|false,"feedbackFr":"one short sentence in French; if there is a grammar mistake, give the corrected sentence in English"}` }], { json: true, maxTokens: 300, temperature: 0 });
      return { ok: !!r.data?.ok, typo: false, expected: x.answer, heard: said, heardHTML: `J'ai entendu : « ${esc(said)} »<br><small>${esc(r.data?.feedbackFr || '')}</small>` };
    }
  };
}

export function podcasts(el, [feedId, epId, sub]) {
  const { C, S } = app;
  S.pod = S.pod || {};
  if (!feedId) {
    el.innerHTML = head('podcasts', 'Podcasts', 'De vrais épisodes, lus en streaming depuis le site du podcast : rien n\'est téléchargé sur ton téléphone, à part la transcription et les questions.', '#/listening') + `<div class="wrap">
      ${C.podcasts.length ? `<div class="list">${C.podcasts.map(f => `<a class="row" href="#/podcasts/${f.id}"><span><b>${esc(f.name)}</b><span class="meta">${esc(f.level)} · ${plural(f.episodes.length, 'épisode')} · dernier le ${esc(f.episodes[0]?.date || '')}${f.note ? ' · ' + esc(f.note) : ''}</span></span></a>`).join('')}</div>` : '<p class="empty">La liste des podcasts n\'est pas encore disponible.</p>'}
      <p class="meta">La liste des podcasts se modifie dans le fichier <a href="https://github.com/julien4321jb-ui/anglais/edit/main/podcasts.json" target="_blank" rel="noopener">podcasts.json</a> du dépôt ; les nouveaux épisodes arrivent chaque nuit.</p></div>`;
    return;
  }
  const f = C.podcasts.find(x => x.id === feedId);
  if (!f) { el.innerHTML = '<div class="wrap"><p class="empty">Podcast introuvable.</p></div>'; return; }
  if (!epId) {
    el.innerHTML = head('podcasts', esc(f.name), `Niveau ${esc(f.level)}`, '#/podcasts') + `<div class="wrap"><div class="list">${f.episodes.map(e => `<a class="row" href="#/podcasts/${f.id}/${e.id}"><span><b>${esc(e.title)}</b><span class="meta">${esc(e.date)}${e.dur ? ' · ' + Math.round(e.dur / 60) + ' min' : ''}${S.pod[e.id] ? ' · ' + (S.pod[e.id].score != null ? 'questions ' + pct(S.pod[e.id].score) : 'transcrit ✓') : ''}</span></span></a>`).join('')}</div></div>`;
    return;
  }
  const ep = f.episodes.find(x => x.id === epId);
  if (!ep) { el.innerHTML = '<div class="wrap"><p class="empty">Épisode introuvable (il a peut-être été retiré du flux).</p></div>'; return; }
  const back = `#/podcasts/${f.id}/${ep.id}`;
  if (sub === 'q') {
    podGet(ep.id).then(data => {
      if (!data) { location.hash = back; return; }
      const items = [...mcqItems(data.mcq, ep.id.charCodeAt(0)), ...(hasAI() && (hasGroq() || getKeys().azureKey) ? data.open.map(x => openItem(x, ep, data.segs)) : [])];
      runSession(el, { color: app.color('podcasts'), back, items, onDone: score => { S.pod[ep.id] = { ...(S.pod[ep.id] || {}), score: Math.max(score, S.pod[ep.id]?.score || 0) }; markDay(S); app.save(); return ''; } });
    });
    return;
  }
  el.dataset.busy = '1';
  el.innerHTML = head('podcasts', esc(ep.title), `${esc(f.name)} · ${esc(ep.date)}${ep.dur ? ' · ' + Math.round(ep.dur / 60) + ' min' : ''}`, `#/podcasts/${f.id}`) + `<div class="wrap pod">
    <audio preload="none" src="${esc(ep.audio)}"></audio>
    <div class="pbar"><input type="range" min="0" max="${ep.dur || 600}" value="0" step="1" aria-label="Position"><span class="ptime">0:00 / ${fmt(ep.dur || 0)}</span></div>
    <div class="ctrls"><button data-a="back10" aria-label="Reculer de 10 secondes">↺ 10 s</button><button class="primary" data-a="play">▶ Lecture</button><button data-a="loop" aria-pressed="false" title="Répéter la phrase en cours">⟲ Phrase</button></div>
    ${speedSeg(1)}
    <p class="meta pnote">Streaming depuis le site du podcast : il faut une connexion.</p>
    <div class="pdata"></div>
    ${ep.desc ? `<details class="blk"><summary>Description de l'épisode</summary><p lang="en">${esc(ep.desc)}</p></details>` : ''}</div>`;
  const audio = el.querySelector('audio'), range = el.querySelector('.pbar input'), time = el.querySelector('.ptime'), playBtn = el.querySelector('[data-a=play]'), loopBtn = el.querySelector('[data-a=loop]');
  let segs = [], loopSeg = null, last = 0;
  const curSeg = () => segs.findIndex(s => audio.currentTime >= s[0] && audio.currentTime < s[1]);
  audio.addEventListener('timeupdate', () => {
    const t = audio.currentTime, dur = audio.duration || ep.dur || 0;
    if (!range.matches(':active')) { range.max = Math.round(dur); range.value = Math.round(t); }
    time.textContent = `${fmt(t)} / ${fmt(dur)}`;
    if (!audio.paused && t > last && t - last < 2) { S.stats.listenedSec += t - last; }
    last = t;
    if (loopSeg && t >= loopSeg[1]) audio.currentTime = loopSeg[0];
    const k = curSeg();
    el.querySelectorAll('.tx p').forEach((p, j) => p.classList.toggle('now', j === k));
  });
  audio.addEventListener('play', () => { playBtn.textContent = '❚❚ Pause'; });
  audio.addEventListener('pause', () => { playBtn.textContent = '▶ Lecture'; markDay(S); app.save(); });
  audio.addEventListener('error', () => { el.querySelector('.pnote').textContent = 'Impossible de lire l\'audio (pas de connexion, ou épisode retiré par le podcast).'; });
  range.addEventListener('change', () => { audio.currentTime = +range.value; last = audio.currentTime; });
  playBtn.onclick = () => { stopAudio(); audio.paused ? audio.play().catch(() => {}) : audio.pause(); };
  el.querySelector('[data-a=back10]').onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 10); last = audio.currentTime; };
  loopBtn.onclick = () => {
    if (loopSeg) { loopSeg = null; loopBtn.setAttribute('aria-pressed', 'false'); return; }
    if (!segs.length) { toast('La boucle sur une phrase a besoin de la transcription.'); return; }
    const k = Math.max(0, curSeg()); loopSeg = segs[k]; loopBtn.setAttribute('aria-pressed', 'true'); audio.currentTime = loopSeg[0];
    if (audio.paused) audio.play().catch(() => {});
  };
  el.querySelector('.speed').addEventListener('change', e => { audio.playbackRate = +e.target.value; });
  window.addEventListener('hashchange', () => { audio.pause(); app.save(); }, { once: true });

  const box = el.querySelector('.pdata');
  const renderData = data => {
    segs = data.segs;
    box.innerHTML = `${data.summaryFr ? `<section class="blk"><h3>En résumé</h3><p>${esc(data.summaryFr)}</p></section>` : ''}
      ${data.mcq.length ? `<a class="primary big-btn" href="#/podcasts/${f.id}/${ep.id}/q">Questions (${data.mcq.length + data.open.length})</a>` : ''}
      ${data.words.length ? `<section class="blk"><h3>Mots utiles</h3><ul class="words">${data.words.map(w => `<li><span><b lang="en">${esc(w.en)}</b><small>${esc(w.fr)}</small></span><span class="side"><button class="linkbtn" data-add="${esc(w.en)}" data-fr="${esc(w.fr)}">+ cartes</button></span></li>`).join('')}</ul></section>` : ''}
      <section class="blk"><label class="field check"><input type="checkbox" id="showTx"> Afficher la transcription</label><p class="meta">Touche une phrase pour y aller, ou un mot pour l'ajouter à tes cartes.</p>
      <div class="tx" hidden>${segs.map(([s, e, t], k) => `<p data-k="${k}" lang="en">${t.split(/(\s+)/).map(w => /\S/.test(w) ? `<span class="w">${esc(w)}</span>` : w).join('')}</p>`).join('')}</div></section>`;
    box.querySelector('#showTx').addEventListener('change', e => { box.querySelector('.tx').hidden = !e.target.checked; });
  };
  box.addEventListener('click', async e => {
    const add = e.target.closest('[data-add]');
    if (add) { addCard(add.dataset.add, add.dataset.fr, ''); return; }
    const w = e.target.closest('.tx .w');
    if (w) { const p = w.closest('p'); wordSheet(w.textContent.replace(/^[^A-Za-z']+|[^A-Za-z']+$/g, ''), p.textContent); return; }
    const p = e.target.closest('.tx p');
    if (p) { audio.currentTime = segs[+p.dataset.k][0]; last = audio.currentTime; if (audio.paused) audio.play().catch(() => {}); }
  });
  podGet(ep.id).then(data => {
    if (data) { renderData(data); return; }
    const long = (ep.dur || 0) > 40 * 60;
    box.innerHTML = `<section class="blk"><h3>Transcription et questions</h3><p class="meta">L'audio est d'abord transcrit par Whisper (Groq), puis l'IA prépare un résumé, des questions et les mots utiles. Le tout est gardé sur ce téléphone, même hors ligne.${long ? ` Épisode long (${Math.round(ep.dur / 60)} min) : il consomme une bonne part du quota gratuit d'une heure de Groq.` : ''}</p>
      ${hasGroq() && hasAI() ? '<button class="primary" data-a="prep">Préparer la transcription et les questions</button>' : '<p class="warn">Il faut une clé Groq (et une IA) : <a href="#/keys">Moi → Clés</a>.</p>'}<p class="meta prep-msg" aria-live="polite"></p></section>`;
    box.querySelector('[data-a=prep]')?.addEventListener('click', async ev => {
      const b = ev.target, msg = box.querySelector('.prep-msg');
      b.disabled = true;
      try {
        msg.textContent = 'Transcription en cours… (environ une minute)';
        const s = await groqTranscribeUrl(ep.audio);
        if (!s.length) throw new SpeechError('Transcription vide.');
        msg.textContent = 'Création des questions…';
        let qa = { summaryFr: '', mcq: [], open: [], words: [] };
        try { qa = await makeQuestions(ep, s, f.level); } catch (err) { toast('Questions non créées : ' + err.message); }
        const data = { segs: s, ...qa, made: new Date().toISOString().slice(0, 10) };
        await podPut(ep.id, data);
        S.pod[ep.id] = { d: data.made }; app.save();
        renderData(data);
      } catch (err) { msg.textContent = err instanceof SpeechError || err instanceof NoAIError ? err.message : 'Échec : ' + err.message; b.disabled = false; }
    });
  });
}

function addCard(en, fr, ex) {
  const id = slug(en);
  if (!id) return;
  if (app.C.words.has(id)) { toast(`« ${en} » est déjà dans tes cartes.`); return; }
  app.addWord({ id, en, fr, ex, exFr: '', level: '', added: new Date().toISOString().slice(0, 10) });
  toast(`« ${en} » ajouté à tes cartes : il arrivera dans tes prochaines révisions.`);
}

async function wordSheet(word, sentence) {
  if (!word) return;
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.innerHTML = `<div class="sheet-in"><p class="word" lang="en">${esc(word)}</p><p class="tr-out meta">${hasAI() ? 'Traduction…' : ''}</p>
    <label class="field">Traduction<input type="text" class="fr-in" autocomplete="off"></label>
    <div class="row-btns"><button class="primary" data-a="ok">Ajouter à mes cartes</button><button data-a="no">Fermer</button></div></div>`;
  document.body.append(sheet);
  const close = () => sheet.remove();
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.dataset.a === 'no') close();
    if (e.target.dataset.a === 'ok') { const fr = sheet.querySelector('.fr-in').value.trim(); if (!fr) { sheet.querySelector('.tr-out').textContent = 'Écris une traduction.'; return; } addCard(sheet.dataset.en || word, fr, sentence.trim()); close(); } });
  if (hasAI()) {
    try {
      const r = await ask(app.CFG.ai, 'chat', [{ role: 'user', content: `In this sentence: "${sentence.trim()}", what does "${word}" mean? Return JSON only: {"en":"dictionary form of the word or the expression it belongs to (e.g. a phrasal verb)","fr":"short French translation for this context"}` }], { json: true, maxTokens: 120, temperature: 0 });
      if (r.data?.fr) { sheet.querySelector('.fr-in').value = r.data.fr; sheet.dataset.en = r.data.en || word; sheet.querySelector('.word').textContent = r.data.en || word; sheet.querySelector('.tr-out').textContent = ''; }
    } catch { sheet.querySelector('.tr-out').textContent = 'Traduction automatique indisponible : écris-la toi-même.'; }
  }
}
