// Évolution automatique du contenu : quand il reste moins de 50 éléments jamais vus dans un module,
// une IA gratuite en écrit de nouveaux, adaptés au niveau et aux erreurs de l'apprenant ;
// une deuxième IA (d'une autre famille) relit chaque élément, et ce qui est refusé est écarté.
// Les leçons de grammaire ne changent pas : seuls leurs exercices sont renouvelés.
import { ask } from './ai.js';
import { clean, check } from './match.js';
import { slug } from './content.js';

export const THRESHOLD = 50;
const str = s => typeof s === 'string' && s.trim().length > 0;
const arr = (a, n = 1) => Array.isArray(a) && a.length >= n && a.every(str);

/** Éléments jamais vus, par module. */
export function unseen(C, S) {
  const g = [...C.lessons.values()].reduce((t, L) => t + L.ex.filter((x, k) => !S.seen['g:' + L.id + '#' + (x.id || k)]).length, 0);
  return {
    words: [...C.words.values()].filter(w => !S.srs['w:' + w.id]).length,
    phrases: C.phrases.filter(p => !S.srs['p:' + p.id]).length,
    grammar: g,
    dialogues: C.dialogues.filter(d => !('d:' + d.id in S.lessons)).length * 10,
    listening: C.listening.filter(d => !('l:' + d.id in S.lessons)).length * 10
  };
}

// ---------- Validation (pure, testée) ----------
export function validWord(w, known) {
  return str(w.en) && str(w.fr) && str(w.ex) && str(w.exFr) && w.en.length < 40 && !known.has(slug(w.en))
    && clean(w.ex).includes(clean(w.en).split(' ')[0]);
}
export function validPhrase(p, known) {
  return arr(p.fr) && arr(p.en) && !known.has(clean(p.en[0])) && p.en.every(e => e.split(' ').length <= 20);
}
export function validEx(x) {
  if (!x || !['gap', 'mcq', 'tr', 'order'].includes(x.t)) return false;
  if (x.t === 'mcq') return str(x.q) && x.q.includes('___') && arr(x.o, 3) && Number.isInteger(x.a) && x.a >= 0 && x.a < x.o.length && new Set(x.o.map(clean)).size === x.o.length;
  if (x.t === 'gap') return str(x.q) && /_{3}/.test(x.q) && arr(x.a) && x.a.every(a => a.split(' ').length <= 5);
  if (x.t === 'tr') return str(x.q) && str(x.i) && arr(x.a) && !check(x.q, x.a).ok;
  if (x.t === 'order') return str(x.fr) && arr(x.a) && x.a[0].split(' ').length >= 3 && x.a[0].split(' ').length <= 14;
  return false;
}
export function validDialogue(d) {
  if (!d || !str(d.title) || !str(d.fr) || typeof d.who !== 'object' || !Array.isArray(d.lines) || d.lines.length < 5 || !Array.isArray(d.q) || d.q.length < 3) return false;
  return d.lines.every(l => Array.isArray(l) && l.length === 3 && d.who[l[0]] && str(l[1]) && str(l[2]))
    && d.q.every(q => str(q.q) && arr(q.o, 3) && new Set(q.o.map(clean)).size === q.o.length);
}

// ---------- Prompts ----------
const errorsHint = S => {
  const e = S.errors.slice(-40).filter(x => x.expected).map(x => `- expected "${x.expected}"${x.given ? `, learner wrote/said "${x.given}"` : ''}`);
  return e.length ? `\nThe learner recently made these mistakes; include several items that practise the same points:\n${e.slice(-15).join('\n')}` : '';
};

