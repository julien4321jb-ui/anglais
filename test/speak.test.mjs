import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.localStorage = { _: {}, getItem(k) { return this._[k] ?? null; }, setItem(k, v) { this._[k] = String(v); } };
const { encodeWav, downsample } = await import('../app/js/core/recorder.js');
const { normalizeAssessment } = await import('../app/js/core/speech.js');
const { ask, parseJSONLoose, verifyCorrections, NoAIError } = await import('../app/js/core/ai.js');
const { check } = await import('../app/js/core/match.js');
const cfg = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
const data = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));

test('WAV 16 kHz mono valide', () => {
  const pcm = new Float32Array(1600).map((_, i) => Math.sin(i / 5));
  const v = new DataView(encodeWav(pcm, 16000));
  assert.equal(String.fromCharCode(...new Uint8Array(v.buffer, 0, 4)), 'RIFF');
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint32(40, true), 3200);
  assert.equal(downsample(new Float32Array(48000), 48000, 16000).length, 16000);
  assert.equal(downsample(new Float32Array(44100), 44100, 16000).length, 16000);
});

test('Résultat Azure lu dans les deux formats (à plat ou imbriqué)', () => {
  const flat = { RecognitionStatus: 'Success', NBest: [{ Display: 'I think.', Lexical: 'i think', AccuracyScore: 80, FluencyScore: 90, CompletenessScore: 100, PronScore: 85,
    Words: [{ Word: 'think', AccuracyScore: 55, ErrorType: 'Mispronunciation', Offset: 1, Duration: 2, Phonemes: [{ Phoneme: 'θ', AccuracyScore: 20 }] }] }] };
  const nested = { RecognitionStatus: 'Success', NBest: [{ Display: 'I think.', PronunciationAssessment: { AccuracyScore: 80, FluencyScore: 90, CompletenessScore: 100, PronScore: 85 },
    Words: [{ Word: 'think', PronunciationAssessment: { AccuracyScore: 55, ErrorType: 'Mispronunciation' }, Phonemes: [{ Phoneme: 'θ', PronunciationAssessment: { AccuracyScore: 20 } }] }] }] };
  for (const j of [flat, nested]) {
    const a = normalizeAssessment(j);
    assert.equal(a.pron, 85); assert.equal(a.words[0].error, 'Mispronunciation'); assert.equal(a.words[0].accuracy, 55);
    assert.deepEqual(a.words[0].phonemes, [{ p: 'θ', accuracy: 20 }]);
  }
});

test('JSON tolérant (balises ```json, texte autour)', () => {
  assert.deepEqual(parseJSONLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJSONLoose('Voici : {"a":[1,2]} merci'), { a: [1, 2] });
});

test('IA : bascule vers le modèle suivant en cas de quota, et erreur claire sans clé', async () => {
  const calls = [];
  const fake = async (url, o) => { const m = JSON.parse(o.body).model; calls.push(m);
    return m === cfg.ai.chat[0].model ? { ok: false, status: 429 } : { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Hello!' } }] }) }; };
  const r = await ask(cfg.ai, 'chat', [{ role: 'user', content: 'hi' }], { fetchImpl: fake, keys: { geminiKey: 'g', groqKey: 'q' } });
  assert.equal(r.text, 'Hello!'); assert.equal(calls.length, 2);
  await assert.rejects(ask(cfg.ai, 'chat', [], { fetchImpl: fake, keys: {} }), NoAIError);
  const rv = await ask(cfg.ai, 'review', [], { fetchImpl: fake, keys: { geminiKey: 'g', groqKey: 'q' }, excludeFamily: 'openai' });
  assert.equal(rv.entry.family, 'google');
});

test('Bilan : seules les corrections de phrases vraiment dites sont gardées', () => {
  const said = ['Yesterday I go to the cinema with my friend', 'It was very interesting'];
  const out = verifyCorrections([
    { said: 'Yesterday I go to the cinema', better: 'Yesterday I went to the cinema', type: 'grammar', why: 'prétérit' },
    { said: 'I have eaten a pizza', better: 'I ate a pizza', type: 'grammar', why: 'inventé' },
    { said: 'It was very interesting', better: 'It was very interesting.', type: 'natural', why: 'identique' },
    { said: 42 }
  ], said);
  assert.equal(out.length, 1); assert.equal(out[0].better, 'Yesterday I went to the cinema');
});

test('Contenu oral : sons, jeux de rôle, phrases de prononciation', () => {
  const P = data('pron.json').groups, R = data('roleplays.json').roleplays;
  assert.ok(P.length >= 6);
  for (const g of P) { assert.ok(g.id && g.title && g.tip.length && g.pairs.length >= 4 && g.sentences.length >= 4, g.id); for (const s of g.sentences) assert.match(s, /^[A-Z].*[.?!]$/); }
  assert.equal(R.length, 10);
  assert.equal(new Set(R.map(r => r.id)).size, 10);
  for (const r of R) assert.ok(r.title && r.fr && r.ai && r.goal && r.opener, r.id);
});

test('Exercices oraux des leçons : la réponse attendue est acceptée telle que la transcription la rendrait', () => {
  const idx = data('index.json').files.filter(f => f.f.startsWith('grammar/'));
  for (const f of idx) for (const [fr, en] of data(f.f).oral || []) {
    for (const a of en) assert.ok(check(a.toLowerCase().replace(/[.,!?]/g, ''), en).ok, `${f.f} : ${a}`);
  }
});
