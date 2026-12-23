// Service worker : garde l'app et le contenu pour l'usage hors ligne.
// VERSION est remplacée automatiquement au déploiement (empreinte des fichiers de l'app).
const VERSION = 'dev';
const SHELL = 'anglais-app-' + VERSION;
const DATA = 'anglais-contenu';
const FONTS = 'anglais-polices';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'config.json', 'data/index.json',
  'js/main.js', 'js/state.js', 'js/ui.js',
  'js/core/ai.js', 'js/core/coach.js', 'js/core/content.js', 'js/core/dates.js', 'js/core/gen.js', 'js/core/judge.js', 'js/core/keys.js', 'js/core/match.js', 'js/core/progress.js', 'js/core/recorder.js', 'js/core/speech.js', 'js/core/srs.js', 'js/core/store.js', 'js/core/tts.js',
  'js/views/home.js', 'js/views/items.js', 'js/views/learn.js', 'js/views/listen.js', 'js/views/mic.js', 'js/views/misc.js', 'js/views/news.js', 'js/views/practice.js', 'js/views/routes.js', 'js/views/session.js', 'js/views/speak.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('anglais-app-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || Response.error();
  }
}
async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(req, FONTS)); return; }
  if (url.origin !== location.origin) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  // Fichiers de contenu : l'adresse contient leur empreinte (?h=…), un fichier modifié a donc une nouvelle adresse.
  if (path.startsWith('data/') && path !== 'data/index.json') {
    e.respondWith(cacheFirst(req, DATA).then(res => { if (res.ok) cleanOld(req.url); return res; }));
    return;
  }
  if (path === 'data/index.json' || path === 'config.json') { e.respondWith(networkFirst(req, SHELL)); return; }
  e.respondWith(caches.open(SHELL).then(c => c.match(req, { ignoreSearch: true })).then(hit => hit || fetch(req)));
});

// Supprime les anciennes versions d'un même fichier de contenu (même chemin, autre empreinte).
async function cleanOld(url) {
  const u = new URL(url), cache = await caches.open(DATA);
  for (const r of await cache.keys()) { const x = new URL(r.url); if (x.pathname === u.pathname && x.search !== u.search) cache.delete(r); }
}
