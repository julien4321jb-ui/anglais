// Chargement et mise en forme du contenu (identique dans l'app et dans les tests Node).
export const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const asList = x => Array.isArray(x) ? x : [x];

/** files : { 'course.json': {...}, 'grammar/x.json': {...}, ... } → contenu prêt à l'emploi */
export function build(files, custom = []) {
  const course = files['course.json'];
  const lessons = new Map(), themes = new Map(), words = new Map();
  for (const [name, d] of Object.entries(files)) {
    if (name.startsWith('grammar/')) lessons.set(d.id, d);
    if (name.startsWith('vocab/')) {
      const t = { ...d, words: d.words.map(([en, fr, ex, exFr]) => ({ id: slug(en), en, fr, ex, exFr, theme: d.id, level: d.level })) };
      themes.set(d.id, t);
      for (const w of t.words) words.set(w.id, w);
    }
  }
  // Mots ajoutés par l'apprenant (podcasts) ou générés pour lui : thème « mine ».
  if (custom.length) {
    const t = { id: 'mine', name: 'Mes mots', level: '', words: custom.map(w => ({ ...w, theme: 'mine' })) };
    themes.set('mine', t);
    for (const w of t.words) if (!words.has(w.id)) words.set(w.id, w);
  }
  const phrases = (files['phrases.json']?.phrases || []).map(p => ({ ...p, fr: asList(p.fr), en: asList(p.en) }));
  const verbs = (files['verbs.json']?.verbs || []).map(([base, past, pp, fr]) => ({ id: slug(base), base, past, pp, fr }));
  return { course, units: course.units, lessons, themes, words, phrases, verbs,
    pron: files['pron.json']?.groups || [], roleplays: files['roleplays.json']?.roleplays || [],
    dialogues: files['dialogues.json']?.items || [], listening: files['listening.json']?.items || [],
    podcasts: files['podcasts.json']?.feeds || [] };
}

/** Réponses acceptées pour un temps de verbe noté « was/were » ou « learnt/learned ». */
export const forms = s => s.split('/').map(x => x.trim());
