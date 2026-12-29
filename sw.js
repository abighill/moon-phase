/* Moon Phase offline support.
   The page itself: network first (so updates arrive), falling back to the saved copy after 3 seconds or with no signal.
   Icons, fonts and the satellite library: saved copy first. Live data (tides, cloud, orbits, place names) always
   goes to the network; the app keeps its own recent copies of those. */
const CACHE = 'moonphase-v3';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
const STATIC_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('moonphase-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function pageFirstFromNetwork(req) {
  /* No connection: go straight to the saved copy, so the phone isn't asked to reach the network at all */
  if (self.navigator && self.navigator.onLine === false) {
    return caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')).then(r => r || fetch(req));
  }
  return new Promise(resolve => {
    let settled = false;
    const fallback = () => caches.match(req, { ignoreSearch: true })
      .then(r => r || caches.match('./index.html'))
      .then(r => { if (!settled && r) { settled = true; resolve(r); } });
    const timer = setTimeout(fallback, 3000);
    fetch(req).then(res => {
      clearTimeout(timer);
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); }
      if (!settled) { settled = true; resolve(res); }
    }).catch(() => { clearTimeout(timer); fallback().then(() => { if (!settled) { settled = true; resolve(Response.error()); } }); });
  });
}

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.origin === location.origin) { ev.respondWith(pageFirstFromNetwork(req)); return; }
  const sameOriginStatic = url.origin === location.origin && /\.(png|webmanifest)$/.test(url.pathname);
  if (sameOriginStatic || STATIC_HOSTS.includes(url.hostname)) {
    ev.respondWith(caches.match(req).then(hit => hit || (self.navigator && self.navigator.onLine === false ? Response.error() : fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }))));
  }
});
