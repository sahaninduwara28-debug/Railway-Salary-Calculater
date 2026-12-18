'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', 'public-deploy'));
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const required = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'vault.js',
  'vault-public-key.pem',
  'native-auth.js',
  'i18n.js',
  'tailwind.css',
  'licenses/i18next-MIT.txt',
  'licenses/tailwindcss-MIT.txt',
  'ocr/tesseract.min.js',
  'ocr/worker.min.js',
  'ocr/core/tesseract-core-lstm.wasm.js',
  'ocr/core/tesseract-core-simd-lstm.wasm.js',
  'ocr/lang/eng.traineddata.gz',
  'ocr/NOTICE.txt',
  'ocr/LICENSE-tesseract.js.txt',
  'ocr/LICENSE-tesseract.js-core.txt',
  'ocr/LICENSE-eng-traineddata.txt',
  'icon-192.png',
  'icon-512.png',
  'about.html',
  'privacy.html',
  'terms.html',
  'delete-account.html'
];
for (const name of required) {
  const file = path.join(root, name);
  assert.ok(fs.existsSync(file), 'Public Hosting deploy is missing ' + name);
  assert.ok(fs.statSync(file).isFile(), name + ' must be a file');
  assert.ok(fs.statSync(file).size > 0, name + ' must not be empty');
}

const app = read('index.html');
assert.ok(app.includes('Salary Pro Ultimate'), 'Public root must keep the Salary Pro app entry point.');
assert.ok(app.includes('href="./tailwind.css"'), 'Public app must use its bundled local Tailwind stylesheet.');
assert.ok(app.includes("new URL('./ocr/tesseract.min.js'"), 'Public app must load the local OCR runtime.');
assert.ok(!app.includes('cdn.jsdelivr.net/npm/tesseract.js'), 'Public app must not load the OCR runtime from a CDN.');
const serviceWorker = read('sw.js');
for (const asset of [
  './ocr/tesseract.min.js',
  './ocr/worker.min.js',
  './ocr/core/tesseract-core-lstm.wasm.js',
  './ocr/core/tesseract-core-simd-lstm.wasm.js',
  './ocr/lang/eng.traineddata.gz'
]) {
  assert.ok(serviceWorker.includes(asset), 'Public Service Worker must support local OCR asset caching: ' + asset);
}
assert.ok(serviceWorker.includes('OCR_CACHE_NAME'), 'Public Service Worker must use a separate OCR cache.');
assert.ok(!serviceWorker.slice(serviceWorker.indexOf('const APP_SHELL = ['), serviceWorker.indexOf('];')).includes('./ocr/'),
  'Large OCR data must not be included in the initial public app-shell precache.');
assert.ok(app.includes('https://railwaysalarypro.dpdns.org/delete-account.html'),
  'App must point to the public account-deletion page.');

for (const name of ['about.html', 'privacy.html', 'terms.html', 'delete-account.html']) {
  const html = read(name);
  assert.ok(html.toLowerCase().startsWith('<!doctype html>'), name + ' must be a standalone HTML document.');
  assert.ok(html.includes('<title>'), name + ' must have a title.');
  assert.ok(html.includes('<meta name="viewport"'), name + ' must be mobile-friendly.');
}

const home = read('about.html');
assert.ok(home.includes('href="./privacy.html"'), 'About page must link to the Privacy Policy.');
assert.ok(home.includes('href="./terms.html"'), 'About page must link to Terms & Conditions.');
assert.ok(home.includes('href="./delete-account.html"'), 'About page must link to account deletion.');
assert.ok(home.includes('href="./index.html"'), 'About page must retain the Open Salary Pro link.');

const privacy = read('privacy.html');
assert.ok(privacy.includes('not end-to-end encryption'), 'Privacy Policy must disclose the cloud recovery/admin-access limitation.');
assert.ok(privacy.includes('delete-account.html'), 'Privacy Policy must link to account deletion.');

const terms = read('terms.html');
assert.ok(terms.includes('not an official application'), 'Terms must state the app is not an official employer payroll system.');
assert.ok(terms.includes('delete-account.html'), 'Terms must link to account deletion.');

const deletion = read('delete-account.html');
assert.ok(deletion.includes('mailto:sahaninduwara28@gmail.com'), 'Account deletion must provide the published request route.');
assert.ok(deletion.includes('Do not include your password'), 'Account deletion must warn users not to send credentials.');

console.log('PASS: Main Firebase Hosting bundle contains the app, About, Privacy, Terms and Account Deletion pages.');
