/* global self, caches */
// The web app's offline copy (spec 004): the app itself opens without a connection, and shows the
// data the app keeps on the device (lib/query.ts). Registered in app/_layout.tsx on staging and prod.
//
// - Pages: from the network, the saved app page when there is none or it takes too long.
// - The app's code, fonts and images (/_expo/, /assets/): saved once, then from the device. Their
//   names change with their content, so a new release is new files; old ones are dropped.
// - config.js and the manifest: from the network, the saved copy offline.
// - Anything else, and every other site (the database, analytics), goes to the network untouched.
const SHELL = 'cocon-shell-v1';
const FILES = 'cocon-files-v1';
const PAGE = '/';
// On a bad connection, the saved page after this long rather than a blank screen.
const PAGE_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll([PAGE, '/config.js', '/manifest.json']))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== FILES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The files the saved pages load: this release's and the one before (a page served from the device
// while the new one arrived may still be loading it). Older releases' files are dropped.
const usedBy = (html) => [...html.matchAll(/(?:src|href)="([^"]*\/_expo\/static\/[^"]+)"/g)].map((m) => new URL(m[1], self.location.origin).pathname);

async function keepOnly(html, before) {
  const used = new Set([...usedBy(html), ...usedBy(before)]);
  if (used.size === 0) return;
  const cache = await caches.open(FILES);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/_expo/static/') && !used.has(path)) await cache.delete(request);
  }
}

async function page(request) {
  const cache = await caches.open(SHELL);
  const saved = await cache.match(PAGE);
  const network = fetch(request).then(async (response) => {
    // The server is down (a release, an outage): the saved app rather than an error page.
    if (response.status >= 500 && saved) return saved;
    // Every route is the same app page (nginx); shared recipes (/r/) carry their own preview.
    const url = new URL(request.url);
    if (response.ok && !url.pathname.startsWith('/r/')) {
      const previous = await cache.match(PAGE);
      const before = previous ? await previous.text() : '';
      await cache.put(PAGE, response.clone());
      void response
        .clone()
        .text()
        .then((html) => keepOnly(html, before))
        .catch(() => undefined);
    }
    return response;
  });
  if (!saved) return network;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), PAGE_TIMEOUT_MS));
  return Promise.race([network.catch(() => saved), timeout]);
}

async function savedFirst(request) {
  const cache = await caches.open(FILES);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(request);
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // The sign-in links, OAuth and Apple's file always go to the server.
    if (url.pathname.startsWith('/.well-known/')) return;
    event.respondWith(page(request));
    return;
  }
  if (url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(savedFirst(request));
    return;
  }
  if (url.pathname === '/config.js' || url.pathname === '/manifest.json') event.respondWith(networkFirst(request));
});
