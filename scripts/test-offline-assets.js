'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const loader = fs.readFileSync(path.join(root, 'www', 'salary-pro-lazy-loader.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const tailwindConfig = require(path.join(root, 'tailwind.config.cjs'));
const cssPath = path.join(root, 'www', 'tailwind.css');

assert.ok(html.includes('href="./tailwind.css"'), 'The app must load the local Tailwind CSS bundle.');
assert.ok(!html.includes('https://cdn.tailwindcss.com'), 'Tailwind Play CDN must not be a core runtime dependency.');
assert.ok(!html.includes('https://cdn.jsdelivr.net/npm/chart.js'), 'The unused Chart.js CDN must be removed.');
assert.ok(!html.includes('fonts.googleapis.com'), 'The app must not wait for remote Google Fonts during first render.');
assert.ok(!html.includes('chart.js'), 'Salary Pro chart rendering is Canvas-based and does not need Chart.js.');
assert.ok(fs.existsSync(cssPath), 'The offline Tailwind bundle must be generated before packaging.');
assert.ok(fs.statSync(cssPath).size > 1000, 'The generated offline CSS bundle must not be empty.');
const css = fs.readFileSync(cssPath, 'utf8');
for (const token of ['.text-green-400', '.text-amber-300', '.text-rose-400']) {
  assert.ok(css.includes(token), 'Dynamically applied utility class is missing: ' + token);
}
assert.equal(packageJson.devDependencies.tailwindcss, '3.4.17', 'Tailwind CLI version must remain pinned.');
assert.ok(packageJson.scripts['build:offline-assets'].includes('tailwindcss'), 'Offline CSS build script must exist.');
assert.ok(packageJson.scripts['test:offline-assets'].includes('test-offline-assets.js'), 'Offline asset test script must exist.');
assert.ok(tailwindConfig.content.includes('./www/index.html'), 'Tailwind must scan the app HTML.');
assert.ok(tailwindConfig.content.includes('./www/**/*.js'), 'Tailwind must scan local app JavaScript.');
for (const token of ['text-green-400', 'text-amber-300', 'text-rose-400']) {
  assert.ok(tailwindConfig.safelist.includes(token), 'Runtime-generated class must be safelisted: ' + token);
}
assert.ok(sw.includes("'./tailwind.css'"), 'Generated CSS must be in the Service Worker app shell.');
assert.ok(sw.includes("'./licenses/tailwindcss-MIT.txt'"), 'Tailwind license notice must be cached offline.');
assert.ok(sw.includes('APP_SHELL_PATHS.has(url.pathname)'), 'Service Worker must use an explicit app-shell allow-list.');
assert.ok(sw.includes("if (request.mode === 'navigate')"), 'Navigation must have an offline fallback.');
assert.ok(sw.includes('const cached = await cache.match(request);'), 'Static shell assets must use cache-first behavior.');

assert.ok(sw.includes("'./sally-auto-learning.js'"), 'The employee Sally learning module must be cached for offline launch.');
assert.ok(sw.includes("'./salary-pro-performance.js'"), 'The performance baseline module must be cached for offline launch.');
assert.ok(sw.includes("'./salary-pro-lazy-loader.js'"), 'The first-use lazy module loader must be cached for offline feature access.');
assert.ok(loader.includes("sallyAutoLearning:'./sally-auto-learning.js'") && loader.includes("if(id==='sally')return load('sally')"), 'Sally learning must remain available through first-use lazy loading.');
assert.ok(sw.includes("const CACHE_NAME = 'salary-pro-v3-6-shell-71-build-1529-phase2f-lazy-startup'"), 'The app-shell cache key must be advanced when shell assets change.');
assert.ok(sw.includes('const NAVIGATION_TIMEOUT_MS = 5000;'), 'Navigation must have a bounded five-second network wait.');
assert.ok(sw.includes('Promise.race([networkRequest, timeoutRequest])'), 'A stalled network navigation must not block offline fallback.');
assert.ok(sw.includes('controller.abort()'), 'The timed-out network navigation must be aborted when AbortController is available.');
assert.ok(sw.includes('clearTimeout(timeoutId)'), 'The navigation timeout must be cleared when the request completes.');


console.log('PASS local Tailwind CSS is bundled and included in the offline app shell.');
console.log('PASS unused Chart.js and core Tailwind/Google Fonts CDN requests are removed.');
console.log('PASS dynamic utility classes are covered by the production CSS.');
console.log('PASS Service Worker uses app-shell cache-first and navigation fallback strategies.');
assert.ok(sw.includes("'./salary-live-tracker.js'"), 'Salary Live Tracker JS must be cached in the app shell.');
assert.ok(sw.includes("'./data/treasury-salary-dates-2026.json'"), 'Treasury 2026 salary schedule must be cached in the app shell.');
assert.ok(sw.includes("'./data/treasury-salary-dates-2027.json'"), 'Treasury 2027 salary schedule must be cached in the app shell.');
assert.ok(loader.includes("salaryLiveTracker:'./salary-live-tracker.js'") && loader.includes("if(id==='salaryLive')return load('salaryLive')"), 'Salary Live Tracker must remain available through first-use lazy loading.');
