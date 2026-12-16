// Dates au format AAAA-MM-JJ, en heure locale. ?date=AAAA-MM-JJ dans l'adresse simule un autre jour (tests).
let fake = null;
export const setToday = d => { fake = /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : null; };
export const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const parse = s => new Date(s + 'T12:00:00');
export const today = () => fake || ymd(new Date());
export const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
