// Clés API : enregistrées seulement sur ce téléphone, jamais dans la sauvegarde exportée ni dans le dépôt.
const KEY = 'anglais-keys';
export const getKeys = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export const setKeys = k => localStorage.setItem(KEY, JSON.stringify(k));
export const hasAzure = (k = getKeys()) => !!(k.azureKey && k.azureRegion);
export const hasGroq = (k = getKeys()) => !!k.groqKey;
export const hasGemini = (k = getKeys()) => !!k.geminiKey;
export const hasAI = (k = getKeys()) => hasGroq(k) || hasGemini(k);
