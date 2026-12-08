'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, 'public-site', name), 'utf8');

const home = read('about.html');
const privacy = read('privacy.html');
const terms = read('terms.html');
const app = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');

for (const [name, html] of [['about.html', home], ['privacy.html', privacy], ['terms.html', terms]]) {
  assert.ok(html.toLowerCase().startsWith('<!doctype html>'), name + ' must be a standalone HTML document.');
  assert.ok(html.includes('<title>'), name + ' must have a page title.');
  assert.ok(html.includes('<meta name="viewport"'), name + ' must be mobile-friendly.');
}

assert.ok(home.includes('Salary Pro Ultimate'), 'Homepage must identify the app.');
assert.ok(home.toLowerCase().includes('offline-first'), 'Homepage must describe the app.');
assert.ok(home.toLowerCase().includes('salary calculations'), 'Homepage must describe salary calculation functionality.');
assert.ok(home.toLowerCase().includes('attendance'), 'Homepage must describe attendance functionality.');
assert.ok(home.includes('href="./privacy.html"'), 'Homepage must link to the published Privacy Policy.');
assert.ok(home.includes('href="./terms.html"'), 'Homepage must link to the published Terms.');

assert.ok(privacy.includes('Google Sign-In'), 'Privacy Policy must explain Google Sign-In.');
assert.ok(privacy.includes('Google Calendar'), 'Privacy Policy must explain optional Calendar access.');
assert.ok(privacy.includes('read-only'), 'Privacy Policy must state Calendar access is read-only.');
assert.ok(privacy.toLowerCase().includes('refresh token'), 'Privacy Policy must disclose Android Calendar token storage.');
assert.ok(privacy.includes('Firebase'), 'Privacy Policy must explain Firebase processing.');
assert.ok(privacy.includes('OpenAI'), 'Privacy Policy must explain optional cloud AI processing.');
assert.ok(privacy.includes('not end-to-end encryption'), 'Privacy Policy must disclose the cloud recovery/admin-access limitation.');
assert.ok(privacy.includes('not use it for advertising'), 'Privacy Policy must disclose the advertising limitation for Google data.');

assert.ok(terms.toLowerCase().includes('not an official application'), 'Terms must state that the app is not an official employer payroll system.');
assert.ok(terms.includes('href="./privacy.html"'), 'Terms must link back to the Privacy Policy.');

assert.ok(app.includes("SALARY_PRO_LEGAL_VERSION='1.1'"), 'In-app legal consent version must be incremented.');
assert.ok(app.includes('Google Calendar import'), 'In-app Privacy Policy must disclose Calendar import.');
assert.ok(app.includes('Calendar refresh token'), 'In-app Privacy Policy must disclose Calendar token processing.');
assert.ok(app.includes('Sally Cloud AI'), 'In-app Privacy Policy must disclose optional cloud AI.');

console.log('Public OAuth pages and in-app legal disclosure tests passed.');
