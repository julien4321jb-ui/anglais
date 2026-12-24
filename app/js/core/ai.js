// IA gratuites (Gemini, Groq) appelées depuis le téléphone, avec bascule automatique en cas de quota ou de panne.
import { getKeys } from './keys.js';
import { check, clean } from './match.js';

export class NoAIError extends Error {}

export function parseJSONLoose(text) {
  const t = String(text || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('Réponse non JSON');
}

const dead = new Map(); // modèle → heure jusqu'à laquelle on l'évite (quota)

/**
 * @param cfg     section "ai" de config.json
 * @param role    'chat' | 'review' | 'quick' (réponses courtes et rapides : modèles légers d'abord)
 * @param opts    { json, maxTokens, temperature, excludeFamily, fetchImpl, reasoning ('low' : réfléchit peu, répond vite), timeoutMs (par modèle) }
 * @returns       { text, data, entry }
 */
export async function ask(cfg, role, messages, { json = false, maxTokens = 1500, temperature = 0.6, excludeFamily, fetchImpl = fetch, keys = getKeys(), reasoning, timeoutMs = 45000 } = {}) {
  const keyOf = p => p === 'gemini' ? keys.geminiKey : keys.groqKey;
  const list = (cfg[role] || []).filter(m => keyOf(m.provider) && m.family !== excludeFamily && !((dead.get(m.provider + m.model) || 0) > Date.now()));
  if (!list.length) throw new NoAIError(excludeFamily ? 'Il faut une deuxième IA (Gemini et Groq) pour la relecture croisée.' : 'Ajoute une clé Gemini ou Groq dans Moi → Clés.');
  let last;
  for (const m of list) {
    const body = { model: m.model, messages, temperature, max_tokens: maxTokens };
    if (json) body.response_format = { type: 'json_object' };
    if (reasoning) body.reasoning_effort = reasoning;
    try {
      const res = await fetchImpl(cfg.providers[m.provider].base + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keyOf(m.provider).trim() }, body: JSON.stringify(body) });
      if (res.status === 429 || res.status >= 500) { dead.set(m.provider + m.model, Date.now() + (res.status === 429 ? 10 * 60e3 : 60e3)); last = new Error(`${m.model} : ${res.status}`); continue; }
      if (res.status === 400 && (json || reasoning)) { // certains modèles refusent le mode JSON ou le réglage de réflexion : on réessaie sans
        const r2 = await fetchImpl(cfg.providers[m.provider].base + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(timeoutMs), headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keyOf(m.provider).trim() }, body: JSON.stringify({ ...body, response_format: undefined, reasoning_effort: undefined }) });
        if (!r2.ok) { last = new Error(`${m.model} : ${r2.status}`); continue; }
        const t = (await r2.json()).choices?.[0]?.message?.content || '';
        return { text: t, data: json ? parseJSONLoose(t) : null, entry: m };
      }
      if (!res.ok) { last = new Error(`${m.model} : ${res.status}`); dead.set(m.provider + m.model, Date.now() + 60e3); continue; }
      const text = (await res.json()).choices?.[0]?.message?.content || '';
      if (!text) { last = new Error('Réponse vide'); continue; }
      return { text, data: json ? parseJSONLoose(text) : null, entry: m };
    } catch (e) { last = e; }
  }
  throw new NoAIError('Aucune IA n\'a répondu (' + (last?.message || 'erreur') + '). Réessaie dans un moment.');
}

/**
 * Bilan de fin : corrections de grammaire, vocabulaire et tournures. Chaque correction doit citer
 * mot pour mot une phrase réellement dite : sinon elle est écartée (l'IA ne doit rien inventer).
 */
export function verifyCorrections(list, said) {
  const mine = said.map(clean);
  return (Array.isArray(list) ? list : []).filter(c => c && typeof c.said === 'string' && typeof c.better === 'string')
    .map(c => ({ ...c, said: c.said.trim(), better: c.better.trim() }))
    .filter(c => { const s = clean(c.said); return s.length > 1 && mine.some(m => m.includes(s)) && !check(c.better, [c.said]).ok; })
    .slice(0, 10);
}

