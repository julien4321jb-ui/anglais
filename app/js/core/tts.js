// Lecture à voix haute : voix neurale Azure si une clé est enregistrée (gardée en cache pour le hors ligne),
// sinon la voix du téléphone (synthèse vocale du navigateur).
import { neuralAudio } from './speech.js';
import { hasAzure } from './keys.js';

let voices = [];
const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
function refresh() { if (synth) voices = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang)); }
if (synth) { refresh(); synth.addEventListener?.('voiceschanged', refresh); }

export const available = () => !!synth || hasAzure();
export const englishVoices = () => { refresh(); return voices; };

export function pickVoice({ accent = 'en-GB', voice = '' } = {}) {
  refresh();
  const norm = l => l.replace('_', '-').toLowerCase();
  return voices.find(v => v.name === voice)
    || voices.find(v => norm(v.lang) === accent.toLowerCase() && /natural|neural|premium|enhanced|google/i.test(v.name))
    || voices.find(v => norm(v.lang) === accent.toLowerCase())
    || voices[0] || null;
}

let neuralVoices = { 'en-GB': ['en-GB-SoniaNeural', 'en-GB-RyanNeural'], 'en-US': ['en-US-JennyNeural', 'en-US-GuyNeural'] };
export const setNeuralVoices = v => { if (v) neuralVoices = v; };
const audio = typeof Audio !== 'undefined' ? new Audio() : null;
let current = null; // { resolve } de la lecture en cours

export function stop() {
  synth?.cancel();
  if (audio) { audio.pause(); }
  current?.resolve(); current = null;
}

/** Durée (s) de la dernière lecture, utile pour comparer le rythme en shadowing. */
export let lastDuration = 0;

function playBlob(blob) {
  return new Promise(resolve => {
    current = { resolve };
    const url = URL.createObjectURL(blob);
    audio.src = url;
    audio.onloadedmetadata = () => { lastDuration = isFinite(audio.duration) ? audio.duration : 0; };
    audio.onended = audio.onerror = () => { URL.revokeObjectURL(url); if (current?.resolve === resolve) current = null; resolve(); };
    audio.play().catch(() => resolve());
  });
}

function speakDevice(text, settings, lang, pitch = 1) {
  if (!synth || !text) return Promise.resolve();
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    if (lang === 'en') { const v = pickVoice(settings); if (v) u.voice = v; u.lang = v?.lang || settings.accent || 'en-GB'; }
    else u.lang = 'fr-FR';
    u.rate = settings.rate || 0.95; u.pitch = pitch;
    const t0 = performance.now();
    u.onend = u.onerror = () => { lastDuration = (performance.now() - t0) / 1000; resolve(); };
    current = { resolve };
    synth.speak(u);
  });
}

/**
 * Lit un texte. speaker = 0 ou 1 pour alterner deux voix (dialogues).
 * @returns Promise résolue à la fin de la lecture
 */
export async function speak(text, settings = {}, lang = 'en', speaker = 0) {
  if (!text) return;
  stop();
  if (lang === 'en' && settings.neural !== false && hasAzure()) {
    const list = neuralVoices[settings.accent || 'en-GB'] || neuralVoices['en-GB'];
    try { return await playBlob(await neuralAudio(text, list[speaker % list.length], settings.rate || 0.95)); }
    catch { /* hors ligne et pas en cache, ou quota : voix du téléphone */ }
  }
  return speakDevice(text, settings, lang, speaker ? 0.85 : 1);
}

/** Lit un enregistrement (Blob) : réécoute de ses propres phrases. */
export function playRecording(blob) { stop(); return playBlob(blob); }

/** Prépare l'audio neural d'une liste de phrases pour l'écoute hors ligne. */
export async function preload(texts, settings = {}, onProgress) {
  if (!hasAzure()) return 0;
  const list = neuralVoices[settings.accent || 'en-GB'] || neuralVoices['en-GB'];
  let n = 0;
  for (const [i, t] of texts.entries()) {
    const [text, speaker = 0] = Array.isArray(t) ? t : [t, 0];
    try { await neuralAudio(text, list[speaker % list.length], settings.rate || 0.95); n++; } catch {}
    onProgress?.(i + 1, texts.length);
  }
  return n;
}
