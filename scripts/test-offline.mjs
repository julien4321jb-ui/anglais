// Test hors ligne : ouvre l'app dans Edge/Chrome sans fenêtre, coupe le serveur, rouvre l'app.
// Usage : node scripts/test-offline.mjs
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5198, DBG = 9334;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
];
const exe = process.env.BROWSER || BROWSERS.find(existsSync);
if (!exe) { console.error('Aucun navigateur Chrome/Edge trouvé.'); process.exit(2); }

const startServer = () => spawn(process.execPath, [join(ROOT, 'scripts', 'serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
let server = startServer();
const profile = mkdtempSync(join(tmpdir(), 'anglais-test-'));
const browser = spawn(exe, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });

let ws, id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'erreur JS');
  return r.result.value;
};
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'ÉCHEC'} ${name}${detail ? ' — ' + detail : ''}`); };

try {
  let pages;
  for (let i = 0; i < 50; i++) { try { pages = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json(); if (pages.some(p => p.type === 'page')) break; } catch {} await sleep(200); }
  ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
  await send('Runtime.enable');

  const url = `http://localhost:${PORT}/`;
  const waitFor = (sel, ms = 8000) => `new Promise(r => { const t = Date.now(); (function w() { const n = document.querySelectorAll(${JSON.stringify(sel)}).length; if (n || Date.now() - t > ${ms}) r(n); else setTimeout(w, 100); })(); })`;
  const go = async hash => { await evaluate(`location.hash = '${hash}', true`); await sleep(300); };

  // 1. Première visite en ligne : le service worker s'installe et met l'app en cache.
  await send('Page.navigate', { url });
  check('Première ouverture en ligne', (await evaluate(waitFor('.tile'))) > 0);
  check('Service worker installé', await evaluate('navigator.serviceWorker.ready.then(() => true)') === true);
  await send('Page.reload'); await sleep(1500);
  check('Page contrôlée par le service worker', await evaluate('!!navigator.serviceWorker.controller'));
  await evaluate(waitFor('.tile'));

  // 2. Coupure du serveur = plus de réseau pour l'app.
  server.kill(); await sleep(500);
  check('Serveur bien coupé', await evaluate(`fetch('/absent-' + Date.now(), {cache:'no-store'}).then(() => false, () => true)`));
  await send('Page.reload'); await sleep(1500);
  check('App ouverte sans réseau', (await evaluate(waitFor('.tile'))) > 0);
  const counts = await evaluate('(() => { const C = window.__anglais.app.C; return C.words.size + "/" + C.lessons.size + "/" + C.phrases.length + "/" + C.verbs.length; })()');
  check('Tout le contenu disponible hors ligne', counts === '612/18/150/113', counts);
  await go('#/grammar/present-simple');
  const title = await evaluate('document.querySelector(".hero h1").textContent');
  check('Leçon de grammaire hors ligne', /présent simple/i.test(title), title);
  await go('#/grammar/present-simple/ex');
  await evaluate(waitFor('.sbody .prompt'));
  await evaluate(`(() => { const i = document.querySelector('.in'), o = document.querySelector('.opts button'), c = document.querySelector('.chips .chip');
    if (i) { i.value = 'lives'; document.querySelector('[data-act=go]').click(); }
    else if (o) o.click();
    else { document.querySelector('[data-act=skip]')?.click(); }
    return true; })()`);
  await sleep(300);
  // L'ordre des exercices dépend de ceux déjà faits : on vérifie seulement que la correction s'affiche, avec la réponse.
  const fb = await evaluate(`(() => { const f = document.querySelector('.fb'); return f && !f.hidden && /is-(ok|ko|near)/.test(f.className) ? f.textContent : ''; })()`);
  check('Exercice corrigé hors ligne', /Juste|Pas tout à fait|Presque/.test(fb), fb.trim().slice(0, 40));
  check('Réponse enregistrée', await evaluate('window.__anglais.app.S.stats.correct') >= 1);
  await go('#/verbs');
  check('Tableau des verbes hors ligne', (await evaluate(waitFor('tbody tr'))) >= 100);

  // 3. Retour du réseau : l'app se remet à jour normalement.
  server = startServer(); await sleep(800);
  await send('Page.reload'); await sleep(1500);
  check('Réouverture en ligne après coupure', (await evaluate(waitFor('#view .page'))) > 0);
} catch (e) {
  check('Déroulement du test', false, e.message);
} finally {
  try { ws?.close(); } catch {}
  browser.kill(); server.kill();
  await sleep(800);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
const ok = results.every(Boolean);
console.log(ok ? '\nTous les tests hors ligne sont passés.' : '\nCertains tests ont échoué.');
process.exit(ok ? 0 : 1);
