'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, 'public-site', name), 'utf8');

const home = read('about.html');
const privacy = read('privacy.html');
const terms = read('terms.html');
const deletion = read('delete-account.html');
const app = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');

for (const [name, html] of [['about.html', home], ['privacy.html', privacy], ['terms.html', terms], ['delete-account.html', deletion]]) {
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
assert.ok(home.includes('href="./delete-account.html"'), 'Homepage must link to the account deletion resource.');

assert.ok(privacy.includes('Google Sign-In'), 'Privacy Policy must explain Google Sign-In.');
assert.ok(privacy.includes('Google Calendar'), 'Privacy Policy must explain optional Calendar access.');
assert.ok(privacy.includes('read-only'), 'Privacy Policy must state Calendar access is read-only.');
assert.ok(privacy.toLowerCase().includes('refresh token'), 'Privacy Policy must disclose Android Calendar token storage.');
assert.ok(privacy.includes('Firebase'), 'Privacy Policy must explain Firebase processing.');
assert.ok(privacy.includes('OpenAI'), 'Privacy Policy must explain optional cloud AI processing.');
assert.ok(privacy.includes('not end-to-end encryption'), 'Privacy Policy must disclose the cloud recovery/admin-access limitation.');
assert.ok(privacy.includes('for advertising'), 'Privacy Policy must disclose the advertising limitation for Google data.');

assert.ok(terms.toLowerCase().includes('not an official application'), 'Terms must state that the app is not an official employer payroll system.');
assert.ok(terms.includes('href="./privacy.html"'), 'Terms must link back to the Privacy Policy.');

assert.ok(privacy.includes('in-app account-deletion option'), 'Privacy Policy must describe in-app account deletion.');
assert.ok(privacy.includes('delete-account.html'), 'Privacy Policy must link to the external account deletion resource.');
assert.ok(privacy.includes('de-identified security audit event'), 'Privacy Policy must disclose limited deletion audit retention.');
assert.ok(privacy.includes("does not delete the user's Google Account or Google Calendar events"), 'Privacy Policy must explain Google-account and Calendar limits.');
assert.ok(terms.includes('Settings &gt; Security &amp; Privacy &gt; Account &amp; Data'), 'Terms must describe the in-app deletion path.');
assert.ok(terms.includes('delete-account.html'), 'Terms must link to the external deletion resource.');
assert.ok(deletion.includes('mailto:sahaninduwara28@gmail.com'), 'Deletion page must provide an external request route.');
assert.ok(deletion.includes('Do not include your password'), 'Deletion page must warn users not to share credentials.');
assert.ok(deletion.includes('Google Account'), 'Deletion page must explain Google account limitations.');


assert.ok(app.includes("SALARY_PRO_LEGAL_VERSION='1.2'"), 'In-app legal consent version must be incremented.');
assert.ok(app.includes('function confirmDeleteAccount()'), 'In-app account deletion must be available.');
assert.ok(app.includes('function toggleScreenCaptureProtection(enabled)'), 'Screen capture protection must be user-toggleable.');
assert.ok(app.includes('SCREEN_CAPTURE_PROTECTION_KEY') && app.includes('Protection is ON.'), 'Screen capture preference must be persisted and shown to the user.');
assert.ok(app.includes('Google Calendar import'), 'In-app Privacy Policy must disclose Calendar import.');
assert.ok(app.includes('Calendar refresh token'), 'In-app Privacy Policy must disclose Calendar token processing.');
assert.ok(app.includes('Sally Cloud AI'), 'In-app Privacy Policy must disclose optional cloud AI.');


assert.match(app, /function renderAccountLegalConsent\(\)[\\s\\S]*?checkbox\\.checked=accepted;checkbox\\.disabled=accepted;/,
  'Previously accepted current-version Privacy Policy and Terms must be restored as checked in both consent panels.');
assert.match(app, /saved\\.version===SALARY_PRO_LEGAL_VERSION&&saved\\.privacy===true&&saved\\.terms===true/,
  'Only complete acceptance of the current legal version may be restored.');
assert.match(app, /renderAccountLegalConsent\(\);/,
  'Saved legal acceptance must be rendered at startup and after explicit acceptance.');
assert.ok(app.includes("id=\"legalPrivacyCheck\"") && app.includes("id=\"legalTermsCheck\""),
  'Login registration consent checkboxes must exist.');
assert.ok(app.includes("id=\"gateLegalPrivacyCheck\"") && app.includes("id=\"gateLegalTermsCheck\""),
  'Profile gate consent checkboxes must exist.');

console.log('Public OAuth pages and in-app legal disclosure tests passed.');
