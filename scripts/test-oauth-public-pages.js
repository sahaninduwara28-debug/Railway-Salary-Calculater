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
  assert.match(html, /<!doctype html>/i, name + ' must be a standalone HTML document.');
  assert.match(html, /<title>[^<]+<\\/title>/i, name + ' must have a page title.');
  assert.match(html, /<meta name="viewport"/i, name + ' must be mobile-friendly.');
}

assert.match(home, /Salary Pro Ultimate/i, 'Homepage must identify the app.');
assert.match(home, /offline-first/i, 'Homepage must describe the app.');
assert.match(home, /salary calculations/i, 'Homepage must describe salary calculation functionality.');
assert.match(home, /attendance/i, 'Homepage must describe attendance functionality.');
assert.match(home, /href="\\.\/privacy\\.html"/i, 'Homepage must link to the published Privacy Policy.');
assert.match(home, /href="\\.\/terms\\.html"/i, 'Homepage must link to the published Terms.');

assert.match(privacy, /Google Sign-In/i, 'Privacy Policy must explain Google Sign-In.');
assert.match(privacy, /Google Calendar/i, 'Privacy Policy must explain optional Calendar access.');
assert.match(privacy, /read-only/i, 'Privacy Policy must state Calendar access is read-only.');
assert.match(privacy, /refresh token/i, 'Privacy Policy must disclose the Android Calendar token storage.');
assert.match(privacy, /Firebase/i, 'Privacy Policy must explain Firebase processing.');
assert.match(privacy, /OpenAI/i, 'Privacy Policy must explain optional cloud AI processing.');
assert.match(privacy, /not end-to-end encryption/i, 'Privacy Policy must disclose the cloud recovery/admin-access limitation.');
assert.match(privacy, /not.*advertising/i, 'Privacy Policy must disclose the advertising limitation for Google data.');

assert.match(terms, /No official payroll system|not an official application/i, 'Terms must clearly state that the app is not an official payroll system.');
assert.match(terms, /href="\\.\/privacy\\.html"/i, 'Terms must link back to the Privacy Policy.');

assert.match(app, /SALARY_PRO_LEGAL_VERSION='1\\.1'/, 'In-app legal consent version must be incremented.');
assert.match(app, /Google Calendar import/i, 'In-app Privacy Policy must disclose Calendar import.');
assert.match(app, /Calendar refresh token/i, 'In-app Privacy Policy must disclose Calendar token processing.');
assert.match(app, /Sally Cloud AI/i, 'In-app Privacy Policy must disclose optional cloud AI.');

console.log('Public OAuth pages and in-app legal disclosure tests passed.');
