import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, judgePrompt } from '../app/js/core/judge.js';
import { points } from '../app/js/core/match.js';

const cfg = { providers: { groq: { base: 'https://x' } }, chat: [{ provider: 'groq', model: 'm', family: 'f' }] };
const keys = { groqKey: 'k' };
const reply = content => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const ex = { source: 'I would like a coffee.', from: 'en', given: "J'aimerais un café", answers: ['Je voudrais un café.'] };

test('juge : autre tournure correcte = demi-faute, avec explication', async () => {
  const r = await judge(cfg, ex, { keys, fetchImpl: reply('{"verdict":"near","noteFr":"« J\'aimerais » est juste ; « je voudrais » est plus direct."}') });
  assert.equal(r.near, true);
  assert.match(r.note, /voudrais/);
});
test('juge : sens différent = faux ; réponse illisible = faux', async () => {
  assert.equal((await judge(cfg, ex, { keys, fetchImpl: reply('{"verdict":"wrong","noteFr":"x"}') })).near, false);
  assert.equal((await judge(cfg, ex, { keys, fetchImpl: reply('{"verdict":"ok"}') })).near, false, 'l\'IA ne peut pas rendre juste');
});
test('juge : la consigne cite la source, les réponses et la réponse donnée', () => {
  const p = judgePrompt(ex);
  assert.match(p, /into French/); assert.match(p, /Je voudrais un café/); assert.match(p, /J'aimerais/);
});
test('points : 1 juste, 0,5 demi-faute, 0 faux', () => {
  assert.equal(points({ ok: true }), 1); assert.equal(points({ ok: false, near: true }), 0.5); assert.equal(points({ ok: false }), 0);
});
