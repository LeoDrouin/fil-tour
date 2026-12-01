/*
 * Fil's service worker (production web build only, see src/services/pwa.ts).
 * Lets the installed app open without a connection: the page and its scripts,
 * fonts and images are kept after each visit. Nothing of the user's data goes
 * through here (that stays in IndexedDB), and requests to the AI server or
 * Supabase are never cached.
 */
const CACHE = 'fil-shell-v1';
const SHELL = '/';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(SHELL, { cache: 'reload' })))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Built files carry their content hash in the name: once cached, never stale. */
function isImmutable(url) {
  return url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only this site's files; the API and anything elsewhere go straight to the network.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: the network first (always the newest Fil), the saved page when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Every page of Fil starts from the same shell; the one for "/" is kept.
          if (res.ok && url.pathname === '/') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(SHELL, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match(SHELL).then((hit) => hit || Response.error())),
    );
    return;
  }

  if (isImmutable(url) || /\.(?:png|jpg|jpeg|svg|webp|ttf|otf|woff2?|ico|json|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
            }
            return res;
          }),
      ),
    );
  }
});
