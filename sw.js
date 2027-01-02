// Lets the installed game open without internet.
// Pages always come from the website first, so a new version of the game shows
// up the next time it opens. The saved copy is only used when the website can't
// be reached. Nothing here needs changing when index.html changes.
const CACHE = 'crazy-pong-v1';
const PEERJS = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'; // keep in step with index.html
const SLOW_NETWORK_MS = 4000;

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(['/', '/feedback.html', '/manifest.webmanifest', '/icons/icon-192.png']
      .map(url => new Request(url, { cache: 'reload' })));
    // Multiplayer needs internet anyway, so don't fail the install over this one
    await fetch(PEERJS, { mode: 'no-cors' }).then(res => cache.put(PEERJS, res)).catch(() => {});
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.url === PEERJS) event.respondWith(savedFirst(req)); // versioned, never changes
  else if (url.origin === self.location.origin) event.respondWith(websiteFirst(event, url));
  // Everything else (accounts, stats, analytics) goes straight to the network
});

async function savedFirst(req) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req.url);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') await cache.put(req.url, res.clone());
  return res;
}

async function websiteFirst(event, url) {
  const cache = await caches.open(CACHE);
  const key = url.pathname === '/index.html' ? '/' : url.pathname;
  // 'no-cache' asks the website whether the page changed instead of trusting the browser's copy
  const fresh = fetch(event.request, { cache: 'no-cache' }).then(async res => {
    if (res.ok && !res.redirected) await cache.put(key, res.clone());
    return res;
  });
  event.waitUntil(fresh.catch(() => {})); // a slow download still gets saved for next time
  const saved = await cache.match(key);
  if (!saved) return fresh;
  const giveUp = new Promise(resolve => setTimeout(resolve, SLOW_NETWORK_MS, saved));
  return Promise.race([fresh.catch(() => saved), giveUp]);
}
