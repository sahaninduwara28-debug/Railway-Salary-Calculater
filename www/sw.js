'use strict';
const CACHE_NAME = 'salary-pro-v3-6-shell-33-dual-train-loop';

const APP_SHELL = [
  './',
  './index.html',
  './i18n.js',
  './licenses/i18next-MIT.txt',
  './vault.js',
  './vault-public-key.pem',
  './native-auth.js',
  './railway-profile-integration.js',
  './railway-salary-reference.js',
  './railway-ot-holiday-engine.js',
  './railway-ot-holiday-advisor.js',
  './railway-roadmap-pages.js',
  './railway-roadmap-pages.html',
  './app-navigation.js',
  './railway-holiday-calendar.js',
  './railway-roadmap-engine.js',
  './railway-roadmap-app.js',
  './lab01-duty-roster-engine.js',
  './lab01-duty-roster-app.js',
  './data/railway-holidays-2027.json',
  './data/railway-career-reference-v1.2.3.gz.b64',

  './data/railway-profile-cascade-v1.2.3.json',
  './railway-research-reference.js',
  './railway-research-reference-bridge.js',
  './data/railway-reference-v1.2.3.part1.b64',
  './data/railway-reference-v1.2.3.part2.b64',
  './data/railway-reference-v1.2.3.part3.b64',
  './data/railway-reference-v1.2.3.part4.b64',
  './data/railway-research-reference-core.js.gz.b64',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './assets/railway/s14-train.webp',
  './assets/railway/steam-train.webp'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL.map(path => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('salary-pro-v3-5-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Network-first keeps the installed web app aligned with the latest deployed shell;
  // cached assets remain available when offline.
  event.respondWith(fetch(req, { cache: 'no-store' }).then(response => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
    }
    return response;
  }).catch(async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    if (req.mode === 'navigate') {
      const shell = await caches.match('./index.html');
      if (shell) return shell;
    }
    return Response.error();
  }));
});