function promptFor(kind, ctx) {
  const { level, S, unit, lesson } = ctx;
  const who = `a French-speaking adult learning English, level ${level} (CEFR)`;
  if (kind === 'words') return `Create 30 useful English vocabulary items for ${who}. Topics: ${unit ? unit.sub : 'everyday life'}, plus general everyday words for this level. Include a few phrasal verbs and idioms. British English spelling.${errorsHint(S)}
Return JSON only: {"items":[{"en":"word or expression","fr":"French translation","ex":"natural example sentence in English using the word","exFr":"French translation of the example"}]}`;
  if (kind === 'phrases') return `Create 25 sentences to translate for ${who}, practising: ${unit ? unit.sub : 'everyday situations'}. Natural, everyday sentences (5 to 14 words).${errorsHint(S)}
Return JSON only: {"items":[{"fr":["French sentence"],"en":["English translation","other correct translation (contractions, word order…)"]}]}. Give every common correct English translation.`;
  if (kind === 'grammar') return `Create 12 new grammar exercises for ${who} about: "${lesson.title}" (${lesson.summary}). Here are examples of the exact JSON format:
${JSON.stringify(lesson.ex.slice(0, 4))}
Types: "gap" (q with ___ and the base verb in brackets if useful, a = accepted answers), "mcq" (q with ___, o = 3 options, a = index of the correct one, w = short explanation in French), "tr" (q = sentence to transform, i = instruction in French, a = accepted answers), "order" (fr = French sentence, a = English sentence(s) in the right order). Mix the 4 types. Use **word** in "w" to highlight. Never reuse the example sentences.${errorsHint(S)}
Return JSON only: {"items":[...]}`;
  if (kind === 'dialogues' || kind === 'listening') return `Write ${kind === 'dialogues' ? 'a natural everyday dialogue between two people (8 to 10 lines)' : 'a short monologue (a voicemail, an announcement, a story or a radio extract, 5 to 6 sentences, one speaker)'} for ${who}. Situation: something useful in daily life, travel or work, different from: ${ctx.titles.slice(-25).join('; ')}.
Return JSON only: {"items":[{"title":"short French title","fr":"one sentence in French describing the situation","who":{"A":"first name or role"${kind === 'dialogues' ? ',"B":"first name or role"' : ''}},"lines":[["A","English line","French translation"]],"q":[{"q":"comprehension question in English","o":["correct answer","wrong answer","wrong answer"]}]}]}
Give 4 questions; the correct answer is ALWAYS first in "o". Questions must be answerable only from the text.`;
  throw new Error(kind);
}

const reviewPrompt = (kind, level, items) => `You are a strict reviewer of English-learning material for French speakers at level ${level}. Check each item: natural, correct British or American English; correct and natural French translation; right level (${level}); answers really correct and complete${kind === 'grammar' ? '; exactly one correct option for mcq' : ''}${kind === 'dialogues' || kind === 'listening' ? '; questions answerable from the text, first option correct and the others wrong' : ''}.
Items:
${items.map((x, i) => `#${i} ${JSON.stringify(x)}`).join('\n')}
Return JSON only: {"verdicts":[{"i":0,"ok":true,"why":"short reason if rejected"}]} with one verdict per item.`;

/**
 * Génère, relit et renvoie les éléments acceptés pour un module.
 * @returns { kind, items, rejected, model, reviewer }
 */
export async function generate(kind, ctx, aiCfg, opts = {}) {
  const r = await ask(aiCfg, 'chat', [{ role: 'user', content: promptFor(kind, ctx) }], { json: true, maxTokens: 6000, temperature: 0.8, ...opts });
  let items = Array.isArray(r.data?.items) ? r.data.items : [];
  const known = new Set(kind === 'phrases' ? ctx.C.phrases.map(p => clean(p.en[0])) : [...ctx.C.words.keys()]);
  const seen = new Set();
  items = items.filter(x => {
    let ok = kind === 'words' ? validWord(x, known) : kind === 'phrases' ? validPhrase(x, known) : kind === 'grammar' ? validEx(x) : validDialogue(x);
    const k = kind === 'words' ? slug(x?.en) : JSON.stringify(x?.en || x?.q || x?.title);
    if (seen.has(k)) ok = false; seen.add(k);
    return ok;
  });
  const before = items.length;
  if (!items.length) return { kind, items, rejected: 0, model: r.entry.model };
  // Relecture croisée : une IA d'une autre famille si possible, sinon la même.
  let rv;
  try { rv = await ask(aiCfg, 'review', [{ role: 'user', content: reviewPrompt(kind, ctx.level, items) }], { json: true, maxTokens: 3000, temperature: 0, excludeFamily: r.entry.family, ...opts }); }
  catch { rv = await ask(aiCfg, 'review', [{ role: 'user', content: reviewPrompt(kind, ctx.level, items) }], { json: true, maxTokens: 3000, temperature: 0, ...opts }); }
  const okIdx = new Set((rv.data?.verdicts || []).filter(v => v && v.ok === true).map(v => v.i));
  items = items.filter((_, i) => okIdx.has(i));
  return { kind, items, rejected: before - items.length, model: r.entry.model, reviewer: rv.entry.model };
}

/** Met en forme les éléments acceptés pour les ranger dans S.gen. */
export function stamp(kind, items, ctx, day) {
  const n = Date.now().toString(36);
  return items.map((x, i) => {
    const id = `g-${n}-${i}`;
    if (kind === 'words') return { id: slug(x.en), en: x.en.trim(), fr: x.fr.trim(), ex: x.ex.trim(), exFr: x.exFr.trim(), level: ctx.level, d: day };
    if (kind === 'phrases') return { id, u: ctx.unit?.id || null, fr: x.fr, en: x.en, d: day };
    if (kind === 'grammar') return { ...x, id, lesson: ctx.lesson.id, d: day };
    return { ...x, id: (kind === 'dialogues' ? 'd-' : 'l-') + id, level: ctx.level, unit: null, d: day };
  });
}
