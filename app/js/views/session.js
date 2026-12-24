// Série d'exercices, une question à la fois : saisie, QCM, remise dans l'ordre, ou carte à retourner.
// Chaque question peut fournir onResult(res) (révisions, erreurs) ; la fin de série appelle onDone(score, results).
import { app } from '../state.js';
import { check, shuffle, points } from '../core/match.js';
import { speak } from '../core/tts.js';
import { esc, vars, pct, speakBtn, plural } from '../ui.js';
import { micHTML, bindMic } from './mic.js';
import { SpeechError } from '../core/speech.js';
import { NoAIError } from '../core/ai.js';
import { judge } from '../core/judge.js';
import { hasAI } from '../core/keys.js';

const GRADES = [[1, 'Raté'], [3, 'Difficile'], [4, 'Correct'], [5, 'Facile']];

/**
 * @param el      conteneur de la page
 * @param o       { title, color, items, back, onDone, practice }
 *   item = { kind: 'text'|'choice'|'order'|'flash', prompt, hint, lang, answers, options, correct, back, explain, say, typos, check, judge, onResult }
 *   judge = { source, from } : une réponse fausse est relue par l'IA ; si elle a le même sens, elle est juste (autre formulation).
 * Résultat : ok (juste, éventuellement alt = autre formulation correcte), near (demi-faute d'orthographe, compte pour moitié) ou faux.
 */
