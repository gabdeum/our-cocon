/* global self, caches */
// The web app's offline copy (spec 004): the app itself opens without a connection, and shows the
// data the app keeps on the device (lib/query.ts). Registered in app/_layout.tsx on staging and prod.
//
// - Pages: from the network; the saved app page when there is none, the server fails, or it takes
//   more than 4 s (a bad connection).
// - The app's code, fonts and images (/_expo/, /assets/): every file the release has, listed by the
//   build in /files.json (scripts/web-files.mjs), saved when a release is first seen, then read from
//   the device. Names change with content, so files of releases before the last two are dropped.
// - config.js and the manifest: from the network, the saved copy offline.
// - Anything else, and every other site (the database, sign-in, analytics), goes to the network
//   untouched: nobody's data is ever kept here.
const SHELL = 'cocon-shell-v1';
const FILES = 'cocon-files-v1';
const PAGE = '/';
const LIST = '/files.json';
const PAGE_TIMEOUT_MS = 4000;

const isFile = (path) => path.startsWith('/_expo/') || path.startsWith('/assets/');

// Saves the release's files not saved yet, and drops those of older releases (this one and the one
// before are kept: a page served from the device may still be loading the older one).
async function saveRelease() {
  const response = await fetch(LIST, { cache: 'no-store' });
  if (!response.ok) return;
  const files = (await response.clone().json()).filter((f) => typeof f === 'string' && isFile(f));
  const shell = await caches.open(SHELL);
  const previous = await shell.match(LIST);
  const before = previous ? await previous.json().catch(() => []) : [];
  const cache = await caches.open(FILES);
  for (const file of files) {
    if (await cache.match(file)) continue;
    const got = await fetch(file).catch(() => null);
    if (got?.ok) await cache.put(file, got);
  }
  const keep = new Set([...files, ...before]);
  for (const request of await cache.keys()) if (!keep.has(new URL(request.url).pathname)) await cache.delete(request);
  await shell.put(LIST, response);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll([PAGE, '/config.js', '/manifest.json']))
      .then(saveRelease)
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

// Only the app's own page is kept: not a file opened as a page, not a shared link (/r/, /g/, /l/).
const isAppPage = (url, response) =>
  response.ok &&
  !url.pathname.startsWith('/r/') &&
  !url.pathname.startsWith('/g/') &&
  !url.pathname.startsWith('/l/') &&
  (response.headers.get('content-type') ?? '').startsWith('text/html') &&
  !(response.headers.get('cache-control') ?? '').includes('no-store');

async function page(event) {
  const { request } = event;
  const cache = await caches.open(SHELL);
  const saved = await cache.match(PAGE);
  const network = fetch(request).then(async (response) => {
    // The server is down (a release, an outage): the saved app rather than an error page.
    if (response.status >= 500 && saved) return saved;
    if (isAppPage(new URL(request.url), response)) {
      const html = await response.clone().text();
      // Its own loading mark says it is the app page.
      if (html.includes('id="loading"')) {
        const previous = await cache.match(PAGE);
        const changed = !previous || (await previous.text()) !== html;
        await cache.put(PAGE, response.clone());
        // A new release: save its files.
        if (changed) event.waitUntil(saveRelease().catch(() => undefined));
      }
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
    // Apple's file for sign-in links always goes to the server.
    if (url.pathname.startsWith('/.well-known/')) return;
    event.respondWith(page(event));
    return;
  }
  if (isFile(url.pathname)) {
    event.respondWith(savedFirst(request));
    return;
  }
  if (url.pathname === '/config.js' || url.pathname === '/manifest.json') event.respondWith(networkFirst(request));
});
