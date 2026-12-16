// Enregistrement du micro en WAV 16 kHz mono (format accepté par Azure et Groq), sur iPhone comme sur Android.
// downsample et encodeWav sont des fonctions pures, testées sous Node.

export function downsample(pcm, from, to = 16000) {
  if (from === to) return pcm;
  const ratio = from / to, n = Math.floor(pcm.length / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(pcm.length, Math.floor((i + 1) * ratio));
    let s = 0; for (let j = a; j < b; j++) s += pcm[j];
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}

export function encodeWav(pcm, rate = 16000) {
  const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const s = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return buf;
}

export const micAvailable = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/**
 * Démarre l'enregistrement. À appeler directement depuis un geste (toucher), sinon iOS bloque le son.
 * @param o { onLevel(rms), maxSec, silenceStop: arrêt auto après un silence (s), onAutoStop() }
 * @returns { stop(): Promise<{ wav: Blob, seconds: number }>, cancel() }
 */
export async function startRecording({ onLevel, maxSec = 30, silenceStop = 0, onAutoStop } = {}) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  await ctx.resume();
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = []; let len = 0, spoke = false, quietSince = 0, stopped = false;
  const t0 = performance.now();
  proc.onaudioprocess = e => {
    if (stopped) return;
    const d = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(d)); len += d.length;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * d[i];
    const rms = Math.sqrt(s / (d.length / 4));
    onLevel?.(rms);
    const now = performance.now();
    if (rms > 0.02) { spoke = true; quietSince = 0; } else if (spoke && !quietSince) quietSince = now;
    if ((silenceStop && spoke && quietSince && now - quietSince > silenceStop * 1000) || now - t0 > maxSec * 1000) onAutoStop?.();
  };
  src.connect(proc); proc.connect(ctx.destination);
  const release = async () => { stopped = true; try { proc.disconnect(); src.disconnect(); } catch {} stream.getTracks().forEach(t => t.stop()); try { await ctx.close(); } catch {} };
  return {
    async stop() {
      const rate = ctx.sampleRate;
      await release();
      const pcm = new Float32Array(len); let o = 0;
      for (const c of chunks) { pcm.set(c, o); o += c.length; }
      const down = downsample(pcm, rate, 16000);
      return { wav: new Blob([encodeWav(down, 16000)], { type: 'audio/wav' }), seconds: down.length / 16000, spoke };
    },
    cancel: release
  };
}
