// Fabrique les questions des séries à partir du contenu, et branche les révisions espacées et le journal d'erreurs.
import { app } from '../state.js';
import { schedule, isDue, GRADE } from '../core/srs.js';
import { logError } from '../core/store.js';
import { check, shuffle } from '../core/match.js';
import { forms } from '../core/content.js';
import { today } from '../core/dates.js';
import { countNew } from '../core/progress.js';
import { esc, rich } from '../ui.js';
import { transcribe, assess } from '../core/speech.js';
import { wordsHTML } from './mic.js';

/**
 * Met à jour la révision espacée d'un élément. Le calendrier n'avance que pour un élément nouveau
 * ou dû : s'entraîner en avance ne repousse pas une révision (mais une erreur la ramène à demain).
 */
export function srsUpdate(key, res) {
  const r = app.S.srs[key];
  const grade = res.grade ?? (res.ok ? GRADE.good : res.near ? GRADE.hard : GRADE.miss); // demi-faute : on garde l'acquis, révision plus proche
  if (!r || isDue(r) || grade < 3) {
    if (!r && key.startsWith('w:')) countNew(app.S, 1);
    app.S.srs[key] = schedule(r, grade);
  }
}
const err = (kind, item, res) => { if (!res.ok) logError(app.S, { d: today(), kind, item, given: res.given, expected: res.expected }); };

