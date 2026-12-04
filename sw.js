/* 喵语 service worker: keeps the app and the sound model on the phone so it opens without network. */
const V = 'miaoyu-v5';
const SHELL = ['./', 'index.html', 'app.js', 'core.js', 'yamnet.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
const BIG = ['yamnet.bin', 'demo/4-149940-B.wav', 'demo/5-214759-A.wav', 'demo/3-146972-A.wav'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const path = new URL(req.url).pathname;
  // model and demo sounds: from the phone once downloaded
  if (BIG.some(b => path.endsWith('/' + b))) {
    e.respondWith(caches.open(V).then(async c => { const hit = await c.match(req); if (hit) return hit; const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; }));
    return;
  }
  // pages and scripts: newest from the network when online, the saved copy when offline
  e.respondWith(fetch(req, {cache: 'no-cache'}).then(r => { if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(req, cp)); } return r; }).catch(() => caches.match(req, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
});
