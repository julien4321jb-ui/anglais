// Même sens, autre formulation : quand une traduction ne correspond à aucune réponse attendue, une IA dit si
// elle garde le même sens dans une langue correcte (synonyme, autre tournure : « j'aimerais » pour
// « je voudrais »). Si oui, la réponse est juste (choix de Julien : ne pas freiner la progression) ;
// la formulation du cours est quand même montrée. near = « même sens » dans la réponse de l'IA.
import { ask } from './ai.js';
import { clean } from './match.js';

export function judgePrompt({ source, from, given, answers }) {
  const to = from === 'fr' ? 'English' : 'French';
  return `A French learner of English (A2-B2) translated a ${from === 'fr' ? 'French' : 'English'} ${source.trim().includes(' ') ? 'sentence' : 'word'} into ${to}.
Source: "${source}"
Expected answers: ${answers.map(a => `"${a}"`).join(' | ')}
Learner's answer: "${given}"
The learner's answer matches none of the expected answers word for word. Decide:
- "near": same meaning as the source, and correct, natural ${to} (a synonym, another correct wording, a different but valid tense or politeness level). Small spelling slips are fine.
- "wrong": the meaning changes, a word is wrong or missing, or there is a real grammar mistake.
Return JSON only: {"verdict":"near"|"wrong","noteFr":"one short sentence (max 25 words) in French for the learner: if near, say why their answer works and what nuance the expected wording has; if wrong, name the mistake"}`;
}

/** @returns {Promise<{ near: boolean, note: string }>} */
export async function judge(cfg, { source, from, given, answers }, opts = {}) {
  if (!clean(given) || !source) return { near: false, note: '' };
  // Modèle léger, réflexion minimale, abandon après 5 s par modèle : la réponse doit arriver en une seconde environ.
  const r = await ask(cfg, cfg.quick ? 'quick' : 'chat', [{ role: 'user', content: judgePrompt({ source, from, given, answers }) }], { json: true, maxTokens: 400, temperature: 0, reasoning: 'low', timeoutMs: 5000, ...opts });
  const v = String(r.data?.verdict || '').toLowerCase();
  const note = typeof r.data?.noteFr === 'string' ? r.data.noteFr.trim().slice(0, 300) : '';
  return { near: v === 'near', note };
}