// ---------- Grammaire ----------
export function grammarItems(lesson) {
  return lesson.ex.map((x, k) => {
    const key = lesson.id + '#' + (x.id || k);
    const base = { explain: x.w ? rich(x.w) : '', onResult: res => { app.S.seen['g:' + key] = 1; err('grammar', key, res); } };
    if (x.t === 'mcq') return { ...base, kind: 'choice', hint: 'Choisis la bonne réponse.', prompt: `<p lang="en">${rich(x.q)}</p>`, options: x.o, correct: x.a, say: x.q.includes('___') ? x.q.replace(/_{2,}/, x.o[x.a]) : '' };
    if (x.t === 'gap') return { ...base, kind: 'text', hint: x.i || 'Complète la phrase.', prompt: `<p lang="en">${rich(x.q)}</p>`, answers: x.a, recap: esc(x.q), say: x.q.replace(/\s*\(.*?\)/, '').replace(/_{2,}/, x.a[0]) };
    if (x.t === 'tr') return { ...base, kind: 'text', hint: x.i, prompt: `<p lang="en">${rich(x.q)}</p>`, answers: x.a, recap: esc(x.q) };
    if (x.t === 'order') {
      const first = x.a[0].replace(/[.?!]$/, '');
      return { ...base, kind: 'order', hint: x.i || 'Remets les mots dans l\'ordre.', prompt: x.fr ? `<p>« ${esc(x.fr)} »</p>` : '', words: first.split(' ').map((w, j) => j || /^I('|$)/.test(w) ? w : w.toLowerCase()), answers: x.a, recap: x.fr ? esc(x.fr) : 'Ordre des mots' };
    }
    throw new Error('Type d\'exercice inconnu : ' + x.t);
  });
}

// ---------- Vocabulaire ----------
const others = (w, pool, n, field) => shuffle(pool.filter(x => x.id !== w.id && x[field] !== w[field]), w.id.length * 31 + n).slice(0, n).map(x => x[field]);

/** Choix FR → EN parmi 4 mots du même thème. */
export function wordChoice(w, pool) {
  const options = shuffle([w.en, ...others(w, pool, 3, 'en')]);
  return { kind: 'choice', hint: 'Comment dit-on en anglais ?', prompt: `<p class="word">${esc(w.fr)}</p>`, options, correct: options.indexOf(w.en), say: w.en,
    explain: w.ex ? `<span lang="en">${esc(w.ex)}</span><br><small>${esc(w.exFr)}</small>` : '', onResult: res => { srsUpdate('w:' + w.id, res); err('vocab', w.id, res); } };
}
/** Choix EN → FR (plus facile : sert à la découverte). */
export function wordChoiceFr(w, pool) {
  const options = shuffle([w.fr, ...others(w, pool, 3, 'fr')]);
  return { kind: 'choice', hint: 'Que veut dire ce mot ?', prompt: `<p class="word" lang="en">${esc(w.en)}</p>`, options, correct: options.indexOf(w.fr), say: w.en,
    onResult: res => { srsUpdate('w:' + w.id, res); err('vocab', w.id, res); } };
}
/** Saisie FR → EN, petites fautes de frappe tolérées. Les variantes « colour / color » sont notées avec « / ». */
export function wordText(w) {
  return { kind: 'text', hint: 'Écris le mot en anglais.', prompt: `<p class="word">${esc(w.fr)}</p>`, answers: forms(w.en), typos: true, judge: { source: w.fr, from: 'fr' }, say: forms(w.en)[0], recap: esc(w.fr),
    explain: w.ex ? `<span lang="en">${esc(w.ex)}</span><br><small>${esc(w.exFr)}</small>` : '', onResult: res => { srsUpdate('w:' + w.id, res); err('vocab', w.id, res); } };
}
/** Carte de découverte : le mot, l'exemple, puis auto-évaluation. */
export function wordFlash(w) {
  return { kind: 'flash', hint: 'Nouveau mot', prompt: `<p class="word" lang="en">${esc(w.en)}</p>${w.ex ? `<p lang="en" class="ex">${esc(w.ex)}</p>` : ''}`, say: forms(w.en)[0],
    back: `<p class="word">${esc(w.fr)}</p>${w.exFr ? `<p class="ex">${esc(w.exFr)}</p>` : ''}`, onResult: res => srsUpdate('w:' + w.id, res) };
}
/** Question adaptée à l'ancienneté du mot : QCM tant qu'il est fragile, saisie ensuite. */
export function wordReview(w, pool) {
  const r = app.S.srs['w:' + w.id];
  return r && r.n >= 2 ? wordText(w) : wordChoice(w, pool);
}

// ---------- Traduction ----------
export function phraseItem(p, dir) {
  const toEn = dir === 'en';
  return {
    kind: 'text', lang: toEn ? 'en' : 'fr', typos: true, judge: { source: toEn ? p.fr[0] : p.en[0], from: toEn ? 'fr' : 'en' },
    hint: toEn ? 'Traduis en anglais.' : 'Traduis en français.',
    prompt: toEn ? `<p class="sent">${esc(p.fr[0])}</p>` : `<p class="sent" lang="en">${esc(p.en[0])}</p>`,
    answers: toEn ? p.en : p.fr, say: p.en[0], showAnswer: true,
    recap: esc(toEn ? p.fr[0] : p.en[0]),
    explain: p.note ? rich(p.note) : '',
    onResult: res => { srsUpdate('p:' + p.id, res); err('translate', p.id + ':' + dir, res); }
  };
}

// ---------- Verbes irréguliers ----------
export function verbItem(v) {
  const past = forms(v.past), pp = forms(v.pp);
  const expected = `${v.past}, ${v.pp}`;
  return {
    kind: 'text', hint: 'Donne le prétérit puis le participe passé, séparés par une virgule.',
    prompt: `<p class="word" lang="en">to ${esc(v.base)}</p><p class="ex">${esc(v.fr)}</p>`, recap: 'to ' + esc(v.base) + ' (' + esc(v.fr) + ')',
    say: `${v.base}, ${past[0]}, ${pp[0]}`,
    check(given) {
      const parts = given.split(/[,;]+|\s+-\s+|\s{2,}/).map(s => s.trim()).filter(Boolean);
      const [a, b] = parts.length === 2 ? parts : given.trim().split(/\s+/);
      const ok = !!a && !!b && check(a, past).ok && check(b, pp).ok;
      return { ok, near: false, expected };
    },
    onResult: res => { srsUpdate('iv:' + v.id, res); err('verbs', v.id, res); }
  };
}

// ---------- Réponses à l'oral (phase 2) ----------

/**
 * Phrase à dire : ce qui est reconnu (mot pour mot) est comparé aux réponses acceptées.
 * Azure est préféré à Whisper car il « corrige » moins les fautes de grammaire.
 */
export function oralSentence({ prompt, hint = 'Dis la phrase en anglais.', answers, explain = '', recap, onResult }) {
  return {
    kind: 'speak', lang: 'en', hint, prompt, answers, explain, recap, say: answers[0], showAnswer: true, typos: true, onResult,
    async listen(rec) {
      const t = await transcribe(rec.wav);
      const r1 = check(t.lexical, answers), r2 = check(t.text, answers);
      const r = r1.ok ? r1 : r2;
      return { ...r, heard: t.text || t.lexical };
    }
  };
}

/** Mot à prononcer : réussi si Azure l'a entendu en entier et assez clairement. */
export function oralWord(w) {
  const ref = forms(w.en)[0];
  return {
    kind: 'speak', lang: 'en', hint: 'Dis le mot en anglais.', prompt: `<p class="word">${esc(w.fr)}</p>`, answers: forms(w.en), say: ref, recap: esc(w.fr), showAnswer: true,
    async listen(rec) {
      const a = await assess(rec.wav, ref);
      const ok = (a.completeness ?? 0) >= 80 && (a.accuracy ?? 0) >= 60;
      return { ok, near: false, expected: ref, heard: a.text, heardHTML: `${wordsHTML(a.words, esc)}<span class="meta">Prononciation : ${Math.round(a.pron ?? a.accuracy ?? 0)} / 100</span>` };
    },
    onResult: res => { srsUpdate('w:' + w.id, res); err('vocab-oral', w.id, res); }
  };
}

export const lessonOralItems = lesson => (lesson.oral || []).map(([fr, en], k) => oralSentence({
  prompt: `<p class="sent">${esc(fr)}</p>`, answers: en, recap: esc(fr),
  onResult: res => err('grammar-oral', lesson.id + '#o' + k, res)
}));

export const phraseOral = p => oralSentence({
  prompt: `<p class="sent">${esc(p.fr[0])}</p>`, hint: 'Dis la traduction en anglais.', answers: p.en, recap: esc(p.fr[0]),
  onResult: res => { srsUpdate('p:' + p.id, res); err('translate-oral', p.id, res); }
});