export function runSession(el, o) {
  const items = o.items;
  let i = 0, done = false, given = '', picked = [];
  const results = [];
  el.dataset.busy = '1';
  el.innerHTML = `<div class="sess" style="${vars(o.color)}">
    <div class="sbar"><div class="wrap"><a class="x" href="${esc(o.back)}" aria-label="Quitter">✕</a><div class="prog"><i></i></div><span class="pos"></span></div></div>
    <div class="wrap sbody" aria-live="polite"></div></div>`;
  const body = el.querySelector('.sbody'), bar = el.querySelector('.prog i'), pos = el.querySelector('.pos');

  function show() {
    const it = items[i]; done = false; given = ''; picked = [];
    bar.style.width = (i / items.length * 100) + '%';
    pos.textContent = (i + 1) + '/' + items.length;
    let ans = '';
    if (it.kind === 'text') {
      const lang = it.lang || 'en';
      ans = `<input class="in" type="text" lang="${lang}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="Ta réponse" placeholder="${lang === 'en' ? 'Ta réponse en anglais' : 'Ta réponse en français'}">`;
    } else if (it.kind === 'choice') {
      ans = `<div class="opts">${it.options.map((x, j) => `<button data-j="${j}">${esc(x)}</button>`).join('')}</div>`;
    } else if (it.kind === 'speak') {
      ans = micHTML() + '<p class="heard" hidden></p>';
    } else if (it.kind === 'order') {
      it._words = it._words || shuffle(it.words, i * 7919 + it.words.length);
      ans = `<div class="line" aria-label="Ta phrase"></div><div class="chips">${it._words.map((w, j) => `<button class="chip" data-w="${j}">${esc(w)}</button>`).join('')}</div>`;
    }
    const main = it.kind === 'flash' ? 'Voir la réponse' : it.kind === 'choice' || it.kind === 'speak' ? '' : 'Vérifier';
    body.innerHTML = `${it.hint ? `<p class="hint">${it.hint}</p>` : ''}<div class="prompt">${it.prompt}</div>${ans}
      <div class="fb" hidden></div>
      <div class="acts">${it.kind === 'speak' ? '<button class="ghost" data-act="skip">Je ne sais pas</button><button class="ghost" data-act="type">Écrire plutôt</button>' : ''}${it.kind === 'text' || it.kind === 'order' ? '<button class="ghost" data-act="skip">Je ne sais pas</button>' : ''}${main ? `<button class="primary" data-act="go">${main}</button>` : ''}</div>`;
    const inp = body.querySelector('.in');
    if (inp) inp.focus();
    if (it.kind === 'speak') {
      const mic = bindMic(body.querySelector('.micbox'), { maxSec: 25, onDone: async rec => {
        try {
          const r = await it.listen(rec);
          const h = body.querySelector('.heard'); h.hidden = false; h.innerHTML = r.heardHTML || ('J\'ai entendu : « ' + esc(r.heard || '…') + ' »');
          body.querySelector('.micbox').hidden = true;
          feedback({ ...r, given: r.heard || '' });
        } catch (e) {
          mic.set(e instanceof SpeechError || e instanceof NoAIError ? e.message : 'Analyse impossible. Réessaie.');
        }
      } });
    }
  }

  function feedback(res) {
    const it = items[i];
    done = true;
    const fb = body.querySelector('.fb');
    const say = it.say || (it.lang !== 'fr' && res.expected) || '';
    const nearMsg = 'Presque : attention à l\'orthographe.';
    let h = res.ok
      ? res.alt
        ? `<p class="ok">Juste ! Même sens. Formulation du cours :</p><p class="exp">${esc(res.expected)}</p>${res.note ? `<p class="why">${esc(res.note)}</p>` : ''}`
        : `<p class="ok">Juste !</p>${it.showAnswer ? `<p class="exp">${esc(res.expected)}</p>` : ''}`
      : res.near
        ? `<p class="near">${nearMsg}</p><p class="exp">${esc(res.expected)}</p>${res.note ? `<p class="why">${esc(res.note)}</p>` : ''}<p class="meta">Compté comme une demi-faute.</p>`
        : `<p class="ko">${res.given ? 'Pas tout à fait.' : 'La réponse :'}</p><p class="exp">${esc(res.expected)}</p>${res.note ? `<p class="why">${esc(res.note)}</p>` : ''}`;
    if (it.explain) h += `<p class="why">${it.explain}</p>`;
    if (say) h += `<p>${speakBtn(say)}</p>`;
    fb.innerHTML = h; fb.hidden = false;
    fb.className = 'fb ' + (res.ok ? 'is-ok' : res.near ? 'is-near' : 'is-ko');
    const acts = body.querySelector('.acts');
    acts.innerHTML = `<button class="primary" data-act="next">${i + 1 < items.length ? 'Continuer' : 'Voir mon score'}</button>`;
    acts.querySelector('button').focus();
    body.querySelector('.in')?.setAttribute('readonly', '');
    if (say && app.S.settings.autoplay !== false) speak(say, app.S.settings);
    record(res);
  }

  function record(res) {
    const it = items[i];
    results[i] = res;
    if (!o.practice) {
      app.answered(points(res));
      it.onResult?.(res);
      app.save();
    }
  }

  let judging = false;
  async function submit(skip) {
    const it = items[i];
    if (it.kind === 'text') {
      if (judging) return;
      given = skip ? '' : body.querySelector('.in').value;
      if (!skip && !given.trim()) { body.querySelector('.in').focus(); return; }
      let r = it.check ? it.check(given) : check(given, it.answers, { lang: it.lang || 'en', typos: !!it.typos });
      if (!r.ok && !r.near && !skip && it.judge && hasAI() && navigator.onLine !== false) {
        const at = i; judging = true;
        const go = body.querySelector('[data-act=go]'); if (go) { go.disabled = true; go.textContent = 'Je vérifie le sens…'; }
        try {
          const j = await judge(app.CFG.ai, { ...it.judge, given, answers: it.answers });
          r = j.near ? { ...r, ok: true, near: false, alt: true, note: j.note } : { ...r, note: j.note };
        } catch { /* pas d'IA disponible : la réponse reste fausse */ }
        judging = false;
        if (at !== i || done) return;
      }
      feedback({ ...r, given });
    } else if (it.kind === 'order') {
      given = skip ? '' : picked.map(j => it._words[j]).join(' ');
      if (!skip && picked.length < it._words.length) return;
      feedback({ ...check(given, it.answers), given });
    }
  }

  body.addEventListener('click', e => {
    const it = items[i];
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'next') { next(); return; }
    if (act === 'skip' && !done) { if (it.kind === 'speak') { feedback({ ok: false, near: false, given: '', expected: it.answers[0] }); return; } submit(true); return; }
    if (act === 'type' && !done) { items[i] = { ...it, kind: 'text' }; show(); return; }
    if (act === 'go' && !done) {
      if (it.kind === 'flash') {
        body.querySelector('.fb').innerHTML = it.back; body.querySelector('.fb').hidden = false; body.querySelector('.fb').className = 'fb';
        body.querySelector('.acts').innerHTML = `<p class="hint">Tu le connaissais ?</p><div class="grades">${GRADES.map(([g, n]) => `<button data-g="${g}">${n}</button>`).join('')}</div>`;
        if (it.say) speak(it.say, app.S.settings);
        return;
      }
      submit(false); return;
    }
    const g = e.target.closest('[data-g]');
    if (g && it.kind === 'flash' && !done) { done = true; const grade = +g.dataset.g; record({ ok: grade >= 3, grade, given: '', expected: '' }); next(); return; }
    const opt = e.target.closest('.opts button');
    if (opt && !done) {
      const j = +opt.dataset.j;
      body.querySelectorAll('.opts button').forEach((b, k) => { b.disabled = true; if (k === it.correct) b.classList.add('good'); else if (k === j) b.classList.add('bad'); });
      feedback({ ok: j === it.correct, near: false, given: it.options[j], expected: it.options[it.correct] });
      return;
    }
    const chip = e.target.closest('.chip');
    if (chip && !done) {
      const j = +chip.dataset.w;
      const line = body.querySelector('.line');
      if (chip.parentElement === line) { picked = picked.filter(x => x !== j); body.querySelector('.chips').append(chip); }
      else { picked.push(j); line.append(chip); }
    }
  });
  body.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.classList.contains('in')) return;
    e.preventDefault();
    if (done) next(); else submit(false);
  });

  function next() {
    if (i + 1 < items.length) { i++; show(); window.scrollTo(0, 0); return; }
    finish();
  }

  function finish() {
    bar.style.width = '100%';
    delete el.dataset.busy;
    const ok = results.filter(r => r?.ok).length, near = results.filter(r => r?.near).length;
    const score = items.length ? results.reduce((t, r) => t + (r ? points(r) : 0), 0) / items.length : 0;
    const extra = o.practice ? '' : (o.onDone?.(score, results) || '');
    app.save();
    const missed = items.map((it, k) => [it, results[k]]).filter(([, r]) => r && !r.ok && r.grade === undefined);
    body.innerHTML = `<div class="end"><p class="big">${pct(score)}</p><p>${plural(ok, 'bonne réponse', 'bonnes réponses')} sur ${items.length}${near ? `, plus ${plural(near, 'demi-faute')}` : ''}.</p>${extra}
      ${missed.length ? `<h3>À retenir</h3><ul class="miss">${missed.map(([it, r]) => `<li><span>${it.recap || it.prompt}</span><b lang="en">${esc(r.expected)}</b></li>`).join('')}</ul>` : ''}
      <div class="acts">${missed.length ? '<button data-act="retry">Refaire mes erreurs</button>' : ''}<a class="primary" href="${esc(o.back)}">Terminer</a></div></div>`;
    pos.textContent = '';
    body.querySelector('[data-act=retry]')?.addEventListener('click', () => {
      runSession(el, { ...o, practice: true, items: missed.map(([it]) => ({ ...it, _words: null })) });
    });
  }

  if (!items.length) { body.innerHTML = `<p class="empty">Rien à faire ici pour l'instant.</p><a class="primary" href="${esc(o.back)}">Retour</a>`; delete el.dataset.busy; return; }
  show();
}
