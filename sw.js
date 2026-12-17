// Farm Daily offline helper.
// Keeps a copy of the app on the phone so it opens with no signal.
// - The app page: try the network first (so updates arrive straight away),
//   but if there's no answer within a few seconds, open the saved copy.
// - Fonts: use the saved copy, refresh it in the background.
// - Everything else (Supabase data, weather) is left alone: the app
//   already handles being offline for those.
const CACHE = 'farm-daily-v1';
const PAGE_TIMEOUT_MS = 4000;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(c => c.addAll(['./', './manifest.webmanifest', './icon-512.png']))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function pageFromNetwork(request) {
  return fetch(request).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put('./', copy));
    }
    return res;
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // The app page itself
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(new Promise(resolve => {
      let done = false;
      const useCache = () => caches.match('./').then(cached => {
        if (cached && !done) { done = true; resolve(cached); }
        return cached;
      });
      const timer = setTimeout(useCache, PAGE_TIMEOUT_MS);
      pageFromNetwork(req)
        .then(res => { clearTimeout(timer); if (!done) { done = true; resolve(res); } })
        .catch(() => {
          clearTimeout(timer);
          useCache().then(cached => { if (!done) { done = true; resolve(cached || Response.error()); } });
        });
    }));
    return;
  }

  // Our own small files (icon, manifest)
  if (url.origin === self.location.origin) {
    event.respondWith(caches.match(req).then(cached => cached || fetch(req)));
    return;
  }

  // Google Fonts: saved copy first, refreshed in the background
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(caches.open(CACHE).then(c => c.match(req).then(cached => {
      const fresh = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => cached);
      return cached || fresh;
    })));
  }
});
