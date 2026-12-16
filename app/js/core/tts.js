// Lecture à voix haute avec la voix du téléphone (synthèse vocale du navigateur).
// La phase 2 ajoutera la voix neurale Azure ; cette voix restera la solution de secours.
let voices = [];
const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
function refresh() { if (synth) voices = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang)); }
if (synth) { refresh(); synth.addEventListener?.('voiceschanged', refresh); }

export const available = () => !!synth;
export const englishVoices = () => { refresh(); return voices; };

export function pickVoice({ accent = 'en-GB', voice = '' } = {}) {
  refresh();
  const norm = l => l.replace('_', '-').toLowerCase();
  return voices.find(v => v.name === voice)
    || voices.find(v => norm(v.lang) === accent.toLowerCase() && /natural|neural|premium|enhanced|google/i.test(v.name))
    || voices.find(v => norm(v.lang) === accent.toLowerCase())
    || voices[0] || null;
}

export function speak(text, settings = {}, lang = 'en') {
  if (!synth || !text) return Promise.resolve();
  synth.cancel();
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    if (lang === 'en') { const v = pickVoice(settings); if (v) u.voice = v; u.lang = v?.lang || settings.accent || 'en-GB'; }
    else u.lang = 'fr-FR';
    u.rate = settings.rate || 0.95;
    u.onend = u.onerror = () => resolve();
    synth.speak(u);
  });
}
export const stop = () => synth?.cancel();
