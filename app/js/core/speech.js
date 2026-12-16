// Services vocaux en ligne : Azure (prononciation notée, reconnaissance, voix neurale) et Groq (Whisper).
// Toutes les clés viennent des réglages du téléphone.
import { getKeys } from './keys.js';

const b64 = s => btoa(unescape(encodeURIComponent(s)));
const sttUrl = (region, lang) => `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${lang}&format=detailed&profanity=raw`;

export class SpeechError extends Error {}

async function azureSTT(wav, extraHeaders = {}, lang = 'en-US') {
  const k = getKeys();
  if (!k.azureKey || !k.azureRegion) throw new SpeechError('Clé Azure manquante : ajoute-la dans Moi → Clés.');
  let res;
  try {
    res = await fetch(sttUrl(k.azureRegion.trim(), lang), { method: 'POST', body: wav, signal: AbortSignal.timeout(30000),
      headers: { 'Ocp-Apim-Subscription-Key': k.azureKey.trim(), 'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000', Accept: 'application/json', ...extraHeaders } });
  } catch { throw new SpeechError('Azure ne répond pas. Vérifie ta connexion.'); }
  if (res.status === 401 || res.status === 403) throw new SpeechError('Azure refuse la clé (ou la région ne correspond pas).');
  if (res.status === 429) throw new SpeechError('Quota Azure atteint pour le moment. Réessaie plus tard.');
  if (!res.ok) throw new SpeechError(`Erreur Azure (${res.status}).`);
  const j = await res.json();
  if (j.RecognitionStatus !== 'Success' || !j.NBest?.length) throw new SpeechError(j.RecognitionStatus === 'InitialSilenceTimeout' || j.RecognitionStatus === 'NoMatch' ? 'Je n\'ai rien entendu. Parle un peu plus fort, près du micro.' : `Reconnaissance impossible (${j.RecognitionStatus}).`);
  return j;
}

/** Normalise la réponse d'Azure (les champs sont à plat ou sous PronunciationAssessment selon les versions). */
export function normalizeAssessment(j) {
  const nb = j.NBest[0], pa = nb.PronunciationAssessment || nb;
  const ph = p => (p.PronunciationAssessment || p).AccuracyScore;
  return {
    text: nb.Display || j.DisplayText || '', lexical: nb.Lexical || '',
    pron: pa.PronScore ?? null, accuracy: pa.AccuracyScore ?? null, fluency: pa.FluencyScore ?? null, completeness: pa.CompletenessScore ?? null,
    words: (nb.Words || []).map(w => {
      const wa = w.PronunciationAssessment || w;
      return { word: w.Word, accuracy: wa.AccuracyScore ?? 0, error: wa.ErrorType || 'None', offset: w.Offset || 0, duration: w.Duration || 0,
        phonemes: (w.Phonemes || []).map(p => ({ p: p.Phoneme, accuracy: ph(p) ?? 0 })) };
    })
  };
}

/** Prononciation notée par rapport à une phrase de référence (30 s maximum). */
export async function assess(wav, reference) {
  const cfg = { ReferenceText: reference, GradingSystem: 'HundredMark', Granularity: 'Phoneme', Dimension: 'Comprehensive', EnableMiscue: 'True', PhonemeAlphabet: 'IPA' };
  return normalizeAssessment(await azureSTT(wav, { 'Pronunciation-Assessment': b64(JSON.stringify(cfg)) }));
}

/** Ce qui a été dit, mot pour mot (forme lexicale d'Azure, sans correction ni ponctuation). */
export async function recognize(wav) {
  const j = await azureSTT(wav);
  return { text: j.NBest[0].Display || j.DisplayText || '', lexical: j.NBest[0].Lexical || '' };
}

