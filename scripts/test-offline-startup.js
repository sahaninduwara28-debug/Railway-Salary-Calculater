#!/usr/bin/env node
// Regression guard: offline/local app startup must not wait for Firebase network SDKs.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('async function startApp(){');
const end = html.indexOf('async function unlockVaultAtStartup()', start);
assert(start >= 0 && end > start, 'Could not locate startApp');
const body = html.slice(start, end);
const markerCheck = body.indexOf("localStorage.getItem('salaryProVaultEnabled')");
const vaultCheck = body.indexOf('window.SalaryProVault.isEnabled()');
const uiStart = body.indexOf('await completeAppStartup()');
const firebase = body.indexOf('loadFirebase()');
assert(markerCheck >= 0, 'Persisted local vault marker check must exist');
assert(vaultCheck >= 0, 'IndexedDB vault envelope discovery must remain available when the marker is absent');
assert(firebase > markerCheck, 'Firebase must not run before the persisted local vault marker is checked');
assert(!/await\s+loadFirebase\s*\(/.test(body), 'Startup must not await network Firebase SDK loading');
assert(uiStart > vaultCheck, 'Local UI startup must follow the local vault check');
assert.match(body, /Promise\.resolve\(\)\.then\(\(\)=>loadFirebase\(\)\)/, 'Firebase must be started as a non-blocking background task');
assert.match(body, /vaultBootPending=true/, 'Encrypted vault must remain locked pending password unlock');
assert.match(body, /Optional Firebase startup failed/, 'Optional Firebase failure must be non-fatal');
assert.match(body, /legacy_local_fallback/, 'local app must continue when the optional vault probe fails and no vault marker exists');
assert.ok(!html.includes('https://cdn.tailwindcss.com') && !html.includes('https://cdn.jsdelivr.net/npm/chart.js'),
  'core UI CSS and charts must not depend on remote CDNs');
assert.ok(html.includes('href="./tailwind.css"'), 'compiled Tailwind CSS must load from the local offline bundle');
assert.ok(html.includes('src="./chart.js"'), 'Chart.js must load from the local offline bundle');
assert.ok(html.includes('application-version" content="3.6.59"'), 'HTML app version must match the package version');
const serviceWorker = fs.readFileSync(path.join(__dirname, '..', 'www', 'sw.js'), 'utf8');
assert.ok(serviceWorker.includes("'./tailwind.css'") && serviceWorker.includes("'./chart.js'"),
  'offline shell must cache local CSS and chart bundles');
const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
assert.ok(packageJson.scripts['build:offline-assets'].includes('tailwindcss') &&
  packageJson.scripts['build:offline-assets'].includes('esbuild'),
  'offline UI bundles must be reproducibly built');

process.stdout.write('PASS local vault is checked before optional network initialization\n');
process.stdout.write('PASS app UI starts without awaiting Firebase SDK downloads\n');
process.stdout.write('PASS Firebase startup failures do not block offline app launch\n');
