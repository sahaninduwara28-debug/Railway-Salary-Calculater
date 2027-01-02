'use strict';
const CACHE_NAME = 'salary-pro-v3-6-shell-71-build-1529-phase2f-lazy-startup';
const NAVIGATION_TIMEOUT_MS = 5000;

const APP_SHELL = [
  './',
  './index.html',
  './paysheet-ocr-parser.js',
  './i18n.js',
  './salary-pro-legacy-language.js',
  './tailwind.css',
  './licenses/i18next-MIT.txt',
  './licenses/tailwindcss-MIT.txt',
  './vault.js',
  './vault-public-key.pem',
  './native-auth.js',
  './sally-onnx-runtime.js',
  './salary-pro-smart-render.js',
  './salary-pro-performance.js',
  './salary-pro-lazy-loader.js',
  './railway-profile-integration.js',
  './railway-salary-reference.js',
  './railway-ot-holiday-engine.js',
  './railway-ot-holiday-advisor.js',
  './railway-roadmap-pages.js',
  './railway-roadmap-pages.html',
  './app-navigation.js',
  './salary-live-tracker.js',
  './railway-holiday-calendar.js',
  './railway-roadmap-engine.js',
  './railway-roadmap-app.js',
  './lab01-duty-roster-engine.js',
  './lab01-duty-roster-app.js',
  './sally-auto-learning.js',
  './data/railway-holidays-2027.json',
  './data/treasury-salary-dates-2026.json',
  './data/treasury-salary-dates-2027.json',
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
  './icon-512.png'
];

const ONNX_CACHE_NAME = 'salary-pro-onnx-runtime-v1.31.1';
const ONNX_ASSETS = [
  './onnx/ort-wasm-simd-threaded.mjs',
  './onnx/ort-wasm-simd-threaded.wasm',
  './onnx/identity-smoke.onnx',
  './onnx/NOTICE.txt',
  './onnx/LICENSE.txt'
];
const ONNX_ASSET_PATHS = new Set(
  ONNX_ASSETS.map(path => new URL(path, self.location.href).pathname)
);

const APP_SHELL_PATHS = new Set(
  APP_SHELL.map(path => new URL(path, self.location.href).pathname)
);

const E5_RUNTIME_CACHE_NAME = 'salary-pro-e5-runtime-v4.3.8-worker-offload';
const E5_RUNTIME_PATHS = new Set([
  new URL('./sally-e5-runtime.js', self.location.href).pathname,
  new URL('./sally-e5-worker.js', self.location.href).pathname
]);

const OCR_CACHE_NAME = 'salary-pro-ocr-v1-tesseract-5.1.1';
const OCR_ASSETS = [
  './ocr/tesseract.min.js',
  './ocr/worker.min.js',
  './ocr/core/tesseract-core-lstm.wasm.js',
  './ocr/core/tesseract-core-simd-lstm.wasm.js',
  './ocr/lang/eng.traineddata.gz',
  './ocr/NOTICE.txt'
];
const OCR_ASSET_PATHS = new Set(
  OCR_ASSETS.map(path => new URL(path, self.location.href).pathname)
);

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL.map(path => new Request(path, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => (
          (key.startsWith('salary-pro-v3-') && key !== CACHE_NAME) ||
          (key.startsWith('salary-pro-ocr-') && key !== OCR_CACHE_NAME) ||
          (key.startsWith('salary-pro-onnx-') && key !== ONNX_CACHE_NAME) ||
          (key.startsWith('salary-pro-e5-runtime-') && key !== E5_RUNTIME_CACHE_NAME)
        ))
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // ONNX Runtime's WASM and smoke-model files are cached on first use.
  // Keeping these large files out of the app-shell install avoids blocking startup.
  if (ONNX_ASSET_PATHS.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(ONNX_CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return Response.error();
      }
    })());
    return;
  }

  // The larger Transformers.js feature-extraction bundle is fetched on first use
  // and cached separately. Android APKs include the pinned model files locally.
  if (E5_RUNTIME_PATHS.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(E5_RUNTIME_CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return Response.error();
      }
    })());
    return;
  }

  // Large OCR assets are cached on first use, not during app installation.
  // This keeps first startup small while allowing later offline OCR sessions.
  if (OCR_ASSET_PATHS.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(OCR_CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return Response.error();
      }
    })());
    return;
  }

  // Network-first navigation keeps the installed shell fresh when online.
  // Bound the wait so a stalled/unstable connection falls back to the cached app.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      let timeoutId = null;
      const timeoutRequest = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          if (controller) controller.abort();
          reject(new Error('Navigation request timed out'));
        }, NAVIGATION_TIMEOUT_MS);
      });
      try {
        const networkRequest = controller
          ? fetch(request, { cache: 'no-store', signal: controller.signal })
          : fetch(request, { cache: 'no-store' });
        const response = await Promise.race([networkRequest, timeoutRequest]);
        if (response && response.ok) await cache.put('./index.html', response.clone());
        return response;
      } catch (_) {
        return (await cache.match(request)) ||
          (await cache.match('./index.html')) ||
          Response.error();
      } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
      }
    })());
    return;
  }

  // Local app-shell CSS, JS, language data and icons use cache-first delivery.
  if (APP_SHELL_PATHS.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return Response.error();
      }
    })());
  }
});