/** Transcription Whisper par Groq (parole libre, jusqu'à quelques minutes). */
export async function whisper(wav, { model = 'whisper-large-v3-turbo', prompt = '' } = {}) {
  const k = getKeys();
  if (!k.groqKey) throw new SpeechError('Clé Groq manquante : ajoute-la dans Moi → Clés.');
  const fd = new FormData();
  fd.append('file', wav, 'audio.wav'); fd.append('model', model); fd.append('language', 'en'); fd.append('response_format', 'json'); fd.append('temperature', '0');
  // Consigne pour garder les erreurs telles quelles au lieu de les corriger.
  fd.append('prompt', prompt || 'Verbatim transcript of an English learner, keeping grammar mistakes, hesitations and repetitions.');
  let res;
  try { res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + k.groqKey.trim() }, body: fd, signal: AbortSignal.timeout(60000) }); }
  catch { throw new SpeechError('Groq ne répond pas. Vérifie ta connexion.'); }
  if (res.status === 401) throw new SpeechError('Groq refuse la clé.');
  if (res.status === 429) throw new SpeechError('Quota Groq atteint pour le moment. Réessaie dans quelques minutes.');
  if (!res.ok) throw new SpeechError(`Erreur Groq (${res.status}).`);
  const j = await res.json();
  return (j.text || '').trim();
}

/** Reconnaissance au mieux : Azure (plus fidèle aux erreurs), sinon Whisper. */
export async function transcribe(wav) {
  const k = getKeys();
  if (k.azureKey && k.azureRegion) return { ...(await recognize(wav)), engine: 'azure' };
  const t = await whisper(wav);
  return { text: t, lexical: t, engine: 'whisper' };
}

// ---------- Voix neurale Azure, gardée en cache pour le hors ligne ----------
const TTS_CACHE = 'anglais-voix';
const xml = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const cacheKey = (voice, rate, text) => new Request(`${location.origin}/__tts/${voice}/${rate}/${encodeURIComponent(text)}`);

export async function neuralAudio(text, voice, rate = 1) {
  const key = cacheKey(voice, rate, text);
  const cache = await caches.open(TTS_CACHE);
  const hit = await cache.match(key);
  if (hit) return hit.blob();
  const k = getKeys();
  if (!k.azureKey || !k.azureRegion) throw new SpeechError('Pas de clé Azure.');
  const lang = voice.slice(0, 5);
  const pct = Math.round((rate - 1) * 100);
  const ssml = `<speak version='1.0' xml:lang='${lang}'><voice name='${voice}'><prosody rate='${pct >= 0 ? '+' : ''}${pct}%'>${xml(text)}</prosody></voice></speak>`;
  const res = await fetch(`https://${k.azureRegion.trim()}.tts.speech.microsoft.com/cognitiveservices/v1`, { method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { 'Ocp-Apim-Subscription-Key': k.azureKey.trim(), 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3' }, body: ssml });
  if (!res.ok) throw new SpeechError(`Voix Azure indisponible (${res.status}).`);
  const blob = await res.blob();
  await cache.put(key, new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } }));
  return blob;
}

export async function ttsCacheSize() {
  if (typeof caches === 'undefined') return { n: 0, bytes: 0 };
  const cache = await caches.open(TTS_CACHE); let bytes = 0; const keys = await cache.keys();
  for (const r of keys) { const res = await cache.match(r); bytes += (await res.blob()).size; }
  return { n: keys.length, bytes };
}
export const clearTtsCache = () => caches.delete(TTS_CACHE);

// ---------- Tests de clés (réglages) ----------
export async function testAzure({ azureKey, azureRegion }) {
  const r = await fetch(`https://${azureRegion.trim()}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, { method: 'POST', headers: { 'Ocp-Apim-Subscription-Key': azureKey.trim() } });
  return r.ok;
}
export async function testGroq({ groqKey }) {
  const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + groqKey.trim() } });
  return r.ok;
}
export async function testGemini({ geminiKey }) {
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models', { headers: { 'x-goog-api-key': geminiKey.trim() } });
  return r.ok;
}
