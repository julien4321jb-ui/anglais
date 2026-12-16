// Bouton micro : maintenir pour parler (ou toucher une fois pour démarrer, une fois pour arrêter).
import { startRecording, micAvailable } from '../core/recorder.js';
import { stop as stopAudio } from '../core/tts.js';
import { app } from '../state.js';

export const micHTML = (label = 'Maintiens pour parler') => `<div class="micbox"><button class="mic" type="button" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button><p class="mic-status" aria-live="polite">${label}</p></div>`;

/**
 * @param box   élément .micbox
 * @param o     { maxSec, silenceStop, onDone({ wav, seconds }), onStart(), label, autoStart }
 * @returns     { start(), stop(), set(text) }
 */
export function bindMic(box, o) {
  const btn = box.querySelector('.mic'), status = box.querySelector('.mic-status');
  const label = o.label || 'Maintiens pour parler';
  let rec = null, starting = false, downAt = 0, toggle = false, busy = false;
  const set = t => { status.textContent = t; };
  if (!micAvailable()) { btn.disabled = true; set('Micro indisponible dans ce navigateur.'); return { start() {}, stop() {}, set }; }

  async function start() {
    if (rec || starting || busy) return;
    starting = true; stopAudio();
    try {
      rec = await startRecording({ maxSec: o.maxSec || 30, silenceStop: o.silenceStop || 0,
        onLevel: l => btn.style.setProperty('--lvl', Math.min(1, l * 8).toFixed(2)), onAutoStop: () => finish() });
      btn.classList.add('on'); set(toggle || o.silenceStop ? 'Je t\'écoute… (touche le micro quand tu as fini)' : 'Je t\'écoute… relâche pour envoyer');
      o.onStart?.();
    } catch (e) {
      set(e.name === 'NotAllowedError' ? 'Accès au micro refusé : autorise-le dans les réglages du navigateur.' : 'Micro inaccessible.');
    } finally { starting = false; }
  }
  async function finish() {
    if (!rec) return;
    const r = rec; rec = null; toggle = false;
    btn.classList.remove('on'); btn.style.removeProperty('--lvl');
    const out = await r.stop();
    if (out.seconds < 0.4 || !out.spoke) { set('Je n\'ai rien entendu. ' + label + '.'); return; }
    busy = true; btn.disabled = true; set('Analyse en cours…');
    app.S.stats.spokenSec += out.seconds;
    try { await o.onDone(out); } finally { busy = false; btn.disabled = false; }
  }
  btn.addEventListener('pointerdown', e => { e.preventDefault(); if (rec) { downAt = 0; finish(); return; } downAt = Date.now(); start(); });
  const up = () => { if (!downAt) return; const held = Date.now() - downAt; downAt = 0; if (held < 350) { toggle = true; set('Je t\'écoute… touche à nouveau pour arrêter'); return; } finish(); };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointerleave', () => { if (downAt && Date.now() - downAt >= 350) up(); });
  btn.addEventListener('contextmenu', e => e.preventDefault());
  btn.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); rec ? finish() : start(); } });
  // En quittant l'écran, le micro est coupé.
  window.addEventListener('hashchange', () => { if (rec) { rec.cancel(); rec = null; } }, { once: true });
  if (o.autoStart) start();
  return { start, stop: finish, set };
}

/** Mots colorés selon la note de prononciation d'Azure. */
export function wordsHTML(words, esc) {
  return `<p class="pw">${words.map(w => {
    const cls = w.error === 'Omission' ? 'om' : w.error === 'Insertion' ? 'ins' : w.accuracy >= 80 ? 'g' : w.accuracy >= 60 ? 'm' : 'b';
    const tip = w.error === 'Omission' ? 'oublié' : w.error === 'Insertion' ? 'en trop' : Math.round(w.accuracy) + ' / 100';
    return `<span class="${cls}" title="${tip}">${esc(w.word)}</span>`;
  }).join(' ')}</p>`;
}
